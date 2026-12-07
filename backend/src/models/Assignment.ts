import mongoose, { type InferSchemaType } from 'mongoose';

export const PLATFORMS = ['canvas', 'prairielearn', 'gradescope', 'syllabus'] as const;
export const CONNECTABLE_PLATFORMS = ['canvas', 'prairielearn', 'gradescope'] as const;
export type PlatformId = (typeof PLATFORMS)[number];
export type ConnectablePlatformId = (typeof CONNECTABLE_PLATFORMS)[number];

export const ASSIGNMENT_KINDS = ['assignment', 'exam', 'deadline'] as const;
export type AssignmentKind = (typeof ASSIGNMENT_KINDS)[number];

export function isConnectablePlatform(value: unknown): value is ConnectablePlatformId {
    return typeof value === 'string' && (CONNECTABLE_PLATFORMS as readonly string[]).includes(value);
}

const assignmentSchema = new mongoose.Schema(
    {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
        platform: { type: String, enum: PLATFORMS, required: true },
        // The item's id on its platform (or "syl-<date id>" for syllabus imports), used to match re-syncs
        externalId: { type: String, required: true },
        kind: { type: String, enum: ASSIGNMENT_KINDS, default: 'assignment' },
        title: { type: String, required: true, trim: true },
        description: { type: String, default: '' },
        // The description as the platform's HTML (Canvas), unsanitized: the frontend sanitizes it before rendering
        descriptionHtml: { type: String, default: null },
        dueAt: { type: Date, required: true },
        url: { type: String, default: null },

        // Set by the student; a re-sync never overwrites these
        estimateHours: { type: Number, min: 0, max: 100, default: 0 },
        status: { type: String, enum: ['todo', 'done'], default: 'todo' },

        // Syllabus imports only: the import batch (for undo), page and quoted text
        source: {
            type: new mongoose.Schema(
                { batchId: { type: String, required: true }, page: Number, quote: String },
                { _id: false },
            ),
            default: undefined,
        },
    },
    { timestamps: true },
);

assignmentSchema.index({ userId: 1, platform: 1, externalId: 1 }, { unique: true });
assignmentSchema.index({ userId: 1, 'source.batchId': 1 }, { sparse: true });

export type AssignmentDoc = InferSchemaType<typeof assignmentSchema>;

export const Assignment = mongoose.model('Assignment', assignmentSchema, 'assignments');
