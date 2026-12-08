import { Router, type RequestHandler, type Request, type Response } from 'express';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.ts';
import { requireAuth } from '../middleware/requireAuth.ts';
import { clearSession, issueSession } from '../utils/session.ts';
import { prehashPassword, validatePassword } from '../utils/password.ts';
import {
    LOCKOUT_MS,
    MAX_ANSWER_ATTEMPTS,
    SECURITY_QUESTIONS,
    SECURITY_QUESTION_COUNT,
    answersMatch,
    decoyQuestions,
    hashAnswers,
    parseSecurityAnswers,
    questionText,
} from '../utils/securityQuestions.ts';

const router = Router();

const BCRYPT_ROUNDS = 12; // bcrypt generates a random salt per hash and embeds it in the result
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ILLINOIS_DOMAIN = '@illinois.edu';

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

/** What the client sees about the signed-in user. `securityQuestions` must be selected. */
function userJson(user: { _id: { toString(): string }; email: string; name?: string | null; securityQuestions?: unknown[] | null }) {
    return {
        id: user._id.toString(),
        email: user.email,
        name: user.name ?? '',
        hasSecurityQuestions: (user.securityQuestions?.length ?? 0) === SECURITY_QUESTION_COUNT,
    };
}

function limitAuthRequests(maxRequests: number, { skipSuccessful = false } = {}): RequestHandler {
    const requestsByIp = new Map<string, number>();
    let windowEndsAt = 0;

    return (req, res, next) => {
        const now = Date.now();
        if (now >= windowEndsAt) {
            requestsByIp.clear();
            windowEndsAt = now + 60_000;
        }

        const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
        const requests = requestsByIp.get(ip) ?? 0;
        if (requests >= maxRequests || (requests === 0 && requestsByIp.size >= 10_000)) {
            res.set('Retry-After', String(Math.ceil((windowEndsAt - now) / 1000)));
            res.status(429).json({ error: 'Too many requests. Please try again later.' });
            return;
        }
        requestsByIp.set(ip, requests + 1);
        if (skipSuccessful) {
            const requestWindowEndsAt = windowEndsAt;
            res.once('finish', () => {
                if (res.statusCode >= 400 || windowEndsAt !== requestWindowEndsAt) return;
                const remaining = (requestsByIp.get(ip) ?? 1) - 1;
                if (remaining > 0) requestsByIp.set(ip, remaining);
                else requestsByIp.delete(ip);
            });
        }
        next();
    };
}

// GET /api/auth/security-questions — the questions a user can choose from
router.get('/security-questions', (req: Request, res: Response) => {
    res.status(200).json({ questions: SECURITY_QUESTIONS });
});

// POST /api/auth/signup { name, email, password, securityAnswers: [{ questionId, answer }] x3 }
// Creates the account and signs the user in.
// Email ownership isn't verified: any @illinois.edu address is trusted.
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
    if (!email.endsWith(ILLINOIS_DOMAIN)) {
        res.status(400).json({ error: 'Use your @illinois.edu address' });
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
    const parsed = parseSecurityAnswers(req.body?.securityAnswers);
    if ('error' in parsed) {
        res.status(400).json({ error: parsed.error });
        return;
    }

    const existing = await User.findOne({ email });
    if (existing?.verified) {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
    }

    const [passwordHash, securityQuestions] = await Promise.all([
        bcrypt.hash(prehashPassword(password), BCRYPT_ROUNDS),
        hashAnswers(parsed.answers),
    ]);
    let user;
    if (existing) {
        // Leftover pending signup from when email verification existed: take it over
        user = await User.findOneAndUpdate(
            { _id: existing._id, verified: { $ne: true } },
            {
                $set: { name, password: passwordHash, verified: true, securityQuestions },
                $unset: { verificationCodeHash: '', verificationCodeExpiresAt: '', verificationAttempts: '', verificationSentAt: '' },
            },
            { returnDocument: 'after', strict: false },
        );
    } else {
        try {
            user = await User.create({ name, email, password: passwordHash, verified: true, securityQuestions });
        } catch (err) {
            // Lost a race with a concurrent signup for the same email (unique index)
            if ((err as { code?: number }).code !== 11000) throw err;
        }
    }
    if (!user) {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
    }

    issueSession(res, user._id.toString(), user.sessionVersion ?? 0);
    res.status(201).json({ user: userJson(user) });
});

// POST /api/auth/forgot-password { email } — the account's security questions, to answer in reset-password.
// Unknown accounts get a stable decoy set instead, so the response never reveals whether an account exists.
router.post('/forgot-password', limitAuthRequests(5), async (req: Request, res: Response) => {
    const email = normalizeEmail(req.body?.email);
    if (email === undefined) {
        res.status(400).json({ error: 'A valid email is required' });
        return;
    }

    const user = await User.findOne({ email }).select('+securityQuestions').lean();
    const own = (user?.securityQuestions ?? []).map((q) => questionText(q.questionId));
    const questions = own.length === SECURITY_QUESTION_COUNT && own.every(Boolean) ? own : decoyQuestions(email);
    res.status(200).json({ questions });
});

