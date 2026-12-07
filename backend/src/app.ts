import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import cookieParser from 'cookie-parser';
dotenv.config();
import authRouter from './routes/auth.ts';
import { verifyEmailTransport } from './services/email.ts';
// Start database instance first before running app

if (!process.env.JWT_SECRET) throw new Error(".env variable `JWT_SECRET` not set");

const PORT = Number(process.env.PORT) || 3000;

const app: Express = express();

app.use(express.json());

app.get('/', (req: Request, res: Response) => {
    res.send('Hello World!');
});

// All API routes live under /api so the frontend dev server can proxy a single prefix
app.use('/api/auth', authRouter);
// Everything else is the signed-in user's own data
app.use('/api', requireAuth, assignmentsRouter, connectionsRouter, planRouter, syllabiRouter);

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

async function main(uri: string): Promise<void> {
    // Connect to the database first; only start accepting requests once it succeeds
    await mongoose.connect(uri);
    console.log('MongoDB connected');

    // Logs whether SMTP credentials work; doesn't block startup if they don't
    await verifyEmailTransport();

    app.listen(PORT, () => console.log(`Listening on port ${PORT}`));
}

main(MONGODB_URI).catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
});