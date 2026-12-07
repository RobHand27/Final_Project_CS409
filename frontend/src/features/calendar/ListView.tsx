import { format } from 'date-fns';
import { Form } from 'react-bootstrap';
import type { Assignment } from '../../api/types';
import { PlatformBadge } from '../../components/ui';
import { formatHours, formatTime, parseDayKey, relativeDay } from '../../lib/dates';
import { groupForList } from '../../lib/grouping';
import { PLATFORMS } from '../../lib/platforms';
import type { CalendarViewProps } from './CalendarPage';
import { courseStyle, useToggleDone } from './shared';

export function ListView({ now, assignments, courseById, onOpen }: CalendarViewProps) {
  const { overdue, days } = groupForList(assignments, now);
  const toggleDone = useToggleDone();

  const row = (a: Assignment) => {
    const course = courseById.get(a.courseId);
    const done = a.status === 'done';
    return (
      <li key={a.id} className={`list-row ${done ? 'is-done' : ''}`} style={courseStyle(course)}>
        <Form.Check
          className="list-row-check"
          id={`done-${a.id}`}
          checked={done}
          onChange={() => toggleDone(a)}
          aria-label={done ? `Mark ${a.title} as not done` : `Mark ${a.title} as done`}
        />
        <div className="list-row-main">
          <button type="button" className="list-row-title" onClick={() => onOpen(a.id)}>
            {a.title}
          </button>
          <div className="text-body-secondary small">
            {course?.code} · {course?.title}
          </div>
        </div>
        <PlatformBadge platform={a.platform} />
        <div className="list-row-when">
          <div>{formatTime(new Date(a.dueAt))}</div>
          {a.estimateHours > 0 && <div className="text-body-secondary">{formatHours(a.estimateHours, true)}</div>}
        </div>
        {a.url ? (
          <a className="btn btn-outline-dark btn-sm list-row-open" href={a.url} target="_blank" rel="noopener noreferrer">
            Open <span aria-hidden="true">↗</span>
            <span className="visually-hidden">
              {a.title} on {PLATFORMS[a.platform].name} (opens in a new tab)
            </span>
          </a>
        ) : (
          <span className="list-row-open" />
        )}
      </li>
    );
  };

  if (overdue.length === 0 && days.length === 0) {
    return (
      <div className="empty-state">
        <h2 className="h5">You’re all caught up</h2>
        <p className="mb-0 text-body-secondary">Nothing is due from today on. Check the sidebar filters if you expected to see something.</p>
      </div>
    );
  }

  return (
    <div className="list-view">
      {overdue.length > 0 && (
        <section aria-labelledby="list-overdue">
          <h2 className="list-heading is-overdue" id="list-overdue">
            Overdue
          </h2>
          <ul className="list-unstyled">{overdue.map(row)}</ul>
        </section>
      )}
      {days.map(({ key, items }) => {
        const date = parseDayKey(key)!;
        return (
          <section key={key} aria-labelledby={`list-${key}`}>
            <h2 className="list-heading" id={`list-${key}`}>
              {format(date, 'EEE, MMM d')} <span className="text-body-secondary fw-normal">{relativeDay(date, now)}</span>
            </h2>
            <ul className="list-unstyled">{items.map(row)}</ul>
          </section>
        );
      })}
    </div>
  );
}
