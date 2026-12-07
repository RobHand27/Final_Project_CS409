import mongoose, { type InferSchemaType } from 'mongoose';

const courseSchema = new mongoose.Schema(
    {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        // Stable identifier from the source platform (e.g. "cs225"), used to match re-imports
        key: { type: String, required: true },
        code: { type: String, required: true, trim: true }, // "CS 225"
        title: { type: String, required: true, trim: true }, // "Data Structures"
        color: { type: String, required: true }, // hex, for the course color bar
    },
    { timestamps: true },
);

courseSchema.index({ userId: 1, key: 1 }, { unique: true });

export type CourseDoc = InferSchemaType<typeof courseSchema>;

export const Course = mongoose.model('Course', courseSchema, 'courses');
