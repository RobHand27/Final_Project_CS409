import mongoose, { type InferSchemaType } from 'mongoose';

const userSchema = new mongoose.Schema(
    {
        name: { type: String, trim: true, maxlength: 80 },
        email: { type: String, required: true, unique: true, lowercase: true, trim: true },
        // bcrypt hash (salt is embedded in the hash). Never stores the plaintext password.
        password: { type: String, required: true, select: false },
        verified: { type: Boolean, default: false },
        sessionVersion: { type: Number, default: 0 },

        // Email verification state (cleared once the user is verified)
        verificationCodeHash: { type: String, select: false },
        verificationCodeExpiresAt: { type: Date },
        verificationAttempts: { type: Number, default: 0 },
        verificationSentAt: { type: Date },

        passwordResetCodeHash: { type: String, select: false },
        passwordResetCodeExpiresAt: { type: Date },
        passwordResetAttempts: { type: Number },
        passwordResetSentAt: { type: Date },

        // When the user's connected platforms were last synced
        syncedAt: { type: Date, default: null },
    },
    { timestamps: true },
);

export type UserDoc = InferSchemaType<typeof userSchema>;

// Explicit collection name so it is always `users`
export const User = mongoose.model('User', userSchema, 'users');
