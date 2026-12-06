import { useState, type FormEvent } from 'react';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useAppState } from '../context/AppStateContext';
import type { AuthMode } from '../types/duely';

export const Route = createFileRoute('/')({
  component: SignUpPage,
});

function SignUpPage() {
  const navigate = useNavigate();
  const { setOnboardingName } = useAppState();
  const [mode, setMode] = useState<AuthMode>('signup');
  const [formError, setFormError] = useState('');

  const isLogin = mode === 'login';

  const handleModeChange = (nextMode: AuthMode) => {
    setMode(nextMode);
    setFormError('');
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const emailInput = form.elements.namedItem('email') as HTMLInputElement;
    const passwordInput = form.elements.namedItem('password') as HTMLInputElement;
    const email = emailInput.value.trim();

    if (isLogin) {
      setFormError('');
      if (form.reportValidity()) {
        setFormError(
          'Log in is not connected to an account service in this prototype.',
        );
      }
      return;
    }

    setFormError('');
    if (!form.reportValidity()) return;

    if (!/^[^@\s]+@illinois\.edu$/i.test(email)) {
      setFormError('Please use your @illinois.edu email address.');
      emailInput.focus();
      return;
    }

    const confirmPasswordInput = form.elements.namedItem(
      'confirmPassword',
    ) as HTMLInputElement;
    if (passwordInput.value !== confirmPasswordInput.value) {
      setFormError('Passwords do not match.');
      confirmPasswordInput.focus();
      return;
    }

    const nameInput = form.elements.namedItem('name') as HTMLInputElement;
    setOnboardingName(nameInput.value.trim());
    void navigate({ to: '/setup' });
  };

  return (
    <div id="onboarding">
      <main className="onboarding-page">
        <section className="auth-intro">
          <div className="auth-brand">
            <span className="brand-mark">D</span>
            <strong>Duely</strong>
          </div>
          <h1>Every assignment from every platform, on one calendar.</h1>
          <ul>
            <li>Connect Canvas, PrairieLearn, and Gradescope once.</li>
            <li>
              See every due date in one place, and jump straight to the
              assignment.
            </li>
            <li>Get suggestions for which days to work on what.</li>
          </ul>
          <div className="auth-art" aria-hidden="true">
            <div className="art-platform art-canvas">CV</div>
            <div className="art-platform art-pl">PL</div>
            <div className="art-platform art-gs">GS</div>
            <div className="art-lines" />
            <div className="art-calendar">
              <span>Duely calendar</span>
              <div />
              <div />
              <div />
            </div>
          </div>
        </section>
        <section className="auth-main">
          <div className="auth-card">
            <div className="auth-tabs" role="tablist">
              <button
                type="button"
                className={isLogin ? undefined : 'active'}
                data-auth-mode="signup"
                onClick={() => handleModeChange('signup')}
              >
                Sign up
              </button>
              <button
                type="button"
                className={isLogin ? 'active' : undefined}
                data-auth-mode="login"
                onClick={() => handleModeChange('login')}
              >
                Log in
              </button>
            </div>
            <form id="accountForm" key={mode} noValidate onSubmit={handleSubmit}>
              {isLogin ? (
                <>
                  <label>
                    Email
                    <input
                      name="email"
                      type="email"
                      autoComplete="email"
                      placeholder="you@illinois.edu"
                      required
                    />
                  </label>
                  <label>
                    Password
                    <input
                      name="password"
                      type="password"
                      autoComplete="current-password"
                      required
                    />
                  </label>
                  <p className="form-hint">
                    Log in is a visual prototype and is not connected to an
                    account service.
                  </p>
                  <p className="form-error" id="formError" role="alert">
                    {formError}
                  </p>
                  <button className="primary auth-submit" type="submit">
                    Log in
                  </button>
                </>
              ) : (
                <>
                  <label>
                    Name
                    <input
                      name="name"
                      type="text"
                      autoComplete="name"
                      placeholder="Your name"
                      required
                    />
                  </label>
                  <label>
                    Illinois email
                    <input
                      name="email"
                      type="email"
                      autoComplete="email"
                      placeholder="you@illinois.edu"
                      required
                    />
                  </label>
                  <p className="form-hint">Use your @illinois.edu address.</p>
                  <label>
                    Password
                    <input
                      name="password"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      required
                    />
                  </label>
                  <p className="form-hint">At least 8 characters.</p>
                  <label>
                    Confirm password
                    <input
                      name="confirmPassword"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      required
                    />
                  </label>
                  <p className="form-error" id="formError" role="alert">
                    {formError}
                  </p>
                  <button className="primary auth-submit" type="submit">
                    Create account
                  </button>
                  <p className="prototype-note">
                    Prototype only: your details are validated locally and are
                    not saved or sent.
                  </p>
                </>
              )}
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}
