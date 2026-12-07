import { useState } from 'react';
import { Alert, Button, Modal, Spinner } from 'react-bootstrap';
import type { ConnectablePlatformId, Connection } from '../../api/types';
import { errorMessage } from '../../api/client';
import { ConfirmModal } from '../../components/ConfirmModal';
import { useToast } from '../../components/ToastProvider';
import { PLATFORMS } from '../../lib/platforms';
import { useConnectPlatform, useConnections, useDisconnectPlatform } from '../../queries/domain';

type Flow =
  | { stage: 'consent'; platform: ConnectablePlatformId }
  | { stage: 'result'; platform: ConnectablePlatformId; connection: Connection }
  | { stage: 'error'; platform: ConnectablePlatformId; message: string };

const MOCKED = import.meta.env.VITE_USE_MOCKS === 'true';

/** Consent → connect → result / error-with-retry, plus disconnect confirmation. Render `modals` once. */
export function useConnectFlow() {
  const connections = useConnections();
  const connect = useConnectPlatform();
  const disconnect = useDisconnectPlatform();
  const toast = useToast();
  const [flow, setFlow] = useState<Flow | null>(null);
  const [toDisconnect, setToDisconnect] = useState<ConnectablePlatformId | null>(null);

  const approve = async (platform: ConnectablePlatformId) => {
    try {
      const { connection } = await connect.mutateAsync(platform);
      setFlow({ stage: 'result', platform, connection });
    } catch (err) {
      setFlow({ stage: 'error', platform, message: errorMessage(err) });
    }
  };

  const confirmDisconnect = async () => {
    if (!toDisconnect) return;
    const name = PLATFORMS[toDisconnect].name;
    try {
      await disconnect.mutateAsync(toDisconnect);
      toast({ message: `${name} disconnected. Its assignments were removed from your calendar.` });
    } catch (err) {
      toast({ message: `Couldn’t disconnect ${name}. ${errorMessage(err)}`, variant: 'danger' });
    }
    setToDisconnect(null);
  };

  const close = () => setFlow(null);
  const pendingPlatform = connect.isPending ? connect.variables : undefined;
  const info = flow ? PLATFORMS[flow.platform] : undefined;
  const disconnecting = toDisconnect ? connections.data?.find((c) => c.platform === toDisconnect) : undefined;

  const modals = (
    <>
      <Modal show={flow?.stage === 'consent'} onHide={close} backdrop={connect.isPending ? 'static' : true} keyboard={!connect.isPending} centered>
        <Modal.Header closeButton={!connect.isPending}>
          <Modal.Title as="h2" className="h5">
            Connect {info?.name}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p className="mb-2">
            Duely will be able to <strong>read</strong>:
          </p>
          <ul>
            <li>your course list</li>
            <li>assignment names, due dates and descriptions</li>
          </ul>
          <p>
            Duely will <strong>not</strong> see grades or submissions, and cannot submit or change anything.
          </p>
          <div className="consent-box">
            You’ll sign in to {info?.name} and approve read-only access.
            {MOCKED && <div className="small text-body-secondary mt-1">This step is simulated by the mock API.</div>}
          </div>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={close} disabled={connect.isPending}>
            Cancel
          </Button>
          <Button onClick={() => flow && approve(flow.platform)} disabled={connect.isPending}>
            {connect.isPending && <Spinner size="sm" className="me-2" aria-hidden="true" />}
            {connect.isPending ? 'Connecting…' : 'Approve and connect'}
          </Button>
        </Modal.Footer>
      </Modal>

      <Modal show={flow?.stage === 'result'} onHide={close} centered>
        <Modal.Header closeButton>
          <Modal.Title as="h2" className="h5">
            <span aria-hidden="true">✓ </span>
            {info?.name} connected
          </Modal.Title>
        </Modal.Header>
        {flow?.stage === 'result' && (
          <Modal.Body>
            <p className="mb-2">
              Found <strong>{flow.connection.total} assignments</strong> in {flow.connection.courses.length}{' '}
              {flow.connection.courses.length === 1 ? 'course' : 'courses'}:
            </p>
            <ul>
              {flow.connection.courses.map((c) => (
                <li key={c.courseId}>
                  <strong>{c.code}</strong> · {c.count} assignments
                </li>
              ))}
            </ul>
            <p className="small text-body-secondary mb-0">They are on your calendar now and will refresh automatically.</p>
          </Modal.Body>
        )}
        <Modal.Footer>
          <Button onClick={close} autoFocus>
            Done
          </Button>
        </Modal.Footer>
      </Modal>

      <Modal show={flow?.stage === 'error'} onHide={close} backdrop={connect.isPending ? 'static' : true} centered>
        <Modal.Header closeButton={!connect.isPending}>
          <Modal.Title as="h2" className="h5">
            Could not reach {info?.name}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Alert variant="danger" className="mb-3">
            {info?.name} did not respond, so nothing was imported. Your other platforms are not affected.
            {flow?.stage === 'error' && <div className="small mt-1">Details: {flow.message}</div>}
          </Alert>
          <p className="small text-body-secondary mb-0">
            This usually clears up on a second try. If it keeps happening, check that you can sign in at {info?.host}.
          </p>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={close} disabled={connect.isPending}>
            Not now
          </Button>
          <Button onClick={() => flow && approve(flow.platform)} disabled={connect.isPending}>
            {connect.isPending && <Spinner size="sm" className="me-2" aria-hidden="true" />}
            {connect.isPending ? 'Trying again…' : 'Try again'}
          </Button>
        </Modal.Footer>
      </Modal>

      <ConfirmModal
        show={toDisconnect !== null}
        title={`Disconnect ${toDisconnect ? PLATFORMS[toDisconnect].name : ''}?`}
        confirmLabel="Disconnect"
        pending={disconnect.isPending}
        onConfirm={confirmDisconnect}
        onCancel={() => setToDisconnect(null)}
      >
        <p className="mb-0">
          {disconnecting ? `${disconnecting.total} assignments` : 'Its assignments'} and any study time planned for them will be removed from your
          calendar. You can connect again at any time.
        </p>
      </ConfirmModal>
    </>
  );

  return {
    connections,
    start: (platform: ConnectablePlatformId) => setFlow({ stage: 'consent', platform }),
    requestDisconnect: setToDisconnect,
    pendingPlatform,
    modals,
  };
}
