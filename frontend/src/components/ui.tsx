import type { ReactNode } from 'react';
import { Alert, Button, Spinner } from 'react-bootstrap';
import { Link } from 'react-router';
import type { Course, PlatformId } from '../api/types';
import { errorMessage } from '../api/client';
import { formatHours } from '../lib/dates';
import { PLATFORMS } from '../lib/platforms';

export function PlatformBadge({ platform, className = '' }: { platform: PlatformId; className?: string }) {
  const info = PLATFORMS[platform];
  return (
    <span className={`platform-badge ${className}`} title={info.name}>
      <span aria-hidden="true">{info.abbr}</span>
      <span className="visually-hidden">{info.name}</span>
    </span>
  );
}

export function CourseSwatch({ course }: { course: Pick<Course, 'color'> | undefined }) {
  return <span className="course-swatch" style={{ background: course?.color ?? '#999' }} aria-hidden="true" />;
}

export function FullPageSpinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="d-flex flex-column align-items-center justify-content-center gap-2 py-5 min-vh-50" role="status">
      <Spinner animation="border" />
      <span className="text-body-secondary">{label}</span>
    </div>
  );
}

export function InlineSpinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="d-flex align-items-center gap-2 text-body-secondary py-4" role="status">
      <Spinner animation="border" size="sm" />
      <span>{label}</span>
    </div>
  );
}

export function QueryError({ error, onRetry, what = 'this' }: { error: unknown; onRetry: () => void; what?: string }) {
  return (
    <Alert variant="danger" className="d-flex align-items-center gap-3 flex-wrap">
      <span className="flex-grow-1">
        Couldn’t load {what}. {errorMessage(error)}
      </span>
      <Button variant="outline-danger" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </Alert>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty-state">
      <h2 className="h5">{title}</h2>
      {children}
    </div>
  );
}

/** − value + control for hour amounts. */
export function HourStepper({
  value,
  onChange,
  label,
  min = 0,
  max = 24,
  step = 1,
  approx = false,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  min?: number;
  max?: number;
  step?: number;
  approx?: boolean;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v * 2) / 2));
  return (
    <div className="hour-stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(clamp(value - step))} disabled={value <= min} aria-label={`Decrease ${label}`}>
        −
      </button>
      <output aria-live="polite">{formatHours(value, approx)}</output>
      <button type="button" onClick={() => onChange(clamp(value + step))} disabled={value >= max} aria-label={`Increase ${label}`}>
        +
      </button>
    </div>
  );
}

/** Logo + wordmark. Pass `to` to make the whole thing a link (used in the app shell to return to the calendar). */
export function BrandMark({ size = 'md', to, onClick }: { size?: 'md' | 'lg'; to?: string; onClick?: () => void }) {
  const className = `brand ${size === 'lg' ? 'brand-lg' : ''}`;
  const content = (
    <>
      <span className="brand-mark" aria-hidden="true">
        D
      </span>
      <span>Duely</span>
    </>
  );
  if (to) {
    return (
      <Link to={to} onClick={onClick} className={className} aria-label="Duely, go to calendar">
        {content}
      </Link>
    );
  }
  return <span className={className}>{content}</span>;
}
