import { describe, expect, it } from 'vitest';
import { sanitizeDescription, splitLinks } from './RichDescription';

const BASE = 'https://canvas.illinois.edu/';

describe('sanitizeDescription', () => {
  it('keeps links, code and lists', () => {
    const html = sanitizeDescription(
      '<p>See <a href="https://docs.google.com/document/d/abc">the doc</a></p><pre><code>jupyter nbconvert</code></pre><ul><li>one</li></ul>',
      BASE,
    );
    expect(html).toContain('<a href="https://docs.google.com/document/d/abc" target="_blank" rel="noopener noreferrer">the doc</a>');
    expect(html).toContain('<pre><code>jupyter nbconvert</code></pre>');
    expect(html).toContain('<li>one</li>');
  });

  it('resolves Canvas-relative links against the platform host', () => {
    const html = sanitizeDescription('<a href="/courses/1/files/2">file</a><img src="/equation_images/x">', BASE);
    expect(html).toContain('href="https://canvas.illinois.edu/courses/1/files/2"');
    expect(html).toContain('src="https://canvas.illinois.edu/equation_images/x"');
  });

  it('removes scripts, event handlers, javascript: links and inline styles', () => {
    const html = sanitizeDescription(
      '<script>alert(1)</script><img src="x" onerror="alert(1)"><a href="javascript:alert(1)">x</a><p style="position:fixed">hi</p><iframe src="https://evil.example"></iframe>',
      BASE,
    );
    expect(html).not.toMatch(/script|onerror|javascript:|style=|iframe/i);
    expect(html).toContain('<p>hi</p>');
  });
});

describe('bare URLs', () => {
  it('turns URLs in HTML text into links, but not inside code or existing links', () => {
    const html = sanitizeDescription(
      '<p>See assignment here: https://docs.google.com/document/d/1BkU1/edit?usp=sharing. Then <code>https://x.com</code> <a href="https://y.com">https://y.com</a></p>',
      BASE,
    );
    expect(html).toContain(
      '<a href="https://docs.google.com/document/d/1BkU1/edit?usp=sharing" target="_blank" rel="noopener noreferrer">https://docs.google.com/document/d/1BkU1/edit?usp=sharing</a>.',
    );
    expect(html).toContain('<code>https://x.com</code>');
    expect(html.match(/<a /g)).toHaveLength(2);
  });

  it('splits plain text around URLs and leaves trailing punctuation out', () => {
    expect(splitLinks('Read (https://a.com/x). Done')).toEqual(['Read (', { url: 'https://a.com/x', text: 'https://a.com/x' }, '). Done']);
    expect(splitLinks('no links here')).toEqual(['no links here']);
  });
});
