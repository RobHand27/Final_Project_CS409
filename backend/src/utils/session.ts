import jwt from 'jsonwebtoken';
import type { Response } from 'express';

export const SESSION_COOKIE = 'duely_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function secret(): string {
    const value = process.env.JWT_SECRET;
    if (!value) throw new Error(".env variable `JWT_SECRET` not set");
    return value;
}

/** Signs a session token for the user and stores it in an httpOnly cookie. */
export function issueSession(res: Response, userId: string): void {
    const token = jwt.sign({ sub: userId }, secret(), { expiresIn: Math.floor(SESSION_TTL_MS / 1000) });
    res.cookie(SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: SESSION_TTL_MS,
        path: '/',
    });
}

export function clearSession(res: Response): void {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** Returns the user id stored in a session token, or undefined if the token is missing/invalid/expired. */
export function readSession(token: unknown): string | undefined {
    if (typeof token !== 'string' || token.length === 0) return undefined;
    try {
        const payload = jwt.verify(token, secret());
        return typeof payload === 'object' && typeof payload.sub === 'string' ? payload.sub : undefined;
    } catch {
        return undefined;
    }
}
