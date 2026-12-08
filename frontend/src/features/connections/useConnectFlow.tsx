import { useState } from 'react';
import { Alert, Button, Form, Modal, Spinner } from 'react-bootstrap';
import type { ConnectablePlatformId, Connection, ImportPlatformId } from '../../api/types';
import { errorMessage } from '../../api/client';
import { ConfirmModal } from '../../components/ConfirmModal';
import { useToast } from '../../components/ToastProvider';
import { CANVAS_FEED_PLACEHOLDER, isCanvasFeedUrl, isCourseraFeedUrl, isImportPlatform, PLATFORMS } from '../../lib/platforms';
import { useConnectPlatform, useConnections, useDisconnectPlatform } from '../../queries/domain';
import { ImportModal } from './ImportModal';

type Flow =
  | { stage: 'consent'; platform: ConnectablePlatformId }
  | { stage: 'import'; platform: ImportPlatformId }
  | { stage: 'result'; platform: ConnectablePlatformId; connection: Connection }
  | { stage: 'error'; platform: ConnectablePlatformId; message: string };

const MOCKED = import.meta.env.VITE_USE_MOCKS === 'true';

/**
 * Canvas and Coursera: paste the calendar feed link → connect → result / error.
 * PrairieLearn and Gradescope: open the site and import with the browser script (ImportModal) → result.
 * Plus disconnect confirmation. Render `modals` once.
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

  const feedValid = flow?.stage === 'consent' && (
    flow.platform === 'canvas' ? isCanvasFeedUrl(feedUrl) : isCourseraFeedUrl(feedUrl)
  );

  const approve = async (platform: ConnectablePlatformId) => {
    if (!feedValid) {
      setFeedTouched(true);
      return;
    }
    try {
      const { connection } = await connect.mutateAsync({ platform, feedUrl: feedUrl.trim() });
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
      {flow?.stage === 'import' && (
        <ImportModal
          platform={flow.platform}
          onClose={close}
          onImported={(connection) => setFlow({ stage: 'result', platform: flow.platform, connection })}
        />
      )}

      <Modal show={flow?.stage === 'consent'} onHide={close} backdrop={connect.isPending ? 'static' : true} keyboard={!connect.isPending} centered>
        <Modal.Header closeButton={!connect.isPending}>
          <Modal.Title as="h2" className="h5">
            Connect {info?.name}
          </Modal.Title>
        </Modal.Header>
        <Form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (flow) approve(flow.platform);
          }}
        >
          <Modal.Body>
            {flow?.stage === 'consent' && flow.platform === 'canvas' ? (
              <>
                <p className="mb-2">Duely reads your Canvas assignments from your private Canvas calendar feed. To find the link:</p>
                <ol className="feed-steps">
                  <li>
                    Log in to{' '}
                    <a href="https://canvas.illinois.edu" target="_blank" rel="noopener noreferrer">
                      canvas.illinois.edu
                    </a>
                    .
                  </li>
                  <li>Click <strong>Calendar</strong> in the sidebar.</li>
                  <li>Scroll to the bottom and click the orange <strong>Calendar feed</strong> link to copy it.</li>
                  <li>Paste it below so Duely can keep your assignments up to date.</li>
                </ol>
              </>
            ) : (
              <>
                <p className="mb-2">Duely reads your Coursera due dates from the calendar link provided by Coursera.</p>
                <ol className="feed-steps">
                  <li>
                    Sign into Coursera and navigate to {' '}
                    <a href="https://www.coursera.org/account-settings?tab=Calendar" target="_blank" rel="noopener noreferrer">
                      Coursera calendar settings
                    </a>{' '}
                    . Then click on Google Calendar and copy the link below the “Add calendar” in the pop up box.
                  </li>
                  <li>Paste the calendar link below. Coursera’s legacy http link is upgraded to https before Duely fetches it. The private link is stored securely and never shown again.</li>
                </ol>
              </>
            )}
            <Form.Group controlId="platform-feed-url" className="mb-3">
              <Form.Label>{info?.name} calendar feed link</Form.Label>
              <Form.Control
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                autoFocus
                placeholder={flow?.stage === 'consent' && flow.platform === 'canvas' ? CANVAS_FEED_PLACEHOLDER : 'https://www.coursera.org/...'}
                value={feedUrl}
                onChange={(e) => setFeedUrl(e.target.value)}
                onBlur={() => setFeedTouched(feedUrl.trim() !== '')}
                isInvalid={feedTouched && !feedValid}
                disabled={connect.isPending}
                aria-describedby="platform-feed-help"
              />
              <Form.Control.Feedback type="invalid">
                {flow?.stage === 'consent' && flow.platform === 'canvas'
                  ? 'That doesn’t look like a Canvas calendar feed link. It should start with https://canvas.illinois.edu/feeds/calendars/ and end in .ics.'
                  : 'Use a Coursera calendar link or .ics file URL.'}
              </Form.Control.Feedback>
            </Form.Group>
            <div className="consent-box small" id="platform-feed-help">
              Duely only reads assignment names and due dates. It never submits or changes anything. Treat this private calendar link like a password.
              {MOCKED && <div className="text-body-secondary mt-1">The mock API checks the link but imports demo assignments.</div>}
            </div>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="outline-secondary" onClick={close} disabled={connect.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={connect.isPending || !feedValid}>
              {connect.isPending && <Spinner size="sm" className="me-2" aria-hidden="true" />}
              {connect.isPending ? 'Connecting…' : `Connect ${info?.name ?? 'platform'}`}
            </Button>
          </Modal.Footer>
        </Form>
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
            <p className="small text-body-secondary mb-0">
              {isImportPlatform(flow.platform)
                ? 'They are on your calendar now. Import again to pick up new assignments.'
                : 'They are on your calendar now and will refresh automatically.'}
            </p>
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
            Duely couldn’t read your {info?.name} calendar feed, so nothing was imported.
            {flow?.stage === 'error' && <div className="small mt-1">Details: {flow.message}</div>}
          </Alert>
          <p className="small text-body-secondary mb-0">
            Check that you copied the whole calendar link from {info?.name}, then try again.
          </p>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={close} disabled={connect.isPending}>
            Not now
          </Button>
          {/* Reopen the paste form with the link still filled in, so it can be fixed */}
          <Button onClick={() => flow?.stage === 'error' && setFlow({ stage: 'consent', platform: flow.platform })}>Check the link</Button>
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
      setFlow(isImportPlatform(platform) ? { stage: 'import', platform } : { stage: 'consent', platform });
    },
    requestDisconnect: setToDisconnect,
    pendingPlatform,
    modals,
  };
}
