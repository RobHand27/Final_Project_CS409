import { createFileRoute } from '@tanstack/react-router';
import { useAppState } from '../../context/AppStateContext';
import { formatDate, sameDate, startOfWeek } from '../../utils/date';

export const Route = createFileRoute('/_app/calendar')({
  component: CalendarPage,
});

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;

function MonthView({
  visibleDate,
  currentDate,
}: {
  visibleDate: Date;
  currentDate: Date;
}) {
  const first = new Date(visibleDate.getFullYear(), visibleDate.getMonth(), 1);
  const gridStart = new Date(first);
  gridStart.setDate(first.getDate() - first.getDay());

  const days = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(gridStart);
    date.setDate(gridStart.getDate() + index);
    return date;
  });

  return (
    <div className="calendar-shell">
      <div className="month-grid">
        {WEEKDAYS.map((day) => (
          <div className="weekday" key={day}>
            {day}
          </div>
        ))}
        {days.map((date) => {
          const classes = [
            'day',
            date.getMonth() !== visibleDate.getMonth() ? 'out' : '',
            sameDate(date, currentDate) ? 'today' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <div className={classes} key={date.toISOString()}>
              <div className="day-num">{date.getDate()}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WeekView({ visibleDate }: { visibleDate: Date }) {
  const firstDay = startOfWeek(visibleDate);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(firstDay);
    date.setDate(firstDay.getDate() + index);
    return date;
  });

  return (
    <div className="calendar-shell">
      <div className="week-grid">
        {days.map((date) => (
          <div className="week-col" key={date.toISOString()}>
            <h4>
              {formatDate(date, {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              })}
            </h4>
          </div>
        ))}
      </div>
    </div>
  );
}

function ListView() {
  return (
    <div className="list-view">
      <div className="empty-state">
        <h3>No assignments yet</h3>
        <p>Connect a platform to see your upcoming assignments here.</p>
      </div>
    </div>
  );
}

function CalendarPage() {
  const { visibleDate, currentDate, currentView } = useAppState();

  if (currentView === 'month') {
    return <MonthView visibleDate={visibleDate} currentDate={currentDate} />;
  }
  if (currentView === 'week') {
    return <WeekView visibleDate={visibleDate} />;
  }
  return <ListView />;
}
