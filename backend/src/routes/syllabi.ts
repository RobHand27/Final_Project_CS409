import { Router, type Request, type Response } from 'express';
import { isValidObjectId, Types } from 'mongoose';
import { ASSIGNMENT_KINDS, Assignment, type AssignmentKind } from '../models/Assignment.ts';
import { PlanBlock } from '../models/PlanBlock.ts';
import { Syllabus } from '../models/Syllabus.ts';
import { scanSyllabus } from '../services/demoProvider.ts';
import { visibleAssignments } from '../services/sync.ts';
import { syllabusJson } from '../utils/serialize.ts';

const router = Router();
const MAX_DATES = 100;

async function findOwnSyllabus(userId: string, id: unknown) {
    return typeof id === 'string' && isValidObjectId(id) ? Syllabus.findOne({ _id: id, userId }).lean() : null;
}

// GET /api/syllabi: syllabi for courses the user currently has
router.get('/syllabi', async (req: Request, res: Response) => {
    const userId = req.userId!;
    const courseIds = (await visibleAssignments(userId)).map((a) => a.courseId);
    const syllabi = await Syllabus.find({ userId, courseId: { $in: courseIds } }).sort({ fileName: 1 }).lean();
    res.json(syllabi.map(syllabusJson));
});

// POST /api/syllabi/:id/scan: exam and deadline dates found in the syllabus (not saved)
router.post('/syllabi/:id/scan', async (req: Request, res: Response) => {
    const syllabus = await findOwnSyllabus(req.userId!, req.params.id);
    if (!syllabus) {
        res.status(404).json({ error: 'Syllabus not found' });
        return;
    }
    res.json(await scanSyllabus(syllabus.key, new Date()));
});

interface DateInput {
    id: string;
    title: string;
    kind: AssignmentKind;
    at: Date;
    page: number;
    quote: string;
}

function readDate(value: unknown): DateInput | undefined {
    const { id, title, kind, at, page, quote } = (value ?? {}) as Record<string, unknown>;
    const date = typeof at === 'string' ? new Date(at) : undefined;
    const ok =
        typeof id === 'string' && id.length > 0 && id.length <= 100 &&
        typeof title === 'string' && title.trim().length > 0 && title.length <= 200 &&
        typeof kind === 'string' && (ASSIGNMENT_KINDS as readonly string[]).includes(kind) &&
        date !== undefined && !Number.isNaN(date.getTime()) &&
        typeof page === 'number' && Number.isInteger(page) && page >= 0 &&
        typeof quote === 'string' && quote.length <= 2000;
    return ok ? { id, title: title.trim(), kind: kind as AssignmentKind, at: date, page, quote } : undefined;
}

// POST /api/syllabus-dates { syllabusId, dates }: adds the chosen dates to the calendar as one undoable batch
router.post('/syllabus-dates', async (req: Request, res: Response) => {
    const userId = req.userId!;
    const syllabus = await findOwnSyllabus(userId, req.body?.syllabusId);
    if (!syllabus) {
        res.status(404).json({ error: 'Syllabus not found' });
        return;
    }
    const raw = req.body?.dates;
    if (!Array.isArray(raw) || raw.length > MAX_DATES) {
        res.status(400).json({ error: `dates must be an array of at most ${MAX_DATES} items` });
        return;
    }
    const dates = raw.map(readDate);
    if (dates.some((d) => d === undefined)) {
        res.status(400).json({ error: 'Each date needs an id, title, kind, time, page and quote' });
        return;
    }

    const batchId = new Types.ObjectId().toString();
    // Re-importing the same date replaces it instead of duplicating it
    const ops = (dates as DateInput[]).map((d) => ({
        updateOne: {
            filter: { userId, platform: 'syllabus' as const, externalId: `syl-${d.id}` },
            update: {
                $set: {
                    courseId: syllabus.courseId,
                    kind: d.kind,
                    title: d.title,
                    description: d.quote,
                    dueAt: d.at,
                    url: null,
                    estimateHours: d.kind === 'exam' ? 4 : 0,
                    status: 'todo',
                    source: { batchId, page: d.page, quote: d.quote },
                },
            },
            upsert: true,
        },
    }));
    if (ops.length > 0) await Assignment.bulkWrite(ops);
    res.status(201).json({ batchId, count: ops.length });
});

// DELETE /api/syllabus-dates/:batchId: undoes an import
router.delete('/syllabus-dates/:batchId', async (req: Request, res: Response) => {
    const userId = req.userId!;
    const filter = { userId, platform: 'syllabus' as const, 'source.batchId': String(req.params.batchId) };
    const ids = (await Assignment.find(filter).select('_id').lean()).map((a) => a._id);
    await Assignment.deleteMany({ userId, _id: { $in: ids } });
    await PlanBlock.deleteMany({ userId, assignmentId: { $in: ids } });
    res.status(204).end();
});

export default router;
