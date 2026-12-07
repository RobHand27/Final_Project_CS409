import { api } from './client';
import type {
  Assignment,
  AssignmentStatus,
  CalendarNote,
  Connection,
  ConnectablePlatformId,
  Course,
  PlanSettings,
  PlanSuggestion,
  PlannedBlock,
  ScannedDate,
  SyncState,
  Syllabus,
  User,
} from './types';

export const authApi = {
  me: () => api.get<{ user: User }>('/auth/me').then((r) => r.user),
  signup: (input: { name: string; email: string; password: string }) =>
    api.post<{ message: string }>('/auth/signup', input),
  verify: (input: { email: string; code: string }) =>
    api.post<{ message: string; user?: User }>('/auth/verify', input),
  resendCode: (email: string) => api.post<{ message: string }>('/auth/resend-code', { email }),
  login: (input: { email: string; password: string }) =>
    api.post<{ user: User }>('/auth/login', input).then((r) => r.user),
  logout: () => api.post<void>('/auth/logout'),
};

export interface ConnectResult {
  connection: Connection;
}

export const domainApi = {
  courses: () => api.get<Course[]>('/courses'),
  assignments: () => api.get<Assignment[]>('/assignments'),
  updateAssignment: (id: string, patch: { status?: AssignmentStatus; estimateHours?: number }) =>
    api.patch<Assignment>(`/assignments/${id}`, patch),
  calendarNotes: () => api.get<CalendarNote[]>('/calendar-notes'),

  connections: () => api.get<Connection[]>('/connections'),
  /** Canvas needs `feedUrl`, the student's Canvas calendar feed link. */
  connect: (platform: ConnectablePlatformId, body?: { feedUrl: string }) =>
    api.post<ConnectResult>(`/connections/${platform}`, body),
  disconnect: (platform: ConnectablePlatformId) => api.delete(`/connections/${platform}`),

  syncState: () => api.get<SyncState>('/sync'),
  syncNow: () => api.post<SyncState>('/sync'),

  planBlocks: () => api.get<PlannedBlock[]>('/plan/blocks'),
  suggestPlan: (settings: PlanSettings) => api.post<PlanSuggestion>('/plan/suggest', settings),
  commitPlan: (input: { from: string; to: string; blocks: Omit<PlannedBlock, 'id'>[] }) =>
    api.post<PlannedBlock[]>('/plan', input),

  syllabi: () => api.get<Syllabus[]>('/syllabi'),
  scanSyllabus: (id: string) => api.post<ScannedDate[]>(`/syllabi/${id}/scan`),
  importSyllabusDates: (syllabusId: string, dates: ScannedDate[]) =>
    api.post<{ batchId: string; count: number }>('/syllabus-dates', { syllabusId, dates }),
  undoSyllabusImport: (batchId: string) => api.delete(`/syllabus-dates/${batchId}`),
};
