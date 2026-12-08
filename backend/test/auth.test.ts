import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import express from 'express';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { requireAuth } from '../src/middleware/requireAuth.ts';
import { Connection } from '../src/models/Connection.ts';
import { User } from '../src/models/User.ts';
import assignmentsRouter from '../src/routes/assignments.ts';
import authRouter from '../src/routes/auth.ts';
import connectionsRouter from '../src/routes/connections.ts';
import planRouter from '../src/routes/plan.ts';
import { prehashPassword } from '../src/utils/password.ts';
import { MAX_ANSWER_ATTEMPTS, SECURITY_QUESTIONS, hashAnswers } from '../src/utils/securityQuestions.ts';
import { SESSION_COOKIE } from '../src/utils/session.ts';

const jwtSecret = 'only-for-the-isolated-auth-tests';
const oldPassword = 'Bright$Horizon29';
const newPassword = 'Cobalt!Forest53';
const answers = [
    { questionId: 'first-pet', answer: 'Fluffy' },
    { questionId: 'birth-city', answer: 'New York' },
    { questionId: 'first-job', answer: 'Lifeguard' },
];
// Same answers as typed differently by the user: case and spacing don't matter
const answersTypedLoosely = [
    { questionId: 'first-pet', answer: '  FLUFFY ' },
    { questionId: 'birth-city', answer: 'new   york' },
    { questionId: 'first-job', answer: 'lifeguard' },
];
const wrongAnswers = answers.map((a, i) => (i === 2 ? { ...a, answer: 'Barista' } : a));
const mismatch = { error: 'Those answers don’t match our records' };
const locked = { error: 'Too many incorrect answers. Try again in 15 minutes.' };
const knownIds = new Set<string>(SECURITY_QUESTIONS.map((q) => q.id));

let database: MongoMemoryServer | undefined;
let server: Server | undefined;
let baseUrl: string;
let oldPasswordHash: string;

before(async () => {
    process.env.JWT_SECRET = jwtSecret;
    database = await MongoMemoryServer.create();
    await mongoose.connect(database.getUri(), { dbName: 'duely_auth_test' });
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
});

function request(method: string, path: string, body: object, client = 1, cookie?: string) {
    return fetch(`${baseUrl}/auth/${path}`, {
        method,
        headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': `192.0.2.${client}`,
            ...(cookie ? { Cookie: cookie } : {}),
        },
        body: JSON.stringify(body),
    });
}

const post = (path: string, body: object, client = 1, cookie?: string) => request('POST', path, body, client, cookie);

function get(path: string, cookie?: string) {
    return fetch(`${baseUrl}/${path}`, { headers: cookie ? { Cookie: cookie } : {} });
}

function sessionCookie(response: Response): string {
    const cookie = response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie, 'expected a session cookie');
    return cookie;
}

async function createUser(email: string, withQuestions = true) {
    return User.create({
        email,
        name: 'Test Student',
        password: oldPasswordHash,
        verified: true,
        ...(withQuestions ? { securityQuestions: await hashAnswers(answers.map((a) => ({ ...a, answer: a.answer.toLowerCase() }))) } : {}),
    });
}

test('lists the security questions to choose from', async () => {
    const response = await get('auth/security-questions');
    assert.equal(response.status, 200);
    const { questions } = await response.json();
    assert.ok(questions.length >= 3);
    for (const q of questions) assert.ok(typeof q.id === 'string' && typeof q.text === 'string');
});

test('signup requires 3 different known questions with answers and an @illinois.edu email', async () => {
    const base = { name: 'Test Student', email: 'validation@illinois.edu', password: newPassword };
    const invalidAnswers = [
        undefined,
        answers.slice(0, 2),
        [...answers.slice(0, 2), answers[0]],
        [...answers.slice(0, 2), { questionId: 'made-up', answer: 'x' }],
        [...answers.slice(0, 2), { questionId: 'first-job', answer: '   ' }],
        [...answers.slice(0, 2), { questionId: 'first-job', answer: 'x'.repeat(101) }],
    ];
    for (const securityAnswers of invalidAnswers) {
        const response = await post('signup', { ...base, securityAnswers }, 2);
        assert.equal(response.status, 400, JSON.stringify(securityAnswers));
    }
    const gmail = await post('signup', { ...base, email: 'student@gmail.com', securityAnswers: answers }, 2);
    assert.equal(gmail.status, 400);
    assert.deepEqual(await gmail.json(), { error: 'Use your @illinois.edu address' });
    assert.equal(await User.exists({ email: { $in: [base.email, 'student@gmail.com'] } }), null);
});

