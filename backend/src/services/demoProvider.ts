import { addDays, format, set, startOfDay } from 'date-fns';
import type { AssignmentKind, ConnectablePlatformId } from '../models/Assignment.ts';
import { toDayKey } from '../utils/dates.ts';

/**
 * Stand-in for the homework platforms (Canvas, PrairieLearn, Gradescope) and syllabus scanning,
 * which Duely can't read from yet. It returns the same demo catalogue the frontend mock API used.
 * Dates are relative to `anchor` (when the platform was connected), so they stay put afterwards.
 *
 * To add a real integration, return that platform's data from `fetchPlatform` in the same shape.
 */

export interface ProviderCourse {
    key: string;
    code: string;
    title: string;
    color: string;
}

export interface ProviderSyllabus {
    key: string;
    courseKey: string;
    fileName: string;
    source: string;
}

export interface ProviderItem {
    externalId: string;
    courseKey: string;
    title: string;
    description: string;
    dueAt: Date;
    url: string;
    estimateHours: number;
    done: boolean;
}

export interface PlatformData {
    courses: ProviderCourse[];
    syllabi: ProviderSyllabus[];
    items: ProviderItem[];
}

export interface ScannedDate {
    id: string;
    title: string;
    kind: AssignmentKind;
    at: string;
    page: number;
    quote: string;
}

export interface CalendarNote {
    date: string;
    label?: string;
    kind: 'break' | 'note';
}

const COURSES: ProviderCourse[] = [
    { key: 'cs225', code: 'CS 225', title: 'Data Structures', color: '#3b6fd8' },
    { key: 'cs409', code: 'CS 409', title: 'The Art of Web Programming', color: '#c8571b' },
    { key: 'stat400', code: 'STAT 400', title: 'Statistics and Probability I', color: '#2e8b57' },
    { key: 'phys212', code: 'PHYS 212', title: 'University Physics: Elec & Mag', color: '#8a4fd0' },
];

const SYLLABI: ProviderSyllabus[] = [
    { key: 'cs225-syllabus', courseKey: 'cs225', fileName: 'CS225_FA26_syllabus.pdf', source: 'course website' },
    { key: 'stat400-syllabus', courseKey: 'stat400', fileName: 'STAT400_Syllabus_FA26.pdf', source: 'Canvas' },
];

interface Seed {
    id: string;
    courseKey: string;
    platform: ConnectablePlatformId;
    title: string;
    description: string;
    dayOffset: number;
    time: [number, number];
    estimateHours: number;
    done?: boolean;
}

const SEEDS: Seed[] = [
    { id: 'phys212-hw10', courseKey: 'phys212', platform: 'canvas', title: 'Homework 10', description: 'Gauss’s law and electric potential. 12 problems.', dayOffset: -7, time: [8, 0], estimateHours: 3, done: true },
    { id: 'cs225-hashing', courseKey: 'cs225', platform: 'prairielearn', title: 'Lab: Hashing', description: 'Implement separate chaining and linear probing hash tables.', dayOffset: -6, time: [23, 59], estimateHours: 2, done: true },
    { id: 'stat400-hw9', courseKey: 'stat400', platform: 'gradescope', title: 'Homework 9', description: 'Joint distributions and covariance. Upload a PDF.', dayOffset: -4, time: [17, 0], estimateHours: 3, done: true },
    { id: 'phys212-cp21', courseKey: 'phys212', platform: 'canvas', title: 'Checkpoint 21', description: 'Short checkpoint on RC circuits.', dayOffset: -1, time: [8, 0], estimateHours: 0.5 },
    { id: 'cs225-heaps', courseKey: 'cs225', platform: 'prairielearn', title: 'Lab: Heaps', description: 'Implement heapifyUp, heapifyDown and buildHeap. Autograded.', dayOffset: 1, time: [23, 59], estimateHours: 2 },
    { id: 'phys212-pl22', courseKey: 'phys212', platform: 'canvas', title: 'Prelecture 22 + Checkpoint', description: 'Watch the prelecture on magnetic fields, then answer the checkpoint.', dayOffset: 2, time: [8, 0], estimateHours: 1 },
    { id: 'cs409-mp4', courseKey: 'cs409', platform: 'canvas', title: 'MP 4: REST API', description: 'Build a REST API with Express and MongoDB for users and tasks. Deploy and submit the URL.', dayOffset: 2, time: [23, 59], estimateHours: 4 },
    { id: 'phys212-lab9', courseKey: 'phys212', platform: 'canvas', title: 'Lab 9 Report', description: 'Write up the magnetic force lab. One page.', dayOffset: 3, time: [17, 0], estimateHours: 1 },
    { id: 'stat400-hw10', courseKey: 'stat400', platform: 'gradescope', title: 'Homework 10', description: 'Sampling distributions and the central limit theorem.', dayOffset: 3, time: [17, 0], estimateHours: 3 },
    { id: 'cs225-mazes', courseKey: 'cs225', platform: 'prairielearn', title: 'MP: Mazes', description: 'Generate and solve mazes using disjoint sets and breadth-first search. Two parts, autograded.', dayOffset: 6, time: [23, 59], estimateHours: 5 },
    { id: 'phys212-hw11', courseKey: 'phys212', platform: 'canvas', title: 'Homework 11', description: 'Magnetic fields and forces. 10 problems.', dayOffset: 7, time: [8, 0], estimateHours: 3 },
    { id: 'cs409-final-proto', courseKey: 'cs409', platform: 'canvas', title: 'Final Project: Prototypes', description: 'Submit wireframes and a clickable prototype for your final project.', dayOffset: 7, time: [14, 0], estimateHours: 3 },
    { id: 'cs225-graphs', courseKey: 'cs225', platform: 'prairielearn', title: 'Lab: Graphs', description: 'Graph traversal lab. Autograded.', dayOffset: 8, time: [23, 59], estimateHours: 2 },
    { id: 'stat400-hw11', courseKey: 'stat400', platform: 'gradescope', title: 'Homework 11', description: 'Confidence intervals.', dayOffset: 10, time: [17, 0], estimateHours: 3 },
    { id: 'phys212-hw12', courseKey: 'phys212', platform: 'canvas', title: 'Homework 12', description: 'Faraday’s law. 10 problems.', dayOffset: 21, time: [8, 0], estimateHours: 3 },
    { id: 'stat400-hw12', courseKey: 'stat400', platform: 'gradescope', title: 'Homework 12', description: 'Hypothesis testing.', dayOffset: 24, time: [17, 0], estimateHours: 3 },
    { id: 'cs409-final-demo', courseKey: 'cs409', platform: 'canvas', title: 'Final Project: Demo', description: 'Present your final project to course staff.', dayOffset: 28, time: [14, 0], estimateHours: 2 },
];

