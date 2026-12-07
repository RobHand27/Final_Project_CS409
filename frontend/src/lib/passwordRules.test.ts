import { describe, expect, it } from 'vitest';
import { passwordIsValid, passwordRules } from './passwordRules';

const failing = (pw: string, email = 'alexc2@illinois.edu') =>
  passwordRules(pw, email)
    .filter((r) => !r.ok)
    .map((r) => r.id);

describe('passwordRules (mirrors backend/src/utils/password.ts)', () => {
  it('accepts a strong password', () => {
    expect(passwordIsValid('Tangerine-Kayak-42', 'alexc2@illinois.edu')).toBe(true);
  });

  it('flags each missing requirement', () => {
    expect(failing('short')).toEqual(expect.arrayContaining(['length', 'upper', 'number', 'special']));
    expect(failing('alllowercase-123')).toEqual(['upper']);
  });

  it('rejects common words, runs and the email handle', () => {
    expect(failing('MyPassword-2026!')).toContain('common');
    expect(failing('Abcdefgh-2026!')).toContain('common');
    expect(failing('Alexc2-Tangerine!')).toContain('handle');
  });
});
