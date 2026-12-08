import { createBrowserRouter, Link, Navigate } from 'react-router';
import { AppLayout } from './components/AppLayout';
import { PublicOnly, RequireAuth } from './components/guards';
import { BrandMark } from './components/ui';
import { AuthPage } from './features/auth/AuthPage';
import { ForgotPasswordPage } from './features/auth/ForgotPasswordPage';
import { VerifyEmailPage } from './features/auth/VerifyEmailPage';
import { CalendarPage } from './features/calendar/CalendarPage';
import { ConnectionsPage } from './features/connections/ConnectionsPage';
import { ConnectPlatformsPage } from './features/onboarding/ConnectPlatformsPage';
import { StudyPlanPage } from './features/plan/StudyPlanPage';
import { useDocumentTitle } from './lib/hooks';

function NotFound() {
  useDocumentTitle('Page not found');
  return (
    <main className="container py-5 text-center" style={{ maxWidth: 520 }}>
      <BrandMark size="lg" />
      <h1 className="h3 mt-4">We couldn’t find that page</h1>
      <p className="text-body-secondary">The link may be old or mistyped.</p>
      <Link to="/" className="btn btn-primary">
        Go to my calendar
      </Link>
    </main>
  );
}

export const router = createBrowserRouter([
  {
    element: <PublicOnly />,
    children: [
      { path: '/signup', element: <AuthPage mode="signup" /> },
      { path: '/login', element: <AuthPage mode="login" /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
    ],
  },
  { path: '/verify', element: <VerifyEmailPage /> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/welcome/connect', element: <ConnectPlatformsPage /> },
      {
        element: <AppLayout />,
        children: [
          { path: '/', element: <Navigate to="/calendar/month" replace /> },
          { path: '/calendar', element: <Navigate to="/calendar/month" replace /> },
          { path: '/calendar/:view', element: <CalendarPage /> },
          { path: '/plan', element: <StudyPlanPage /> },
          { path: '/connections', element: <ConnectionsPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFound /> },
]);
