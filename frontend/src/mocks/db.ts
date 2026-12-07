import { addDays, format, set, startOfDay } from 'date-fns';
import type {
  Assignment,
  AssignmentKind,
  CalendarNote,
  ConnectablePlatformId,
  Connection,
  Course,
  PlannedBlock,
  PlatformId,
  ScannedDate,
  Syllabus,
} from '../api/types';
import { toDayKey } from '../lib/dates';

/**
 * In-browser stand-in for the parts of the backend that don't exist yet.
 * Seed data is generated relative to today; what the user changes is kept in localStorage.
 */

const STORAGE_KEY = 'duely-mock-db';

export const COURSES: Course[] = [
  { id: 'cs225', code: 'CS 225', title: 'Data Structures', color: '#3b6fd8' },
  { id: 'cs409', code: 'CS 409', title: 'The Art of Web Programming', color: '#c8571b' },
  { id: 'stat400', code: 'STAT 400', title: 'Statistics and Probability I', color: '#2e8b57' },
  { id: 'phys212', code: 'PHYS 212', title: 'University Physics: Elec & Mag', color: '#8a4fd0' },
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
  { id: 'cs225-hashing', courseId: 'cs225', platform: 'prairielearn', title: 'Lab: Hashing', description: 'Implement separate chaining and linear probing hash tables.', dayOffset: -6, time: [23, 59], estimateHours: 2, done: true },
  { id: 'stat400-hw9', courseId: 'stat400', platform: 'gradescope', title: 'Homework 9', description: 'Joint distributions and covariance. Upload a PDF.', dayOffset: -4, time: [17, 0], estimateHours: 3, done: true },
  { id: 'phys212-cp21', courseId: 'phys212', platform: 'canvas', title: 'Checkpoint 21', description: 'Short checkpoint on RC circuits.', dayOffset: -1, time: [8, 0], estimateHours: 0.5 },
  { id: 'cs225-heaps', courseId: 'cs225', platform: 'prairielearn', title: 'Lab: Heaps', description: 'Implement heapifyUp, heapifyDown and buildHeap. Autograded.', dayOffset: 1, time: [23, 59], estimateHours: 2 },
  { id: 'phys212-pl22', courseId: 'phys212', platform: 'canvas', title: 'Prelecture 22 + Checkpoint', description: 'Watch the prelecture on magnetic fields, then answer the checkpoint.', dayOffset: 2, time: [8, 0], estimateHours: 1 },
  { id: 'cs409-mp4', courseId: 'cs409', platform: 'canvas', title: 'MP 4: REST API', description: 'Build a REST API with Express and MongoDB for users and tasks. Deploy and submit the URL.', dayOffset: 2, time: [23, 59], estimateHours: 4 },
  { id: 'phys212-lab9', courseId: 'phys212', platform: 'canvas', title: 'Lab 9 Report', description: 'Write up the magnetic force lab. One page.', dayOffset: 3, time: [17, 0], estimateHours: 1 },
  { id: 'stat400-hw10', courseId: 'stat400', platform: 'gradescope', title: 'Homework 10', description: 'Sampling distributions and the central limit theorem.', dayOffset: 3, time: [17, 0], estimateHours: 3 },
  { id: 'cs225-mazes', courseId: 'cs225', platform: 'prairielearn', title: 'MP: Mazes', description: 'Generate and solve mazes using disjoint sets and breadth-first search. Two parts, autograded.', dayOffset: 6, time: [23, 59], estimateHours: 5 },
  { id: 'phys212-hw11', courseId: 'phys212', platform: 'canvas', title: 'Homework 11', description: 'Magnetic fields and forces. 10 problems.', dayOffset: 7, time: [8, 0], estimateHours: 3 },
  { id: 'cs409-final-proto', courseId: 'cs409', platform: 'canvas', title: 'Final Project: Prototypes', description: 'Submit wireframes and a clickable prototype for your final project.', dayOffset: 7, time: [14, 0], estimateHours: 3 },
  { id: 'cs225-graphs', courseId: 'cs225', platform: 'prairielearn', title: 'Lab: Graphs', description: 'Graph traversal lab. Autograded.', dayOffset: 8, time: [23, 59], estimateHours: 2 },
  { id: 'stat400-hw11', courseId: 'stat400', platform: 'gradescope', title: 'Homework 11', description: 'Confidence intervals.', dayOffset: 10, time: [17, 0], estimateHours: 3 },
  { id: 'phys212-hw12', courseId: 'phys212', platform: 'canvas', title: 'Homework 12', description: 'Faraday’s law. 10 problems.', dayOffset: 21, time: [8, 0], estimateHours: 3 },
  { id: 'stat400-hw12', courseId: 'stat400', platform: 'gradescope', title: 'Homework 12', description: 'Hypothesis testing.', dayOffset: 24, time: [17, 0], estimateHours: 3 },
  { id: 'cs409-final-demo', courseId: 'cs409', platform: 'canvas', title: 'Final Project: Demo', description: 'Present your final project to course staff.', dayOffset: 28, time: [14, 0], estimateHours: 2 },
];

