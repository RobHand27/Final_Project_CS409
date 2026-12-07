import { Router, type Request, type Response } from 'express';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.ts';
import { sendVerificationEmail } from '../services/email.ts';
import { requireAuth } from '../middleware/requireAuth.ts';
import { clearSession, issueSession } from '../utils/session.ts';
import { prehashPassword, validatePassword } from '../utils/password.ts';
import {
    CODE_TTL_MS,
    MAX_ATTEMPTS,
    RESEND_COOLDOWN_MS,
    codeMatches,
    generateCode,
    hashCode,
} from '../utils/verificationCode.ts';

const router = Router();

const BCRYPT_ROUNDS = 12; // bcrypt generates a random salt per hash and embeds it in the result
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readString(value: unknown): string | undefined {
    return typeof value === 'string' ? value : undefined;
}

function normalizeEmail(value: unknown): string | undefined {
    const email = readString(value)?.trim().toLowerCase();
    return email !== undefined && email.length <= 254 && EMAIL_RE.test(email) ? email : undefined;
}

function normalizeName(value: unknown): string | undefined {
    const name = readString(value)?.trim().replace(/\s+/g, ' ');
    return name !== undefined && name.length > 0 && name.length <= 80 ? name : undefined;
}

function inCooldown(sentAt: Date | undefined | null): boolean {
    return sentAt != null && Date.now() - sentAt.getTime() < RESEND_COOLDOWN_MS;
}

/** Generates a fresh code, returns the fields to persist plus the plaintext code to email. */
function newCodeFields(): { code: string; fields: Record<string, unknown> } {
    const code = generateCode();
    return {
        code,
        fields: {
            verificationCodeHash: hashCode(code),
            verificationCodeExpiresAt: new Date(Date.now() + CODE_TTL_MS),
            verificationAttempts: 0,
            verificationSentAt: new Date(),
        },
    };
}

/**
 * Emails the code. If sending fails, clears the just-issued code and cooldown so the user can
 * retry immediately, responds 502, and returns false.
 */
async function trySendCode(email: string, code: string, res: Response): Promise<boolean> {
    try {
        await sendVerificationEmail(email, code);
        return true;
    } catch (err) {
        console.error(`Failed to send verification email to ${email}:`, err);
        await User.updateOne(
            { email },
            { $unset: { verificationCodeHash: '', verificationCodeExpiresAt: '', verificationSentAt: '' } },
        );
        res.status(502).json({ error: "Couldn't send the verification email. Please try again." });
        return false;
    }
}

// POST /api/auth/signup { name, email, password }
router.post('/signup', async (req: Request, res: Response) => {
    const name = normalizeName(req.body?.name);
    const email = normalizeEmail(req.body?.email);
    const password = readString(req.body?.password);

    if (name === undefined) {
        res.status(400).json({ error: 'A name is required (at most 80 characters)' });
        return;
    }
    if (email === undefined) {
        res.status(400).json({ error: 'A valid email is required' });
        return;
    }
    if (password === undefined) {
        res.status(400).json({ error: 'A password is required' });
        return;
    }
    const problems = validatePassword(password, email);
    if (problems.length > 0) {
        res.status(400).json({ error: 'Password does not meet the requirements', requirements: problems });
        return;
    }

    const existing = await User.findOne({ email });
    if (existing?.verified) {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
    }
    if (existing && inCooldown(existing.verificationSentAt)) {
        res.status(429).json({ error: 'Please wait before requesting another code' });
        return;
    }

    const passwordHash = await bcrypt.hash(prehashPassword(password), BCRYPT_ROUNDS);
    const { code, fields } = newCodeFields();

    if (existing) {
        // Unverified signup being retried: take the latest password and send a new code
        await User.updateOne({ _id: existing._id }, { $set: { name, password: passwordHash, ...fields } });
    } else {
        try {
            await User.create({ name, email, password: passwordHash, verified: false, ...fields });
        } catch (err) {
            // Lost a race with a concurrent signup for the same email (unique index)
            if ((err as { code?: number }).code === 11000) {
                res.status(409).json({ error: 'An account with this email already exists' });
                return;
            }
            throw err;
        }
    }

    if (!(await trySendCode(email, code, res))) return;
    res.status(201).json({ message: 'Account created. Check your email for a verification code.' });
});

