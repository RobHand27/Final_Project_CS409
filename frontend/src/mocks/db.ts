import { addDays, set, startOfDay } from 'date-fns';
import type { Assignment, ConnectablePlatformId, Connection, Course, PlannedBlock, PlatformId } from '../api/types';

/**
 * In-browser stand-in for the parts of the backend that don't exist yet.
 * Seed data is generated relative to today; what the user changes is kept in localStorage.
 */

// v2: older saves can hold connections to platforms Duely no longer supports
const STORAGE_KEY = 'duely-mock-db-v2';

export const COURSES: Course[] = [
  { id: 'cs409', code: 'CS 409', title: 'The Art of Web Programming', color: '#c8571b' },
  { id: 'phys212', code: 'PHYS 212', title: 'University Physics: Elec & Mag', color: '#8a4fd0' },
  { id: 'coursera-learning', code: 'Learning How to Learn', title: 'Learning How to Learn', color: '#3b6fd8' },
];

interface Seed {
  id: string;
  courseId: string;
  platform: ConnectablePlatformId;
  title: string;
  description: string;
  dayOffset: number;
  time: [number, number];
  estimateHours: number;
  done?: boolean;
}

const SEEDS: Seed[] = [
  { id: 'phys212-hw10', courseId: 'phys212', platform: 'canvas', title: 'Homework 10', description: 'Gauss’s law and electric potential. 12 problems.', dayOffset: -7, time: [8, 0], estimateHours: 3, done: true },
  { id: 'phys212-cp21', courseId: 'phys212', platform: 'canvas', title: 'Checkpoint 21', description: 'Short checkpoint on RC circuits.', dayOffset: -1, time: [8, 0], estimateHours: 0.5 },
  { id: 'phys212-pl22', courseId: 'phys212', platform: 'canvas', title: 'Prelecture 22 + Checkpoint', description: 'Watch the prelecture on magnetic fields, then answer the checkpoint.', dayOffset: 2, time: [8, 0], estimateHours: 1 },
  { id: 'cs409-mp4', courseId: 'cs409', platform: 'canvas', title: 'MP 4: REST API', description: 'Build a REST API with Express and MongoDB for users and tasks. Deploy and submit the URL.', dayOffset: 2, time: [23, 59], estimateHours: 4 },
  { id: 'phys212-lab9', courseId: 'phys212', platform: 'canvas', title: 'Lab 9 Report', description: 'Write up the magnetic force lab. One page.', dayOffset: 3, time: [17, 0], estimateHours: 1 },
  { id: 'phys212-hw11', courseId: 'phys212', platform: 'canvas', title: 'Homework 11', description: 'Magnetic fields and forces. 10 problems.', dayOffset: 7, time: [8, 0], estimateHours: 3 },
  { id: 'cs409-final-proto', courseId: 'cs409', platform: 'canvas', title: 'Final Project: Prototypes', description: 'Submit wireframes and a clickable prototype for your final project.', dayOffset: 7, time: [14, 0], estimateHours: 3 },
  { id: 'phys212-hw12', courseId: 'phys212', platform: 'canvas', title: 'Homework 12', description: 'Faraday’s law. 10 problems.', dayOffset: 21, time: [8, 0], estimateHours: 3 },
  { id: 'cs409-final-demo', courseId: 'cs409', platform: 'canvas', title: 'Final Project: Demo', description: 'Present your final project to course staff.', dayOffset: 28, time: [14, 0], estimateHours: 2 },
  { id: 'coursera-week-1', courseId: 'coursera-learning', platform: 'coursera', title: 'Week 1 quiz', description: 'Complete the first Coursera course quiz.', dayOffset: 4, time: [23, 59], estimateHours: 1 },
];

const URL_BASES: Record<ConnectablePlatformId, string> = {
  canvas: 'https://canvas.illinois.edu/courses/61234/assignments/',
  coursera: 'https://www.coursera.org/learn/learning-how-to-learn/assignment/',
};

