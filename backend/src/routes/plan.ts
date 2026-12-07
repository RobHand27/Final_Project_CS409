import { Router, type Request, type Response } from 'express';
import { PlanBlock } from '../models/PlanBlock.ts';
import { visibleAssignments } from '../services/sync.ts';
import { parseDayKey } from '../utils/dates.ts';
import { suggestPlan } from '../utils/planner.ts';
import { assignmentJson, planBlockJson } from '../utils/serialize.ts';

const router = Router();
const MAX_BLOCKS = 500;

/** Plan blocks for assignments the user can currently see, earliest day first. */
async function visibleBlocks(userId: string) {
    const ids = (await visibleAssignments(userId)).map((a) => a._id);
    const blocks = await PlanBlock.find({ userId, assignmentId: { $in: ids } }).sort({ date: 1 }).lean();
    return blocks.map(planBlockJson);
}

// GET /api/plan/blocks
router.get('/plan/blocks', async (req: Request, res: Response) => {
    res.json(await visibleBlocks(req.userId!));
});

// POST /api/plan/suggest { weekdayHours, weekendHours }: a draft plan for the next 7 days (not saved)
router.post('/plan/suggest', async (req: Request, res: Response) => {
    const clamp = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(12, Math.max(0, v)) : fallback);
    const settings = { weekdayHours: clamp(req.body?.weekdayHours, 3), weekendHours: clamp(req.body?.weekendHours, 5) };
    const assignments = (await visibleAssignments(req.userId!)).map(assignmentJson);
    res.json(suggestPlan(assignments, settings, new Date()));
});

// POST /api/plan { from, to, blocks: [{ assignmentId, date, hours }] }: replaces the saved plan in [from, to]
router.post('/plan', async (req: Request, res: Response) => {
    const userId = req.userId!;
    const { from, to, blocks } = req.body ?? {};
    if (!parseDayKey(from) || !parseDayKey(to) || from > to) {
        res.status(400).json({ error: 'from and to must be yyyy-MM-dd days, with from on or before to' });
        return;
    }
    if (!Array.isArray(blocks) || blocks.length > MAX_BLOCKS) {
        res.status(400).json({ error: `blocks must be an array of at most ${MAX_BLOCKS} items` });
        return;
    }

    const visibleIds = new Set((await visibleAssignments(userId)).map((a) => a._id.toString()));
    const docs: { userId: string; assignmentId: string; date: string; hours: number }[] = [];
    for (const b of blocks as unknown[]) {
        const { assignmentId, date, hours } = (b ?? {}) as Record<string, unknown>;
        const valid =
            typeof assignmentId === 'string' &&
            visibleIds.has(assignmentId) &&
            typeof date === 'string' &&
            parseDayKey(date) !== undefined &&
            date >= from &&
            date <= to &&
            typeof hours === 'number' &&
            hours > 0 &&
            hours <= 24;
        if (!valid) {
            res.status(400).json({ error: 'Each block needs one of your assignments, a day within the plan, and 0–24 hours' });
            return;
        }
        docs.push({ userId, assignmentId, date, hours });
    }

    await PlanBlock.deleteMany({ userId, date: { $gte: from, $lte: to } });
    if (docs.length > 0) await PlanBlock.insertMany(docs);
    res.json(await visibleBlocks(userId));
});

export default router;
