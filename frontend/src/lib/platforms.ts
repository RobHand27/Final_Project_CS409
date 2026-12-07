import type { ConnectablePlatformId, PlatformId } from '../api/types';

export interface PlatformInfo {
  id: PlatformId;
  name: string;
  abbr: string;
  host: string;
}

export const PLATFORMS: Record<PlatformId, PlatformInfo> = {
  canvas: { id: 'canvas', name: 'Canvas', abbr: 'CV', host: 'canvas.illinois.edu' },
  prairielearn: { id: 'prairielearn', name: 'PrairieLearn', abbr: 'PL', host: 'us.prairielearn.com' },
  gradescope: { id: 'gradescope', name: 'Gradescope', abbr: 'GS', host: 'gradescope.com' },
  syllabus: { id: 'syllabus', name: 'Syllabus dates', abbr: 'SYL', host: '' },
};

export const CONNECTABLE_PLATFORMS: ConnectablePlatformId[] = ['canvas', 'prairielearn', 'gradescope'];

/** Canvas is connected by pasting the private calendar feed link from the Canvas Calendar page. */
export const CANVAS_FEED_PLACEHOLDER = 'https://canvas.illinois.edu/feeds/calendars/user_….ics';

/** Same check the backend makes; `webcal://` links (from "add to calendar" buttons) are accepted too. */
export function isCanvasFeedUrl(value: string): boolean {
  return /^(https|webcals?):\/\/canvas\.illinois\.edu\/feeds\/calendars\/[\w.-]+\.ics(\?.*)?$/i.test(value.trim());
}

/** Shown as disabled cards so students know what is coming. */
export const PLANNED_PLATFORMS = [
  { abbr: 'SP', name: 'smartPhysics' },
  { abbr: 'CO', name: 'Coursera' },
  { abbr: 'WEB', name: 'Course websites (CS 124, CS 409…)' },
];
