import { format, isSameDay } from 'date-fns';
import { toDayKey, weekDays } from '../../lib/dates';
import { groupByDay } from '../../lib/grouping';
import type { CalendarViewProps } from './CalendarPage';
import { AssignmentChip, PlannedChip } from './shared';

export function WeekView({ anchor, now, assignments, courseById, notesByDay, blocks, selectedId, onOpen }: CalendarViewProps) {
  const byDay = groupByDay(assignments);
  const assignmentById = new Map(assignments.map((a) => [a.id, a]));

  return (
    <div className="week-grid">
      {weekDays(anchor).map((day) => {
        const key = toDayKey(day);
        const due = byDay.get(key) ?? [];
        const planned = blocks.filter((b) => b.date === key && assignmentById.has(b.assignmentId));
        const isToday = isSameDay(day, now);
        const note = notesByDay.get(key);
        const headingId = `week-${key}`;

        return (
          <section key={key} className={`week-col ${isToday ? 'is-today' : ''} ${note?.kind === 'break' ? 'is-break' : ''}`} aria-labelledby={headingId}>
            <h2 className="week-col-head" id={headingId}>
              <span>{format(day, 'EEE')}</span> <strong>{format(day, 'd')}</strong>
              {isToday && <span className="day-tag">Today</span>}
            </h2>
            <div className="week-col-body">
              {note?.label && <p className="day-note mb-2">{note.label}</p>}
              {due.length > 0 && (
                <>
                  <h3 className="section-label">Due</h3>
                  {due.map((a) => (
                    <AssignmentChip
                      key={a.id}
                      variant="card"
                      assignment={a}
                      course={courseById.get(a.courseId)}
                      now={now}
                      onOpen={onOpen}
                      selected={a.id === selectedId}
                    />
                  ))}
                </>
              )}
              {planned.length > 0 && (
                <>
                  <h3 className="section-label">Planned work</h3>
                  {planned.map((b) => {
                    const a = assignmentById.get(b.assignmentId)!;
                    return <PlannedChip key={b.id} block={b} assignment={a} course={courseById.get(a.courseId)} onOpen={onOpen} />;
                  })}
                </>
              )}
              {due.length === 0 && planned.length === 0 && <p className="text-body-secondary small mb-0">Nothing due</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