test('signup signs in immediately and stores only hashed answers', async () => {
    const email = 'newstudent@illinois.edu';
    const signup = await post('signup', { name: 'New Student', email: ` ${email.toUpperCase()} `, password: newPassword, securityAnswers: answers }, 3);
    assert.equal(signup.status, 201);
    const { user } = await signup.json();
    assert.deepEqual({ email: user.email, name: user.name, hasSecurityQuestions: user.hasSecurityQuestions },
        { email, name: 'New Student', hasSecurityQuestions: true });
    const cookie = sessionCookie(signup);
    assert.equal((await get('auth/me', cookie)).status, 200);

    const saved = await User.findOne({ email }).select('+securityQuestions').orFail();
    assert.deepEqual(saved.securityQuestions!.map((q) => q.questionId), answers.map((a) => a.questionId));
    for (const q of saved.securityQuestions!) assert.ok(q.answerHash.startsWith('$2'));

    const again = await post('signup', { name: 'Someone Else', email, password: oldPassword, securityAnswers: answers }, 3);
    assert.equal(again.status, 409);
});

test('forgot-password returns the account’s questions, and a stable decoy set for unknown accounts', async () => {
    const email = 'questions@illinois.edu';
    await createUser(email);

    const own = await post('forgot-password', { email: ` ${email.toUpperCase()} ` }, 4);
    assert.equal(own.status, 200);
    assert.deepEqual((await own.json()).questions.map((q: { id: string }) => q.id), answers.map((a) => a.questionId));

    const first = await (await post('forgot-password', { email: 'nobody@illinois.edu' }, 4)).json();
    const second = await (await post('forgot-password', { email: 'nobody@illinois.edu' }, 4)).json();
    assert.equal(first.questions.length, 3);
    assert.equal(new Set(first.questions.map((q: { id: string }) => q.id)).size, 3);
    for (const q of first.questions) assert.ok(knownIds.has(q.id) && typeof q.text === 'string');
    assert.deepEqual(first, second);
});

test('resetting with the right answers changes the password and signs out old sessions', async () => {
    const email = 'reset@illinois.edu';
    await createUser(email);
    const login = await post('login', { email, password: oldPassword }, 5);
    assert.equal(login.status, 200);
    const oldSession = sessionCookie(login);

    const wrong = await post('reset-password', { email, answers: wrongAnswers, password: newPassword }, 5);
    assert.equal(wrong.status, 400);
    assert.deepEqual(await wrong.json(), mismatch);
    assert.equal((await User.findOne({ email }).orFail()).securityAnswerAttempts, 1);

    const weak = await post('reset-password', { email, answers, password: 'short' }, 5);
    assert.equal(weak.status, 400);
    assert.ok((await weak.json()).requirements.length > 0);

    const reset = await post('reset-password', { email, answers: answersTypedLoosely, password: newPassword }, 5);
    assert.equal(reset.status, 200);
    assert.equal((await get('auth/me', oldSession)).status, 401);
    assert.equal((await post('login', { email, password: oldPassword }, 5)).status, 401);
    assert.equal((await post('login', { email, password: newPassword }, 5)).status, 200);
    const saved = await User.findOne({ email }).orFail();
    assert.equal(saved.securityAnswerAttempts, undefined);
    assert.equal(saved.sessionVersion, 1);
});

test('unknown accounts get the same mismatch error as wrong answers', async () => {
    const response = await post('reset-password', { email: 'ghost@illinois.edu', answers, password: newPassword }, 6);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), mismatch);
});

