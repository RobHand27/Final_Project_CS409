import mongoose, { type InferSchemaType } from 'mongoose';

/** Hours the student plans to spend on an assignment on a given day. */
const planBlockSchema = new mongoose.Schema(
    {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        assignmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assignment', required: true },
        date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // day key, yyyy-MM-dd
        hours: { type: Number, required: true, min: 0, max: 24 },
    },
    { timestamps: true },
);

planBlockSchema.index({ userId: 1, date: 1 });

export type PlanBlockDoc = InferSchemaType<typeof planBlockSchema>;

export const PlanBlock = mongoose.model('PlanBlock', planBlockSchema, 'planBlocks');
