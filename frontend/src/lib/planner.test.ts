import { describe, expect, it } from 'vitest';
import type { Assignment } from '../api/types';
import { canMoveBlock, hoursOnDay, moveBlock, removeBlock, suggestPlan } from './planner';

// Tuesday, Nov 10 2026, 9:00 local
const NOW = new Date(2026, 10, 10, 9, 0);
const settings = { weekdayHours: 3, weekendHours: 5 };

function assignment(id: string, due: Date, estimateHours: number, status: Assignment['status'] = 'todo'): Assignment {
  return { id, courseId: 'c', platform: 'canvas', kind: 'assignment', title: id, description: '', dueAt: due.toISOString(), url: null, estimateHours, status };
}

describe('suggestPlan', () => {
  it('plans a 7-day window starting today', () => {
    const plan = suggestPlan([], settings, NOW);
    expect(plan.from).toBe('2026-11-10');
    expect(plan.to).toBe('2026-11-16');
  });

  it('never exceeds daily capacity', () => {
    const items = [
      assignment('a', new Date(2026, 10, 12, 23, 59), 6),
      assignment('b', new Date(2026, 10, 13, 17, 0), 6),
      assignment('c', new Date(2026, 10, 16, 23, 59), 8),
    ];
    const plan = suggestPlan(items, settings, NOW);
    for (let d = 10; d <= 16; d++) {
      const key = `2026-11-${d}`;
      const weekend = d === 14 || d === 15;
      expect(hoursOnDay(plan.blocks, key)).toBeLessThanOrEqual(weekend ? 5 : 3);
    }
  });

  it('works on the due day only when it is due in the afternoon or later', () => {
    const morning = assignment('morning', new Date(2026, 10, 11, 8, 0), 6);
    const plan = suggestPlan([morning], settings, NOW);
    expect(plan.blocks.every((b) => b.date === '2026-11-10')).toBe(true);
    expect(plan.overflow).toEqual([{ assignmentId: 'morning', hours: 3 }]);
  });

  it('skips done, overdue and far-future assignments', () => {
    const plan = suggestPlan(
      [
        assignment('done', new Date(2026, 10, 12, 23, 59), 2, 'done'),
        assignment('late', new Date(2026, 10, 9, 23, 59), 2),
        assignment('far', new Date(2026, 11, 20, 23, 59), 2),
      ],
      settings,
      NOW,
    );
    expect(plan.blocks).toEqual([]);
    expect(plan.overflow).toEqual([]);
  });

  it('reports hours for work due after the window as overflow', () => {
    const plan = suggestPlan([assignment('later', new Date(2026, 10, 18, 23, 59), 40)], settings, NOW);
    const planned = plan.blocks.reduce((s, b) => s + b.hours, 0);
    expect(planned + plan.overflow[0].hours).toBe(40);
  });
});

describe('moving and removing blocks', () => {
  const heaps = assignment('heaps', new Date(2026, 10, 11, 23, 59), 4);
  const plan = suggestPlan([heaps], settings, NOW);

  it('cannot move before today or past the last work day', () => {
    const first = plan.blocks.find((b) => b.date === '2026-11-10')!;
    const last = plan.blocks.find((b) => b.date === '2026-11-11')!;
    expect(canMoveBlock(plan, first, -1, heaps, NOW)).toBe(false);
    expect(canMoveBlock(plan, first, 1, heaps, NOW)).toBe(true);
    expect(canMoveBlock(plan, last, 1, heaps, NOW)).toBe(false);
  });

  it('merges into an existing block for the same assignment', () => {
    const first = plan.blocks.find((b) => b.date === '2026-11-10')!;
    const moved = moveBlock(plan, first.id, 1);
    expect(moved.blocks).toHaveLength(1);
    expect(moved.blocks[0]).toMatchObject({ date: '2026-11-11', hours: 4 });
  });

  it('removes a block', () => {
    const removed = removeBlock(plan, plan.blocks[0].id);
    expect(removed.blocks).toHaveLength(plan.blocks.length - 1);
  });
});
