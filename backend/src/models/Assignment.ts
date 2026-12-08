import mongoose, { type InferSchemaType } from 'mongoose';

/** Platforms the server reads itself, from a private calendar feed link. */
export const FEED_PLATFORMS = ['canvas', 'coursera'] as const;
/**
 * Platforms with no API or feed we can use. The student's own browser reads them while signed in
 * (the Duely import script) and posts the result to `POST /api/connections/:platform/import`.
 */
export const IMPORT_PLATFORMS = ['prairielearn', 'gradescope'] as const;

/** Where assignments come from. */
export const PLATFORMS = [...FEED_PLATFORMS, ...IMPORT_PLATFORMS] as const;
export const CONNECTABLE_PLATFORMS = PLATFORMS;
export type PlatformId = (typeof PLATFORMS)[number];
export type ConnectablePlatformId = (typeof CONNECTABLE_PLATFORMS)[number];
export type FeedPlatformId = (typeof FEED_PLATFORMS)[number];
export type ImportPlatformId = (typeof IMPORT_PLATFORMS)[number];

export function isFeedPlatform(value: unknown): value is FeedPlatformId {
    return typeof value === 'string' && (FEED_PLATFORMS as readonly string[]).includes(value);
}

export function isImportPlatform(value: unknown): value is ImportPlatformId {
    return typeof value === 'string' && (IMPORT_PLATFORMS as readonly string[]).includes(value);
}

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
        // The item's id on its platform, used to match re-syncs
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
    },
    { timestamps: true },
);

assignmentSchema.index({ userId: 1, platform: 1, externalId: 1 }, { unique: true });

export type AssignmentDoc = InferSchemaType<typeof assignmentSchema>;

export const Assignment = mongoose.model('Assignment', assignmentSchema, 'assignments');