test(`${MAX_ANSWER_ATTEMPTS} wrong answers lock the account until the lockout passes`, async () => {
    const email = 'lockout@illinois.edu';
    await createUser(email);
    for (let i = 0; i < MAX_ANSWER_ATTEMPTS; i++) {
        const response = await post('reset-password', { email, answers: wrongAnswers, password: newPassword }, 7);
        assert.equal(response.status, 400);
    }
    const blocked = await post('reset-password', { email, answers, password: newPassword }, 7);
    assert.equal(blocked.status, 429);
    assert.deepEqual(await blocked.json(), locked);
    const saved = await User.findOne({ email }).orFail();
    assert.ok(saved.securityLockedUntil! > new Date());

    await User.updateOne({ email }, { $set: { securityLockedUntil: new Date(Date.now() - 1) } });
    const afterLockout = await post('reset-password', { email, answers, password: newPassword }, 7);
    assert.equal(afterLockout.status, 200);
    assert.equal((await User.findOne({ email }).orFail()).securityLockedUntil, undefined);
});

test('accounts without questions set them up with their password, and can then reset', async () => {
    const email = 'legacy@illinois.edu';
    await createUser(email, false);
    const login = await post('login', { email, password: oldPassword }, 8);
    assert.equal((await login.json()).user.hasSecurityQuestions, false);
    const cookie = sessionCookie(login);

    const cantReset = await post('reset-password', { email, answers, password: newPassword }, 8);
    assert.equal(cantReset.status, 400);

    const unauthenticated = await request('PUT', 'security-questions', { password: oldPassword, securityAnswers: answers }, 8);
    assert.equal(unauthenticated.status, 401);
    const wrongPassword = await request('PUT', 'security-questions', { password: newPassword, securityAnswers: answers }, 8, cookie);
    assert.equal(wrongPassword.status, 400);
    assert.equal((await wrongPassword.json()).code, 'wrong_password');
    const invalid = await request('PUT', 'security-questions', { password: oldPassword, securityAnswers: answers.slice(0, 1) }, 8, cookie);
    assert.equal(invalid.status, 400);

    const setUp = await request('PUT', 'security-questions', { password: oldPassword, securityAnswers: answers }, 8, cookie);
    assert.equal(setUp.status, 200);
    assert.equal((await setUp.json()).user.hasSecurityQuestions, true);
    assert.equal((await (await get('auth/me', cookie)).json()).user.hasSecurityQuestions, true);

    const reset = await post('reset-password', { email, answers, password: newPassword }, 8);
    assert.equal(reset.status, 200);
});

test('both recovery endpoints rate-limit repeated requests independently of the email', async () => {
    for (const [endpoint, limit] of [['forgot-password', 5], ['reset-password', 20]] as const) {
        for (let index = 0; index < limit; index++) {
            const response = await post(endpoint, { email: `missing${index}@illinois.edu`, answers, password: newPassword }, 9);
            assert.equal(response.status, endpoint === 'forgot-password' ? 200 : 400);
        }
        const limited = await post(endpoint, { email: 'another@illinois.edu', answers, password: newPassword }, 9);
        assert.equal(limited.status, 429);
        assert.ok(Number(limited.headers.get('retry-after')) > 0);
        assert.deepEqual(await limited.json(), { error: 'Too many requests. Please try again later.' });
    }
});

test('login throttles failures per client and successful logins release their slots', async () => {
    const email = 'login-limit@example.test';
    await User.create({ email, password: oldPasswordHash, verified: true });

    const credentials = { email, password: oldPassword };
    assert.equal((await post('login', credentials, 10)).status, 200);
    const unknown = { email: 'unknown-login@example.test', password: oldPassword };
    for (let index = 0; index < 29; index++) {
        assert.equal((await post('login', unknown, 10)).status, 401);
    }
    assert.equal((await post('login', credentials, 10)).status, 200);
    assert.equal((await post('login', unknown, 10)).status, 401);

    const limited = await post('login', credentials, 10);
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.equal(limited.headers.has('set-cookie'), false);
    assert.equal((await post('login', credentials, 11)).status, 200);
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
