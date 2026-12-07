import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SignupForm } from './SignupForm';

function renderForm() {
  const router = createMemoryRouter(
    [
      { path: '/signup', element: <SignupForm /> },
      { path: '/verify', element: <p>verify page</p> },
    ],
    { initialEntries: ['/signup'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

async function fill(user: ReturnType<typeof userEvent.setup>, confirm = 'Tangerine-Kayak-42') {
  await user.type(screen.getByLabelText('Name'), 'Alex Chen');
  await user.type(screen.getByLabelText('Illinois email'), 'alexc2@illinois.edu');
  await user.type(screen.getByLabelText('Password'), 'Tangerine-Kayak-42');
  await user.type(screen.getByLabelText('Confirm password'), confirm);
}

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('SignupForm', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows field errors without calling the server', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByLabelText('Illinois email'), 'alex@gmail.com');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Enter your name.')).toBeInTheDocument();
    expect(screen.getByText('Use your @illinois.edu address.', { selector: '.invalid-feedback' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('says when the passwords do not match', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const user = userEvent.setup();
    renderForm();
    await fill(user, 'Tangerine-Kayak-43');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText(/passwords do not match/i)).toBeInTheDocument();
  });

  it('shows the server error when the email is taken', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(409, { error: 'An account with this email already exists' })));
    const user = userEvent.setup();
    renderForm();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText(/already exists/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Log in instead' })).toBeInTheDocument();
  });

  it('goes to the verify page after signing up', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(201, { message: 'ok' }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    const router = renderForm();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('verify page')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?email=alexc2%40illinois.edu');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ name: 'Alex Chen', email: 'alexc2@illinois.edu', password: 'Tangerine-Kayak-42' });
  });
});
