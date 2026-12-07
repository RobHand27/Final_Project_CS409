/**
 * Client-side mirror of backend/src/utils/password.ts so students see every requirement
 * while typing instead of after submitting. The server remains the source of truth.
 */

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

const BLOCKED_SUBSTRINGS = [
  'password', 'passw0rd', 'letmein', 'welcome', 'iloveyou', 'admin', 'login', 'princess',
  'dragon', 'monkey', 'sunshine', 'football', 'baseball', 'master', 'shadow', 'trustno1',
  'superman', 'batman', 'changeme', 'abc123', 'secret',
  'duely',
  'qwerty', 'qwertz', 'azerty', 'asdfgh', 'zxcvbn', 'qazwsx', '1qaz2wsx', '1q2w3e', 'poiuyt', 'lkjhgf',
];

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

export interface PasswordRule {
  id: string;
  label: string;
  ok: boolean;
}

/** Every rule with whether it currently passes, for the live checklist. */
export function passwordRules(password: string, email: string): PasswordRule[] {
  const length = Array.from(password).length;
  const lower = password.toLowerCase();
  const handle = email.split('@')[0]?.toLowerCase() ?? '';

  return [
    { id: 'length', label: `At least ${MIN_PASSWORD_LENGTH} characters`, ok: length >= MIN_PASSWORD_LENGTH && length <= MAX_PASSWORD_LENGTH },
    { id: 'lower', label: 'A lowercase letter', ok: /\p{Ll}/u.test(password) },
    { id: 'upper', label: 'An uppercase letter', ok: /\p{Lu}/u.test(password) },
    { id: 'number', label: 'A number', ok: /\p{Nd}/u.test(password) },
    { id: 'special', label: 'A symbol, e.g. ! @ # $', ok: /[^\p{L}\p{N}]/u.test(password) },
    {
      id: 'common',
      label: 'No common words, keyboard patterns or long runs (123456, aaaaa)',
      ok:
        password.length > 0 &&
        !BLOCKED_SUBSTRINGS.some((word) => lower.includes(word)) &&
        !hasSequentialRun(lower, 6) &&
        !/(.)\1{4,}/u.test(lower),
    },
    { id: 'handle', label: 'Does not contain your NetID', ok: password.length > 0 && !(handle.length >= 3 && lower.includes(handle)) },
  ];
}

export function passwordIsValid(password: string, email: string): boolean {
  return passwordRules(password, email).every((r) => r.ok);
}
