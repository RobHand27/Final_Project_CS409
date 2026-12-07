import { useMemo } from 'react';
import DOMPurify from 'dompurify';

/**
 * Renders a platform's description HTML (e.g. a Canvas assignment) the way the platform would:
 * links, code, lists, tables and images. The HTML comes from outside Duely, so it is always
 * sanitized here, right before it is rendered.
 */

const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

// Bare http(s) URLs in text, as Canvas shows them: it turns pasted URLs into links when it displays a page
const BARE_URL = /\bhttps?:\/\/[^\s<>"]+/gi;
// Punctuation that usually ends the sentence rather than the URL ("see https://x.com/a.")
const TRAILING = /[.,;:!?'"\])}]+$/;

export type TextPart = string | { url: string; text: string };

/** Splits text into plain strings and URLs. */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(BARE_URL)) {
    let raw = match[0];
    const trailing = TRAILING.exec(raw)?.[0] ?? '';
    raw = raw.slice(0, raw.length - trailing.length);
    if (!raw) continue;
    const start = match.index;
    if (start > last) parts.push(text.slice(last, start));
    parts.push({ url: raw, text: raw });
    last = start + raw.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** Wraps bare URLs in `root`'s text in links, skipping text already inside links or code. */
function linkifyTextNodes(root: DocumentFragment) {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.parentElement?.closest('a, code, pre')) textNodes.push(n as Text);
  }
  for (const node of textNodes) {
    const parts = splitLinks(node.data);
    if (parts.length === 1 && typeof parts[0] === 'string') continue;
    const replacement = doc.createDocumentFragment();
    for (const part of parts) {
      if (typeof part === 'string') {
        replacement.appendChild(doc.createTextNode(part));
      } else {
        const a = doc.createElement('a');
        a.href = part.url;
        a.textContent = part.text;
        replacement.appendChild(a);
      }
    }
    node.replaceWith(replacement);
  }
}

/** Sanitizes `html`, resolves relative links against `baseUrl` and makes links open in a new tab. */
export function sanitizeDescription(html: string, baseUrl: string): string {
  const fragment = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    // Inline styles and classes are dropped so platform formatting (fixed widths, positioning,
    // colors) can't break the panel; our own `.rich-text` styles apply instead
    FORBID_ATTR: ['style', 'class', 'id'],
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select'],
  });
  if (!fragment) return '';
  linkifyTextNodes(fragment);

  // Canvas links to its own pages with relative paths like /courses/123/files/456
  for (const el of fragment.querySelectorAll('[href], [src]')) {
    for (const attr of ['href', 'src']) {
      const value = el.getAttribute(attr);
      if (value === null) continue;
      let url: URL | null = null;
      try {
        url = new URL(value, baseUrl);
      } catch {
        url = null;
      }
      if (url && SAFE_PROTOCOLS.has(url.protocol)) el.setAttribute(attr, url.toString());
      else el.removeAttribute(attr);
    }
  }
  for (const a of fragment.querySelectorAll('a')) {
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  }

  const container = document.createElement('div');
  container.appendChild(fragment);
  return container.innerHTML;
}

/** Plain-text description with line breaks kept and bare URLs turned into links. */
export function PlainDescription({ text, className = '' }: { text: string; className?: string }) {
  return (
    <p className={`rich-text plain-description mb-0 ${className}`}>
      {splitLinks(text).map((part, i) =>
        typeof part === 'string' ? (
          part
        ) : (
          <a key={i} href={part.url} target="_blank" rel="noopener noreferrer">
            {part.text}
          </a>
        ),
      )}
    </p>
  );
}

export function RichDescription({ html, baseUrl, className = '' }: { html: string; baseUrl: string; className?: string }) {
  const clean = useMemo(() => sanitizeDescription(html, baseUrl), [html, baseUrl]);
  return <div className={`rich-text ${className}`} dangerouslySetInnerHTML={{ __html: clean }} />;
}
