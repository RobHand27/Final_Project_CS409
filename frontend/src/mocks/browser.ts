import { setupWorker } from 'msw/browser';
import { authHandlers, domainHandlers } from './handlers';
import { resetMockDb } from './db';

/** Starts the mock API. Requests without a handler (e.g. /api/auth when not mocked) go to the real backend. */
export async function startMocks({ mockAuth }: { mockAuth: boolean }): Promise<void> {
  const worker = setupWorker(...domainHandlers, ...(mockAuth ? authHandlers : []));
  await worker.start({ onUnhandledRequest: 'bypass', quiet: true });
  // Handy from the devtools console: duelyResetMocks()
  (window as unknown as { duelyResetMocks: () => void }).duelyResetMocks = () => {
    resetMockDb();
    location.reload();
  };
  console.info(`[duely] mock API on${mockAuth ? ' (including auth)' : ''}. Run duelyResetMocks() to start over.`);
}
