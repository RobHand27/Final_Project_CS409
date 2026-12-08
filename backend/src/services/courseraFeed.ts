import { FeedError, htmlToText, parseIcsDate, parseIcsEvents, unescapeText, type PlatformData } from './canvasFeed.ts';

const FETCH_TIMEOUT_MS = 10_000;
const DEFAULT_ESTIMATE_HOURS = 1;
const COURSE_COLORS = ['#3b6fd8', '#c8571b', '#2e8b57', '#8a4fd0', '#b8336a', '#0f8b8d', '#a6761d', '#5b6b7d'];

/** Returns a canonical Coursera calendar URL, or null for a non-Coursera URL. */
export function normalizeCourseraFeedUrl(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    let url: URL;
    try {
        url = new URL(raw.trim());
    } catch {
        return null;
    }

    const host = url.hostname.toLowerCase();
    const courseraHost = host === 'coursera.org' || host.endsWith('.coursera.org');
    const calendarPath = /\.ics$/i.test(url.pathname) || /calendar/i.test(url.pathname);
    const courseraLearnerCalendar = host === 'www.coursera.org' &&
        /^\/api\/rest\/v1\/learnercalendars\/.+$/i.test(url.pathname);
    const isLegacyHttpFeed = url.protocol === 'http:' && courseraLearnerCalendar;
    if ((url.protocol !== 'https:' && !isLegacyHttpFeed) || url.username || url.password || url.port || url.hash || !courseraHost || !calendarPath) {
        return null;
    }
    if (isLegacyHttpFeed) url.protocol = 'https:';
    return url.toString();
}

function colorFor(key: string): string {
    let hash = 0;
    for (const ch of key) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    return COURSE_COLORS[hash % COURSE_COLORS.length];
}

function courseFromEvent(summary: string, url: string | null): { key: string; code: string; title: string; itemTitle: string } {
    const summaryCourse = /^(.*?)\s+\[([^\]]+)\]\s*$/.exec(summary);
    const coursePath = url ? /\/learn\/([^/?#]+)/i.exec(url)?.[1] : undefined;
    const courseName = summaryCourse?.[2] ?? coursePath?.replace(/[-_]+/g, ' ') ?? 'Coursera';
    const title = summaryCourse?.[1]?.trim() || summary;
    const key = coursePath ?? courseName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, 'coursera');
    const code = courseName.slice(0, 60);
    return { key: `coursera-${key}`, code, title: courseName, itemTitle: title };
}

/** Parses the Coursera calendar's ICS events into Duely courses and assignments. */
export function parseCourseraCalendar(text: string, anchor: Date): PlatformData {
    if (!text.trimStart().startsWith('BEGIN:VCALENDAR')) {
        throw new FeedError('That link didn’t return a calendar. Copy the Coursera calendar link again.');
    }

    const courses = new Map<string, PlatformData['courses'][number]>();
    const items: PlatformData['items'] = [];
    for (const event of parseIcsEvents(text)) {
        const dueAt = event.DTSTART ? parseIcsDate(event.DTSTART) : event.DTEND ? parseIcsDate(event.DTEND) : null;
        if (!dueAt || Number.isNaN(dueAt.getTime())) continue;

        const summary = unescapeText(event.SUMMARY?.value ?? '').trim();
        if (!summary) continue;
        const url = event.URL?.value.trim() || null;
        const course = courseFromEvent(summary, url);
        if (!courses.has(course.key)) {
            courses.set(course.key, {
                key: course.key,
                code: course.code,
                title: course.title,
                color: colorFor(course.key),
            });
        }

        const description = event.DESCRIPTION ? htmlToText(unescapeText(event.DESCRIPTION.value)) : '';
        const externalId = event.UID?.value.trim() || `${course.key}:${dueAt.toISOString()}:${course.itemTitle}`;
        items.push({
            externalId,
            courseKey: course.key,
            title: course.itemTitle,
            description,
            dueAt,
            url,
            estimateHours: DEFAULT_ESTIMATE_HOURS,
            done: dueAt < anchor,
        });
    }
    return { courses: [...courses.values()], items };
}

/** Fetches a Coursera calendar feed without following redirects. */
export async function fetchCourseraFeed(feedUrl: string, anchor: Date): Promise<PlatformData> {
    let body: string;
    try {
        const res = await fetch(feedUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), redirect: 'error' });
        if ([400, 401, 403, 404, 410].includes(res.status)) {
            throw new FeedError('Coursera didn’t recognize that calendar link. Copy it again from Coursera.');
        }
        if (!res.ok) throw new FeedError(`Coursera responded with an error (${res.status}). Try again in a moment.`);
        body = await res.text();
    } catch (err) {
        if (err instanceof FeedError) throw err;
        throw new FeedError('Couldn’t reach Coursera to read your calendar. Try again in a moment.');
    }
    return parseCourseraCalendar(body, anchor);
}
