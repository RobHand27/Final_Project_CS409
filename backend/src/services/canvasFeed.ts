/**
 * Canvas integration through the student's calendar feed: the private `.ics` link Canvas shows
 * at the bottom of its Calendar page ("Calendar feed"). We can't get Canvas API keys, but this
 * feed lists every assignment with its course, due date, description and link.
 */

/** Canvas hosts whose feeds Duely will fetch. Anything else is rejected before any request is made. */
export const CANVAS_HOSTS = ['canvas.illinois.edu'];

const FEED_PATH = /^\/feeds\/calendars\/[\w.-]+\.ics$/;
const FETCH_TIMEOUT_MS = 10_000;
const DEFAULT_ESTIMATE_HOURS = 1;

const COURSE_COLORS = ['#3b6fd8', '#c8571b', '#2e8b57', '#8a4fd0', '#b8336a', '#0f8b8d', '#a6761d', '#5b6b7d'];

export interface ProviderCourse {
    key: string;
    code: string;
    title: string;
    color: string;
}

export interface ProviderItem {
    externalId: string;
    courseKey: string;
    title: string;
    description: string;
    /** The description as Canvas HTML. Sanitized by the frontend. */
    descriptionHtml?: string | null;
    dueAt: Date;
    url: string | null;
    estimateHours: number;
    done: boolean;
}

/** Courses and assignments read from a Canvas feed, ready for `saveImport` in sync.ts. */
export interface PlatformData {
    courses: ProviderCourse[];
    items: ProviderItem[];
}

/** An error whose message is safe to show the student. */
export class FeedError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'FeedError';
    }
}

/** Returns the feed URL in canonical https form, or null if it isn't a Canvas calendar feed link. */
export function normalizeCanvasFeedUrl(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    let text = raw.trim();
    if (/^webcals?:\/\//i.test(text)) text = text.replace(/^webcals?:\/\//i, 'https://');

    let url: URL;
    try {
        url = new URL(text);
    } catch {
        return null;
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    if (!CANVAS_HOSTS.includes(url.hostname.toLowerCase())) return null;
    if (!FEED_PATH.test(url.pathname)) return null;
    return `https://${url.hostname.toLowerCase()}${url.pathname}`;
}

/** Fetches a Canvas calendar feed and converts its assignments into Duely's import shape. */
export async function fetchCanvasFeed(feedUrl: string, anchor: Date): Promise<PlatformData> {
    let body: string;
    try {
        const res = await fetch(feedUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), redirect: 'error' });
        // Canvas answers 400 for an unknown or revoked feed token
        if ([400, 401, 403, 404, 410].includes(res.status)) {
            throw new FeedError('Canvas didn’t recognize that calendar feed link. Copy it again from the Canvas Calendar page.');
        }
        if (!res.ok) throw new FeedError(`Canvas responded with an error (${res.status}). Try again in a moment.`);
        body = await res.text();
    } catch (err) {
        if (err instanceof FeedError) throw err;
        throw new FeedError('Couldn’t reach Canvas to read your calendar feed. Try again in a moment.');
    }

    if (!body.trimStart().startsWith('BEGIN:VCALENDAR')) {
        throw new FeedError('That link didn’t return a calendar. Copy the “Calendar feed” link from the Canvas Calendar page again.');
    }
    return parseCanvasCalendar(body, anchor);
}

// ---------- ICS parsing ----------

export interface IcsProperty {
    params: Record<string, string>;
    value: string;
}

type IcsEvent = Record<string, IcsProperty>;

/** Splits an ICS document into VEVENT property maps (first occurrence of each property wins). */
export function parseIcsEvents(text: string): IcsEvent[] {
    // Unfold continuation lines (RFC 5545 §3.1): CRLF followed by a space or tab
    const lines = text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');

    const events: IcsEvent[] = [];
    let current: IcsEvent | null = null;
    for (const line of lines) {
        if (line === 'BEGIN:VEVENT') {
            current = {};
            continue;
        }
        if (line === 'END:VEVENT') {
            if (current) events.push(current);
            current = null;
            continue;
        }
        if (!current) continue;

        const colon = line.indexOf(':');
        if (colon < 0) continue;
        const [name, ...paramParts] = line.slice(0, colon).split(';');
        const key = name.toUpperCase();
        if (current[key]) continue;

        const params: Record<string, string> = {};
        for (const part of paramParts) {
            const eq = part.indexOf('=');
            if (eq > 0) params[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1);
        }
        current[key] = { params, value: line.slice(colon + 1) };
    }
    return events;
}

export function unescapeText(value: string): string {
    return value.replace(/\\([nN,;\\])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));
}

