import type { ConnectablePlatformId, PlatformId } from '../api/types';

export interface PlatformInfo {
  id: PlatformId;
  name: string;
  abbr: string;
  host: string;
}

export const PLATFORMS: Record<PlatformId, PlatformInfo> = {
  canvas: { id: 'canvas', name: 'Canvas', abbr: 'CV', host: 'canvas.illinois.edu' },
  coursera: { id: 'coursera', name: 'Coursera', abbr: 'CO', host: 'www.coursera.org' },
};

export const CONNECTABLE_PLATFORMS: ConnectablePlatformId[] = ['canvas', 'coursera'];

/** Canvas is connected by pasting the private calendar feed link from the Canvas Calendar page. */
export const CANVAS_FEED_PLACEHOLDER = 'https://canvas.illinois.edu/feeds/calendars/user_….ics';

/** Same check the backend makes; `webcal://` links (from "add to calendar" buttons) are accepted too. */
export function isCanvasFeedUrl(value: string): boolean {
  return /^(https|webcals?):\/\/canvas\.illinois\.edu\/feeds\/calendars\/[\w.-]+\.ics(\?.*)?$/i.test(value.trim());
}

/** Validates Coursera learner-calendar links and ICS URLs, including its legacy HTTP endpoint. */
export function isCourseraFeedUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase();
    const learnerCalendarPath = host === 'www.coursera.org' &&
      /^\/api\/rest\/v1\/learnercalendars\/.+$/i.test(url.pathname);
    const legacyHttpFeed = url.protocol === 'http:' && learnerCalendarPath;
    return (
      (url.protocol === 'https:' || legacyHttpFeed) &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash &&
      (host === 'coursera.org' || host.endsWith('.coursera.org')) &&
      (/\.ics$/i.test(url.pathname) || /calendar/i.test(url.pathname))
    );
  } catch {
    return false;
  }
}
