import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router';
import { Alert, Button } from 'react-bootstrap';
import type { User } from '../api/types';
import { errorMessage } from '../api/client';
import { useMe } from '../queries/auth';
import { FullPageSpinner } from './ui';

export const SECURITY_QUESTIONS_PATH = '/account/security-questions';

/** Only a same-site path is accepted as a post-login redirect. */
export function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/calendar/month';
}

/**
 * Renders child routes only for a signed-in user; otherwise sends them to /login and back afterwards.
 * Accounts without security questions are sent to set them up first.
 */
export function RequireAuth() {
  const me = useMe();
  const location = useLocation();

  if (me.isPending) return <FullPageSpinner label="Signing you in…" />;
  if (me.isError) {
    return (
      <div className="container py-5" style={{ maxWidth: 560 }}>
        <Alert variant="danger">
          <Alert.Heading as="h1" className="h5">
            Can’t reach Duely
          </Alert.Heading>
          <p>{errorMessage(me.error)}</p>
          <Button variant="outline-danger" onClick={() => me.refetch()}>
            Try again
          </Button>
        </Alert>
      </div>
    );
  }
  if (!me.data) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  if (!me.data.hasSecurityQuestions && location.pathname !== SECURITY_QUESTIONS_PATH) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`${SECURITY_QUESTIONS_PATH}?next=${next}`} replace />;
  }
  return <Outlet />;
}

/** Sign-up and log-in pages: a signed-in user is sent straight to the app. */
export function PublicOnly() {
  const me = useMe();
  const [params] = useSearchParams();
  if (me.isPending) return <FullPageSpinner />;
  if (me.data) return <Navigate to={safeNext(params.get('next'))} replace />;
  return <Outlet />;
}

/** The signed-in user. Only call inside RequireAuth. */
export function useCurrentUser(): User {
  const me = useMe();
  if (!me.data) throw new Error('useCurrentUser used outside RequireAuth');
  return me.data;
}
