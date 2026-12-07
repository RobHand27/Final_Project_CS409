import { useMemo } from 'react';
import { addMonths, addWeeks, endOfWeek, format, isSameMonth, isSameYear, startOfDay, startOfWeek } from 'date-fns';
import { Button, ButtonGroup } from 'react-bootstrap';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import type { Assignment, CalendarNote, Course, PlannedBlock } from '../../api/types';
import { Topbar } from '../../components/Topbar';
import { FullPageSpinner, QueryError } from '../../components/ui';
import { parseDayKey, toDayKey } from '../../lib/dates';
import { useDocumentTitle, useNow } from '../../lib/hooks';
import { useAssignments, useCalendarNotes, useConnections, useCourses, usePlanBlocks } from '../../queries/domain';
import { useFilters } from '../../state/FiltersContext';
import { AssignmentDetail } from './AssignmentDetail';
import { ListView } from './ListView';
import { MonthView } from './MonthView';
import { WeekView } from './WeekView';

const VIEWS = ['month', 'week', 'list'] as const;
type View = (typeof VIEWS)[number];
const VIEW_LABELS: Record<View, string> = { month: 'Month', week: 'Week', list: 'List' };

export interface CalendarViewProps {
  anchor: Date;
  now: Date;
  assignments: Assignment[];
  courseById: Map<string, Course>;
  notesByDay: Map<string, CalendarNote>;
  blocks: PlannedBlock[];
  selectedId: string | null;
  onOpen: (id: string) => void;
  onShowWeek: (day: Date) => void;
}

function weekTitle(anchor: Date): string {
  const start = startOfWeek(anchor);
  const end = endOfWeek(anchor);
  if (!isSameYear(start, end)) return `${format(start, 'MMM d, yyyy')} – ${format(end, 'MMM d, yyyy')}`;
  if (!isSameMonth(start, end)) return `${format(start, 'MMM d')} – ${format(end, 'MMM d, yyyy')}`;
  return `${format(start, 'MMM d')} – ${format(end, 'd, yyyy')}`;
}

export function CalendarPage() {
  const { view: viewParam } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const now = useNow(60_000);
  const filters = useFilters();

  const assignments = useAssignments();
  const courses = useCourses();
  const notes = useCalendarNotes();
  const blocks = usePlanBlocks();
  const connections = useConnections();

  const view = (VIEWS as readonly string[]).includes(viewParam ?? '') ? (viewParam as View) : null;
  const anchor = parseDayKey(params.get('date')) ?? startOfDay(now);
  const selectedId = params.get('a');
  const title = view === 'month' ? format(anchor, 'MMMM yyyy') : view === 'week' ? weekTitle(anchor) : 'Upcoming';
  useDocumentTitle(view ? `${title} · Calendar` : 'Calendar');

  const visible = useMemo(() => filters.apply(assignments.data ?? []), [filters, assignments.data]);
  const courseById = useMemo(() => new Map((courses.data ?? []).map((c) => [c.id, c])), [courses.data]);
  const notesByDay = useMemo(() => new Map((notes.data ?? []).map((n) => [n.date, n])), [notes.data]);

  if (!view) return <Navigate to="/calendar/month" replace />;

  const withParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    return next;
  };

  const onOpen = (id: string) => navigate({ search: `?${withParams({ a: id })}` }, { state: { panelFromApp: true } });
  const onClose = () => {
    // If the panel was opened in the app, go back so the Back button doesn't reopen it
    if ((location.state as { panelFromApp?: boolean } | null)?.panelFromApp) navigate(-1);
    else setParams(withParams({ a: null }), { replace: true });
  };
  const shift = (dir: 1 | -1) => {
    const next = view === 'month' ? addMonths(anchor, dir) : addWeeks(anchor, dir);
    setParams(withParams({ date: toDayKey(next), a: null }), { replace: true });
  };
  const onShowWeek = (day: Date) => navigate(`/calendar/week?date=${toDayKey(day)}`);
  const viewHref = (v: View) => {
    const next = withParams({ a: null });
    return `/calendar/${v}${next.size ? `?${next}` : ''}`;
  };

  const selected = selectedId ? assignments.data?.find((a) => a.id === selectedId) : undefined;
  const noConnections = connections.data?.length === 0 && (assignments.data?.length ?? 0) === 0;

  const viewProps: CalendarViewProps = {
    anchor,
    now,
    assignments: visible,
    courseById,
    notesByDay,
    blocks: blocks.data ?? [],
    selectedId,
    onOpen,
    onShowWeek,
  };

  return (
    <>
      <Topbar>
        {view !== 'list' && (
          <ButtonGroup aria-label="Change dates">
            <Button variant="outline-dark" onClick={() => shift(-1)} aria-label={`Previous ${view}`}>
              ‹
            </Button>
            <Button variant="outline-dark" onClick={() => setParams(withParams({ date: null, a: null }), { replace: true })}>
              Today
            </Button>
            <Button variant="outline-dark" onClick={() => shift(1)} aria-label={`Next ${view}`}>
              ›
            </Button>
          </ButtonGroup>
        )}
        <h1 className="page-title" aria-live="polite">
          {title}
        </h1>
        <nav className="btn-group view-switch" aria-label="Calendar view">
          {VIEWS.map((v) => (
            <Link key={v} to={viewHref(v)} className={`btn ${v === view ? 'btn-dark' : 'btn-outline-dark'}`} aria-current={v === view ? 'page' : undefined}>
              {VIEW_LABELS[v]}
            </Link>
          ))}
        </nav>
      </Topbar>

      <main className="page-body calendar-body">
        {noConnections && (
          <div className="alert alert-info d-flex flex-wrap align-items-center gap-2">
            <span className="flex-grow-1">No platforms connected yet, so there’s nothing on your calendar.</span>
            <Link to="/connections" className="btn btn-primary btn-sm">
              Connect platforms
            </Link>
          </div>
        )}
        {assignments.isPending || courses.isPending ? (
          <FullPageSpinner label="Loading your assignments…" />
        ) : assignments.isError ? (
          <QueryError error={assignments.error} onRetry={() => assignments.refetch()} what="your assignments" />
        ) : view === 'month' ? (
          <MonthView {...viewProps} />
        ) : view === 'week' ? (
          <WeekView {...viewProps} />
        ) : (
          <ListView {...viewProps} />
        )}
      </main>

      {selected && (
        <AssignmentDetail
          key={selected.id}
          assignment={selected}
          course={courseById.get(selected.courseId)}
          blocks={(blocks.data ?? []).filter((b) => b.assignmentId === selected.id)}
          now={now}
          onClose={onClose}
        />
      )}
    </>
  );
}
