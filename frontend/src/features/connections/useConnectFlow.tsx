import { useState } from 'react';
import { Alert, Button, Form, Modal, Spinner } from 'react-bootstrap';
import type { ConnectablePlatformId, Connection } from '../../api/types';
import { errorMessage } from '../../api/client';
import { ConfirmModal } from '../../components/ConfirmModal';
import { useToast } from '../../components/ToastProvider';
import { CANVAS_FEED_PLACEHOLDER, isCanvasFeedUrl, PLATFORMS } from '../../lib/platforms';
import { useConnectPlatform, useConnections, useDisconnectPlatform } from '../../queries/domain';

type Flow =
  | { stage: 'consent'; platform: ConnectablePlatformId }
  | { stage: 'result'; platform: ConnectablePlatformId; connection: Connection }
  | { stage: 'error'; platform: ConnectablePlatformId; message: string };

const MOCKED = import.meta.env.VITE_USE_MOCKS === 'true';

/**
 * Consent → connect → result / error-with-retry, plus disconnect confirmation. Render `modals` once.
 * Canvas's consent step asks for the Canvas calendar feed link instead of a sign-in.
 */
export function useConnectFlow() {
  const connections = useConnections();
  const connect = useConnectPlatform();
  const disconnect = useDisconnectPlatform();
  const toast = useToast();
  const [flow, setFlow] = useState<Flow | null>(null);
  const [toDisconnect, setToDisconnect] = useState<ConnectablePlatformId | null>(null);
  const [feedUrl, setFeedUrl] = useState('');
  const [feedTouched, setFeedTouched] = useState(false);

  const isCanvas = flow?.platform === 'canvas';
  const feedValid = isCanvasFeedUrl(feedUrl);
  const canApprove = !isCanvas || feedValid;

  const approve = async (platform: ConnectablePlatformId) => {
    if (platform === 'canvas' && !isCanvasFeedUrl(feedUrl)) {
      setFeedTouched(true);
      return;
    }
    try {
      const { connection } = await connect.mutateAsync(platform === 'canvas' ? { platform, feedUrl: feedUrl.trim() } : { platform });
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
  const pendingPlatform = connect.isPending ? connect.variables?.platform : undefined;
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
        {isCanvas ? (
          <Form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (flow) approve(flow.platform);
            }}
          >
            <Modal.Body>
              <p className="mb-2">Duely reads your Canvas assignments from your private Canvas calendar feed. To find the link:</p>
              <ol className="feed-steps">
                <li>
                  Log in to{' '}
                  <a href="https://canvas.illinois.edu" target="_blank" rel="noopener noreferrer">
                    canvas.illinois.edu
                  </a>
                  .
                </li>
                <li>
                  Click <strong>Calendar</strong> in the sidebar.
                </li>
                <li>
                  Scroll down to the bottom of the page and click the orange <strong>Calendar feed</strong> link to copy the link.
                </li>
                <li>Paste it below so Duely can keep your assignments up to date.</li>
              </ol>
              <Form.Group controlId="canvas-feed-url" className="mb-3">
                <Form.Label>Canvas calendar feed link</Form.Label>
                <Form.Control
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  autoFocus
                  placeholder={CANVAS_FEED_PLACEHOLDER}
                  value={feedUrl}
                  onChange={(e) => setFeedUrl(e.target.value)}
                  onBlur={() => setFeedTouched(feedUrl.trim() !== '')}
                  isInvalid={feedTouched && !feedValid}
                  disabled={connect.isPending}
                  aria-describedby="canvas-feed-help"
                />
                <Form.Control.Feedback type="invalid">
                  That doesn’t look like a Canvas calendar feed link. It should start with https://canvas.illinois.edu/feeds/calendars/ and end in .ics.
                </Form.Control.Feedback>
              </Form.Group>
              <div className="consent-box small" id="canvas-feed-help">
                Duely only reads assignment names, due dates and descriptions. It never sees grades or submissions. Anyone with this link can see
                your Canvas calendar, so don’t share it.
                {MOCKED && <div className="text-body-secondary mt-1">The mock API checks the link but imports demo assignments.</div>}
              </div>
            </Modal.Body>
            <Modal.Footer>
              <Button variant="outline-secondary" onClick={close} disabled={connect.isPending}>
                Cancel
              </Button>
              <Button type="submit" disabled={connect.isPending || !canApprove}>
                {connect.isPending && <Spinner size="sm" className="me-2" aria-hidden="true" />}
                {connect.isPending ? 'Connecting…' : 'Connect Canvas'}
              </Button>
            </Modal.Footer>
          </Form>
        ) : (
          <>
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
          </>
        )}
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
            {isCanvas ? 'Duely couldn’t read your Canvas calendar feed' : `${info?.name} did not respond`}, so nothing was imported. Your other
            platforms are not affected.
            {flow?.stage === 'error' && <div className="small mt-1">Details: {flow.message}</div>}
          </Alert>
          <p className="small text-body-secondary mb-0">
            {isCanvas
              ? 'Check that you copied the whole “Calendar feed” link from the Canvas Calendar page, then try again.'
              : `This usually clears up on a second try. If it keeps happening, check that you can sign in at ${info?.host}.`}
          </p>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={close} disabled={connect.isPending}>
            Not now
          </Button>
          {isCanvas ? (
            // Reopen the paste form with the link still filled in, so it can be fixed
            <Button onClick={() => setFlow({ stage: 'consent', platform: 'canvas' })}>Check the link</Button>
          ) : (
            <Button onClick={() => flow && approve(flow.platform)} disabled={connect.isPending}>
              {connect.isPending && <Spinner size="sm" className="me-2" aria-hidden="true" />}
              {connect.isPending ? 'Trying again…' : 'Try again'}
            </Button>
          )}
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
    start: (platform: ConnectablePlatformId) => {
      setFeedUrl('');
      setFeedTouched(false);
      setFlow({ stage: 'consent', platform });
    },
    requestDisconnect: setToDisconnect,
    pendingPlatform,
    modals,
  };
}
