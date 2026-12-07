import { addDays, isAfter, isBefore, startOfDay } from 'date-fns';
import type { Assignment, PlanSettings, PlanSuggestion, PlannedBlock } from '../api/types';
import { daysBetween, isWeekend, lastWorkDay, parseDayKey, toDayKey } from './dates';

/**
 * Study-plan logic, kept free of React and I/O so the mock API, the UI and a future
 * backend endpoint can all share it.
 */

export const PLAN_DAYS = 7; // days shown on the plan board
export const LOOKAHEAD_DAYS = 10; // assignments due this far ahead are considered
export const MAX_HOURS_PER_ASSIGNMENT_PER_DAY = 3; // spreads big assignments over several days

export function capacityFor(date: Date, settings: PlanSettings): number {
  return isWeekend(date) ? settings.weekendHours : settings.weekdayHours;
}

/** Unfinished, not-yet-due work due within the lookahead window, earliest first. */
export function plannableAssignments(assignments: Assignment[], now: Date): Assignment[] {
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
export function suggestPlan(assignments: Assignment[], settings: PlanSettings, now: Date): PlanSuggestion {
  const today = startOfDay(now);
  const to = addDays(today, PLAN_DAYS - 1);
  const days = daysBetween(today, to);
  const used = new Map<string, number>();
  const blocks: PlannedBlock[] = [];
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

export function hoursOnDay(blocks: PlannedBlock[], dayKey: string): number {
  return blocks.filter((b) => b.date === dayKey).reduce((sum, b) => sum + b.hours, 0);
}

/** Whether a block can move `delta` days: stays in the plan window, not before today, not after its last work day. */
export function canMoveBlock(
  plan: PlanSuggestion,
  block: PlannedBlock,
  delta: number,
  assignment: Assignment | undefined,
  now: Date,
): boolean {
  const date = parseDayKey(block.date);
  const from = parseDayKey(plan.from);
  const to = parseDayKey(plan.to);
  if (!date || !from || !to || !assignment) return false;
  const target = addDays(date, delta);
  if (isBefore(target, from) || isAfter(target, to) || isBefore(target, startOfDay(now))) return false;
  return !isAfter(target, lastWorkDay(new Date(assignment.dueAt)));
}

/** Moves a block, merging it into a block of the same assignment already on the target day. */
export function moveBlock(plan: PlanSuggestion, blockId: string, delta: number): PlanSuggestion {
  const block = plan.blocks.find((b) => b.id === blockId);
  const date = block && parseDayKey(block.date);
  if (!block || !date) return plan;
  const targetKey = toDayKey(addDays(date, delta));
  const existing = plan.blocks.find((b) => b.assignmentId === block.assignmentId && b.date === targetKey);

  const blocks = existing
    ? plan.blocks
        .filter((b) => b.id !== block.id)
        .map((b) => (b.id === existing.id ? { ...b, hours: b.hours + block.hours } : b))
    : plan.blocks.map((b) => (b.id === block.id ? { ...b, date: targetKey, id: `draft-${b.assignmentId}-${targetKey}` } : b));
  return { ...plan, blocks };
}

export function removeBlock(plan: PlanSuggestion, blockId: string): PlanSuggestion {
  return { ...plan, blocks: plan.blocks.filter((b) => b.id !== blockId) };
}
