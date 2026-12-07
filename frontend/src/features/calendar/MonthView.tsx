import { format, isSameDay, isSameMonth } from 'date-fns';
import { OverlayTrigger, Popover } from 'react-bootstrap';
import { monthGridDays, toDayKey } from '../../lib/dates';
import { groupByDay } from '../../lib/grouping';
import type { CalendarViewProps } from './CalendarPage';
import { AssignmentChip } from './shared';

const MAX_VISIBLE = 3;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function MonthView({ anchor, now, assignments, courseById, notesByDay, selectedId, onOpen, onShowWeek }: CalendarViewProps) {
  const days = monthGridDays(anchor);
  const byDay = groupByDay(assignments);

  return (
    <div className="month">
      <div className="month-head" aria-hidden="true">
        {WEEKDAYS.map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div className="month-grid">
        {days.map((day) => {
          const key = toDayKey(day);
          const items = byDay.get(key) ?? [];
          const note = notesByDay.get(key);
          const isToday = isSameDay(day, now);
          const outside = !isSameMonth(day, anchor);
          const chip = (a: (typeof items)[number]) => (
            <AssignmentChip key={a.id} assignment={a} course={courseById.get(a.courseId)} now={now} onOpen={onOpen} selected={a.id === selectedId} />
          );

          return (
            <section
              key={key}
              className={['month-cell', outside && 'is-outside', isToday && 'is-today', note?.kind === 'break' && 'is-break'].filter(Boolean).join(' ')}
              aria-label={`${format(day, 'EEEE, MMMM d')}${isToday ? ', today' : ''}${items.length ? `, ${items.length} due` : ''}`}
            >
              <div className="month-cell-head">
                <button type="button" className="day-num" onClick={() => onShowWeek(day)} aria-label={`Show the week of ${format(day, 'MMMM d')}`}>
                  {format(day, 'd')}
                </button>
                {isToday && <span className="day-tag">Today</span>}
                {note?.label && <span className="day-note">{note.label}</span>}
              </div>
              <div className="month-cell-items">
                {items.slice(0, MAX_VISIBLE).map(chip)}
                {items.length > MAX_VISIBLE && (
                  <OverlayTrigger
                    trigger="click"
                    rootClose
                    placement="auto"
                    overlay={
                      <Popover className="day-popover">
                        <Popover.Header as="h3">{format(day, 'EEEE, MMM d')}</Popover.Header>
                        <Popover.Body className="d-grid gap-1">{items.map(chip)}</Popover.Body>
                      </Popover>
                    }
                  >
                    <button type="button" className="more-btn">
                      +{items.length - MAX_VISIBLE} more
                    </button>
                  </OverlayTrigger>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