// POST /api/auth/verify { email, code } — on success the user is also signed in
router.post('/verify', async (req: Request, res: Response) => {
    const email = normalizeEmail(req.body?.email);
    const code = readString(req.body?.code)?.trim();

    if (email === undefined || code === undefined || !/^\d{6}$/.test(code)) {
        res.status(400).json({ error: 'Email and a 6-digit code are required' });
        return;
    }

    const invalid = () => res.status(400).json({ error: 'Invalid or expired verification code' });

    const user = await User.findOne({ email }).select('+verificationCodeHash');
    if (!user) {
        invalid();
        return;
    }
    if (user.verified) {
        // Don't sign in here: a verified account must log in with its password
        res.status(200).json({ message: 'Email already verified' });
        return;
    }
    if (!user.verificationCodeHash || !user.verificationCodeExpiresAt) {
        invalid();
        return;
    }
    if (user.verificationCodeExpiresAt.getTime() < Date.now()) {
        invalid();
        return;
    }
    if ((user.verificationAttempts ?? 0) >= MAX_ATTEMPTS) {
        res.status(429).json({ error: 'Too many attempts. Request a new code.' });
        return;
    }

    if (!codeMatches(code, user.verificationCodeHash)) {
        await User.updateOne({ _id: user._id }, { $inc: { verificationAttempts: 1 } });
        invalid();
        return;
    }

    await User.updateOne(
        { _id: user._id },
        {
            $set: { verified: true },
            $unset: {
                verificationCodeHash: '',
                verificationCodeExpiresAt: '',
                verificationAttempts: '',
                verificationSentAt: '',
            },
        },
    );
    issueSession(res, user._id.toString());
    res.status(200).json({ message: 'Email verified', user: { id: user._id.toString(), email: user.email, name: user.name ?? '' } });
});

// POST /api/auth/resend-code { email }
router.post('/resend-code', async (req: Request, res: Response) => {
    const email = normalizeEmail(req.body?.email);
    if (email === undefined) {
        res.status(400).json({ error: 'A valid email is required' });
        return;
    }

    const generic = { message: 'If this email has a pending verification, a new code was sent.' };

    const user = await User.findOne({ email });
    if (!user || user.verified) {
        res.status(200).json(generic);
        return;
    }
    if (inCooldown(user.verificationSentAt)) {
        res.status(429).json({ error: 'Please wait before requesting another code' });
        return;
    }

    const { code, fields } = newCodeFields();
    await User.updateOne({ _id: user._id }, { $set: fields });
    if (!(await trySendCode(email, code, res))) return;
    res.status(200).json(generic);
});

// POST /api/auth/login { email, password }
router.post('/login', async (req: Request, res: Response) => {
    const email = normalizeEmail(req.body?.email);
    const password = readString(req.body?.password);
    const invalid = () => res.status(401).json({ error: 'Incorrect email or password' });

    if (email === undefined || password === undefined || password.length === 0) {
        invalid();
        return;
    }

    const user = await User.findOne({ email }).select('+password');
    if (!user || !(await bcrypt.compare(prehashPassword(password), user.password))) {
        invalid();
        return;
    }
    if (!user.verified) {
        res.status(403).json({ error: 'Verify your email before logging in', code: 'unverified' });
        return;
    }

    issueSession(res, user._id.toString());
    res.status(200).json({ user: { id: user._id.toString(), email: user.email, name: user.name ?? '' } });
});

// POST /api/auth/logout
router.post('/logout', (req: Request, res: Response) => {
    clearSession(res);
    res.status(204).end();
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req: Request, res: Response) => {
    const user = await User.findById(req.userId);
    if (!user || !user.verified) {
        clearSession(res);
        res.status(401).json({ error: 'Not signed in' });
        return;
    }
    res.status(200).json({ user: { id: user._id.toString(), email: user.email, name: user.name ?? '' } });
});

export default router;
