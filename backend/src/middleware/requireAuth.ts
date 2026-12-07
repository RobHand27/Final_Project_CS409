import type { NextFunction, Request, Response } from 'express';
import { SESSION_COOKIE, readSession } from '../utils/session.ts';

declare global {
    // eslint-disable-next-line @typescript-eslint/no-namespace
    namespace Express {
        interface Request {
            userId?: string;
        }
    }
}

/** Rejects the request with 401 unless it carries a valid session cookie; sets `req.userId`. */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
    const userId = readSession(req.cookies?.[SESSION_COOKIE]);
    if (userId === undefined) {
        res.status(401).json({ error: 'Not signed in' });
        return;
    }
    req.userId = userId;
    next();
}
