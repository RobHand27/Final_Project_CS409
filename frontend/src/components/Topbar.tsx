import { useState, type ReactNode } from 'react';
import { Button, Dropdown, Modal } from 'react-bootstrap';
import { Link, useNavigate } from 'react-router';
import { errorMessage } from '../api/client';
import { useLogout } from '../queries/auth';
import { useSyncNow, useSyncState } from '../queries/domain';
import { relativeTime } from '../lib/dates';
import { useNow } from '../lib/hooks';
import { useLayout } from './AppLayout';
import { SECURITY_QUESTIONS_PATH, useCurrentUser } from './guards';
import { useToast } from './ToastProvider';

/** Page header: menu button (small screens), page-specific controls, then sync / help / account. */
export function Topbar({ children }: { children: ReactNode }) {
  const { openMenu } = useLayout();
  return (
    <header className="topbar">
      <Button variant="outline-dark" className="d-lg-none icon-btn" onClick={openMenu} aria-label="Open menu">
        ☰
      </Button>
      <div className="topbar-main">{children}</div>
      <div className="topbar-actions">
        <SyncStatus />
        <HelpButton />
        <UserMenu />
      </div>
    </header>
  );
}

function SyncStatus() {
  const state = useSyncState();
  const sync = useSyncNow();
  const toast = useToast();
  const now = useNow(15_000);

  const status = sync.isPending ? 'pending' : sync.isError ? 'error' : 'ok';
  const label = sync.isPending
    ? 'Syncing…'
    : sync.isError
      ? 'Sync failed'
      : state.data?.syncedAt
        ? `Synced ${relativeTime(new Date(state.data.syncedAt), now)}`
        : 'Not synced yet';

  return (
    <div className="sync-status">
      <span className={`sync-dot sync-dot-${status}`} aria-hidden="true" />
      <span className="d-none d-md-inline text-body-secondary" aria-live="polite">
        {label}
      </span>
      <Button
        variant="link"
        className="p-0"
        onClick={() => sync.mutate(undefined, { onError: (err) => toast({ message: errorMessage(err), variant: 'danger' }) })}
        disabled={sync.isPending}
        aria-label={`${label}. Sync now`}
      >
        {sync.isError ? 'Retry' : 'Sync now'}
      </Button>
    </div>
  );
}

function HelpButton() {
  const [show, setShow] = useState(false);
  return (
    <>
      <Button variant="outline-dark" className="icon-btn" onClick={() => setShow(true)} aria-label="Help">
        ?
      </Button>
      <Modal show={show} onHide={() => setShow(false)} centered>
        <Modal.Header closeButton>
          <Modal.Title as="h2" className="h5">
            How Duely works
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <ul className="help-list">
            <li>
              Each course has a <strong>color</strong>. Every item comes from your Canvas or Coursera calendar.
            </li>
            <li>
              <strong>Late</strong> items are red and marked “late”. <s>Completed</s> items are crossed out.
            </li>
            <li>Dashed boxes with ✎ are study time you planned, not due dates.</li>
            <li>Click any item to see details, change the time estimate, or open it on Canvas or Coursera.</li>
            <li>Use the sidebar checkboxes to hide courses. Press Esc to close panels and dialogs.</li>
            <li>Duely only reads assignment names, due dates and descriptions. It never submits anything.</li>
          </ul>
        </Modal.Body>
      </Modal>
    </>
  );
}

function initials(name: string, email: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return email.slice(0, 2).toUpperCase();
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

function UserMenu() {
  const user = useCurrentUser();
  const logout = useLogout();
  const toast = useToast();
  const navigate = useNavigate();

  return (
    <Dropdown align="end">
      <Dropdown.Toggle variant="light" className="avatar-btn" aria-label={`Account menu for ${user.name || user.email}`}>
        {initials(user.name, user.email)}
      </Dropdown.Toggle>
      <Dropdown.Menu>
        <Dropdown.Header>
          <div className="fw-semibold text-body">{user.name}</div>
          <div className="small">{user.email}</div>
        </Dropdown.Header>
        <Dropdown.Item as={Link} to="/connections">
          Connections
        </Dropdown.Item>
        <Dropdown.Item as={Link} to={SECURITY_QUESTIONS_PATH}>
          Security questions
        </Dropdown.Item>
        <Dropdown.Divider />
        <Dropdown.Item
          as="button"
          disabled={logout.isPending}
          onClick={() => {
            logout
              .mutateAsync()
              .then(() => navigate('/login', { replace: true }))
              .catch(() => toast({ message: 'Couldn’t log out. Open the account menu and try again.', variant: 'danger' }));
          }}
        >
          Log out
        </Dropdown.Item>
      </Dropdown.Menu>
    </Dropdown>
  );
}
