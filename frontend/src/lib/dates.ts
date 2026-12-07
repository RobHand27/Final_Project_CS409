import {
  addDays,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isValid,
  parse,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from 'date-fns';

/** `yyyy-MM-dd` in local time. Used as the key for calendar days. */
export function toDayKey(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

/** Parses a `yyyy-MM-dd` key as local midnight. Returns undefined for invalid input. */
export function parseDayKey(key: string | null | undefined): Date | undefined {
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return undefined;
  const date = parse(key, 'yyyy-MM-dd', new Date());
  return isValid(date) ? date : undefined;
}

export function dayKeyOf(iso: string): string {
  return toDayKey(new Date(iso));
}

/** "8 AM", "11:59 PM" */
export function formatTime(date: Date): string {
  return format(date, date.getMinutes() === 0 ? 'h a' : 'h:mm a');
}

/** "today", "tomorrow", "yesterday", "in 6 days", "3 days ago" */
export function relativeDay(date: Date, today: Date): string {
  const diff = differenceInCalendarDays(date, today);
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  if (diff === -1) return 'yesterday';
  return diff > 0 ? `in ${diff} days` : `${-diff} days ago`;
}

/** "2 min ago", "just now", "3 h ago" */
export function relativeTime(date: Date, now: Date): string {
  const seconds = Math.max(0, Math.round((now.getTime() - date.getTime()) / 1000));
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return format(date, 'MMM d');
}

/** 42 days (6 weeks, Sunday first) covering the month that contains `date`. */
export function monthGridDays(date: Date): Date[] {
  const start = startOfWeek(startOfMonth(date));
  const end = endOfWeek(endOfMonth(date));
  const days = eachDayOfInterval({ start, end });
  while (days.length < 42) days.push(addDays(days[days.length - 1], 1));
  return days;
}

/** The 7 days (Sunday first) of the week containing `date`. */
export function weekDays(date: Date): Date[] {
  const start = startOfWeek(date);
  return eachDayOfInterval({ start, end: addDays(start, 6) });
}

/** Days from `from` to `to`, inclusive. */
export function daysBetween(from: Date, to: Date): Date[] {
  return eachDayOfInterval({ start: startOfDay(from), end: startOfDay(to) });
}

/**
 * Latest day it still makes sense to work on something due at `dueAt`:
 * the due day itself if it is due in the afternoon or later, otherwise the day before.
 */
export function lastWorkDay(dueAt: Date): Date {
  const day = startOfDay(dueAt);
  return dueAt.getHours() >= 12 ? day : addDays(day, -1);
}

export function isWeekend(date: Date): boolean {
  const d = date.getDay();
  return d === 0 || d === 6;
}

/** "3h", "0.5h", "~5h" */
export function formatHours(hours: number, approx = false): string {
  const value = Number.isInteger(hours) ? String(hours) : hours.toFixed(1).replace(/\.0$/, '');
  return `${approx ? '~' : ''}${value}h`;
}
