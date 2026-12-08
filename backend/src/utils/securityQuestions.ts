import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

/** Questions a user can choose from at signup. Ids are stored with each account, so don't rename them. */
export const SECURITY_QUESTIONS = [
    { id: 'first-pet', text: 'What was the name of your first pet?' },
    { id: 'birth-city', text: 'In what city were you born?' },
    { id: 'first-school', text: 'What was the name of your elementary school?' },
    { id: 'childhood-friend', text: 'What is the first name of your childhood best friend?' },
    { id: 'favorite-teacher', text: 'What was the last name of your favorite teacher?' },
    { id: 'first-concert', text: 'What was the first concert you attended?' },
    { id: 'childhood-street', text: 'What street did you live on as a child?' },
    { id: 'first-job', text: 'What was your first job?' },
    { id: 'favorite-book', text: 'What is your favorite book?' },
    { id: 'parents-met-city', text: 'In what city did your parents meet?' },
] as const;

export type SecurityQuestion = (typeof SECURITY_QUESTIONS)[number];

export const SECURITY_QUESTION_COUNT = 3;
export const MAX_ANSWER_ATTEMPTS = 5; // wrong reset attempts before the account is locked
export const LOCKOUT_MS = 15 * 60 * 1000;
const MAX_ANSWER_LENGTH = 100;
// Answers are short and guessable, so they get a slow hash like passwords do
const ANSWER_BCRYPT_ROUNDS = 10;

const questionsById = new Map<string, SecurityQuestion>(SECURITY_QUESTIONS.map((q) => [q.id, q]));

export function questionText(id: string): SecurityQuestion | undefined {
    return questionsById.get(id);
}

/** Case, surrounding spaces and repeated spaces don't matter: "  New  York " matches "new york". */
export function normalizeAnswer(answer: string): string {
    return answer.trim().toLowerCase().replace(/\s+/g, ' ');
}

export interface SecurityAnswer {
    questionId: string;
    answer: string;
}

/**
 * Validates `[{ questionId, answer }, ...]`: exactly 3 distinct known questions with non-empty answers.
 * Returns the answers normalized, or an error message for the client.
 */
export function parseSecurityAnswers(value: unknown): { answers: SecurityAnswer[] } | { error: string } {
    const invalid = { error: `Answer ${SECURITY_QUESTION_COUNT} different security questions` };
    if (!Array.isArray(value) || value.length !== SECURITY_QUESTION_COUNT) return invalid;

    const answers: SecurityAnswer[] = [];
    for (const item of value as unknown[]) {
        const { questionId, answer } = (item ?? {}) as { questionId?: unknown; answer?: unknown };
        if (typeof questionId !== 'string' || !questionsById.has(questionId) || typeof answer !== 'string') return invalid;
        const normalized = normalizeAnswer(answer);
        if (normalized.length === 0) return { error: 'Every security question needs an answer' };
        if (normalized.length > MAX_ANSWER_LENGTH) return { error: `Security answers can be at most ${MAX_ANSWER_LENGTH} characters` };
        answers.push({ questionId, answer: normalized });
    }
    if (new Set(answers.map((a) => a.questionId)).size !== answers.length) return invalid;
    return { answers };
}

export function hashAnswers(answers: SecurityAnswer[]): Promise<{ questionId: string; answerHash: string }[]> {
    return Promise.all(answers.map(async ({ questionId, answer }) => ({
        questionId,
        answerHash: await bcrypt.hash(answer, ANSWER_BCRYPT_ROUNDS),
    })));
}

// Compared against when an account doesn't exist, so the response takes as long as a real check
const DUMMY_ANSWER_HASH = bcrypt.hashSync('not-a-real-answer', ANSWER_BCRYPT_ROUNDS);

/**
 * True only if every stored question is answered correctly. Always runs one bcrypt comparison per
 * submitted answer, whether or not the account exists, so timing doesn't reveal which accounts exist.
 */
export async function answersMatch(
    submitted: SecurityAnswer[],
    stored: { questionId?: string | null; answerHash?: string | null }[] | undefined | null,
): Promise<boolean> {
    const hashes = new Map((stored ?? []).map((q) => [q.questionId, q.answerHash]));
    const results = await Promise.all(submitted.map(({ questionId, answer }) =>
        bcrypt.compare(answer, hashes.get(questionId) ?? DUMMY_ANSWER_HASH)));
    return stored?.length === SECURITY_QUESTION_COUNT
        && submitted.every(({ questionId }) => hashes.has(questionId))
        && results.every(Boolean);
}

/**
 * Three questions chosen from the email with a keyed hash. Unknown accounts always see the same
 * believable set, so the forgot-password step doesn't reveal whether an account exists.
 */
export function decoyQuestions(email: string): SecurityQuestion[] {
    const key = process.env.JWT_SECRET;
    if (!key) throw new Error('JWT_SECRET is required');
    const digest = crypto.createHmac('sha256', key).update(`security-questions\0${email}`).digest();
    const pool: SecurityQuestion[] = [...SECURITY_QUESTIONS];
    const picked: SecurityQuestion[] = [];
    for (let i = 0; i < SECURITY_QUESTION_COUNT; i++) {
        picked.push(pool.splice(digest[i] % pool.length, 1)[0]);
    }
    return picked;
}
