/** Shapes shared by the API client, the mock API and the UI. Dates are ISO strings; day keys are `yyyy-MM-dd`. */

export interface User {
  id: string;
  email: string;
  name: string;
}

/** Homework platforms Duely reads from. `syllabus` marks dates imported from a syllabus PDF. */
export type PlatformId = 'canvas' | 'prairielearn' | 'gradescope' | 'syllabus';
export type ConnectablePlatformId = Exclude<PlatformId, 'syllabus'>;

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
  /** For syllabus imports: the import batch, page and quoted text */
  source?: { batchId: string; page: number; quote: string };
}

export interface PlannedBlock {
  id: string;
  assignmentId: string;
  date: string; // day key
  hours: number;
}

export interface CalendarNote {
  date: string; // day key
  label?: string;
  kind: 'break' | 'note';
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

export interface Syllabus {
  id: string;
  courseId: string;
  fileName: string;
  source: string; // "course website", "Canvas"
}

export interface ScannedDate {
  id: string;
  title: string;
  kind: AssignmentKind;
  at: string;
  page: number;
  quote: string;
}
