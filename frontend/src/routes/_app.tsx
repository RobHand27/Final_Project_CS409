import { createFileRoute, Outlet } from '@tanstack/react-router';
import { AppShell } from '../components/AppShell';

export const Route = createFileRoute('/_app')({
  component: AppLayoutRoute,
});

function AppLayoutRoute() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
