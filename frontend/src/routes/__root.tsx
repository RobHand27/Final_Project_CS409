import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import type { QueryClient } from '@tanstack/react-query';
import { AppStateProvider } from '../context/AppStateContext';
import { DetailPanel } from '../components/DetailPanel';
import { Modal } from '../components/Modal';

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
});

function RootLayout() {
  return (
    <AppStateProvider>
      <Outlet />
      <DetailPanel />
      <Modal />
    </AppStateProvider>
  );
}
