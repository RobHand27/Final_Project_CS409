import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';

// Data for the local development database, kept between restarts (gitignored).
// MONGO_DATA_DIR points it elsewhere, e.g. a throwaway folder for tests.
const LOCAL_DATA_DIR = path.resolve(process.env.MONGO_DATA_DIR || path.join(__dirname, '..', '.mongo-data'));

let stopLocalServer: (() => Promise<unknown>) | undefined;

/**
 * Connects Mongoose to MONGODB_URI if it is set (e.g. Atlas). If it is blank, starts a MongoDB
 * server on this machine instead, so local development needs no database account or network access.
 */
export async function connectDatabase(): Promise<void> {
    const uri = process.env.MONGODB_URI?.trim();
    if (uri) {
        await mongoose.connect(uri);
        console.log('MongoDB connected (MONGODB_URI)');
        return;
    }

    // Dev-only dependency, loaded only when it's actually needed
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    await mkdir(LOCAL_DATA_DIR, { recursive: true });
    const server = await MongoMemoryServer.create({
        instance: { dbPath: LOCAL_DATA_DIR, storageEngine: 'wiredTiger' },
    });
    stopLocalServer = () => server.stop({ doCleanup: false });

    await mongoose.connect(server.getUri(), { dbName: 'duely' });
    console.log(`MongoDB connected (local server, data in ${path.relative(process.cwd(), LOCAL_DATA_DIR)})`);
}

/** Closes the connection and shuts down the local server, if one was started. */
export async function disconnectDatabase(): Promise<void> {
    await mongoose.disconnect();
    await stopLocalServer?.();
}