const URL_BASES: Record<ConnectablePlatformId, string> = {
    canvas: 'https://canvas.illinois.edu/courses/61234/assignments/',
    prairielearn: 'https://us.prairielearn.com/pl/course_instance/7781/assessment/',
    gradescope: 'https://www.gradescope.com/courses/98765/assignments/',
};

function at(anchor: Date, dayOffset: number, [hours, minutes]: [number, number]): Date {
    return set(addDays(startOfDay(anchor), dayOffset), { hours, minutes, seconds: 0, milliseconds: 0 });
}

/** Courses, syllabi and assignments the user has on `platform`. */
export async function fetchPlatform(platform: ConnectablePlatformId, anchor: Date): Promise<PlatformData> {
    const seeds = SEEDS.filter((s) => s.platform === platform);
    const courseKeys = new Set(seeds.map((s) => s.courseKey));
    return {
        courses: COURSES.filter((c) => courseKeys.has(c.key)),
        syllabi: SYLLABI.filter((s) => courseKeys.has(s.courseKey)),
        items: seeds.map((s) => ({
            externalId: s.id,
            courseKey: s.courseKey,
            title: s.title,
            description: s.description,
            dueAt: at(anchor, s.dayOffset, s.time),
            url: `${URL_BASES[platform]}${2200 + SEEDS.indexOf(s)}`,
            estimateHours: s.estimateHours,
            done: s.done ?? false,
        })),
    };
}

/** Exam and deadline dates found in a syllabus. */
export async function scanSyllabus(syllabusKey: string, now: Date): Promise<ScannedDate[]> {
    const long = (d: Date) => format(d, 'EEEE, MMMM d');
    const scanned = (id: string, title: string, kind: AssignmentKind, date: Date, page: number, quote: string): ScannedDate => ({
        id,
        title,
        kind,
        at: date.toISOString(),
        page,
        quote,
    });

    if (syllabusKey === 'cs225-syllabus') {
        const exam = at(now, 9, [9, 0]);
        const project = at(now, 29, [23, 59]);
        const final = at(now, 35, [8, 0]);
        return [
            scanned('cs225-exam4', 'Exam 4 (CBTF)', 'exam', exam, 3, `Exam 4 is taken in the CBTF, ${format(addDays(exam, -1), 'MMM d')}–${format(addDays(exam, 1), 'd')}. Reserve a slot.`),
            scanned('cs225-final-project', 'Final project due', 'deadline', project, 4, `Final projects are due ${long(project)} at 11:59 PM.`),
            scanned('cs225-final-exam', 'Final exam', 'exam', final, 4, `The final exam is ${long(final)} at 8:00 AM.`),
        ];
    }
    if (syllabusKey === 'stat400-syllabus') {
        const midterm = at(now, 16, [19, 0]);
        const final = at(now, 38, [13, 30]);
        return [
            scanned('stat400-midterm2', 'Midterm 2', 'exam', midterm, 2, `Midterm 2 is held in the evening on ${long(midterm)}, 7–9 PM.`),
            scanned('stat400-final', 'Final exam', 'exam', final, 2, `The final exam is ${long(final)} at 1:30 PM.`),
        ];
    }
    return [];
}

/** Academic-calendar notes (breaks) to show on the calendar. */
export function calendarNotes(anchor: Date): CalendarNote[] {
    const notes: CalendarNote[] = [];
    for (let i = 11; i <= 19; i++) {
        notes.push({ date: toDayKey(addDays(startOfDay(anchor), i)), kind: 'break', label: i === 11 ? 'Fall break starts' : undefined });
    }
    return notes;
}