/** Parses DTSTART/DTEND. All-day dates become 11:59 PM that day (server local time). */
export function parseIcsDate(prop: IcsProperty): Date | null {
    const v = prop.value.trim();
    const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
    if (dateOnly || prop.params.VALUE === 'DATE') {
        const m = dateOnly ?? /^(\d{4})(\d{2})(\d{2})/.exec(v);
        if (!m) return null;
        return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 0, 0);
    }
    const dt = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v);
    if (!dt) return null;
    const [, y, mo, d, h, mi, s, z] = dt;
    const parts = [Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)] as const;
    // Canvas sends UTC; anything with a TZID is treated as server local time
    return z ? new Date(Date.UTC(...parts)) : new Date(...parts);
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

export function htmlToText(html: string): string {
    return html
        .replace(/<(br|\/p|\/div|\/li)\s*\/?>/gi, '\n')
        .replace(/<[^>]*>/g, '')
        .replace(/&(#\d+|#x[\da-f]+|\w+);/gi, (match, code: string) => {
            if (ENTITIES[code.toLowerCase()]) return ENTITIES[code.toLowerCase()];
            if (code[0] === '#') {
                const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
                return Number.isFinite(n) ? String.fromCodePoint(n) : match;
            }
            return match;
        })
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*\n\s*/g, '\n')
        .trim();
}

/** Canvas wraps X-ALT-DESC in a full `<html><body>…</body></html>` document; keep just the body. */
function extractBody(html: string): string {
    const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html);
    return (body ? body[1] : html).trim();
}

function colorFor(key: string): string {
    let hash = 0;
    for (const ch of key) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    return COURSE_COLORS[hash % COURSE_COLORS.length];
}

function slug(text: string): string {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** "Homework 3 [CS 225 AL1 FA26]" → title "Homework 3", course name "CS 225 AL1 FA26". */
function splitSummary(summary: string): { title: string; courseName: string | null } {
    const m = /^(.*?)\s*\[([^\]]+)\]\s*$/.exec(summary);
    return m ? { title: m[1].trim() || summary, courseName: m[2].trim() } : { title: summary.trim(), courseName: null };
}

const COURSE_CODE = /^([a-z]{2,5})[\s_-]*(\d{3})(?!\d)/i;

/** "CS 225 AL1 FA26" or "cs_409_120268_265066" → "CS 225" / "CS 409"; falls back to the full name. */
function courseCode(name: string): string {
    const m = COURSE_CODE.exec(name);
    return m ? `${m[1].toUpperCase()} ${m[2]}` : name;
}

/**
 * The course's display title. UIUC feeds often give internal ids like "cs_409_120268_265066",
 * which mean nothing to students, so those use the course code instead.
 */
function courseTitle(name: string, code: string): string {
    return /^[a-z]{2,5}_\d{3}(_\d+)*$/i.test(name) ? code : name;
}

/** Turns a Canvas calendar into courses and assignments. Items due before `anchor` start out done. */
export function parseCanvasCalendar(text: string, anchor: Date): PlatformData {
    const courses = new Map<string, ProviderCourse>();
    const items: ProviderItem[] = [];

    for (const event of parseIcsEvents(text)) {
        const uid = event.UID?.value.trim();
        // Only assignments (and per-section assignment overrides); skip ordinary calendar events
        if (!uid || !uid.startsWith('event-assignment-')) continue;

        const start = event.DTSTART ?? event.DTEND;
        const dueAt = start ? parseIcsDate(start) : null;
        if (!dueAt || Number.isNaN(dueAt.getTime())) continue;

        const { title, courseName } = splitSummary(unescapeText(event.SUMMARY?.value ?? 'Untitled assignment'));
        const url = event.URL?.value.trim() || null;
        const courseId = url ? /include_contexts=course_(\d+)/.exec(url)?.[1] : undefined;
        const courseKey = courseId ? `canvas-${courseId}` : `canvas-${slug(courseName ?? 'canvas')}`;
        const name = courseName ?? 'Canvas';

        if (!courses.has(courseKey)) {
            const code = courseCode(name);
            courses.set(courseKey, { key: courseKey, code, title: courseTitle(name, code), color: colorFor(courseKey) });
        }

        // Canvas sends the description twice: as HTML (X-ALT-DESC) and as plain text (DESCRIPTION)
        const html = event['X-ALT-DESC'] ? extractBody(unescapeText(event['X-ALT-DESC'].value)) : '';
        const plain = event.DESCRIPTION ? unescapeText(event.DESCRIPTION.value) : '';
        items.push({
            externalId: uid,
            courseKey,
            title,
            description: htmlToText(html || plain),
            descriptionHtml: html || null,
            dueAt,
            url,
            estimateHours: DEFAULT_ESTIMATE_HOURS,
            done: dueAt < anchor,
        });
    }

    return { courses: [...courses.values()], items };
}
