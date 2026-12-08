import { Router, type Request, type Response } from 'express';
import { Assignment, isConnectablePlatform, isFeedPlatform, isImportPlatform, type ConnectablePlatformId } from '../models/Assignment.ts';
import { Connection } from '../models/Connection.ts';
import { Course } from '../models/Course.ts';
import { User } from '../models/User.ts';
import { FeedError, normalizeCanvasFeedUrl } from '../services/canvasFeed.ts';
import { normalizeCourseraFeedUrl } from '../services/courseraFeed.ts';
import { ImportError, parseBrowserImport } from '../services/browserImport.ts';
import { fetchPlatformData, importPlatform, saveImport, supportedConnections } from '../services/sync.ts';

const router = Router();

/** A connection plus how many of its assignments each course has, as the frontend expects. */
async function connectionJson(userId: string, platform: ConnectablePlatformId, connectedAt: Date) {
    const items = await Assignment.find({ userId, platform }).select('courseId').lean();
    const counts = new Map<string, number>();
    for (const a of items) counts.set(a.courseId.toString(), (counts.get(a.courseId.toString()) ?? 0) + 1);

    const courses = await Course.find({ userId, _id: { $in: [...counts.keys()] } }).sort({ code: 1 }).lean();
    return {
        platform,
        connectedAt: connectedAt.toISOString(),
        courses: courses.map((c) => ({ courseId: c._id.toString(), code: c.code, count: counts.get(c._id.toString()) ?? 0 })),
        total: items.length,
    };
}

// GET /api/connections
router.get('/connections', async (req: Request, res: Response) => {
    const userId = req.userId!;
    const connections = await supportedConnections(userId).sort({ connectedAt: 1 }).lean();
    res.json(await Promise.all(connections.map((c) => connectionJson(userId, c.platform, c.connectedAt))));
});

// POST /api/connections/:platform { feedUrl? }: connects a feed platform and imports its assignments.
router.post('/connections/:platform', async (req: Request, res: Response) => {
    const userId = req.userId!;
    const platform = req.params.platform;
    if (!isConnectablePlatform(platform)) {
        res.status(404).json({ error: 'Unknown platform' });
        return;
    }
    if (!isFeedPlatform(platform)) {
        res.status(400).json({ error: 'This platform is connected by importing from its website, not with a link.' });
        return;
    }

    const feedUrl = platform === 'canvas'
        ? normalizeCanvasFeedUrl(req.body?.feedUrl)
        : normalizeCourseraFeedUrl(req.body?.feedUrl);
    if (!feedUrl) {
        res.status(400).json({
            error: platform === 'canvas'
                ? 'That doesn’t look like a Canvas calendar feed link. It should start with https://canvas.illinois.edu/feeds/calendars/ and end in .ics.'
                : 'That doesn’t look like a Coursera calendar link. Use an https link from coursera.org that points to a calendar or .ics file.',
        });
        return;
    }

    // Reconnecting keeps the original connection date, so imported due dates and done states don't move
    const existing = await Connection.findOne({ userId, platform }).select('connectedAt').lean();
    const connectedAt = existing?.connectedAt ?? new Date();

    // Read the platform before saving the connection, so a bad link doesn't leave a broken connection behind
    let data;
    try {
        data = await fetchPlatformData({ platform, connectedAt, feedUrl });
    } catch (err) {
        if (err instanceof FeedError) {
            res.status(502).json({ error: err.message });
            return;
        }
        throw err;
    }

    const connection = await Connection.findOneAndUpdate(
        { userId, platform },
        { $set: { feedUrl }, $setOnInsert: { connectedAt } },
        { upsert: true, returnDocument: 'after' },
    ).lean();
    await saveImport(userId, platform, data);
    await User.updateOne({ _id: userId }, { $set: { syncedAt: new Date() } });

    res.json({ connection: await connectionJson(userId, platform, connection.connectedAt) });
});

// POST /api/connections/:platform/import { courses, items }: connects PrairieLearn or Gradescope with
// assignments the student's own browser read from the site (see frontend/public/duely-import.user.js).
// Safe to repeat: items are matched by their ids, and the student's status and estimates are kept.
router.post('/connections/:platform/import', async (req: Request, res: Response) => {
    const userId = req.userId!;
    const platform = req.params.platform;
    if (!isImportPlatform(platform)) {
        res.status(404).json({ error: 'Unknown platform' });
        return;
    }

    // Reconnecting keeps the original connection date, as with Canvas
    const existing = await Connection.findOne({ userId, platform }).select('connectedAt').lean();
    const connectedAt = existing?.connectedAt ?? new Date();

    let data;
    try {
        data = parseBrowserImport(platform, req.body, connectedAt);
    } catch (err) {
        if (err instanceof ImportError) {
            res.status(400).json({ error: err.message });
            return;
        }
        throw err;
    }

    const connection = await Connection.findOneAndUpdate(
        { userId, platform },
        { $setOnInsert: { connectedAt } },
        { upsert: true, returnDocument: 'after' },
    ).lean();
    await saveImport(userId, platform, data);
    await User.updateOne({ _id: userId }, { $set: { syncedAt: new Date() } });

    res.json({ connection: await connectionJson(userId, platform, connection.connectedAt) });
});

// DELETE /api/connections/:platform: hides the platform's assignments (they come back on reconnect)
router.delete('/connections/:platform', async (req: Request, res: Response) => {
    const platform = req.params.platform;
    if (!isConnectablePlatform(platform)) {
        res.status(404).json({ error: 'Unknown platform' });
        return;
    }
    await Connection.deleteOne({ userId: req.userId, platform });
    res.status(204).end();
});

// GET /api/sync
router.get('/sync', async (req: Request, res: Response) => {
    const user = await User.findById(req.userId).select('syncedAt').lean();
    res.json({ syncedAt: user?.syncedAt?.toISOString() ?? null });
});

// POST /api/sync: re-reads every connected feed platform. A platform that can't be read is skipped and logged.
router.post('/sync', async (req: Request, res: Response) => {
    const userId = req.userId!;
    const connections = await supportedConnections(userId).select('+feedUrl').lean();
    for (const c of connections) {
        // Browser-import platforms can't be re-read from the server; they update when the student imports again
        if (!isFeedPlatform(c.platform)) continue;
        try {
            await importPlatform(userId, { ...c, platform: c.platform });
        } catch (err) {
            if (!(err instanceof FeedError)) throw err;
            console.warn(`Sync: skipped ${c.platform} for user ${userId}: ${err.message}`);
        }
    }

    const syncedAt = new Date();
    await User.updateOne({ _id: userId }, { $set: { syncedAt } });
    res.json({ syncedAt: syncedAt.toISOString() });
});

export default router;
