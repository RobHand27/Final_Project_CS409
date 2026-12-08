import { delay, http, HttpResponse, type HttpHandler } from 'msw';
import type { Assignment, ConnectablePlatformId, PlanSettings, PlannedBlock } from '../api/types';
import { suggestPlan } from '../lib/planner';
import { CONNECTABLE_PLATFORMS, isCanvasFeedUrl, isCourseraFeedUrl } from '../lib/platforms';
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
    if (db.connections().length === 0) return HttpResponse.json({ error: 'Connect Canvas before syncing.' }, { status: 400 });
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

const MOCK_QUESTIONS = [
  { id: 'first-pet', text: 'What was the name of your first pet?' },
  { id: 'birth-city', text: 'In what city were you born?' },
  { id: 'first-school', text: 'What was the name of your elementary school?' },
  { id: 'first-job', text: 'What was your first job?' },
  { id: 'favorite-book', text: 'What is your favorite book?' },
];

type MockAnswer = { questionId: string; answer: string };

interface MockAuth {
  users: Record<string, { name: string; password: string; securityAnswers?: MockAnswer[] }>;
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
const normalize = (answer: string) => answer.trim().toLowerCase().replace(/\s+/g, ' ');
const userJson = (email: string, user: MockAuth['users'][string]) => ({
  id: email,
  email,
  name: user.name,
  hasSecurityQuestions: (user.securityAnswers?.length ?? 0) === 3,
});

export const authHandlers: HttpHandler[] = [
  http.get('/api/auth/me', () => {
    const auth = readAuth();
    const user = auth.session ? auth.users[auth.session] : undefined;
    return user ? HttpResponse.json({ user: userJson(auth.session!, user) }) : HttpResponse.json({ error: 'Not signed in' }, { status: 401 });
  }),

  http.get('/api/auth/security-questions', () => HttpResponse.json({ questions: MOCK_QUESTIONS })),

  http.post('/api/auth/signup', async ({ request }) => {
    await delay(500);
    const { name, email, password, securityAnswers } = (await request.json()) as {
      name: string;
      email: string;
      password: string;
      securityAnswers: MockAnswer[];
    };
    const auth = readAuth();
    const key = email.trim().toLowerCase();
    if (auth.users[key]) return HttpResponse.json({ error: 'An account with this email already exists' }, { status: 409 });
    auth.users[key] = { name, password, securityAnswers: securityAnswers.map((a) => ({ ...a, answer: normalize(a.answer) })) };
    auth.session = key;
    writeAuth(auth);
    return HttpResponse.json({ user: userJson(key, auth.users[key]) }, { status: 201 });
  }),

  http.put('/api/auth/security-questions', async ({ request }) => {
    await delay(400);
    const { password, securityAnswers } = (await request.json()) as { password: string; securityAnswers: MockAnswer[] };
    const auth = readAuth();
    const user = auth.session ? auth.users[auth.session] : undefined;
    if (!user) return HttpResponse.json({ error: 'Not signed in' }, { status: 401 });
    if (user.password !== password) return HttpResponse.json({ error: 'Incorrect password', code: 'wrong_password' }, { status: 400 });
    user.securityAnswers = securityAnswers.map((a) => ({ ...a, answer: normalize(a.answer) }));
    writeAuth(auth);
    return HttpResponse.json({ user: userJson(auth.session!, user) });
  }),

  http.post('/api/auth/forgot-password', async ({ request }) => {
    await delay(400);
    const { email } = (await request.json()) as { email: string };
    const user = readAuth().users[email.trim().toLowerCase()];
    const ids = user?.securityAnswers?.map((a) => a.questionId) ?? MOCK_QUESTIONS.slice(0, 3).map((q) => q.id);
    return HttpResponse.json({ questions: ids.map((id) => MOCK_QUESTIONS.find((q) => q.id === id) ?? { id, text: id }) });
  }),

  http.post('/api/auth/reset-password', async ({ request }) => {
    await delay(500);
    const { email, answers, password } = (await request.json()) as { email: string; answers: MockAnswer[]; password: string };
    const auth = readAuth();
    const user = auth.users[email.trim().toLowerCase()];
    const correct = user?.securityAnswers?.every((stored) =>
      answers.some((a) => a.questionId === stored.questionId && normalize(a.answer) === stored.answer));
    if (!correct) return HttpResponse.json({ error: 'Those answers don’t match our records' }, { status: 400 });
    user.password = password;
    writeAuth(auth);
    return HttpResponse.json({ message: 'Password reset. Log in with your new password.' });
  }),

  http.post('/api/auth/login', async ({ request }) => {
    await delay(500);
    const { email, password } = (await request.json()) as { email: string; password: string };
    const auth = readAuth();
    const key = email.trim().toLowerCase();
    const user = auth.users[key];
    if (!user || user.password !== password) return HttpResponse.json({ error: 'Incorrect email or password' }, { status: 401 });
    auth.session = key;
    writeAuth(auth);
    return HttpResponse.json({ user: userJson(key, user) });
  }),

  http.post('/api/auth/logout', () => {
    const auth = readAuth();
    auth.session = null;
    writeAuth(auth);
    return new HttpResponse(null, { status: 204 });
  }),
];
