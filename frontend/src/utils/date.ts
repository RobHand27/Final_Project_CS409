import type { CalendarView } from '../types/duely';

export function getToday(): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

export function formatDate(date: Date, options: Intl.DateTimeFormatOptions): string {
  return date.toLocaleDateString(undefined, options);
}

export function sameDate(first: Date, second: Date): boolean {
  return (
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate()
  );
}

export function startOfWeek(date: Date): Date {
  const start = new Date(date);
  start.setDate(start.getDate() - start.getDay());
  return start;
}

export function moveCalendarDate(date: Date, view: CalendarView, direction: -1 | 1): Date {
  const next = new Date(date);
  if (view === 'month') {
    next.setDate(1);
    next.setMonth(next.getMonth() + direction);
  } else if (view === 'week') {
    next.setDate(next.getDate() + 7 * direction);
  } else {
    next.setDate(next.getDate() + direction);
  }
  return next;
}
