import mongoose, { type InferSchemaType } from 'mongoose';

/** A course syllabus found for the user, which can be scanned for exam and deadline dates. */
const syllabusSchema = new mongoose.Schema(
    {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
        // Stable identifier from where it was found (e.g. "cs225-syllabus"), used to match re-imports
        key: { type: String, required: true },
        fileName: { type: String, required: true },
        source: { type: String, required: true }, // "course website", "Canvas"
    },
    { timestamps: true },
);

syllabusSchema.index({ userId: 1, key: 1 }, { unique: true });

export type SyllabusDoc = InferSchemaType<typeof syllabusSchema>;

export const Syllabus = mongoose.model('Syllabus', syllabusSchema, 'syllabi');
