import { describe, expect, it } from 'vitest';
import type { Assignment } from '../api/types';
import { groupForList } from './grouping';
import { lastWorkDay, relativeDay, toDayKey } from './dates';

const NOW = new Date(2026, 10, 10, 9, 0);
const a = (id: string, due: Date, status: Assignment['status'] = 'todo'): Assignment => ({
  id,
  courseId: 'c',
  platform: 'canvas',
  kind: 'assignment',
  title: id,
  description: '',
  dueAt: due.toISOString(),
  url: null,
  estimateHours: 1,
  status,
});

describe('groupForList', () => {
  it('puts unfinished past work under overdue and groups the rest by day', () => {
    const groups = groupForList(
      [
        a('late', new Date(2026, 10, 9, 8, 0)),
        a('old-done', new Date(2026, 10, 8, 8, 0), 'done'),
        a('earlier-today', new Date(2026, 10, 10, 8, 0)),
        a('tonight', new Date(2026, 10, 10, 23, 59)),
        a('thu', new Date(2026, 10, 12, 8, 0)),
      ],
      NOW,
    );
    expect(groups.overdue.map((x) => x.id)).toEqual(['late', 'earlier-today']);
    expect(groups.days.map((d) => d.key)).toEqual(['2026-11-10', '2026-11-12']);
  });
});

describe('date helpers', () => {
  it('describes days relative to today', () => {
    expect(relativeDay(new Date(2026, 10, 11), NOW)).toBe('tomorrow');
    expect(relativeDay(new Date(2026, 10, 16), NOW)).toBe('in 6 days');
  });

  it('uses the day before for morning deadlines', () => {
    expect(toDayKey(lastWorkDay(new Date(2026, 10, 12, 8, 0)))).toBe('2026-11-11');
    expect(toDayKey(lastWorkDay(new Date(2026, 10, 12, 23, 59)))).toBe('2026-11-12');
  });
});
