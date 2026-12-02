import crypto from 'node:crypto';

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

// Substrings that make a password trivially guessable (compared against the lowercased password).
const BLOCKED_SUBSTRINGS = [
    // common passwords
    'password', 'passw0rd', 'letmein', 'welcome', 'iloveyou', 'admin', 'login', 'princess',
    'dragon', 'monkey', 'sunshine', 'football', 'baseball', 'master', 'shadow', 'trustno1',
    'superman', 'batman', 'changeme', 'abc123', 'secret',
    // app name
    'duely',
    // keyboard walks
    'qwerty', 'qwertz', 'azerty', 'asdfgh', 'zxcvbn', 'qazwsx', '1qaz2wsx', '1q2w3e', 'poiuyt', 'lkjhgf',
];

/** True if `s` contains `len` consecutive characters going up or down by one (123456, abcdef, 654321). */
function hasSequentialRun(s: string, len: number): boolean {
    let up = 1;
    let down = 1;
    for (let i = 1; i < s.length; i++) {
        const diff = s.charCodeAt(i) - s.charCodeAt(i - 1);
        up = diff === 1 ? up + 1 : 1;
        down = diff === -1 ? down + 1 : 1;
        if (up >= len || down >= len) return true;
    }
    return false;
}

/**
 * Returns a list of human-readable problems with the password (empty list = acceptable).
 * `email` is used to reject passwords that contain the user's own name/handle.
 */
export function validatePassword(password: string, email: string): string[] {
    const problems: string[] = [];
    const length = Array.from(password).length; // count characters, not UTF-16 units or bytes

    if (length < MIN_PASSWORD_LENGTH) problems.push(`Must be at least ${MIN_PASSWORD_LENGTH} characters long`);
    if (length > MAX_PASSWORD_LENGTH) problems.push(`Must be at most ${MAX_PASSWORD_LENGTH} characters long`);

    // Character mix
    if (!/\p{Ll}/u.test(password)) problems.push('Must include a lowercase letter');
    if (!/\p{Lu}/u.test(password)) problems.push('Must include an uppercase letter');
    if (!/\p{Nd}/u.test(password)) problems.push('Must include a number');
    if (!/[^\p{L}\p{N}]/u.test(password)) problems.push('Must include a special character (e.g. ! @ # $)');

    // Blocked words and patterns
    const lower = password.toLowerCase();
    if (BLOCKED_SUBSTRINGS.some((word) => lower.includes(word))) {
        problems.push('Must not contain a common password or keyboard pattern');
    } else if (hasSequentialRun(lower, 6) || /(.)\1{4,}/u.test(lower)) {
        problems.push('Must not contain long sequences or repeated characters (e.g. 123456, aaaaa)');
    }

    // Must not contain the user's email handle (e.g. "jtrej7" in jtrej7@illinois.edu)
    const handle = email.split('@')[0]?.toLowerCase() ?? '';
    if (handle.length >= 3 && lower.includes(handle)) {
        problems.push('Must not contain your email name');
    }

    return problems;
}

/**
 * bcrypt only uses the first 72 bytes of its input according to https://security.stackexchange.com/questions/39849/does-bcrypt-have-a-maximum-password-length, so the password is first reduced to a
 * fixed 44-character base64 SHA-256 digest. This lets the full password count (up to
 * MAX_PASSWORD_LENGTH characters) and avoids NUL bytes.
 */
export function prehashPassword(password: string): string {
    return crypto.createHash('sha256').update(password, 'utf8').digest('base64');
}
