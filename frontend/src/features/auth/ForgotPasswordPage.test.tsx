import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ForgotPasswordPage } from './ForgotPasswordPage';
import { LoginForm } from './LoginForm';

const email = 'alex@illinois.edu';
const password = 'Tangerine-Kayak-42';
const questions = [
  { id: 'first-pet', text: 'What was the name of your first pet?' },
  { id: 'birth-city', text: 'In what city were you born?' },
  { id: 'first-job', text: 'What was your first job?' },
];
const typedAnswers = ['Fluffy', 'Chicago', 'Lifeguard'];
const resetMessage = 'Password reset. Log in with your new password.';
const mismatch = 'Those answers don’t match our records';
const lockedError = 'Too many incorrect answers. Try again in 15 minutes.';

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

async function lookUp(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Email'), ' ALEX@ILLINOIS.EDU ');
  await user.click(screen.getByRole('button', { name: 'Continue' }));
}

async function fillReset(user: ReturnType<typeof userEvent.setup>, confirmation = password) {
  for (const [i, question] of questions.entries()) {
    await user.type(await screen.findByLabelText(question.text), typedAnswers[i]);
  }
  await user.type(screen.getByLabelText('New password'), password);
  await user.type(screen.getByLabelText('Confirm password'), confirmation);
}

describe('ForgotPasswordPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('starts at login, asks the account’s questions, posts the answers, and returns to login', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(200, { questions }))
      .mockResolvedValueOnce(jsonResponse(200, { message: resetMessage }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    const router = renderRecovery('/login?next=%2Fplan');

    await user.click(screen.getByRole('link', { name: 'Forgot password?' }));
    expect(router.state.location.pathname).toBe('/forgot-password');
    await lookUp(user);
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/auth/forgot-password', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ email }),
    }));

    await fillReset(user);
    await user.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(await screen.findByRole('status')).toHaveTextContent(resetMessage);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      email,
      answers: questions.map((q, i) => ({ questionId: q.id, answer: typedAnswers[i] })),
      password,
    });
    expect(fetchMock.mock.calls[1][0]).toBe('/api/auth/reset-password');
    expect(router.state.location.pathname).toBe('/login');
    expect(new URLSearchParams(router.state.location.search).get('next')).toBe('/plan');
  });

  it('checks the email, every answer, and matching passwords before making requests', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse(200, { questions }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    renderRecovery();

    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await lookUp(user);
    await screen.findByLabelText(questions[0].text);
    await user.type(screen.getByLabelText('New password'), password);
    await user.type(screen.getByLabelText('Confirm password'), 'Different-Password-52');
    await user.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(await screen.findAllByText('Enter your answer.')).toHaveLength(3);
    expect(screen.getByText('The passwords do not match.')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the form open for wrong answers and lockouts, and can start over with another email', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(200, { questions }))
      .mockResolvedValueOnce(jsonResponse(400, { error: mismatch }))
      .mockResolvedValueOnce(jsonResponse(429, { error: lockedError }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    const router = renderRecovery();

    await lookUp(user);
    await fillReset(user);
    await user.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(mismatch);
    await user.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(lockedError);
    expect(router.state.location.pathname).toBe('/forgot-password');

    await user.click(screen.getByRole('button', { name: 'Change email' }));
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.queryByLabelText(questions[0].text)).not.toBeInTheDocument();
  });
});
