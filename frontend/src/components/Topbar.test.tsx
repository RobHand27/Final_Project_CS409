import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { queryKeys } from '../queries/keys';
import { queryClient } from '../queries/queryClient';
import { RequireAuth } from './guards';
import { ToastProvider } from './ToastProvider';
import { Topbar } from './Topbar';

const account = { id: '1', name: 'Test Student', email: 'student@example.test', hasSecurityQuestions: true };

function renderTopbar() {
  queryClient.setQueryData(queryKeys.me, account);
  const router = createMemoryRouter([
    {
      element: <RequireAuth />,
      children: [{
        element: <Outlet context={{ openMenu: () => {} }} />,
        children: [{ path: '/calendar/month', element: <Topbar>Calendar</Topbar> }],
      }],
    },
    { path: '/login', element: <h1>Log in</h1> },
  ], { initialEntries: ['/calendar/month'] });
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>,
  );
  return router;
}

function jsonResponse(status: number, body: object) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.unstubAllGlobals();
});

it('keeps the user signed in after a failed logout and redirects after retry succeeds', async () => {
  let logoutAttempts = 0;
  vi.stubGlobal('fetch', vi.fn(async (path: string) => {
    if (path === '/api/auth/logout') {
      return ++logoutAttempts === 1 ? jsonResponse(401, { error: 'Request rejected' }) : new Response(null, { status: 204 });
    }
    return jsonResponse(200, { syncedAt: null });
  }));
  const user = userEvent.setup();
  const router = renderTopbar();

  await user.click(screen.getByRole('button', { name: 'Account menu for Test Student' }));
  await user.click(screen.getByText('Log out'));
  expect(await screen.findByText(/Couldn’t log out/)).toBeInTheDocument();
  expect(queryClient.getQueryData(queryKeys.me)).toEqual(account);
  expect(router.state.location.pathname).toBe('/calendar/month');

  await user.click(screen.getByRole('button', { name: 'Account menu for Test Student' }));
  await user.click(screen.getByText('Log out'));
  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  expect(queryClient.getQueryData(queryKeys.me)).toBeNull();
});

it('shows the Canvas error and refreshes the sync status on retry', async () => {
  const previous = { syncedAt: '2026-12-01T12:00:00.000Z' };
  const current = { syncedAt: '2026-12-07T12:00:00.000Z' };
  let saved = previous;
  let attempts = 0;
  vi.stubGlobal('fetch', vi.fn(async (_path: string, options: RequestInit) => {
    if (options.method === 'POST') {
      if (++attempts === 1) return jsonResponse(502, { error: 'Couldn’t reach Canvas.' });
      saved = current;
    }
    return jsonResponse(200, saved);
  }));
  const user = userEvent.setup();
  renderTopbar();

  await user.click(await screen.findByRole('button', { name: /synced .*sync now/i }));
  expect(await screen.findByText('Couldn’t reach Canvas.')).toBeInTheDocument();
  expect(queryClient.getQueryData(queryKeys.sync)).toEqual(previous);
  await user.click(screen.getByRole('button', { name: 'Sync failed. Sync now' }));
  expect(await screen.findByRole('button', { name: /synced .*sync now/i })).toBeEnabled();
  expect(queryClient.getQueryData(queryKeys.sync)).toEqual(current);
});
