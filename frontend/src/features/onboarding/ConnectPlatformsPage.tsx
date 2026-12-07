import { Button } from 'react-bootstrap';
import { Link, useNavigate } from 'react-router';
import { useCurrentUser } from '../../components/guards';
import { BrandMark, FullPageSpinner, QueryError } from '../../components/ui';
import { useDocumentTitle } from '../../lib/hooks';
import { CONNECTABLE_PLATFORMS } from '../../lib/platforms';
import { PlannedPlatformCards, PlatformCard } from '../connections/PlatformCards';
import { useConnectFlow } from '../connections/useConnectFlow';

const STEPS = ['Create account', 'Connect platforms', 'Your calendar'];

function Stepper({ current }: { current: number }) {
  return (
    <ol className="stepper" aria-label="Setup progress">
      {STEPS.map((label, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'todo';
        return (
          <li key={label} className={`stepper-step is-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="stepper-dot" aria-hidden="true">
              {state === 'done' ? '✓' : i + 1}
            </span>
            <span>
              {label}
              {state === 'done' && <span className="visually-hidden"> (done)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function ConnectPlatformsPage() {
  useDocumentTitle('Connect platforms');
  const user = useCurrentUser();
  const navigate = useNavigate();
  const flow = useConnectFlow();
  const firstName = user.name.split(' ')[0] || 'there';
  const connectedCount = flow.connections.data?.length ?? 0;

  return (
    <div className="onboarding">
      <div className="onboarding-inner">
        <div className="mb-4">
          <BrandMark />
        </div>
        <Stepper current={1} />
        <h1 className="h2 mt-4">Where are your assignments, {firstName}?</h1>
        <p className="lead-text">
          Connect each platform your courses use. Canvas connects by pasting your Canvas calendar feed link; we’ll show you where to find it.
          Duely only reads assignment names, due dates and descriptions. You can add or remove platforms later.
        </p>

        {flow.connections.isPending ? (
          <FullPageSpinner label="Loading platforms…" />
        ) : flow.connections.isError ? (
          <QueryError error={flow.connections.error} onRetry={() => flow.connections.refetch()} what="your platforms" />
        ) : (
          <div className="platform-grid">
            {CONNECTABLE_PLATFORMS.map((p) => (
              <PlatformCard
                key={p}
                platform={p}
                connection={flow.connections.data?.find((c) => c.platform === p)}
                pending={flow.pendingPlatform === p}
                onConnect={() => flow.start(p)}
                onDisconnect={() => flow.requestDisconnect(p)}
              />
            ))}
            <PlannedPlatformCards />
          </div>
        )}

        <div className="onboarding-footer">
          <span className="text-body-secondary" aria-live="polite">
            {connectedCount} of {CONNECTABLE_PLATFORMS.length} connected
          </span>
          <Link to="/calendar/month">Skip for now</Link>
          <Button size="lg" disabled={connectedCount === 0} onClick={() => navigate('/calendar/month')}>
            Continue to my calendar →
          </Button>
        </div>
      </div>
      {flow.modals}
    </div>
  );
}
