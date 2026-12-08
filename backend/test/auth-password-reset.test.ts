import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, mock, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import express from 'express';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import nodemailer, { type SendMailOptions } from 'nodemailer';
import { requireAuth } from '../src/middleware/requireAuth.ts';
import { Assignment } from '../src/models/Assignment.ts';
import { Connection } from '../src/models/Connection.ts';
import { PlanBlock } from '../src/models/PlanBlock.ts';
import { User } from '../src/models/User.ts';
import assignmentsRouter from '../src/routes/assignments.ts';
import authRouter from '../src/routes/auth.ts';
import connectionsRouter from '../src/routes/connections.ts';
import planRouter from '../src/routes/plan.ts';
import { prehashPassword } from '../src/utils/password.ts';
import { SESSION_COOKIE } from '../src/utils/session.ts';
import { CODE_TTL_MS, MAX_ATTEMPTS, RESEND_COOLDOWN_MS, hashCode, hashPasswordResetCode } from '../src/utils/verificationCode.ts';

const jwtSecret = 'only-for-the-isolated-password-recovery-tests';
const oldPassword = 'Bright$Horizon29';
const newPassword = 'Cobalt!Forest53';
const outbox: SendMailOptions[] = [];
const mailer = {
    async sendMail(message: SendMailOptions) {
        outbox.push(message);
    },
};
let database: MongoMemoryServer | undefined;
let server: Server | undefined;
let baseUrl: string;
let oldPasswordHash: string;

