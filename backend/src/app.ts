import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import dotenv from 'dotenv';
import cookieParser from 'cookie-parser';
dotenv.config();
import authRouter from './routes/auth.ts';
import assignmentsRouter from './routes/assignments.ts';
import connectionsRouter from './routes/connections.ts';
import planRouter from './routes/plan.ts';
import { requireAuth } from './middleware/requireAuth.ts';
import { verifyEmailTransport } from './services/email.ts';
import { connectDatabase, disconnectDatabase } from './db.ts';

if (!process.env.JWT_SECRET) throw new Error(".env variable `JWT_SECRET` not set");

const PORT = Number(process.env.PORT) || 3000;

const app: Express = express();

// Browser imports (PrairieLearn, Gradescope) can carry a whole term of assignments, more than the 100kb default
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/', (req: Request, res: Response) => {
    res.send('Hello World!');
});

app.use('/auth', authRouter);

// Catch-all error handler (Express 5 forwards rejected async handlers here)
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    const status = (err as { status?: number }).status;
    if (status === 400) {
        res.status(400).json({ error: 'Malformed request body' });
        return;
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
});

// All API routes live under /api so the frontend dev server can proxy a single prefix
app.use('/api/auth', authRouter);
// Everything else is the signed-in user's own data
app.use('/api', requireAuth, assignmentsRouter, connectionsRouter, planRouter);

// Catch-all error handler (Express 5 forwards rejected async handlers here)
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    const status = (err as { status?: number }).status;
    if (status === 400) {
        res.status(400).json({ error: 'Malformed request body' });
        return;
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
});

async function main(): Promise<void> {
    // Connect to the database first; only start accepting requests once it succeeds
    await connectDatabase();

    // Logs whether SMTP credentials work; doesn't block startup if they don't
    await verifyEmailTransport();

    const server = app.listen(PORT, () => console.log(`Listening on port ${PORT}`));

    // Stop cleanly on Ctrl+C so the local database shuts down with the server
    const shutdown = async () => {
        server.close();
        await disconnectDatabase();
        process.exit(0);
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
}

main().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
});