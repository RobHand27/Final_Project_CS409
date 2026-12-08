import crypto from 'node:crypto';

export const CODE_TTL_MS = 10 * 60 * 1000; // code valid for 10 minutes
export const MAX_ATTEMPTS = 5; // wrong guesses allowed per code
export const RESEND_COOLDOWN_MS = 60 * 1000; // min time between emails

/** Random 6-digit code, zero-padded */
export function generateCode(): string {
    return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

/** Codes are short-time limited and have a retry limit, so we're using a fast hash. */
export function hashCode(code: string): string {
    return crypto.createHash('sha256').update(code).digest('hex');
}

export function hashPasswordResetCode(email: string, code: string): string {
    const key = process.env.JWT_SECRET;
    if (!key) throw new Error('JWT_SECRET is required');
    return crypto.createHmac('sha256', key).update(`password-reset\0${email}\0${code}`).digest('hex');
}

/** Constant-time comparison of a submitted code against the stored hash. */
export function codeMatches(submitted: string, storedHash: string): boolean {
    return codeHashesMatch(hashCode(submitted), storedHash);
}

export function codeHashesMatch(submittedHash: string, storedHash: string): boolean {
    const a = Buffer.from(submittedHash, 'hex');
    const b = Buffer.from(storedHash, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}
