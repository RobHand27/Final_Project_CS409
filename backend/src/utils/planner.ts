import { addDays, isAfter, isBefore, startOfDay } from 'date-fns';
import type { AssignmentJson, PlannedBlockJson } from './serialize.ts';
import { daysBetween, isWeekend, lastWorkDay, toDayKey } from './dates.ts';

// Server copy of suggestPlan from frontend/src/lib/planner.ts. Keep the two in sync.

export const PLAN_DAYS = 7; // days shown on the plan board
export const LOOKAHEAD_DAYS = 10; // assignments due this far ahead are considered
export const MAX_HOURS_PER_ASSIGNMENT_PER_DAY = 3; // spreads big assignments over several days

export interface PlanSettings {
    weekdayHours: number;
    weekendHours: number;
}

export interface PlanSuggestion {
    from: string;
    to: string;
    settings: PlanSettings;
    blocks: PlannedBlockJson[];
    overflow: { assignmentId: string; hours: number }[];
}

function capacityFor(date: Date, settings: PlanSettings): number {
    return isWeekend(date) ? settings.weekendHours : settings.weekdayHours;
}

/** Unfinished, not-yet-due work due within the lookahead window, earliest first. */
function plannableAssignments(assignments: AssignmentJson[], now: Date): AssignmentJson[] {
    const horizon = addDays(startOfDay(now), LOOKAHEAD_DAYS + 1);
    return assignments
        .filter((a) => a.status === 'todo' && a.estimateHours > 0)
        .filter((a) => {
            const due = new Date(a.dueAt);
            return !isBefore(due, now) && isBefore(due, horizon);
        })
        .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

const roundDownHalf = (h: number) => Math.floor(h * 2 + 1e-9) / 2;

/**
 * Earliest-deadline-first: each assignment takes free hours on the earliest days it can,
 * up to its last useful work day and at most MAX_HOURS_PER_ASSIGNMENT_PER_DAY per day.
 * Hours that do not fit in the window are reported as overflow.
 */
export function suggestPlan(assignments: AssignmentJson[], settings: PlanSettings, now: Date): PlanSuggestion {
    const today = startOfDay(now);
    const to = addDays(today, PLAN_DAYS - 1);
    const days = daysBetween(today, to);
    const used = new Map<string, number>();
    const blocks: PlannedBlockJson[] = [];
    const overflow: PlanSuggestion['overflow'] = [];

    for (const a of plannableAssignments(assignments, now)) {
        let remaining = a.estimateHours;
        const last = lastWorkDay(new Date(a.dueAt));

        for (const day of days) {
            if (remaining <= 0 || isAfter(day, last)) break;
            const key = toDayKey(day);
            const free = capacityFor(day, settings) - (used.get(key) ?? 0);
            const hours = roundDownHalf(Math.min(remaining, free, MAX_HOURS_PER_ASSIGNMENT_PER_DAY));
            if (hours <= 0) continue;
            blocks.push({ id: `draft-${a.id}-${key}`, assignmentId: a.id, date: key, hours });
            used.set(key, (used.get(key) ?? 0) + hours);
            remaining -= hours;
        }
        if (remaining > 0) overflow.push({ assignmentId: a.id, hours: remaining });
    }

    return { from: toDayKey(today), to: toDayKey(to), settings, blocks, overflow };
}
