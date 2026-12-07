import type { Types } from 'mongoose';
import type { AssignmentKind, PlatformId } from '../models/Assignment.ts';

/** JSON shapes sent to the frontend; they match frontend/src/api/types.ts. */

export interface CourseJson {
    id: string;
    code: string;
    title: string;
    color: string;
}

export interface AssignmentJson {
    id: string;
    courseId: string;
    platform: PlatformId;
    kind: AssignmentKind;
    title: string;
    description: string;
    /** Platform HTML for the description (unsanitized; the frontend sanitizes it). */
    descriptionHtml: string | null;
    dueAt: string;
    url: string | null;
    estimateHours: number;
    status: 'todo' | 'done';
}

export interface PlannedBlockJson {
    id: string;
    assignmentId: string;
    date: string;
    hours: number;
}

interface WithId {
    _id: Types.ObjectId;
}

export function courseJson(c: WithId & { code: string; title: string; color: string }): CourseJson {
    return { id: c._id.toString(), code: c.code, title: c.title, color: c.color };
}

export function assignmentJson(a: WithId & {
    courseId: Types.ObjectId;
    platform: PlatformId;
    kind?: AssignmentKind | null;
    title: string;
    description?: string | null;
    descriptionHtml?: string | null;
    dueAt: Date;
    url?: string | null;
    estimateHours?: number | null;
    status?: 'todo' | 'done' | null;
}): AssignmentJson {
    return {
        id: a._id.toString(),
        courseId: a.courseId.toString(),
        platform: a.platform,
        kind: a.kind ?? 'assignment',
        title: a.title,
        description: a.description ?? '',
        descriptionHtml: a.descriptionHtml ?? null,
        dueAt: a.dueAt.toISOString(),
        url: a.url ?? null,
        estimateHours: a.estimateHours ?? 0,
        status: a.status ?? 'todo',
    };
}

export function planBlockJson(b: WithId & { assignmentId: Types.ObjectId; date: string; hours: number }): PlannedBlockJson {
    return { id: b._id.toString(), assignmentId: b.assignmentId.toString(), date: b.date, hours: b.hours };
}
