import mongoose, { type InferSchemaType } from 'mongoose';
import { CONNECTABLE_PLATFORMS } from './Assignment.ts';

/** A platform the user has connected. Disconnecting deletes this; the platform's assignments are kept but hidden. */
const connectionSchema = new mongoose.Schema(
    {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        platform: { type: String, enum: CONNECTABLE_PLATFORMS, required: true },
        connectedAt: { type: Date, required: true },
        // Canvas (feed platforms) only: the private calendar feed (.ics) link. Contains a secret token, so it is
        // never sent to the client and must be loaded explicitly with `.select('+feedUrl')`.
        feedUrl: { type: String, default: null, select: false },
    },
    { timestamps: true },
);

connectionSchema.index({ userId: 1, platform: 1 }, { unique: true });

export type ConnectionDoc = InferSchemaType<typeof connectionSchema>;

export const Connection = mongoose.model('Connection', connectionSchema, 'connections');
