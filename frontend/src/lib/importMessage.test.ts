import { describe, expect, it } from 'vitest';
import { bookmarkletFromScript, isPlatformOrigin, readImportMessage, readPastedImport } from './importMessage';

const message = { type: 'duely:import', version: 1, platform: 'gradescope', courses: [{ key: '1', code: 'CS 225', title: 'DS' }], items: [] };

describe('isPlatformOrigin', () => {
  it('accepts the platform’s own https hosts and subdomains', () => {
    expect(isPlatformOrigin('gradescope', 'https://www.gradescope.com')).toBe(true);
    expect(isPlatformOrigin('prairielearn', 'https://us.prairielearn.com')).toBe(true);
    expect(isPlatformOrigin('prairielearn', 'https://prairielearn.engr.illinois.edu')).toBe(true);
  });

  it('rejects other sites, look-alike hosts and http', () => {
    expect(isPlatformOrigin('gradescope', 'https://evilgradescope.com')).toBe(false);
    expect(isPlatformOrigin('gradescope', 'https://gradescope.com.evil.example')).toBe(false);
    expect(isPlatformOrigin('gradescope', 'http://www.gradescope.com')).toBe(false);
    expect(isPlatformOrigin('gradescope', 'https://www.prairielearn.com')).toBe(false);
    expect(isPlatformOrigin('gradescope', 'null')).toBe(false);
  });
});

describe('readImportMessage', () => {
  it('returns the payload for a message from the platform', () => {
    expect(readImportMessage('gradescope', 'https://www.gradescope.com', message)?.courses).toHaveLength(1);
  });

  it('ignores messages from other origins, for another platform, or of another type', () => {
    expect(readImportMessage('gradescope', 'https://evil.example', message)).toBeNull();
    expect(readImportMessage('prairielearn', 'https://prairielearn.com', message)).toBeNull();
    expect(readImportMessage('gradescope', 'https://www.gradescope.com', { ...message, type: 'other' })).toBeNull();
    expect(readImportMessage('gradescope', 'https://www.gradescope.com', 'hello')).toBeNull();
    expect(readImportMessage('gradescope', 'https://www.gradescope.com', { ...message, items: undefined })).toBeNull();
  });
});

describe('readPastedImport', () => {
  it('reads what the script copies', () => {
    expect(readPastedImport('gradescope', JSON.stringify(message))?.items).toEqual([]);
  });

  it('rejects text that is not an import for that platform', () => {
    expect(readPastedImport('gradescope', 'not json')).toBeNull();
    expect(readPastedImport('prairielearn', JSON.stringify(message))).toBeNull();
  });
});

describe('bookmarkletFromScript', () => {
  it('drops the userscript header and comments', () => {
    const src = '// ==UserScript==\n// @name X\n// ==/UserScript==\n/* note */\n(function () {\n  // inline\n  var a = 1;\n})();\n';
    const url = bookmarkletFromScript(src);
    expect(url.startsWith('javascript:')).toBe(true);
    const code = decodeURIComponent(url.slice('javascript:'.length));
    expect(code).toBe('(function () {\nvar a = 1;\n})();');
  });
});
