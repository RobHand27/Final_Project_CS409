import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequireAuth, SECURITY_QUESTIONS_PATH } from '../../components/guards';
import { queryKeys } from '../../queries/keys';
import { SecurityQuestionsSetupPage } from './SecurityQuestionsSetupPage';

const account = { id: '1', name: 'Test Student', email: 'student@illinois.edu', hasSecurityQuestions: false };
const questions = [
  { id: 'first-pet', text: 'What was the name of your first pet?' },
  { id: 'birth-city', text: 'In what city were you born?' },
  { id: 'first-job', text: 'What was your first job?' },
];

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function renderApp(path: string) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  client.setQueryData(queryKeys.me, account);
  const router = createMemoryRouter([
    {
      element: <RequireAuth />,
      children: [
        { path: '/plan', element: <h1>Study plan</h1> },
        { path: SECURITY_QUESTIONS_PATH, element: <SecurityQuestionsSetupPage /> },
      ],
    },
  ], { initialEntries: [path] });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe('security questions setup', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends accounts without questions to set them up, then back to where they were going', async () => {
    const saveResponses = [
      jsonResponse(400, { error: 'Incorrect password', code: 'wrong_password' }),
      jsonResponse(200, { user: { ...account, hasSecurityQuestions: true } }),
    ];
    const fetchMock = vi.fn((url: string, init?: RequestInit) =>
      Promise.resolve(init?.method === 'GET' && url === '/api/auth/security-questions' ? jsonResponse(200, { questions }) : saveResponses.shift()!),
    );
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    const router = renderApp('/plan');

    expect(await screen.findByRole('heading', { name: 'Set up security questions' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(SECURITY_QUESTIONS_PATH);
    expect(router.state.location.search).toBe('?next=%2Fplan');

    await user.type(screen.getByLabelText('Current password'), 'wrong-password');
    for (const [i, q] of questions.entries()) {
      const select = screen.getByLabelText(`Question ${i + 1}`);
      await within(select).findByRole('option', { name: q.text });
      await user.selectOptions(select, q.id);
      await user.type(screen.getByLabelText(`Answer ${i + 1}`), `answer ${i}`);
    }
    await user.click(screen.getByRole('button', { name: 'Save security questions' }));
    expect(await screen.findByText('That password is incorrect.')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Current password'));
    await user.type(screen.getByLabelText('Current password'), 'Right-Password-42');
    await user.click(screen.getByRole('button', { name: 'Save security questions' }));
    expect(await screen.findByRole('heading', { name: 'Study plan' })).toBeInTheDocument();

    const saveCall = fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT').at(-1) as unknown as [string, RequestInit];
    expect(saveCall[1].method).toBe('PUT');
    expect(JSON.parse(saveCall[1].body as string)).toEqual({
      password: 'Right-Password-42',
      securityAnswers: questions.map((q, i) => ({ questionId: q.id, answer: `answer ${i}` })),
    });
  });
});
