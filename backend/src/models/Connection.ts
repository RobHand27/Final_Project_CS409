import mongoose, { type InferSchemaType } from 'mongoose';
import { CONNECTABLE_PLATFORMS } from './Assignment.ts';

/** A platform the user has connected. Disconnecting deletes this; the platform's assignments are kept but hidden. */
const connectionSchema = new mongoose.Schema(
    {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        platform: { type: String, enum: CONNECTABLE_PLATFORMS, required: true },
        connectedAt: { type: Date, required: true },
    },
    { timestamps: true },
);

connectionSchema.index({ userId: 1, platform: 1 }, { unique: true });

export type ConnectionDoc = InferSchemaType<typeof connectionSchema>;

export const Connection = mongoose.model('Connection', connectionSchema, 'connections');
