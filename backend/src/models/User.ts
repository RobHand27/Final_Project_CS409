import mongoose, { type InferSchemaType } from 'mongoose';

const userSchema = new mongoose.Schema(
    {
        name: { type: String, trim: true, maxlength: 80 },
        email: { type: String, required: true, unique: true, lowercase: true, trim: true },
        // bcrypt hash (salt is embedded in the hash). Never stores the plaintext password.
        password: { type: String, required: true, select: false },
        // Every signup is trusted (there's no email verification); kept for older accounts
        verified: { type: Boolean, default: false },
        sessionVersion: { type: Number, default: 0 },

        // Used to reset a forgotten password. Answers are normalized and bcrypt-hashed.
        securityQuestions: {
            type: [{ _id: false, questionId: { type: String, required: true }, answerHash: { type: String, required: true } }],
            select: false,
            default: undefined,
        },
        // Wrong reset attempts since the last lockout or success
        securityAnswerAttempts: { type: Number },
        securityLockedUntil: { type: Date },

        // When the user's connected platforms were last synced
        syncedAt: { type: Date, default: null },
    },
    { timestamps: true },
);

export type UserDoc = InferSchemaType<typeof userSchema>;

// Explicit collection name so it is always `users`
export const User = mongoose.model('User', userSchema, 'users');
