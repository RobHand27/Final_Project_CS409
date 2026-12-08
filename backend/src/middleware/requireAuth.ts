import type { NextFunction, Request, Response } from 'express';
import { User } from '../models/User.ts';
import { SESSION_COOKIE, clearSession, readSession } from '../utils/session.ts';

declare global {
    // eslint-disable-next-line @typescript-eslint/no-namespace
    namespace Express {
        interface Request {
            userId?: string;
        }
    }
}

/** Rejects the request with 401 unless it carries a valid session cookie; sets `req.userId`. */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
    const session = readSession(req.cookies?.[SESSION_COOKIE]);
    if (session === undefined) {
        res.status(401).json({ error: 'Not signed in' });
        return;
    }
    const user = await User.findOne({ _id: session.userId, verified: true }).select('sessionVersion').lean();
    if (!user || (user.sessionVersion ?? 0) !== session.sessionVersion) {
        clearSession(res);
        res.status(401).json({ error: 'Not signed in' });
        return;
    }
    req.userId = session.userId;
    next();
}
