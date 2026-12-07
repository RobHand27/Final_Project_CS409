import type { CSSProperties } from 'react';
import { format } from 'date-fns';
import type { Assignment, Course, PlannedBlock } from '../../api/types';
import { PlatformBadge } from '../../components/ui';
import { useToast } from '../../components/ToastProvider';
import { formatHours, formatTime } from '../../lib/dates';
import { isOverdue } from '../../lib/grouping';
import { useUpdateAssignment } from '../../queries/domain';

export const courseStyle = (course: Course | undefined) => ({ '--course-color': course?.color ?? '#888' }) as CSSProperties;

export function describeAssignment(a: Assignment, course: Course | undefined, now: Date): string {
  const status = a.status === 'done' ? 'done' : isOverdue(a, now) ? 'overdue' : 'to do';
  const verb = a.kind === 'assignment' ? 'due' : 'on';
  return `${course?.code ?? ''} ${a.title}, ${verb} ${format(new Date(a.dueAt), 'EEEE MMMM d, h:mm a')}, ${status}`;
}

/** Compact item used in the month grid and week columns. */
export function AssignmentChip({
  assignment: a,
  course,
  now,
  onOpen,
  variant = 'chip',
  selected = false,
}: {
  assignment: Assignment;
  course: Course | undefined;
  now: Date;
  onOpen: (id: string) => void;
  variant?: 'chip' | 'card';
  selected?: boolean;
}) {
  const overdue = isOverdue(a, now);
  const classes = [
    'assignment-chip',
    `assignment-${variant}`,
    a.status === 'done' && 'is-done',
    overdue && 'is-overdue',
    a.kind !== 'assignment' && 'is-event',
    selected && 'is-selected',
  ]
    .filter(Boolean)
    .join(' ');
  const time = formatTime(new Date(a.dueAt));

  return (
    <button type="button" className={classes} style={courseStyle(course)} onClick={() => onOpen(a.id)} aria-label={describeAssignment(a, course, now)}>
      {variant === 'chip' ? (
        <>
          <span className="chip-line">
            <span className="chip-course" title={course?.code}>
              {course?.code}
            </span>
            <span className="chip-time">{overdue ? 'late' : time}</span>
            <PlatformBadge platform={a.platform} className="ms-auto" />
          </span>
          <span className="chip-title">{a.title}</span>
        </>
      ) : (
        <>
          <span className="chip-line">
            <span className="chip-time">{time}</span>
            <PlatformBadge platform={a.platform} />
          </span>
          <span className="chip-title">{a.title}</span>
          <span className="chip-meta">
            {course?.code}
            {a.estimateHours > 0 && <> · {formatHours(a.estimateHours, true)}</>}
          </span>
          {overdue && <span className="chip-flag">overdue</span>}
        </>
      )}
    </button>
  );
}

export function PlannedChip({
  block,
  assignment,
  course,
  onOpen,
}: {
  block: PlannedBlock;
  assignment: Assignment;
  course: Course | undefined;
  onOpen: (id: string) => void;
}) {
  return (
    <button
      type="button"
      className="planned-chip"
      style={courseStyle(course)}
      onClick={() => onOpen(assignment.id)}
      aria-label={`Planned: ${formatHours(block.hours)} on ${course?.code ?? ''} ${assignment.title}`}
    >
      <span className="chip-title">
        <span aria-hidden="true">✎ </span>
        {assignment.title}
      </span>
      <span className="chip-meta">
        {course?.code} · {formatHours(block.hours)}
      </span>
    </button>
  );
}

/** Toggles done/to-do optimistically and offers Undo. */
export function useToggleDone() {
  const update = useUpdateAssignment();
  const toast = useToast();
  return (a: Assignment) => {
    const next = a.status === 'done' ? 'todo' : 'done';
    update.mutate(
      { id: a.id, status: next },
      { onError: () => toast({ message: `Couldn’t update “${a.title}”. Please try again.`, variant: 'danger' }) },
    );
    toast({
      message: next === 'done' ? `Marked “${a.title}” as done.` : `Moved “${a.title}” back to to do.`,
      action: { label: 'Undo', onClick: () => update.mutate({ id: a.id, status: a.status }) },
    });
  };
}
