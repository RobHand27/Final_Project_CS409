import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Form, Modal, Spinner } from 'react-bootstrap';
import type { Connection, ImportPayload, ImportPlatformId } from '../../api/types';
import { errorMessage } from '../../api/client';
import { bookmarkletFromScript, isPlatformOrigin, readImportMessage, readPastedImport } from '../../lib/importMessage';
import { PLATFORMS } from '../../lib/platforms';
import { useImportPlatform } from '../../queries/domain';

const SCRIPT_URL = `${import.meta.env.BASE_URL}duely-import.user.js`;

/**
 * PrairieLearn and Gradescope have no API or calendar feed, so the student's own browser reads them:
 * Duely opens the site, the student signs in and clicks "Send to Duely" (added by the import script),
 * and the script posts the assignments back here. Pasting what the script copied works as a fallback.
 */
export function ImportModal({
  platform,
  onClose,
  onImported,
}: {
  platform: ImportPlatformId;
  onClose: () => void;
  onImported: (connection: Connection) => void;
}) {
  const info = PLATFORMS[platform];
  const importData = useImportPlatform();
  const tabRef = useRef<Window | null>(null);
  const [pasted, setPasted] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [bookmarklet, setBookmarklet] = useState<'idle' | 'copied' | 'failed'>('idle');

  const { mutate } = importData;
  const submit = useCallback(
    (payload: ImportPayload) => mutate({ platform, payload }, { onSuccess: ({ connection }) => onImported(connection) }),
    [mutate, platform, onImported],
  );

  // Messages from the tab we opened: its "hello" gets our address back, and its import is saved
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!tabRef.current || e.source !== tabRef.current || !isPlatformOrigin(platform, e.origin)) return;
      const type = (e.data as { type?: unknown } | null)?.type;
      if (type === 'duely:hello') {
        tabRef.current.postMessage({ type: 'duely:origin' }, e.origin);
        return;
      }
      const payload = readImportMessage(platform, e.origin, e.data);
      if (payload) submit(payload);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [platform, submit]);

  const openSite = () => {
    // No "noopener": the script needs the link back to this tab to send the assignments
    tabRef.current = window.open(info.importUrl, `duely-import-${platform}`);
  };

  const importPasted = () => {
    const payload = readPastedImport(platform, pasted.trim());
    if (!payload) {
      setPasteError('That doesn’t look like what the import script copies. Run the script again and paste everything it copied.');
      return;
    }
    setPasteError(null);
    submit(payload);
  };

  const copyBookmarklet = async () => {
    try {
      const source = await (await fetch(SCRIPT_URL)).text();
      await navigator.clipboard.writeText(bookmarkletFromScript(source));
      setBookmarklet('copied');
    } catch {
      setBookmarklet('failed');
    }
  };

  const pending = importData.isPending;
  return (
    <Modal show onHide={onClose} backdrop={pending ? 'static' : true} keyboard={!pending} centered>
      <Modal.Header closeButton={!pending}>
        <Modal.Title as="h2" className="h5">
          Import from {info.name}
        </Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <p>
          {info.name} doesn’t offer Duely a feed or API, so your own browser reads the page while you’re signed in and sends the assignment
          names and due dates to Duely. Your password never reaches Duely.
        </p>
        <ol className="feed-steps">
          <li>
            <strong>Once:</strong> add the Duely import helper to your browser, either as a userscript (install{' '}
            <a href="https://www.tampermonkey.net/" target="_blank" rel="noopener noreferrer">
              Tampermonkey
            </a>{' '}
            first, then{' '}
            <a href={SCRIPT_URL} target="_blank" rel="noopener noreferrer">
              install the Duely script
            </a>
            ), or as a bookmarklet:{' '}
            <Button variant="link" className="p-0 align-baseline" onClick={copyBookmarklet}>
              copy bookmarklet
            </Button>
            , then make a new bookmark and paste it as its address.
            {bookmarklet === 'copied' && <span className="text-success"> Copied.</span>}
            {bookmarklet === 'failed' && <span className="text-danger"> Couldn’t copy. Try the userscript instead.</span>}
          </li>
          <li>
            <Button size="sm" onClick={openSite} disabled={pending}>
              Open {info.name}
            </Button>{' '}
            and sign in. For one course, open that course’s page first.
          </li>
          <li>
            Click <strong>Send to Duely</strong> (bottom-right of the {info.name} tab, or use your bookmark), then confirm.
          </li>
        </ol>

        {pending && (
          <div className="d-flex align-items-center gap-2 mb-3" role="status">
            <Spinner size="sm" aria-hidden="true" /> Saving your assignments…
          </div>
        )}
        {importData.isError && (
          <Alert variant="danger" className="mb-3">
            Duely couldn’t save that import. <div className="small mt-1">Details: {errorMessage(importData.error)}</div>
          </Alert>
        )}

        <details>
          <summary>The button said it copied the assignments instead</summary>
          <Form.Group controlId={`paste-${platform}`} className="mt-2">
            <Form.Label className="small">Paste what it copied</Form.Label>
            <Form.Control
              as="textarea"
              rows={3}
              spellCheck={false}
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              isInvalid={pasteError !== null}
              disabled={pending}
            />
            <Form.Control.Feedback type="invalid">{pasteError}</Form.Control.Feedback>
          </Form.Group>
          <Button size="sm" variant="outline-dark" className="mt-2" onClick={importPasted} disabled={pending || pasted.trim() === ''}>
            Import pasted data
          </Button>
        </details>
        <p className="small text-body-secondary mt-3 mb-0">
          Unlike Canvas, {info.name} can’t be refreshed from Duely. Run the import again whenever you want new assignments; your done marks and
          time estimates are kept.
        </p>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onClose} disabled={pending}>
          Close
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
