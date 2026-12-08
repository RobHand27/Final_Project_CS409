import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SignupForm } from './SignupForm';

const questions = [
  { id: 'first-pet', text: 'What was the name of your first pet?' },
  { id: 'birth-city', text: 'In what city were you born?' },
  { id: 'first-job', text: 'What was your first job?' },
  { id: 'favorite-book', text: 'What is your favorite book?' },
];
const securityAnswers = [
  { questionId: 'first-pet', answer: 'Fluffy' },
  { questionId: 'birth-city', answer: 'Chicago' },
  { questionId: 'first-job', answer: 'Lifeguard' },
];

function renderForm() {
  const router = createMemoryRouter(
    [
      { path: '/signup', element: <SignupForm /> },
      { path: '/welcome/connect', element: <p>connect page</p> },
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

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Serves the question list; every other request gets `signupResponse`. */
function stubFetch(signupResponse?: () => Response) {
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve(url === '/api/auth/security-questions' ? jsonResponse(200, { questions }) : signupResponse!()),
  );
  vi.stubGlobal('fetch', fetchMock);
  const signupCalls = () => fetchMock.mock.calls.filter(([url]) => url === '/api/auth/signup') as unknown as [string, RequestInit][];
  return { fetchMock, signupCalls };
}

async function chooseQuestions(user: ReturnType<typeof userEvent.setup>, ids = securityAnswers.map((a) => a.questionId)) {
  for (const [i, id] of ids.entries()) {
    const select = screen.getByLabelText(`Question ${i + 1}`);
    await within(select).findByRole('option', { name: questions.find((q) => q.id === id)!.text });
    await user.selectOptions(select, id);
    await user.type(screen.getByLabelText(`Answer ${i + 1}`), securityAnswers[i].answer);
  }
}

async function fill(user: ReturnType<typeof userEvent.setup>, confirm = 'Tangerine-Kayak-42') {
  await user.type(screen.getByLabelText('Name'), 'Alex Chen');
  await user.type(screen.getByLabelText('Illinois email'), 'alexc2@illinois.edu');
  await user.type(screen.getByLabelText('Password'), 'Tangerine-Kayak-42');
  await user.type(screen.getByLabelText('Confirm password'), confirm);
  await chooseQuestions(user);
}

describe('SignupForm', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows field errors without calling the server', async () => {
    const { signupCalls } = stubFetch();
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByLabelText('Illinois email'), 'alex@gmail.com');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Enter your name.')).toBeInTheDocument();
    expect(screen.getByText('Use your @illinois.edu address.', { selector: '.invalid-feedback' })).toBeInTheDocument();
    expect(screen.getAllByText('Choose a question.')).toHaveLength(3);
    expect(screen.getAllByText('Enter an answer.')).toHaveLength(3);
    expect(signupCalls()).toHaveLength(0);
  });

  it('only offers each question once across the three pickers', async () => {
    stubFetch();
    const user = userEvent.setup();
    renderForm();
    const first = screen.getByLabelText('Question 1');
    await within(first).findByRole('option', { name: questions[0].text });
    await user.selectOptions(first, 'first-pet');
    const optionsIn = (label: string) =>
      Array.from((screen.getByLabelText(label) as HTMLSelectElement).options).map((o) => o.value);
    expect(optionsIn('Question 1')).toContain('first-pet');
    expect(optionsIn('Question 2')).not.toContain('first-pet');
    expect(optionsIn('Question 3')).not.toContain('first-pet');
  });

  it('says when the passwords do not match', async () => {
    stubFetch();
    const user = userEvent.setup();
    renderForm();
    await fill(user, 'Tangerine-Kayak-43');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText(/passwords do not match/i)).toBeInTheDocument();
  });

  it('shows the server error when the email is taken', async () => {
    stubFetch(() => jsonResponse(409, { error: 'An account with this email already exists' }));
    const user = userEvent.setup();
    renderForm();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText(/already exists/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Log in instead' })).toBeInTheDocument();
  });

  it('sends the security answers, signs in, and goes to platform setup', async () => {
    const { signupCalls } = stubFetch(() =>
      jsonResponse(201, { user: { id: 'u1', email: 'alexc2@illinois.edu', name: 'Alex Chen', hasSecurityQuestions: true } }),
    );
    const user = userEvent.setup();
    const router = renderForm();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('connect page')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/welcome/connect');
    expect(JSON.parse(signupCalls()[0][1].body as string)).toEqual({
      name: 'Alex Chen',
      email: 'alexc2@illinois.edu',
      password: 'Tangerine-Kayak-42',
      securityAnswers,
    });
  });
});
