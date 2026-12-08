import { api } from './client';
import type {
  Assignment,
  AssignmentStatus,
  Connection,
  ConnectablePlatformId,
  Course,
  PlanSettings,
  PlanSuggestion,
  PlannedBlock,
  SecurityAnswer,
  SecurityQuestion,
  SyncState,
  User,
} from './types';

export const authApi = {
  me: () => api.get<{ user: User }>('/auth/me').then((r) => r.user),
  signup: (input: { name: string; email: string; password: string; securityAnswers: SecurityAnswer[] }) =>
    api.post<{ user: User }>('/auth/signup', input).then((r) => r.user),
  securityQuestions: () => api.get<{ questions: SecurityQuestion[] }>('/auth/security-questions').then((r) => r.questions),
  setSecurityQuestions: (input: { password: string; securityAnswers: SecurityAnswer[] }) =>
    api.put<{ user: User }>('/auth/security-questions', input).then((r) => r.user),
  /** The account's security questions (a stand-in set if the account doesn't exist). */
  forgotPassword: (email: string) =>
    api.post<{ questions: SecurityQuestion[] }>('/auth/forgot-password', { email }).then((r) => r.questions),
  resetPassword: (input: { email: string; answers: SecurityAnswer[]; password: string }) =>
    api.post<{ message: string }>('/auth/reset-password', input),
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
};
