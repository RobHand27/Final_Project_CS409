import { useState } from 'react';
import { format } from 'date-fns';
import { Button, Offcanvas } from 'react-bootstrap';
import { Link } from 'react-router';
import type { Assignment, Course, PlannedBlock } from '../../api/types';
import { PlainDescription, RichDescription } from '../../components/RichDescription';
import { HourStepper, PlatformBadge } from '../../components/ui';
import { formatHours, parseDayKey, relativeDay } from '../../lib/dates';
import { isOverdue } from '../../lib/grouping';
import { useDebouncedCallback } from '../../lib/hooks';
import { PLATFORMS } from '../../lib/platforms';
import { useUpdateAssignment } from '../../queries/domain';
import { courseStyle, useToggleDone } from './shared';

export function AssignmentDetail({
  assignment: a,
  course,
  blocks,
  now,
  onClose,
}: {
  assignment: Assignment;
  course: Course | undefined;
  blocks: PlannedBlock[];
  now: Date;
  onClose: () => void;
}) {
  const update = useUpdateAssignment();
  const toggleDone = useToggleDone();
  const [estimate, setEstimate] = useState(a.estimateHours);
  const saveEstimate = useDebouncedCallback((hours: number) => update.mutate({ id: a.id, estimateHours: hours }), 600);

  const due = new Date(a.dueAt);
  const overdue = isOverdue(a, now);
  const platform = PLATFORMS[a.platform];
  const done = a.status === 'done';
  const sortedBlocks = [...blocks].sort((x, y) => x.date.localeCompare(y.date));

  return (
    <Offcanvas show onHide={onClose} placement="end" className="detail-panel" aria-labelledby="detail-title">
      <Offcanvas.Header closeButton closeLabel="Close details" className="detail-head" style={courseStyle(course)}>
        <div>
          <div className="text-body-secondary small">
            {course?.code} · {course?.title}
          </div>
          <Offcanvas.Title as="h2" id="detail-title" className="h4 mb-0">
            {a.title}
          </Offcanvas.Title>
        </div>
      </Offcanvas.Header>

      <Offcanvas.Body className="detail-body">
        <dl className="detail-facts">
          <dt>{a.kind === 'assignment' ? 'Due' : 'When'}</dt>
          <dd>
            <strong>{format(due, 'EEE, MMM d, h:mm a')}</strong>{' '}
            <span className={`pill ${overdue ? 'pill-danger' : ''}`}>{overdue ? 'overdue' : relativeDay(due, now)}</span>
          </dd>

          <dt>From</dt>
          <dd className="d-flex align-items-center gap-2">
            <PlatformBadge platform={a.platform} /> {platform.name}
            {a.source && <span className="text-body-secondary small">page {a.source.page}</span>}
          </dd>

          <dt id="estimate-label">Time needed</dt>
          <dd>
            <HourStepper
              label="time needed"
              value={estimate}
              approx
              min={0}
              max={40}
              step={estimate < 1 ? 0.5 : 1}
              onChange={(v) => {
                setEstimate(v);
                saveEstimate(v);
              }}
            />
            <div className="small text-body-secondary mt-1">Estimated from the description. Adjust it to improve your study plan.</div>
          </dd>

          <dt>Status</dt>
          <dd>
            <span className={`pill ${done ? 'pill-success' : overdue ? 'pill-danger' : ''}`}>{done ? 'Done' : overdue ? 'Late' : 'To do'}</span>
          </dd>
        </dl>

        {(a.descriptionHtml || a.description) && (
          <section className="mb-4">
            <h3 className="section-label">{a.source ? 'From the syllabus' : 'Description'}</h3>
            {a.descriptionHtml ? (
              <RichDescription html={a.descriptionHtml} baseUrl={`https://${platform.host}/`} />
            ) : (
              <PlainDescription text={a.source ? `“${a.description}”` : a.description} />
            )}
          </section>
        )}

        {!done && (
          <section>
            <h3 className="section-label">Planned work</h3>
            {sortedBlocks.length > 0 ? (
              <ul className="list-unstyled mb-2">
                {sortedBlocks.map((b) => (
                  <li key={b.id}>
                    <span aria-hidden="true">✎ </span>
                    {format(parseDayKey(b.date)!, 'EEE, MMM d')} · {formatHours(b.hours)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body-secondary">
                Not planned yet. <Link to={`/plan?focus=${encodeURIComponent(a.id)}`}>Suggest study days</Link>
              </p>
            )}
          </section>
        )}
      </Offcanvas.Body>

      <div className="detail-actions">
        {a.url && (
          <a className="btn btn-primary btn-lg w-100" href={a.url} target="_blank" rel="noopener noreferrer">
            Open on {platform.name} <span aria-hidden="true">↗</span>
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
        )}
        <Button variant="outline-dark" className="w-100" onClick={() => toggleDone(a)}>
          {done ? 'Mark as to do' : '✓ Mark as done'}
        </Button>
      </div>
    </Offcanvas>
  );
}
