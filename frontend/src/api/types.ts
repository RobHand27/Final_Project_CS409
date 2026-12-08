/** Shapes shared by the API client, the mock API and the UI. Dates are ISO strings; day keys are `yyyy-MM-dd`. */

export interface User {
  id: string;
  email: string;
  name: string;
}

/** Where assignments come from. Calendar-feed platforms are read by the server; the others are browser imports. */
export type FeedPlatformId = 'canvas' | 'coursera';
export type ImportPlatformId = 'prairielearn' | 'gradescope';
export type PlatformId = FeedPlatformId | ImportPlatformId;
export type ConnectablePlatformId = PlatformId;

/** What the import script sends: assignments the student's browser read from PrairieLearn or Gradescope. */
export interface ImportPayload {
  courses: { key: string; code: string; title: string }[];
  items: {
    externalId: string;
    courseKey: string;
    title: string;
    dueAt: string;
    url?: string | null;
    description?: string;
    submitted?: boolean;
  }[];
}

export interface Course {
  id: string;
  code: string; // "CS 225"
  title: string; // "Data Structures"
  color: string; // hex, used for the course color bar
}

export interface ConnectionCourse {
  courseId: string;
  code: string;
  count: number;
}

export interface Connection {
  platform: ConnectablePlatformId;
  connectedAt: string;
  courses: ConnectionCourse[];
  total: number;
}

export type AssignmentStatus = 'todo' | 'done';
export type AssignmentKind = 'assignment' | 'exam' | 'deadline';

export interface Assignment {
  id: string;
  courseId: string;
  platform: PlatformId;
  kind: AssignmentKind;
  title: string;
  description: string;
  /** The description as the platform's HTML (Canvas). Unsanitized: render it only through RichDescription. */
  descriptionHtml?: string | null;
  dueAt: string;
  url: string | null;
  estimateHours: number;
  status: AssignmentStatus;
}

export interface PlannedBlock {
  id: string;
  assignmentId: string;
  date: string; // day key
  hours: number;
}

export interface SyncState {
  syncedAt: string | null;
}

export interface PlanSettings {
  weekdayHours: number;
  weekendHours: number;
}

export interface PlanOverflow {
  assignmentId: string;
  hours: number;
}

export interface PlanSuggestion {
  from: string; // day key, inclusive
  to: string; // day key, inclusive
  settings: PlanSettings;
  blocks: PlannedBlock[];
  overflow: PlanOverflow[];
}
