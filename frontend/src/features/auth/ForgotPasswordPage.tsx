import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Alert, Button, Form, Spinner } from 'react-bootstrap';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { errorMessage, isApiError } from '../../api/client';
import { useDocumentTitle } from '../../lib/hooks';
import { passwordRules } from '../../lib/passwordRules';
import { useForgotPassword, useResetPassword } from '../../queries/auth';
import { AuthIntro } from './AuthPage';
import { PasswordInput } from './PasswordField';

const RESEND_COOLDOWN_S = 60;

export function ForgotPasswordPage() {
  useDocumentTitle('Reset your password');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');
  const loginUrl = `/login${next ? `?next=${encodeURIComponent(next)}` : ''}`;
  const requestCode = useForgotPassword();
  const resetPassword = useResetPassword();
  const [email, setEmail] = useState('');
  const [notice, setNotice] = useState('');
  const [requestError, setRequestError] = useState('');
  const [cooldownStarts, setCooldownStarts] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const emailForm = useForm({ defaultValues: { email: '' } });
  const resetForm = useForm({ defaultValues: { code: '', password: '', confirm: '' } });
  const password = useWatch({ control: resetForm.control, name: 'password' });
  const rules = passwordRules(password, email);
  const emailError = emailForm.formState.errors.email;
  const resetErrors = resetForm.formState.errors;
  const busy = requestCode.isPending || resetForm.formState.isSubmitting;

  useEffect(() => {
    if (!cooldownStarts) return;
    const resendAt = Date.now() + RESEND_COOLDOWN_S * 1000;
    const id = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setCooldown(remaining);
      if (remaining === 0) window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownStarts]);

  const sendCode = async (address: string) => {
    if (busy || cooldown > 0) return;
    setRequestError('');
    setNotice('');
    resetForm.clearErrors();
    try {
      const { message } = await requestCode.mutateAsync(address);
      setEmail(address);
      setNotice(message);
      resetForm.resetField('code');
    } catch (err) {
      setRequestError(errorMessage(err));
      if (!isApiError(err, 429)) return;
    }
    setCooldown(RESEND_COOLDOWN_S);
    setCooldownStarts((starts) => starts + 1);
  };

  const onReset = resetForm.handleSubmit(async ({ code, password }) => {
    if (requestCode.isPending) return;
    setNotice('');
    setRequestError('');
    try {
      await resetPassword.mutateAsync({ email, code, password });
      const loginParams = new URLSearchParams({ reset: '1' });
      if (next) loginParams.set('next', next);
      navigate(`/login?${loginParams}`, { replace: true });
    } catch (err) {
      if (isApiError(err, 400) && err.body.requirements?.length) {
        resetForm.setError('password', { message: `${err.body.requirements.join('. ')}.` });
      } else if (isApiError(err, 400) && err.body.error === 'Invalid or expired password reset code') {
        resetForm.setError('code', { message: 'That code is invalid or has expired. Try the newest code or request a new one.' });
      } else {
        resetForm.setError('root', { message: errorMessage(err) });
      }
    }
  });

  const changeEmail = () => {
    setEmail('');
    setNotice('');
    setRequestError('');
    setCooldownStarts(0);
    setCooldown(0);
    resetForm.reset();
  };

  const codeField = resetForm.register('code', {
    validate: (value) => /^\d{6}$/.test(value) || 'Enter the 6-digit code from the email.',
  });

  return (
    <div className="auth-page">
      <AuthIntro />
      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-card-body">
            <h2 className="h4 mb-2">{email ? 'Reset your password' : 'Forgot your password?'}</h2>
            {requestError && <Alert variant="danger" role="alert">{requestError}</Alert>}
            {resetErrors.root?.message && <Alert variant="danger" role="alert">{resetErrors.root.message}</Alert>}
            {notice && <Alert variant="info" role="status">{notice}</Alert>}
            {email ? (
              <>
                <p className="text-body-secondary text-break">Enter the code for <strong>{email}</strong>. Reset codes expire in 10 minutes.</p>
                <Form key="reset" noValidate onSubmit={onReset}>
                  <Form.Group className="mb-3" controlId="reset-code">
                    <Form.Label>Reset code</Form.Label>
                    <Form.Control
                      className="code-input"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      autoFocus
                      isInvalid={!!resetErrors.code}
                      aria-invalid={!!resetErrors.code}
                      aria-describedby="reset-code-error"
                      {...codeField}
                      onChange={(event) => {
                        event.currentTarget.value = event.currentTarget.value.replace(/\D/g, '').slice(0, 6);
                        void codeField.onChange(event);
                      }}
                    />
                    <Form.Control.Feedback type="invalid" id="reset-code-error">{resetErrors.code?.message}</Form.Control.Feedback>
                  </Form.Group>

                  <Form.Group className="mb-3" controlId="reset-password">
                    <Form.Label>New password</Form.Label>
                    <PasswordInput
                      autoComplete="new-password"
                      isInvalid={!!resetErrors.password}
                      aria-invalid={!!resetErrors.password}
                      aria-describedby={resetErrors.password ? 'reset-password-error reset-password-rules' : 'reset-password-rules'}
                      {...resetForm.register('password', {
                        validate: (value) => passwordRules(value, email).every((rule) => rule.ok) || 'Your password doesn’t meet every requirement below.',
                      })}
                    />
                    {resetErrors.password && (
                      <Form.Control.Feedback type="invalid" id="reset-password-error" className="d-block">
                        {resetErrors.password.message}
                      </Form.Control.Feedback>
                    )}
                    <ul className="pw-rules" id="reset-password-rules" aria-label="Password requirements">
                      {rules.map((rule) => (
                        <li key={rule.id} className={rule.ok ? 'ok' : ''}>
                          <span aria-hidden="true">{rule.ok ? '✓' : '○'}</span> {rule.label}
                          <span className="visually-hidden">{rule.ok ? ' (met)' : ' (not met)'}</span>
                        </li>
                      ))}
                    </ul>
                  </Form.Group>

                  <Form.Group className="mb-4" controlId="reset-confirm">
                    <Form.Label>Confirm password</Form.Label>
                    <PasswordInput
                      autoComplete="new-password"
                      isInvalid={!!resetErrors.confirm}
                      aria-invalid={!!resetErrors.confirm}
                      aria-describedby={resetErrors.confirm ? 'reset-confirm-error' : undefined}
                      {...resetForm.register('confirm', {
                        required: 'Type your password again.',
                        validate: (value, fields) => value === fields.password || 'The passwords do not match.',
                      })}
                    />
                    {resetErrors.confirm && (
                      <Form.Control.Feedback type="invalid" id="reset-confirm-error" className="d-block">
                        {resetErrors.confirm.message}
                      </Form.Control.Feedback>
                    )}
                  </Form.Group>

                  <Button type="submit" className="w-100" size="lg" disabled={busy}>
                    {resetPassword.isPending && <Spinner size="sm" className="me-2" aria-hidden="true" />}
                    {resetPassword.isPending ? 'Resetting…' : 'Reset password'}
                  </Button>
                </Form>
                <div className="d-flex flex-wrap align-items-center gap-2 mt-3 small">
                  <Button type="button" variant="link" size="sm" className="p-0" onClick={() => void sendCode(email)} disabled={busy || cooldown > 0}>
                    {requestCode.isPending ? 'Sending…' : cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
                  </Button>
                  <Button type="button" variant="link" size="sm" className="p-0" onClick={changeEmail} disabled={busy}>Change email</Button>
                </div>
              </>
            ) : (
              <Form key="request" noValidate onSubmit={emailForm.handleSubmit(({ email }) => sendCode(email.trim().toLowerCase()))}>
                <Form.Group className="mb-3" controlId="recovery-email">
                  <Form.Label>Email</Form.Label>
                  <Form.Control
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoFocus
                    isInvalid={!!emailError}
                    aria-invalid={!!emailError}
                    aria-describedby="recovery-email-error"
                    {...emailForm.register('email', {
                      setValueAs: (value: string) => value.trim(),
                      validate: (value) => (value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) || 'Enter a valid email address.',
                    })}
                  />
                  <Form.Control.Feedback type="invalid" id="recovery-email-error">{emailError?.message}</Form.Control.Feedback>
                </Form.Group>

                <Button type="submit" className="w-100" size="lg" disabled={busy || cooldown > 0}>
                  {requestCode.isPending && <Spinner size="sm" className="me-2" aria-hidden="true" />}
                  {requestCode.isPending ? 'Sending…' : cooldown > 0 ? `Try again in ${cooldown}s` : 'Send reset code'}
                </Button>
              </Form>
            )}
            <p className="small mt-3 mb-0"><Link to={loginUrl}>Back to log in</Link></p>
          </div>
        </div>
      </main>
    </div>
  );
}