before(async () => {
    process.env.JWT_SECRET = jwtSecret;
    process.env.SMTP_HOST = 'smtp.example.test';
    process.env.SMTP_USER = 'mailer@example.test';
    process.env.SMTP_PASS = 'test-only';
    process.env.SMTP_FROM = 'mailer@example.test';
    mock.method(nodemailer, 'createTransport', () => mailer);

    database = await MongoMemoryServer.create();
    await mongoose.connect(database.getUri(), { dbName: 'duely_password_recovery_test' });
    oldPasswordHash = await bcrypt.hash(prehashPassword(oldPassword), 4);

    const app = express();
    app.set('trust proxy', 'loopback');
    app.use(express.json(), cookieParser());
    app.use('/api/auth', authRouter);
    app.use('/api', requireAuth, assignmentsRouter, connectionsRouter, planRouter);
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

after(async () => {
    if (server?.listening) await new Promise<void>((resolve) => server!.close(() => resolve()));
    await mongoose.disconnect();
    await database?.stop();
    mock.restoreAll();
});

function post(path: string, body: object, client = 1) {
    return fetch(`${baseUrl}/auth/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `192.0.2.${client}` },
        body: JSON.stringify(body),
    });
}

function get(path: string, cookie: string) {
    return fetch(`${baseUrl}/${path}`, { headers: { Cookie: cookie } });
}

async function mailText(email: string, subject: string, count = 1): Promise<string> {
    for (let attempt = 0; attempt < 100; attempt++) {
        const messages = outbox.filter((message) => message.to === email && message.subject === subject);
        if (messages.length >= count) {
            const text = messages[count - 1].text;
            assert.ok(typeof text === 'string');
            return text;
        }
        await setTimeout(20);
    }
    assert.fail(`Expected ${subject} for ${email}`);
}

const resetSubject = 'Your Duely password reset code';
const invalidCode = { error: 'Invalid or expired password reset code' };

test('requests use one generic response and concurrent requests respect the resend cooldown', async () => {
    const email = 'delivery@example.test';
    const pending = 'pending@example.test';
    const verificationCodeHash = hashCode('123456');
    await User.create([
        { email, password: oldPasswordHash, verified: true },
        { email: pending, password: oldPasswordHash, verificationCodeHash },
    ]);

    const responses = await Promise.all([` ${email.toUpperCase()} `, email, pending, 'missing@example.test']
        .map((address) => post('forgot-password', { email: address })));
    const messages = await Promise.all(responses.map((response) => {
        assert.equal(response.status, 200);
        return response.json();
    }));
    for (const message of messages) assert.deepEqual(message, messages[0]);

    const code = (await mailText(email, resetSubject)).match(/\b\d{6}\b/)?.[0];
    assert.ok(code);
    const saved = await User.findOne({ email }).select('+passwordResetCodeHash').orFail();
    assert.equal(saved.passwordResetCodeHash, hashPasswordResetCode(email, code));
    assert.notEqual(saved.passwordResetCodeHash, hashCode(code));
    assert.equal(saved.passwordResetCodeExpiresAt!.getTime() - saved.passwordResetSentAt!.getTime(), CODE_TTL_MS);
    assert.equal(saved.passwordResetAttempts, 0);

    const pendingUser = await User.findOne({ email: pending }).select('+verificationCodeHash +passwordResetCodeHash').orFail();
    assert.equal(pendingUser.verificationCodeHash, verificationCodeHash);
    assert.equal(pendingUser.passwordResetCodeHash, undefined);
    assert.deepEqual(outbox.filter((message) => message.subject === resetSubject).map((message) => message.to), [email]);

    await User.updateOne({ email }, { $set: { passwordResetSentAt: new Date(Date.now() - RESEND_COOLDOWN_MS) } });
    assert.equal((await post('forgot-password', { email })).status, 200);
    await mailText(email, resetSubject, 2);
});

test('a failed reset email clears the issuance and allows an immediate retry', { timeout: 5000 }, async (t) => {
    const email = 'mail-failure@example.test';
    await User.create({ email, password: oldPasswordHash, verified: true });
    t.mock.method(mailer, 'sendMail', async () => { throw new Error('SMTP unavailable'); }, { times: 1 });
    const deliveryFailed = Promise.withResolvers<void>();
    t.mock.method(console, 'error', (message: string) => {
        if (message === 'Failed to send a password reset code') deliveryFailed.resolve();
    });

    const first = await post('forgot-password', { email }, 7);
    assert.equal(first.status, 200);
    const generic = await first.json();
    await deliveryFailed.promise;
    const saved = await User.findOne({ email }).select('+passwordResetCodeHash').orFail();
    assert.equal(saved.passwordResetCodeHash, undefined);
    assert.equal(saved.passwordResetCodeExpiresAt, undefined);
    assert.equal(saved.passwordResetAttempts, undefined);
    assert.equal(saved.passwordResetSentAt, undefined);

    const retry = await post('forgot-password', { email }, 7);
    assert.equal(retry.status, 200);
    assert.deepEqual(await retry.json(), generic);
    assert.match(await mailText(email, resetSubject), /\b\d{6}\b/);
});

test('only one concurrent reset succeeds, revokes old sessions, and preserves account data', async () => {
    const email = 'account@example.test';
    const user = await User.create({ name: 'Test Student', email, password: oldPasswordHash, verified: true });
    await User.updateOne({ _id: user._id }, { $unset: { sessionVersion: '' } });
    const assignment = await Assignment.create({
        userId: user._id, courseId: new mongoose.Types.ObjectId(), platform: 'canvas', externalId: 'test-task',
        title: 'Saved assignment', dueAt: new Date(), estimateHours: 2, status: 'done',
    });
    const connection = await Connection.create({ userId: user._id, platform: 'canvas', connectedAt: new Date() });
    await PlanBlock.create({ userId: user._id, assignmentId: assignment._id, date: '2026-12-07', hours: 2 });

    const legacyCookie = `${SESSION_COOKIE}=${jwt.sign({ sub: user.id }, jwtSecret, { expiresIn: '7d' })}`;
    const login = await post('login', { email, password: oldPassword });
    assert.equal(login.status, 200);
    const oldCookie = login.headers.get('set-cookie')?.split(';')[0];
    assert.ok(oldCookie);
    const beforeAssignments = await (await get('assignments', legacyCookie)).json();
    const beforePlan = await (await get('plan/blocks', oldCookie)).json();
    assert.equal(beforeAssignments.length, 1);
    assert.equal(beforePlan.length, 1);

    assert.equal((await post('forgot-password', { email }, 2)).status, 200);
    const code = (await mailText(email, resetSubject)).match(/\b\d{6}\b/)?.[0];
    assert.ok(code);
    const body = { email, code, password: newPassword };
    const responses = await Promise.all([post('reset-password', body, 2), post('reset-password', body, 2)]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [200, 400]);
    assert.deepEqual(await responses.find((response) => response.status === 400)?.json(), invalidCode);
    assert.equal(responses.find((response) => response.status === 200)?.headers.has('set-cookie'), false);
    const notice = await mailText(email, 'Your Duely password was changed');
    assert.ok(!notice.includes(newPassword));

    const replay = await post('reset-password', body, 2);
    assert.equal(replay.status, 400);
    assert.deepEqual(await replay.json(), invalidCode);
    assert.equal((await get('auth/me', legacyCookie)).status, 401);
    assert.equal((await get('assignments', oldCookie)).status, 401);
    assert.equal((await post('login', { email, password: oldPassword })).status, 401);

    const newLogin = await post('login', { email, password: newPassword });
    assert.equal(newLogin.status, 200);
    assert.deepEqual(await newLogin.json(), { user: { id: user.id, name: 'Test Student', email } });
    const newCookie = newLogin.headers.get('set-cookie')?.split(';')[0];
    assert.ok(newCookie);
    assert.deepEqual(await (await get('assignments', newCookie)).json(), beforeAssignments);
    assert.deepEqual(await (await get('plan/blocks', newCookie)).json(), beforePlan);
    assert.equal((await Connection.findOne({ userId: user._id }).orFail()).id, connection.id);
    const saved = await User.findById(user._id).select('+passwordResetCodeHash').orFail();
    assert.equal(saved.sessionVersion, 1);
    assert.equal(saved.passwordResetCodeHash, undefined);
    assert.equal(saved.passwordResetCodeExpiresAt, undefined);
    assert.equal(saved.passwordResetAttempts, undefined);
});

test('expired codes, signup codes, and exhausted attempts all get the same error', async () => {
    const email = 'attempts@example.test';
    const pending = 'signup@example.test';
    const code = '901234';
    const rightCode = { email, code, password: newPassword };
    await User.create([
        { email, password: oldPasswordHash, verified: true, passwordResetCodeHash: hashPasswordResetCode(email, code),
            passwordResetCodeExpiresAt: new Date(Date.now() - 1), passwordResetAttempts: 0, passwordResetSentAt: new Date() },
        { email: pending, password: oldPasswordHash, verificationCodeHash: hashCode(code), verificationCodeExpiresAt: new Date(Date.now() + CODE_TTL_MS) },
    ]);

    for (const address of [email, pending, 'unknown@example.test']) {
        const response = await post('reset-password', { ...rightCode, email: address }, 3);
        assert.equal(response.status, 400);
        assert.deepEqual(await response.json(), invalidCode);
    }

    await User.updateOne({ email }, { $set: { passwordResetCodeExpiresAt: new Date(Date.now() + CODE_TTL_MS) } });
    const weakPassword = await post('reset-password', { ...rightCode, password: 'short' }, 3);
    assert.equal(weakPassword.status, 400);
    assert.ok((await weakPassword.json()).requirements.length > 0);
    const guesses = await Promise.all(Array.from({ length: MAX_ATTEMPTS + 2 }, () =>
        post('reset-password', { ...rightCode, code: '111111' }, 3)));
    for (const guess of guesses) assert.deepEqual(await guess.json(), invalidCode);
    const locked = await post('reset-password', rightCode, 3);
    assert.equal(locked.status, 400);
    assert.deepEqual(await locked.json(), invalidCode);
    const saved = await User.findOne({ email }).select('+password').orFail();
    assert.equal(saved.passwordResetAttempts, MAX_ATTEMPTS);
    assert.equal(saved.password, oldPasswordHash);

    const verification = await post('verify', { email: pending, code });
    assert.equal(verification.status, 200);
    const cookie = verification.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    assert.equal((await get('auth/me', cookie)).status, 200);

    const replay = await post('verify', { email: pending, code });
    assert.deepEqual(await replay.json(), { message: 'Email already verified' });
    assert.equal(replay.headers.has('set-cookie'), false);
    const signupRetry = await post('signup', { name: 'Test Student', email: pending, password: newPassword });
    assert.equal(signupRetry.status, 409);
    assert.equal((await User.findOne({ email: pending }).select('+password').orFail()).password, oldPasswordHash);
});

test('both recovery endpoints rate-limit repeated requests independently of the email', async () => {
    for (const [endpoint, limit] of [['forgot-password', 5], ['reset-password', 20]] as const) {
        for (let index = 0; index < limit; index++) {
            const response = await post(endpoint, { email: `missing${index}@example.test`, code: '111111', password: newPassword }, 4);
            assert.equal(response.status, endpoint === 'forgot-password' ? 200 : 400);
        }
        const limited = await post(endpoint, { email: 'another@example.test', code: '111111', password: newPassword }, 4);
        assert.equal(limited.status, 429);
        assert.ok(Number(limited.headers.get('retry-after')) > 0);
        assert.deepEqual(await limited.json(), { error: 'Too many requests. Please try again later.' });
    }
});

test('login throttles failures per client and successful logins release their slots', async () => {
    const email = 'login-limit@example.test';
    await User.create({ email, password: oldPasswordHash, verified: true });

    const credentials = { email, password: oldPassword };
    assert.equal((await post('login', credentials, 5)).status, 200);
    const unknown = { email: 'unknown-login@example.test', password: oldPassword };
    for (let index = 0; index < 29; index++) {
        assert.equal((await post('login', unknown, 5)).status, 401);
    }
    assert.equal((await post('login', credentials, 5)).status, 200);
    assert.equal((await post('login', unknown, 5)).status, 401);

    const limited = await post('login', credentials, 5);
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.equal(limited.headers.has('set-cookie'), false);
    assert.equal((await post('login', credentials, 6)).status, 200);
});

test('Canvas sync preserves the last successful timestamp on failure and advances it after retry', async (t) => {
    const syncedAt = new Date('2026-12-01T12:00:00Z');
    const user = await User.create({ email: 'sync@example.test', password: oldPasswordHash, verified: true, syncedAt });
    const cookie = `${SESSION_COOKIE}=${jwt.sign({ sub: user.id }, jwtSecret, { expiresIn: '7d' })}`;
    const sync = () => fetch(`${baseUrl}/sync`, { method: 'POST', headers: { Cookie: cookie } });

    assert.equal((await sync()).status, 400);
    assert.deepEqual(await (await get('sync', cookie)).json(), { syncedAt: syncedAt.toISOString() });

    const feedUrl = 'https://canvas.illinois.edu/feeds/calendars/test-calendar.ics';
    await Connection.create({ userId: user._id, platform: 'canvas', connectedAt: syncedAt, feedUrl });
    let feedAvailable = false;
    const localFetch = globalThis.fetch;
    t.mock.method(globalThis, 'fetch', (input: Parameters<typeof fetch>[0], options?: RequestInit) => {
        if (input === feedUrl) {
            return Promise.resolve(feedAvailable
                ? new Response('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n')
                : new Response(null, { status: 503 }));
        }
        return localFetch(input, options);
    });

    const failed = await sync();
    assert.equal(failed.status, 502);
    assert.match((await failed.json()).error, /Canvas responded with an error/);
    assert.deepEqual(await (await get('sync', cookie)).json(), { syncedAt: syncedAt.toISOString() });

    feedAvailable = true;
    const retried = await sync();
    assert.equal(retried.status, 200);
    const updated = await retried.json();
    assert.ok(new Date(updated.syncedAt) > syncedAt);
    assert.deepEqual(await (await get('sync', cookie)).json(), updated);
});
