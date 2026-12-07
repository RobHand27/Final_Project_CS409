import { useMemo, useState } from 'react';
import { addDays, format, isAfter, isSameDay, isSameMonth, startOfDay } from 'date-fns';
import { Alert, Button, ProgressBar, Spinner } from 'react-bootstrap';
import { useNavigate, useSearchParams } from 'react-router';
import type { Assignment, Course, PlanSettings, PlanSuggestion, PlannedBlock } from '../../api/types';
import { errorMessage } from '../../api/client';
import { Topbar } from '../../components/Topbar';
import { useToast } from '../../components/ToastProvider';
import { EmptyState, FullPageSpinner, HourStepper, QueryError } from '../../components/ui';
import { daysBetween, formatHours, formatTime, parseDayKey, toDayKey } from '../../lib/dates';
import { useDocumentTitle, useLocalStorage, useNow } from '../../lib/hooks';
import { LOOKAHEAD_DAYS, PLAN_DAYS, canMoveBlock, capacityFor, hoursOnDay, moveBlock, plannableAssignments, removeBlock } from '../../lib/planner';
import { useAssignments, useCommitPlan, useCourses, usePlanBlocks, useSuggestPlan } from '../../queries/domain';
import { courseStyle } from '../calendar/shared';

export function StudyPlanPage() {
  useDocumentTitle('Study plan');
  const now = useNow(60_000);
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const focusId = params.get('focus');

  const assignments = useAssignments();
  const courses = useCourses();
  const existingBlocks = usePlanBlocks();
  const suggest = useSuggestPlan();
  const commit = useCommitPlan();

  const [settings, setSettings] = useLocalStorage<PlanSettings>('duely-plan-settings', { weekdayHours: 3, weekendHours: 5 });
  const [draft, setDraft] = useState<PlanSuggestion | null>(null);

  const today = startOfDay(now);
  const windowEnd = addDays(today, PLAN_DAYS - 1);
  const range = `${format(today, 'MMM d')} – ${format(windowEnd, isSameMonth(today, windowEnd) ? 'd' : 'MMM d')}`;

  const upcoming = useMemo(() => plannableAssignments(assignments.data ?? [], now), [assignments.data, now]);
  const totalHours = upcoming.reduce((sum, a) => sum + a.estimateHours, 0);
  const assignmentById = useMemo(() => new Map((assignments.data ?? []).map((a) => [a.id, a])), [assignments.data]);
  const courseById = useMemo(() => new Map((courses.data ?? []).map((c) => [c.id, c])), [courses.data]);
  const alreadyPlanned = (existingBlocks.data ?? []).filter((b) => b.date >= toDayKey(today) && b.date <= toDayKey(windowEnd));
  const focused = focusId ? assignmentById.get(focusId) : undefined;

  const settingsChanged =
    draft !== null && (draft.settings.weekdayHours !== settings.weekdayHours || draft.settings.weekendHours !== settings.weekendHours);

  const runSuggest = () =>
    suggest.mutate(settings, {
      onSuccess: setDraft,
      onError: (err) => toast({ message: `Couldn’t make a plan. ${errorMessage(err)}`, variant: 'danger' }),
    });

  const addToCalendar = () => {
    if (!draft) return;
    commit.mutate(
      { from: draft.from, to: draft.to, blocks: draft.blocks },
      {
        onSuccess: () => {
          setDraft(null);
          toast({ message: 'Plan added. Your study time now shows under “Planned work” in the week view.' });
          navigate('/calendar/week');
        },
        onError: (err) => toast({ message: `Couldn’t save the plan. ${errorMessage(err)}`, variant: 'danger' }),
      },
    );
  };

  const settingsControls = (
    <div className="plan-settings">
      <span className="text-body-secondary small">Hours you can study per day:</span>
      <span className="plan-setting">
        <span>Weekdays</span>
        <HourStepper label="weekday study hours" value={settings.weekdayHours} min={0} max={12} onChange={(v) => setSettings((s) => ({ ...s, weekdayHours: v }))} />
      </span>
      <span className="plan-setting">
        <span>Weekends</span>
        <HourStepper label="weekend study hours" value={settings.weekendHours} min={0} max={12} onChange={(v) => setSettings((s) => ({ ...s, weekendHours: v }))} />
      </span>
    </div>
  );

  let body;
  if (assignments.isPending || courses.isPending) body = <FullPageSpinner label="Loading your assignments…" />;
  else if (assignments.isError) body = <QueryError error={assignments.error} onRetry={() => assignments.refetch()} what="your assignments" />;
  else if (!draft) {
    body =
      upcoming.length === 0 ? (
        <EmptyState title={`Nothing due in the next ${LOOKAHEAD_DAYS} days`}>
          <p className="text-body-secondary mb-0">When new assignments show up, Duely can suggest which days to work on them.</p>
        </EmptyState>
      ) : (
        <section className="plan-intro" aria-labelledby="plan-intro-title">
          <h2 className="h5" id="plan-intro-title">
            You have {upcoming.length} {upcoming.length === 1 ? 'assignment' : 'assignments'} due in the next {LOOKAHEAD_DAYS} days, about{' '}
            {formatHours(totalHours)} of work.
          </h2>
          <p className="text-body-secondary">
            Duely spreads that work across the days before each due date. It uses the due dates and a time estimate read from each assignment
            description. You can move or remove anything it suggests.
          </p>
          {focused && (
            <Alert variant="info" className="py-2">
              The suggestion will highlight <strong>{focused.title}</strong>.
            </Alert>
          )}
          {alreadyPlanned.length > 0 && (
            <p className="small">
              You already have {formatHours(alreadyPlanned.reduce((s, b) => s + b.hours, 0))} planned for these days. A new plan replaces it.
            </p>
          )}
          {settingsControls}
          <Button size="lg" className="mt-3" onClick={runSuggest} disabled={suggest.isPending}>
            {suggest.isPending && <Spinner size="sm" className="me-2" aria-hidden="true" />}
            {suggest.isPending ? 'Making a plan…' : `Suggest a plan for ${range}`}
          </Button>
        </section>
      );
  } else {
    body = (
      <>
        <div className="plan-banner" role="status">
          <span className="flex-grow-1">This is a suggestion. Adjust it, then add it to your calendar.</span>
          <Button variant="outline-dark" onClick={() => setDraft(null)} disabled={commit.isPending}>
            Discard
          </Button>
          <Button onClick={addToCalendar} disabled={commit.isPending || draft.blocks.length === 0}>
            {commit.isPending && <Spinner size="sm" className="me-2" aria-hidden="true" />}
            Add plan to calendar
          </Button>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-3 mb-3">
          {settingsControls}
          <Button variant={settingsChanged ? 'primary' : 'outline-dark'} onClick={runSuggest} disabled={suggest.isPending}>
            {suggest.isPending && <Spinner size="sm" className="me-2" aria-hidden="true" />}
            Suggest again
          </Button>
          {settingsChanged && <span className="small text-body-secondary">Hours changed. Suggest again to use them.</span>}
        </div>
        <PlanBoard
          plan={draft}
          now={now}
          focusId={focusId}
          assignmentById={assignmentById}
          courseById={courseById}
          onChange={setDraft}
        />
        <PlanOverflow plan={draft} assignmentById={assignmentById} />
      </>
    );
  }

  return (
    <>
      <Topbar>
        <h1 className="page-title">Study plan</h1>
        <span className="text-body-secondary d-none d-sm-inline">{range}</span>
      </Topbar>
      <main className="page-body">{body}</main>
    </>
  );
}

