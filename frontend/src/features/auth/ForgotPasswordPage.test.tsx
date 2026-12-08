import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ForgotPasswordPage } from './ForgotPasswordPage';
import { LoginForm } from './LoginForm';

const email = 'alex@example.test';
const password = 'Tangerine-Kayak-42';
const code = '012345';
const genericMessage = 'If a verified Duely account exists for that address, we’ll email a reset code.';
const resetMessage = 'Password reset. Log in with your new password.';
const rateLimitError = 'Too many requests. Please try again later.';

function jsonResponse(status: number, body: object) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function renderRecovery(path = '/forgot-password') {
  const router = createMemoryRouter([
    { path: '/login', element: <LoginForm /> },
    { path: '/forgot-password', element: <ForgotPasswordPage /> },
  ], { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

async function requestCode(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Email'), 'ALEX@EXAMPLE.TEST');
  await user.click(screen.getByRole('button', { name: 'Send reset code' }));
}

async function fillReset(user: ReturnType<typeof userEvent.setup>, confirmation = password) {
  await user.type(await screen.findByLabelText('Reset code'), code);
  await user.type(screen.getByLabelText('New password'), password);
  await user.type(screen.getByLabelText('Confirm password'), confirmation);
}

describe('ForgotPasswordPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('starts at login, posts the exact recovery payloads, and returns to login on success', async () => {
    let reply: (value: Response) => void = () => {};
    const pending = new Promise<Response>((resolve) => { reply = resolve; });
    const fetchMock = vi.fn()
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce(jsonResponse(200, { message: resetMessage }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    const router = renderRecovery('/login?next=%2Fplan');

    await user.click(screen.getByRole('link', { name: 'Forgot password?' }));
    expect(router.state.location.pathname).toBe('/forgot-password');
    await requestCode(user);
    expect(await screen.findByRole('button', { name: 'Sending…' })).toBeDisabled();
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/auth/forgot-password', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ email }),
    }));
    reply(jsonResponse(200, { message: genericMessage }));
    expect(await screen.findByRole('status')).toHaveTextContent(genericMessage);
    expect(screen.getByRole('button', { name: /resend code in \d+s/i })).toBeDisabled();

    await fillReset(user);
    await user.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(await screen.findByRole('status')).toHaveTextContent(resetMessage);
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/auth/reset-password', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ email, code, password }),
    }));
    expect(router.state.location.pathname).toBe('/login');
    expect(new URLSearchParams(router.state.location.search).get('next')).toBe('/plan');
  });

  it('validates the email, six-digit code, and matching passwords before making requests', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse(200, { message: genericMessage }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    renderRecovery();

    await user.click(screen.getByRole('button', { name: 'Send reset code' }));
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    await requestCode(user);
    await fillReset(user, 'Different-Password-52');
    const codeInput = screen.getByLabelText('Reset code');
    await user.clear(codeInput);
    await user.type(codeInput, 'x01');
    expect(codeInput).toHaveValue('01');
    await user.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(await screen.findByText('Enter the 6-digit code from the email.')).toBeInTheDocument();
    expect(screen.getByText('The passwords do not match.')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the reset form open for invalid codes and server rate limits', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(200, { message: genericMessage }))
      .mockResolvedValueOnce(jsonResponse(400, { error: 'Invalid or expired password reset code' }))
      .mockResolvedValueOnce(jsonResponse(429, { error: rateLimitError }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    const router = renderRecovery();

    await requestCode(user);
    await fillReset(user);
    await user.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(await screen.findByText(/That code is invalid or has expired/)).toBeInTheDocument();
    expect(screen.getByLabelText('Reset code')).toHaveAttribute('aria-invalid', 'true');
    await user.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(rateLimitError);
    expect(router.state.location.pathname).toBe('/forgot-password');
  });

  it('uses the same email endpoint for resend and restarts the cooldown on a rate limit', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(200, { message: genericMessage }))
      .mockResolvedValueOnce(jsonResponse(429, { error: rateLimitError }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    renderRecovery();

    await requestCode(user);
    expect(await screen.findByRole('button', { name: 'Resend code in 60s' })).toBeDisabled();
    const realNow = Date.now.bind(Date);
    vi.spyOn(Date, 'now').mockImplementation(() => realNow() + 60_000);
    const resend = await screen.findByRole('button', { name: 'Resend code' }, { timeout: 2500 });
    await user.click(resend);
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/auth/forgot-password', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ email }),
    }));
    expect(await screen.findByRole('alert')).toHaveTextContent(rateLimitError);
    expect(screen.getByRole('button', { name: /resend code in \d+s/i })).toBeDisabled();
  });
});
