import { Assignment, CONNECTABLE_PLATFORMS, type ConnectablePlatformId, type FeedPlatformId, type PlatformId } from '../models/Assignment.ts';
import { Connection } from '../models/Connection.ts';
import { Course } from '../models/Course.ts';
import { fetchCanvasFeed, FeedError, type PlatformData } from './canvasFeed.ts';
import { fetchCourseraFeed } from './courseraFeed.ts';

/** What the importer needs to know about a feed connection. `feedUrl` is required for feed platforms. */
export interface ImportSource {
    platform: FeedPlatformId;
    connectedAt: Date;
    feedUrl?: string | null;
}

/**
 * Reads a feed platform's current data from its calendar feed.
 * Browser-import platforms (PrairieLearn, Gradescope) are never read by the server: they only change
 * when the student runs the import again.
 */
export async function fetchPlatformData({ platform, connectedAt, feedUrl }: ImportSource): Promise<PlatformData> {
    if (!feedUrl) throw new FeedError(`${platform === 'canvas' ? 'Canvas' : 'Coursera'} needs its calendar feed link. Disconnect and connect again.`);
    return platform === 'canvas' ? fetchCanvasFeed(feedUrl, connectedAt) : fetchCourseraFeed(feedUrl, connectedAt);
}

/**
 * Saves a platform's courses and assignments into the user's data.
 * Matches existing records by their platform ids, so it is safe to run again: titles, due dates
 * and links are updated, but the student's status and hour estimates are kept.
 */
export async function saveImport(userId: string, platform: ConnectablePlatformId, data: PlatformData): Promise<void> {
    const courseIds = new Map<string, string>();
    for (const c of data.courses) {
        const course = await Course.findOneAndUpdate(
            { userId, key: c.key },
            { $set: { code: c.code, title: c.title, color: c.color } },
            { upsert: true, returnDocument: 'after' },
        );
        courseIds.set(c.key, course._id.toString());
    }

    const ops = data.items
        .filter((item) => courseIds.has(item.courseKey))
        .map((item) => ({
            updateOne: {
                filter: { userId, platform, externalId: item.externalId },
                update: {
                    $set: {
                        courseId: courseIds.get(item.courseKey),
                        kind: 'assignment',
                        title: item.title,
                        description: item.description,
                        descriptionHtml: item.descriptionHtml ?? null,
                        dueAt: item.dueAt,
                        url: item.url,
                    },
                    $setOnInsert: { estimateHours: item.estimateHours, status: item.done ? 'done' : 'todo' },
                },
                upsert: true,
            },
        }));
    if (ops.length > 0) await Assignment.bulkWrite(ops);
}

/** Fetches a connected platform's data and saves it. */
export async function importPlatform(userId: string, source: ImportSource): Promise<void> {
    await saveImport(userId, source.platform, await fetchPlatformData(source));
}

/** Connections for platforms Duely still supports (older databases may hold removed ones). */
export const supportedConnections = (userId: string) => Connection.find({ userId, platform: { $in: CONNECTABLE_PLATFORMS } });

/** Platforms whose assignments the user currently sees: the connected ones. */
export async function visiblePlatforms(userId: string): Promise<PlatformId[]> {
    const connections = await supportedConnections(userId).select('platform').lean();
    return connections.map((c) => c.platform);
}

/** The user's visible assignments, earliest due first. */
export async function visibleAssignments(userId: string) {
    return Assignment.find({ userId, platform: { $in: await visiblePlatforms(userId) } })
        .sort({ dueAt: 1 })
        .lean();
}
