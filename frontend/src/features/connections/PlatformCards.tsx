import { Button, Spinner } from 'react-bootstrap';
import type { ConnectablePlatformId, Connection } from '../../api/types';
import { PLATFORMS } from '../../lib/platforms';

export function PlatformCard({
  platform,
  connection,
  pending,
  onConnect,
  onDisconnect,
}: {
  platform: ConnectablePlatformId;
  connection: Connection | undefined;
  pending: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}) {
  const info = PLATFORMS[platform];
  const headingId = `platform-${platform}-name`;

  return (
    <article className={`platform-card ${connection ? 'is-connected' : ''}`} aria-labelledby={headingId}>
      <div className="platform-card-head">
        <span className="platform-logo" aria-hidden="true">
          {info.abbr}
        </span>
        <div>
          <h3 className="h5 mb-0" id={headingId}>
            {info.name}
          </h3>
          <div className="text-body-secondary small">{info.host}</div>
        </div>
      </div>
      <p className="platform-card-text">
        {connection ? (
          <>
            Syncing <strong>{connection.total} assignments</strong>
            {connection.courses.length > 0 && <> from {connection.courses.map((c) => c.code).join(', ')}</>}.
          </>
        ) : (
          <>
            Paste your Canvas calendar feed link. Assignment names, due dates and descriptions. Read-only.
          </>
        )}
      </p>
      <div className="platform-card-foot">
        {connection ? (
          <>
            <span className="status-pill status-connected">
              ✓ Connected
            </span>
            <Button variant="outline-dark" size="sm" onClick={onDisconnect} aria-label={`Disconnect ${info.name}`}>
              Disconnect
            </Button>
          </>
        ) : (
          <>
            <span className="status-pill status-idle">
              {pending ? 'Connecting…' : 'Not connected'}
            </span>
            <Button size="sm" onClick={onConnect} disabled={pending}>
              {pending && <Spinner size="sm" className="me-2" aria-hidden="true" />}
              Connect {info.name}
            </Button>
          </>
        )}
      </div>
    </article>
  );
}
