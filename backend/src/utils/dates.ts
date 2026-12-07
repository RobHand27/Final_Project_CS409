import { addDays, eachDayOfInterval, format, isValid, parse, startOfDay } from 'date-fns';

// Same helpers as frontend/src/lib/dates.ts. Day keys use the server's local time zone.

/** `yyyy-MM-dd` in local time. Used as the key for calendar days. */
export function toDayKey(date: Date): string {
    return format(date, 'yyyy-MM-dd');
}

/** Parses a `yyyy-MM-dd` key as local midnight. Returns undefined for invalid input. */
export function parseDayKey(key: unknown): Date | undefined {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return undefined;
    const date = parse(key, 'yyyy-MM-dd', new Date());
    return isValid(date) ? date : undefined;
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
