import { delay, http, HttpResponse, type HttpHandler } from 'msw';
import type { Assignment, ConnectablePlatformId, ImportPayload, PlanSettings, PlannedBlock } from '../api/types';
import { suggestPlan } from '../lib/planner';
import { CONNECTABLE_PLATFORMS, isCanvasFeedUrl, isCourseraFeedUrl, isImportPlatform } from '../lib/platforms';
import { db } from './db';

const isPlatform = (p: unknown): p is ConnectablePlatformId =>
  typeof p === 'string' && (CONNECTABLE_PLATFORMS as string[]).includes(p);

// The first Canvas connection attempt each page load fails, so the error/retry UI can be tried.
let canvasFailedOnce = false;

export const domainHandlers: HttpHandler[] = [
  http.get('/api/courses', async () => {
    await delay(200);
    return HttpResponse.json(db.courses());
  }),

  http.get('/api/assignments', async () => {
    await delay(300);
    return HttpResponse.json(db.assignments());
  }),

  http.patch('/api/assignments/:id', async ({ params, request }) => {
    await delay(250);
    const body = (await request.json()) as Partial<Pick<Assignment, 'status' | 'estimateHours'>>;
    const patch: Partial<Pick<Assignment, 'status' | 'estimateHours'>> = {};
    if (body.status === 'todo' || body.status === 'done') patch.status = body.status;
    if (typeof body.estimateHours === 'number' && body.estimateHours >= 0 && body.estimateHours <= 100) {
      patch.estimateHours = body.estimateHours;
    }
    const updated = db.updateAssignment(String(params.id), patch);
    return updated ? HttpResponse.json(updated) : HttpResponse.json({ error: 'Assignment not found' }, { status: 404 });
  }),

  http.get('/api/connections', async () => {
    await delay(200);
    return HttpResponse.json(db.connections());
  }),

  http.post('/api/connections/:platform', async ({ params, request }) => {
    const { platform } = params;
    if (!isPlatform(platform)) return HttpResponse.json({ error: 'Unknown platform' }, { status: 404 });
    if (isImportPlatform(platform)) {
      return HttpResponse.json({ error: 'This platform is connected by importing from its website, not with a link.' }, { status: 400 });
    }
    const body = (await request.json().catch(() => ({}))) as { feedUrl?: unknown };
    const validFeed = typeof body.feedUrl === 'string' && (
      platform === 'canvas' ? isCanvasFeedUrl(body.feedUrl) : isCourseraFeedUrl(body.feedUrl)
    );
    if (!validFeed) {
      return HttpResponse.json({ error: `That doesn’t look like a ${platform === 'canvas' ? 'Canvas' : 'Coursera'} calendar feed link.` }, { status: 400 });
    }
    await delay(1200);
    if (platform === 'canvas' && !canvasFailedOnce) {
      canvasFailedOnce = true;
      return HttpResponse.json({ error: 'Canvas did not respond (simulated by the mock API)' }, { status: 502 });
    }
    return HttpResponse.json({ connection: db.connect(platform) });
  }),

  http.post('/api/connections/:platform/import', async ({ params, request }) => {
    const { platform } = params;
    if (!isPlatform(platform) || !isImportPlatform(platform)) return HttpResponse.json({ error: 'Unknown platform' }, { status: 404 });
    const body = (await request.json().catch(() => null)) as Partial<ImportPayload> | null;
    if (!body || !Array.isArray(body.courses) || !Array.isArray(body.items)) {
      return HttpResponse.json({ error: 'That import doesn’t look right. Run the Duely import script again.' }, { status: 400 });
    }
    await delay(600);
    const connection = db.importData(platform, body as ImportPayload);
    if (!connection) return HttpResponse.json({ error: 'No assignments with due dates were found. Open your course page and run the import again.' }, { status: 400 });
    return HttpResponse.json({ connection });
  }),

  http.delete('/api/connections/:platform', async ({ params }) => {
    const { platform } = params;
    if (!isPlatform(platform)) return HttpResponse.json({ error: 'Unknown platform' }, { status: 404 });
    await delay(400);
    db.disconnect(platform);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get('/api/sync', () => HttpResponse.json({ syncedAt: db.syncedAt() })),

  http.post('/api/sync', async () => {
    await delay(1000);
    return HttpResponse.json({ syncedAt: db.sync() });
  }),

  http.get('/api/plan/blocks', async () => {
    await delay(200);
    return HttpResponse.json(db.planBlocks());
  }),

  http.post('/api/plan/suggest', async ({ request }) => {
    await delay(600);
    const body = (await request.json()) as Partial<PlanSettings>;
    const clamp = (v: unknown, fallback: number) => (typeof v === 'number' ? Math.min(12, Math.max(0, v)) : fallback);
    const settings = { weekdayHours: clamp(body.weekdayHours, 3), weekendHours: clamp(body.weekendHours, 5) };
    return HttpResponse.json(suggestPlan(db.assignments(), settings, new Date()));
  }),

  http.post('/api/plan', async ({ request }) => {
    await delay(400);
    const body = (await request.json()) as { from: string; to: string; blocks: Omit<PlannedBlock, 'id'>[] };
    return HttpResponse.json(db.commitPlan(body.from, body.to, body.blocks ?? []));
  }),
];

/* ---------------- optional mock auth (VITE_MOCK_AUTH=true) ---------------- */

const AUTH_KEY = 'duely-mock-auth';
export const MOCK_VERIFICATION_CODE = '123456';

interface MockAuth {
  users: Record<string, { name: string; password: string; verified: boolean }>;
  session: string | null;
}

function readAuth(): MockAuth {
  try {
    return JSON.parse(localStorage.getItem(AUTH_KEY) ?? '') as MockAuth;
  } catch {
    return { users: {}, session: null };
  }
}
const writeAuth = (a: MockAuth) => localStorage.setItem(AUTH_KEY, JSON.stringify(a));
const userJson = (email: string, name: string) => ({ id: email, email, name });

export const authHandlers: HttpHandler[] = [
  http.get('/api/auth/me', () => {
    const auth = readAuth();
    const user = auth.session ? auth.users[auth.session] : undefined;
    return user ? HttpResponse.json({ user: userJson(auth.session!, user.name) }) : HttpResponse.json({ error: 'Not signed in' }, { status: 401 });
  }),

  http.post('/api/auth/signup', async ({ request }) => {
    await delay(500);
    const { name, email, password } = (await request.json()) as { name: string; email: string; password: string };
    const auth = readAuth();
    const key = email.trim().toLowerCase();
    if (auth.users[key]?.verified) return HttpResponse.json({ error: 'An account with this email already exists' }, { status: 409 });
    auth.users[key] = { name, password, verified: false };
    writeAuth(auth);
    console.info(`[mock auth] verification code for ${key}: ${MOCK_VERIFICATION_CODE}`);
    return HttpResponse.json({ message: 'Account created. Check your email for a verification code.' }, { status: 201 });
  }),

  http.post('/api/auth/verify', async ({ request }) => {
    await delay(400);
    const { email, code } = (await request.json()) as { email: string; code: string };
    const auth = readAuth();
    const key = email.trim().toLowerCase();
    const user = auth.users[key];
    if (user?.verified) return HttpResponse.json({ message: 'Email already verified' });
    if (!user || code !== MOCK_VERIFICATION_CODE) return HttpResponse.json({ error: 'Invalid or expired verification code' }, { status: 400 });
    user.verified = true;
    auth.session = key;
    writeAuth(auth);
    return HttpResponse.json({ message: 'Email verified', user: userJson(key, user.name) });
  }),

  http.post('/api/auth/resend-code', async () => {
    await delay(400);
    return HttpResponse.json({ message: 'If this email has a pending verification, a new code was sent.' });
  }),

  http.post('/api/auth/login', async ({ request }) => {
    await delay(500);
    const { email, password } = (await request.json()) as { email: string; password: string };
    const auth = readAuth();
    const key = email.trim().toLowerCase();
    const user = auth.users[key];
    if (!user || user.password !== password) return HttpResponse.json({ error: 'Incorrect email or password' }, { status: 401 });
    if (!user.verified) return HttpResponse.json({ error: 'Verify your email before logging in', code: 'unverified' }, { status: 403 });
    auth.session = key;
    writeAuth(auth);
    return HttpResponse.json({ user: userJson(key, user.name) });
  }),

  http.post('/api/auth/logout', () => {
    const auth = readAuth();
    auth.session = null;
    writeAuth(auth);
    return new HttpResponse(null, { status: 204 });
  }),
];
