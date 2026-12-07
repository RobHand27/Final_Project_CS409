import { isBefore, startOfDay } from 'date-fns';
import type { Assignment } from '../api/types';
import { dayKeyOf } from './dates';

export function byDueDate(a: Assignment, b: Assignment): number {
  return a.dueAt.localeCompare(b.dueAt) || a.title.localeCompare(b.title);
}

/** Assignments keyed by the local day they are due. Each list is sorted by due time. */
export function groupByDay(assignments: Assignment[]): Map<string, Assignment[]> {
  const map = new Map<string, Assignment[]>();
  for (const a of [...assignments].sort(byDueDate)) {
    const key = dayKeyOf(a.dueAt);
    const list = map.get(key);
    if (list) list.push(a);
    else map.set(key, [a]);
  }
  return map;
}

export function isOverdue(a: Assignment, now: Date): boolean {
  return a.status === 'todo' && isBefore(new Date(a.dueAt), now);
}

export interface ListGroups {
  overdue: Assignment[];
  days: { key: string; items: Assignment[] }[];
}

/**
 * Groups for the "Upcoming" list: unfinished overdue work first, then every day from today on.
 * Completed items from before today are left out.
 */
export function groupForList(assignments: Assignment[], now: Date): ListGroups {
  const today = startOfDay(now);
  const overdue = assignments.filter((a) => isOverdue(a, now)).sort(byDueDate);
  const upcoming = assignments.filter((a) => !isOverdue(a, now) && !isBefore(new Date(a.dueAt), today));
  const days = [...groupByDay(upcoming)].map(([key, items]) => ({ key, items }));
  days.sort((a, b) => a.key.localeCompare(b.key));
  return { overdue, days };
}
