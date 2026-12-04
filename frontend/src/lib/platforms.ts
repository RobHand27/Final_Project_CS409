import type { ConnectablePlatformId, ImportPlatformId, PlatformId } from '../api/types';

export interface PlatformInfo {
  id: PlatformId;
  name: string;
  abbr: string;
  /** Main site, used for links and for resolving relative links in descriptions. */
  host: string;
  /** Hostnames (subdomains included) whose pages may send an import for this platform. Keep in sync with the backend and the import script's @match lines. */
  importHosts?: string[];
  /** Where Duely sends the student to sign in and import. */
  importUrl?: string;
}

export const PLATFORMS: Record<PlatformId, PlatformInfo> = {
  canvas: { id: 'canvas', name: 'Canvas', abbr: 'CV', host: 'canvas.illinois.edu' },
  prairielearn: {
    id: 'prairielearn',
    name: 'PrairieLearn',
    abbr: 'PL',
    host: 'prairielearn.com',
    importHosts: ['prairielearn.com', 'prairielearn.engr.illinois.edu', 'prairielearn.illinois.edu'],
    importUrl: 'https://www.prairielearn.com/pl',
  },
  gradescope: {
    id: 'gradescope',
    name: 'Gradescope',
    abbr: 'GS',
    host: 'www.gradescope.com',
    importHosts: ['gradescope.com'],
    importUrl: 'https://www.gradescope.com/',
  },
};

export const CONNECTABLE_PLATFORMS: ConnectablePlatformId[] = ['canvas', 'prairielearn', 'gradescope'];

/** Platforms with no API or feed: the student's browser reads them (see public/duely-import.user.js). */
export function isImportPlatform(platform: PlatformId): platform is ImportPlatformId {
  return platform !== 'canvas';
}

/** Canvas is connected by pasting the private calendar feed link from the Canvas Calendar page. */
export const CANVAS_FEED_PLACEHOLDER = 'https://canvas.illinois.edu/feeds/calendars/user_….ics';

/** Same check the backend makes; `webcal://` links (from "add to calendar" buttons) are accepted too. */
export function isCanvasFeedUrl(value: string): boolean {
  return /^(https|webcals?):\/\/canvas\.illinois\.edu\/feeds\/calendars\/[\w.-]+\.ics(\?.*)?$/i.test(value.trim());
}