const URL_BASES: Record<ConnectablePlatformId, string> = {
  canvas: 'https://canvas.illinois.edu/courses/61234/assignments/',
  prairielearn: 'https://us.prairielearn.com/pl/course_instance/7781/assessment/',
  gradescope: 'https://www.gradescope.com/courses/98765/assignments/',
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

export const SYLLABI: Syllabus[] = [
  { id: 'cs225-syllabus', courseId: 'cs225', fileName: 'CS225_FA26_syllabus.pdf', source: 'course website' },
  { id: 'stat400-syllabus', courseId: 'stat400', fileName: 'STAT400_Syllabus_FA26.pdf', source: 'Canvas' },
];

function scanned(id: string, title: string, kind: AssignmentKind, date: Date, page: number, quote: string): ScannedDate {
  return { id, title, kind, at: date.toISOString(), page, quote };
}

export function scanSyllabus(id: string): ScannedDate[] {
  const long = (d: Date) => format(d, 'EEEE, MMMM d');
  if (id === 'cs225-syllabus') {
    const exam = at(9, [9, 0]);
    const project = at(29, [23, 59]);
    const final = at(35, [8, 0]);
    return [
      scanned('cs225-exam4', 'Exam 4 (CBTF)', 'exam', exam, 3, `Exam 4 is taken in the CBTF, ${format(addDays(exam, -1), 'MMM d')}–${format(addDays(exam, 1), 'd')}. Reserve a slot.`),
      scanned('cs225-final-project', 'Final project due', 'deadline', project, 4, `Final projects are due ${long(project)} at 11:59 PM.`),
      scanned('cs225-final-exam', 'Final exam', 'exam', final, 4, `The final exam is ${long(final)} at 8:00 AM.`),
    ];
  }
  if (id === 'stat400-syllabus') {
    const midterm = at(16, [19, 0]);
    const final = at(38, [13, 30]);
    return [
      scanned('stat400-midterm2', 'Midterm 2', 'exam', midterm, 2, `Midterm 2 is held in the evening on ${long(midterm)}, 7–9 PM.`),
      scanned('stat400-final', 'Final exam', 'exam', final, 2, `The final exam is ${long(final)} at 1:30 PM.`),
    ];
  }
  return [];
}

export function calendarNotes(): CalendarNote[] {
  const notes: CalendarNote[] = [];
  for (let i = 11; i <= 19; i++) {
    notes.push({ date: toDayKey(addDays(startOfDay(new Date()), i)), kind: 'break', label: i === 11 ? 'Fall break starts' : undefined });
  }
  return notes;
}

/* ---------------- persisted state ---------------- */

interface State {
  connections: Partial<Record<ConnectablePlatformId, string>>; // platform -> connectedAt
  overrides: Record<string, Partial<Pick<Assignment, 'status' | 'estimateHours'>>>;
  planBlocks: PlannedBlock[];
  syllabusAssignments: Assignment[];
  syncedAt: string | null;
}

const EMPTY: State = { connections: {}, overrides: {}, planBlocks: [], syllabusAssignments: [], syncedAt: null };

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

  /** Assignments from connected platforms and imported syllabi, with the user's edits applied. */
  assignments(): Assignment[] {
    const connected = new Set<PlatformId>(Object.keys(state.connections) as ConnectablePlatformId[]);
    return [...seedAssignments().filter((a) => connected.has(a.platform)), ...state.syllabusAssignments].map((a) => ({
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

  syllabi(): Syllabus[] {
    return SYLLABI;
  },

  importSyllabusDates(syllabusId: string, dates: ScannedDate[]): { batchId: string; count: number } {
    const syllabus = SYLLABI.find((s) => s.id === syllabusId);
    if (!syllabus) return { batchId: '', count: 0 };
    const batchId = `batch-${Date.now()}`;
    const ids = new Set(dates.map((d) => `syl-${d.id}`));
    const added: Assignment[] = dates.map((d) => ({
      id: `syl-${d.id}`,
      courseId: syllabus.courseId,
      platform: 'syllabus',
      kind: d.kind,
      title: d.title,
      description: d.quote,
      dueAt: d.at,
      url: null,
      estimateHours: d.kind === 'exam' ? 4 : 0,
      status: 'todo',
      source: { batchId, page: d.page, quote: d.quote },
    }));
    // Re-importing the same date replaces it instead of duplicating it
    state.syllabusAssignments = [...state.syllabusAssignments.filter((a) => !ids.has(a.id)), ...added];
    save();
    return { batchId, count: added.length };
  },

  undoSyllabusImport(batchId: string): void {
    state.syllabusAssignments = state.syllabusAssignments.filter((a) => a.source?.batchId !== batchId);
    save();
  },
};
