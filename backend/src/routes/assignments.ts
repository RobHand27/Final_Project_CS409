import { Router, type Request, type Response } from 'express';
import { isValidObjectId } from 'mongoose';
import { Assignment } from '../models/Assignment.ts';
import { Connection } from '../models/Connection.ts';
import { Course } from '../models/Course.ts';
import { calendarNotes } from '../services/demoProvider.ts';
import { visibleAssignments, visiblePlatforms } from '../services/sync.ts';
import { assignmentJson, courseJson } from '../utils/serialize.ts';

const router = Router();

// GET /api/courses: courses that have at least one visible assignment
router.get('/courses', async (req: Request, res: Response) => {
    const userId = req.userId!;
    const courseIds = await Assignment.distinct('courseId', { userId, platform: { $in: await visiblePlatforms(userId) } });
    const courses = await Course.find({ userId, _id: { $in: courseIds } }).sort({ code: 1 }).lean();
    res.json(courses.map(courseJson));
});

// GET /api/assignments
router.get('/assignments', async (req: Request, res: Response) => {
    const assignments = await visibleAssignments(req.userId!);
    res.json(assignments.map(assignmentJson));
});

// PATCH /api/assignments/:id { status?, estimateHours? }
router.patch('/assignments/:id', async (req: Request, res: Response) => {
    const userId = req.userId!;
    const id = String(req.params.id);
    const notFound = () => res.status(404).json({ error: 'Assignment not found' });
    if (!isValidObjectId(id)) {
        notFound();
        return;
    }

    const update: { status?: 'todo' | 'done'; estimateHours?: number } = {};
    const { status, estimateHours } = req.body ?? {};
    if (status !== undefined) {
        if (status !== 'todo' && status !== 'done') {
            res.status(400).json({ error: 'status must be "todo" or "done"' });
            return;
        }
        update.status = status;
    }
    if (estimateHours !== undefined) {
        if (typeof estimateHours !== 'number' || !Number.isFinite(estimateHours) || estimateHours < 0 || estimateHours > 100) {
            res.status(400).json({ error: 'estimateHours must be a number from 0 to 100' });
            return;
        }
        update.estimateHours = estimateHours;
    }

    const updated = await Assignment.findOneAndUpdate(
        { _id: id, userId, platform: { $in: await visiblePlatforms(userId) } },
        { $set: update },
        { returnDocument: 'after' },
    ).lean();
    if (!updated) {
        notFound();
        return;
    }
    res.json(assignmentJson(updated));
});

// GET /api/calendar-notes: breaks are dated from the user's first connection
router.get('/calendar-notes', async (req: Request, res: Response) => {
    const first = await Connection.findOne({ userId: req.userId }).sort({ connectedAt: 1 }).lean();
    res.json(calendarNotes(first?.connectedAt ?? new Date()));
});

export default router;
