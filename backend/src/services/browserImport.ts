/**
 * Assignments read by the student's own browser from PrairieLearn or Gradescope.
 *
 * Neither site gives us an API or a calendar feed, so the student runs the Duely import script
 * (frontend/public/duely-import.user.js) on the site while signed in. It reads the pages the student
 * can already see and sends the result to Duely. Nothing here talks to those sites, and the payload
 * comes from the browser, so every field is checked before it is saved.
 */
import type { ImportPlatformId } from '../models/Assignment.ts';
import type { PlatformData, ProviderCourse, ProviderItem } from './canvasFeed.ts';

/** Hostnames each platform's links may point to (subdomains included). Keep in sync with the frontend and the script's @match lines. */
export const IMPORT_HOSTS: Record<ImportPlatformId, string[]> = {
    prairielearn: ['prairielearn.com', 'prairielearn.engr.illinois.edu', 'prairielearn.illinois.edu'],
    gradescope: ['gradescope.com'],
};

const MAX_COURSES = 50;
const MAX_ITEMS = 2000;
const DEFAULT_ESTIMATE_HOURS = 1;
const COURSE_COLORS = ['#3b6fd8', '#c8571b', '#2e8b57', '#8a4fd0', '#b8336a', '#0f8b8d', '#a6761d', '#5b6b7d'];
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/** An error whose message is safe to show the student. */
export class ImportError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'ImportError';
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A non-empty string, trimmed and cut to `max` characters. */
function text(value: unknown, max: number): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed ? trimmed.slice(0, max) : null;
}

function colorFor(key: string): string {
    let hash = 0;
    for (const ch of key) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    return COURSE_COLORS[hash % COURSE_COLORS.length];
}

/** The link if it is an https link to one of the platform's own hosts, otherwise null (so the UI never links elsewhere). */
function platformUrl(platform: ImportPlatformId, value: unknown): string | null {
    const raw = text(value, 2000);
    if (!raw) return null;
    try {
        const url = new URL(raw);
        const host = url.hostname.toLowerCase();
        if (url.protocol !== 'https:' || url.username || url.password) return null;
        if (!IMPORT_HOSTS[platform].some((h) => host === h || host.endsWith(`.${h}`))) return null;
        return url.toString();
    } catch {
        return null;
    }
}

/**
 * Validates an import payload `{ courses: [{ key, code, title }], items: [{ externalId, courseKey,
 * title, dueAt, url?, description?, submitted? }] }` and converts it to Duely's import shape.
 * Items due before `anchor` (or already submitted) start out done, like Canvas items do.
 */
export function parseBrowserImport(platform: ImportPlatformId, body: unknown, anchor: Date): PlatformData {
    if (!isRecord(body) || !Array.isArray(body.courses) || !Array.isArray(body.items)) {
        throw new ImportError('That import doesn’t look right. Run the Duely import script again.');
    }
    if (body.courses.length > MAX_COURSES || body.items.length > MAX_ITEMS) {
        throw new ImportError('That import is too large. Import one course at a time.');
    }

    // Course keys are scoped to the platform so two sites can't collide on the same id
    const courses = new Map<string, ProviderCourse>();
    for (const raw of body.courses) {
        if (!isRecord(raw)) continue;
        const id = text(raw.key, 100);
        const code = text(raw.code, 60);
        if (!id || !code) continue;
        const key = `${platform}-${id}`;
        courses.set(key, { key, code, title: text(raw.title, 200) ?? code, color: colorFor(key) });
    }

    const earliest = Date.now() - 5 * YEAR_MS;
    const latest = Date.now() + 5 * YEAR_MS;
    const items = new Map<string, ProviderItem>();
    for (const raw of body.items) {
        if (!isRecord(raw)) continue;
        const id = text(raw.externalId, 150);
        const courseId = text(raw.courseKey, 100);
        const title = text(raw.title, 300);
        const dueAt = typeof raw.dueAt === 'string' ? new Date(raw.dueAt) : null;
        if (!id || !courseId || !title || !dueAt || Number.isNaN(dueAt.getTime())) continue;
        if (dueAt.getTime() < earliest || dueAt.getTime() > latest) continue;

        const courseKey = `${platform}-${courseId}`;
        if (!courses.has(courseKey)) continue;

        // "import:" marks rows written by this importer, so the demo-data cleanup can tell them apart from old demo rows
        const externalId = `import:${platform}:${id}`;
        items.set(externalId, {
            externalId,
            courseKey,
            title,
            description: text(raw.description, 5000) ?? '',
            descriptionHtml: null,
            dueAt,
            url: platformUrl(platform, raw.url),
            estimateHours: DEFAULT_ESTIMATE_HOURS,
            done: raw.submitted === true || dueAt < anchor,
        });
    }

    if (items.size === 0) {
        throw new ImportError('No assignments with due dates were found. Open your course page and run the import again.');
    }
    // Only keep courses that have something to show, so empty courses don't pile up
    const used = new Set([...items.values()].map((i) => i.courseKey));
    return { courses: [...courses.values()].filter((c) => used.has(c.key)), items: [...items.values()] };
}