function dueLabel(a: Assignment): string {
  const due = new Date(a.dueAt);
  return `due ${format(due, 'EEE')} ${formatTime(due)}`;
}

function PlanBoard({
  plan,
  now,
  focusId,
  assignmentById,
  courseById,
  onChange,
}: {
  plan: PlanSuggestion;
  now: Date;
  focusId: string | null;
  assignmentById: Map<string, Assignment>;
  courseById: Map<string, Course>;
  onChange: (plan: PlanSuggestion) => void;
}) {
  const days = daysBetween(parseDayKey(plan.from)!, parseDayKey(plan.to)!);

  const card = (b: PlannedBlock) => {
    const a = assignmentById.get(b.assignmentId);
    if (!a) return null;
    const course = courseById.get(a.courseId);
    const canEarlier = canMoveBlock(plan, b, -1, a, now);
    const canLater = canMoveBlock(plan, b, 1, a, now);
    return (
      <li key={b.id} className={`plan-block ${b.assignmentId === focusId ? 'is-focused' : ''}`} style={courseStyle(course)}>
        <div className="fw-semibold">{a.title}</div>
        <div className="small">
          {course?.code} · <strong>{formatHours(b.hours)}</strong>
        </div>
        <div className="small text-body-secondary">{dueLabel(a)}</div>
        <div className="plan-block-actions">
          <button
            type="button"
            onClick={() => onChange(moveBlock(plan, b.id, -1))}
            disabled={!canEarlier}
            aria-label={`Move ${a.title} one day earlier`}
            title={canEarlier ? 'One day earlier' : 'Can’t move earlier'}
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => onChange(moveBlock(plan, b.id, 1))}
            disabled={!canLater}
            aria-label={`Move ${a.title} one day later`}
            title={canLater ? 'One day later' : 'Can’t move past the due date'}
          >
            ›
          </button>
          <button type="button" className="ms-auto" onClick={() => onChange(removeBlock(plan, b.id))} aria-label={`Remove ${a.title} from this day`} title="Remove">
            ✕
          </button>
        </div>
      </li>
    );
  };

  return (
    <div className="plan-board">
      {days.map((day) => {
        const key = toDayKey(day);
        const cap = capacityFor(day, plan.settings);
        const used = hoursOnDay(plan.blocks, key);
        const over = used > cap;
        const dayBlocks = plan.blocks.filter((b) => b.date === key);
        return (
          <section key={key} className="plan-day" aria-labelledby={`plan-${key}`}>
            <header className="plan-day-head">
              <h2 className="h6 mb-1" id={`plan-${key}`}>
                {format(day, 'EEE d')} {isSameDay(day, now) && <span className="text-body-secondary fw-normal">Today</span>}
              </h2>
              <ProgressBar
                now={cap > 0 ? Math.min(100, (used / cap) * 100) : used > 0 ? 100 : 0}
                variant={over ? 'danger' : 'dark'}
                className="plan-capacity"
                aria-label={`${formatHours(used)} of ${formatHours(cap)} planned`}
              />
              <div className={`small ${over ? 'text-danger fw-semibold' : 'text-body-secondary'}`}>
                {formatHours(used)} of {formatHours(cap)}
                {over && ' · over your limit'}
              </div>
            </header>
            {dayBlocks.length > 0 ? <ul className="list-unstyled plan-day-blocks">{dayBlocks.map(card)}</ul> : <p className="small text-body-secondary p-2 mb-0">Free</p>}
          </section>
        );
      })}
    </div>
  );
}

function PlanOverflow({ plan, assignmentById }: { plan: PlanSuggestion; assignmentById: Map<string, Assignment> }) {
  const end = parseDayKey(plan.to)!;
  const later: string[] = [];
  const tooTight: string[] = [];
  for (const o of plan.overflow) {
    const a = assignmentById.get(o.assignmentId);
    if (!a) continue;
    const due = new Date(a.dueAt);
    const text = `${a.title} (${formatHours(o.hours)} left, due ${format(due, 'EEE, MMM d')})`;
    (isAfter(due, addDays(end, 1)) ? later : tooTight).push(text);
  }
  return (
    <div className="mt-3 small">
      {later.length > 0 && (
        <p className="text-body-secondary mb-1">
          Continues after {format(end, 'EEE, MMM d')}: {later.join('; ')}.
        </p>
      )}
      {tooTight.length > 0 && (
        <Alert variant="warning" className="py-2">
          Not enough time before these are due: {tooTight.join('; ')}. Try more study hours per day.
        </Alert>
      )}
    </div>
  );
}