// POST /api/auth/reset-password { email, answers: [{ questionId, answer }] x3, password }
router.post('/reset-password', limitAuthRequests(20), async (req: Request, res: Response) => {
    const email = normalizeEmail(req.body?.email);
    const password = readString(req.body?.password);
    if (email === undefined) {
        res.status(400).json({ error: 'A valid email is required' });
        return;
    }
    const parsed = parseSecurityAnswers(req.body?.answers);
    if ('error' in parsed) {
        res.status(400).json({ error: parsed.error });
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

    const user = await User.findOne({ email }).select('securityLockedUntil +securityQuestions').lean();
    const now = new Date();
    if (user?.securityLockedUntil && user.securityLockedUntil > now) {
        res.status(429).json({ error: 'Too many incorrect answers. Try again in 15 minutes.' });
        return;
    }
    const notLocked = { $or: [{ securityLockedUntil: { $exists: false } }, { securityLockedUntil: { $lte: now } }] };

    if (!(await answersMatch(parsed.answers, user?.securityQuestions)) || !user) {
        if (user) {
            const counted = await User.findOneAndUpdate(
                { _id: user._id, ...notLocked },
                { $inc: { securityAnswerAttempts: 1 } },
                { returnDocument: 'after' },
            ).lean();
            if ((counted?.securityAnswerAttempts ?? 0) >= MAX_ANSWER_ATTEMPTS) {
                await User.updateOne(
                    { _id: user._id, securityAnswerAttempts: { $gte: MAX_ANSWER_ATTEMPTS } },
                    { $set: { securityLockedUntil: new Date(Date.now() + LOCKOUT_MS) }, $unset: { securityAnswerAttempts: '' } },
                );
            }
        }
        res.status(400).json({ error: 'Those answers don’t match our records' });
        return;
    }

    const passwordHash = await bcrypt.hash(prehashPassword(password), BCRYPT_ROUNDS);
    // Recheck the lock, which a concurrent wrong guess may have just set
    const result = await User.updateOne(
        { _id: user._id, ...notLocked },
        {
            $set: { password: passwordHash },
            $inc: { sessionVersion: 1 }, // signs out every existing session
            $unset: { securityAnswerAttempts: '', securityLockedUntil: '' },
        },
    );
    if (result.modifiedCount !== 1) {
        res.status(429).json({ error: 'Too many incorrect answers. Try again in 15 minutes.' });
        return;
    }
    res.status(200).json({ message: 'Password reset. Log in with your new password.' });
});

// PUT /api/auth/security-questions { password, securityAnswers } — set or change the signed-in user's questions.
// Asks for the current password so a stolen session alone can't change how the password gets reset.
router.put('/security-questions', limitAuthRequests(10), requireAuth, async (req: Request, res: Response) => {
    const password = readString(req.body?.password);
    const user = await User.findById(req.userId).select('+password');
    if (!user) {
        clearSession(res);
        res.status(401).json({ error: 'Not signed in' });
        return;
    }
    if (password === undefined || !(await bcrypt.compare(prehashPassword(password), user.password))) {
        // 400, not 401: the client treats any 401 as an expired session and signs the user out
        res.status(400).json({ error: 'Incorrect password', code: 'wrong_password' });
        return;
    }
    const parsed = parseSecurityAnswers(req.body?.securityAnswers);
    if ('error' in parsed) {
        res.status(400).json({ error: parsed.error });
        return;
    }

    user.set({ securityQuestions: await hashAnswers(parsed.answers), securityAnswerAttempts: undefined, securityLockedUntil: undefined });
    await user.save();
    res.status(200).json({ user: userJson(user) });
});

// POST /api/auth/login { email, password }
router.post('/login', limitAuthRequests(30, { skipSuccessful: true }), async (req: Request, res: Response) => {
    const email = normalizeEmail(req.body?.email);
    const password = readString(req.body?.password);
    const invalid = () => res.status(401).json({ error: 'Incorrect email or password' });

    if (email === undefined || password === undefined || password.length === 0) {
        invalid();
        return;
    }

    const user = await User.findOne({ email }).select('+password +securityQuestions');
    if (!user || !(await bcrypt.compare(prehashPassword(password), user.password))) {
        invalid();
        return;
    }

    issueSession(res, user._id.toString(), user.sessionVersion ?? 0);
    res.status(200).json({ user: userJson(user) });
});

// POST /api/auth/logout
router.post('/logout', (req: Request, res: Response) => {
    clearSession(res);
    res.status(204).end();
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req: Request, res: Response) => {
    const user = await User.findById(req.userId).select('+securityQuestions');
    if (!user) {
        clearSession(res);
        res.status(401).json({ error: 'Not signed in' });
        return;
    }
    res.status(200).json({ user: userJson(user) });
});

export default router;
