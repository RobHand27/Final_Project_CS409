import { Assignment, type ConnectablePlatformId, type PlatformId } from '../models/Assignment.ts';
import { Connection } from '../models/Connection.ts';
import { Course } from '../models/Course.ts';
import { Syllabus } from '../models/Syllabus.ts';
import { fetchPlatform } from './demoProvider.ts';

/**
 * Pulls a platform's courses, syllabi and assignments into the user's data.
 * Matches existing records by their platform ids, so it is safe to run again: titles, due dates
 * and links are updated, but the student's status and hour estimates are kept.
 */
export async function importPlatform(userId: string, platform: ConnectablePlatformId, anchor: Date): Promise<void> {
    const data = await fetchPlatform(platform, anchor);

    const courseIds = new Map<string, string>();
    for (const c of data.courses) {
        const course = await Course.findOneAndUpdate(
            { userId, key: c.key },
            { $set: { code: c.code, title: c.title, color: c.color } },
            { upsert: true, returnDocument: 'after' },
        );
        courseIds.set(c.key, course._id.toString());
    }

    for (const s of data.syllabi) {
        const courseId = courseIds.get(s.courseKey);
        if (!courseId) continue;
        await Syllabus.updateOne(
            { userId, key: s.key },
            { $set: { courseId, fileName: s.fileName, source: s.source } },
            { upsert: true },
        );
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

/** Platforms whose assignments the user currently sees: connected platforms plus syllabus imports. */
export async function visiblePlatforms(userId: string): Promise<PlatformId[]> {
    const connections = await Connection.find({ userId }).select('platform').lean();
    return [...connections.map((c) => c.platform), 'syllabus'];
}

/** The user's visible assignments, earliest due first. */
export async function visibleAssignments(userId: string) {
    return Assignment.find({ userId, platform: { $in: await visiblePlatforms(userId) } })
        .sort({ dueAt: 1 })
        .lean();
}