function at(dayOffset: number, [hours, minutes]: [number, number]): Date {
  return set(addDays(startOfDay(new Date()), dayOffset), { hours, minutes });
}

function seedAssignments(): Assignment[] {
  return SEEDS.map((s, i) => ({
    id: s.id,
    courseId: s.courseId,
    platform: s.platform,
    kind: 'assignment',
    title: s.title,
    description: s.description,
    dueAt: at(s.dayOffset, s.time).toISOString(),
    url: `${URL_BASES[s.platform]}${2200 + i}`,
    estimateHours: s.estimateHours,
    status: s.done ? 'done' : 'todo',
  }));
}

/* ---------------- persisted state ---------------- */

interface State {
  connections: Partial<Record<ConnectablePlatformId, string>>; // platform -> connectedAt
  overrides: Record<string, Partial<Pick<Assignment, 'status' | 'estimateHours'>>>;
  planBlocks: PlannedBlock[];
  syncedAt: string | null;
}

const EMPTY: State = { connections: {}, overrides: {}, planBlocks: [], syncedAt: null };

function load(): State {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<State>) } : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
}

let state = load();

function save(): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function resetMockDb(): void {
  state = { ...EMPTY };
  save();
}

export const db = {
  connections(): Connection[] {
    const all = seedAssignments();
    return (Object.entries(state.connections) as [ConnectablePlatformId, string][]).map(([platform, connectedAt]) => {
      const items = all.filter((a) => a.platform === platform);
      const courses = COURSES.filter((c) => items.some((a) => a.courseId === c.id)).map((c) => ({
        courseId: c.id,
        code: c.code,
        count: items.filter((a) => a.courseId === c.id).length,
      }));
      return { platform, connectedAt, courses, total: items.length };
    });
  },

  connect(platform: ConnectablePlatformId): Connection {
    state.connections[platform] = new Date().toISOString();
    state.syncedAt = new Date().toISOString();
    save();
    return db.connections().find((c) => c.platform === platform)!;
  },

  disconnect(platform: ConnectablePlatformId): void {
    delete state.connections[platform];
    save();
  },

  /** Assignments from connected platforms, with the user's edits applied. */
  assignments(): Assignment[] {
    const connected = new Set<PlatformId>(Object.keys(state.connections) as ConnectablePlatformId[]);
    return seedAssignments().filter((a) => connected.has(a.platform)).map((a) => ({
      ...a,
      ...state.overrides[a.id],
    }));
  },

  updateAssignment(id: string, patch: Partial<Pick<Assignment, 'status' | 'estimateHours'>>): Assignment | undefined {
    const existing = db.assignments().find((a) => a.id === id);
    if (!existing) return undefined;
    state.overrides[id] = { ...state.overrides[id], ...patch };
    save();
    return { ...existing, ...state.overrides[id] };
  },

  courses(): Course[] {
    const used = new Set(db.assignments().map((a) => a.courseId));
    return COURSES.filter((c) => used.has(c.id));
  },

  planBlocks(): PlannedBlock[] {
    const visible = new Set(db.assignments().map((a) => a.id));
    return state.planBlocks.filter((b) => visible.has(b.assignmentId));
  },

  /** Replaces the plan inside [from, to] with `blocks`. */
  commitPlan(from: string, to: string, blocks: Omit<PlannedBlock, 'id'>[]): PlannedBlock[] {
    const kept = state.planBlocks.filter((b) => b.date < from || b.date > to);
    const added = blocks.map((b) => ({ ...b, id: `plan-${b.assignmentId}-${b.date}` }));
    state.planBlocks = [...kept, ...added];
    save();
    return db.planBlocks();
  },

  syncedAt(): string | null {
    return state.syncedAt;
  },

  sync(): string {
    state.syncedAt = new Date().toISOString();
    save();
    return state.syncedAt;
  },
};
