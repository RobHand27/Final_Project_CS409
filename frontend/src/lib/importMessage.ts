import type { ImportPayload, ImportPlatformId } from '../api/types';
import { PLATFORMS } from './platforms';

/** True if `origin` is an https page on one of the platform's own hosts (or a subdomain of one). */
export function isPlatformOrigin(platform: ImportPlatformId, origin: string): boolean {
  try {
    const url = new URL(origin);
    if (url.protocol !== 'https:') return false;
    return (PLATFORMS[platform].importHosts ?? []).some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

/**
 * Reads the message the import script posts to Duely ({ type: 'duely:import', platform, courses, items }).
 * Returns null unless it came from the platform's own website, so other pages can't push assignments in.
 * The backend validates the contents again.
 */
export function readImportMessage(platform: ImportPlatformId, origin: string, data: unknown): ImportPayload | null {
  if (!isPlatformOrigin(platform, origin)) return null;
  return readImportPayload(platform, data);
}

/** Same as `readImportMessage` for text the student pasted (the script copies it when it can't post a message). */
export function readPastedImport(platform: ImportPlatformId, text: string): ImportPayload | null {
  try {
    return readImportPayload(platform, JSON.parse(text));
  } catch {
    return null;
  }
}

function readImportPayload(platform: ImportPlatformId, data: unknown): ImportPayload | null {
  if (typeof data !== 'object' || data === null) return null;
  const msg = data as { type?: unknown; platform?: unknown; courses?: unknown; items?: unknown };
  if (msg.type !== 'duely:import' || msg.platform !== platform) return null;
  if (!Array.isArray(msg.courses) || !Array.isArray(msg.items)) return null;
  return { courses: msg.courses as ImportPayload['courses'], items: msg.items as ImportPayload['items'] };
}

/**
 * Builds the bookmarklet (`javascript:…`) from the import script's source, dropping the userscript header.
 * Students paste it into a new bookmark's address field; it does the same thing as the userscript.
 */
export function bookmarkletFromScript(source: string): string {
  const body = source.replace(/^\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==\s*/, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const code = body
    .split('\n')
    .map((line) => line.replace(/^\s*\/\/.*$/, '').trim())
    .filter(Boolean)
    .join('\n');
  return `javascript:${encodeURIComponent(code)}`;
}
