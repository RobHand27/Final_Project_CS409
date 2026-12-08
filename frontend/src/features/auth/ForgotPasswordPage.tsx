import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Alert, Button, Form, Spinner } from 'react-bootstrap';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { errorMessage, isApiError } from '../../api/client';
import type { SecurityQuestion } from '../../api/types';
import { useDocumentTitle } from '../../lib/hooks';
import { passwordRules } from '../../lib/passwordRules';
import { useForgotPassword, useResetPassword } from '../../queries/auth';
import { AuthIntro } from './AuthPage';
import { PasswordInput } from './PasswordField';

interface ResetValues {
  answers: string[];
  password: string;
  confirm: string;
}

export function ForgotPasswordPage() {
  useDocumentTitle('Reset your password');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');
  const loginUrl = `/login${next ? `?next=${encodeURIComponent(next)}` : ''}`;
  const lookup = useForgotPassword();
  const resetPassword = useResetPassword();
  const [email, setEmail] = useState('');
  const [questions, setQuestions] = useState<SecurityQuestion[]>([]);
  const [requestError, setRequestError] = useState('');
  const emailForm = useForm({ defaultValues: { email: '' } });
  const resetForm = useForm<ResetValues>({ defaultValues: { answers: [], password: '', confirm: '' } });
  const password = useWatch({ control: resetForm.control, name: 'password' });
  const rules = passwordRules(password, email);
  const emailError = emailForm.formState.errors.email;
  const resetErrors = resetForm.formState.errors;
  const busy = lookup.isPending || resetForm.formState.isSubmitting;

  const findAccount = emailForm.handleSubmit(async ({ email }) => {
    const address = email.trim().toLowerCase();
    setRequestError('');
    try {
      const found = await lookup.mutateAsync(address);
      resetForm.reset({ answers: found.map(() => ''), password: '', confirm: '' });
      setQuestions(found);
      setEmail(address);
    } catch (err) {
      setRequestError(errorMessage(err));
    }
  });

  const onReset = resetForm.handleSubmit(async ({ answers, password }) => {
    try {
      await resetPassword.mutateAsync({
        email,
        answers: questions.map((q, i) => ({ questionId: q.id, answer: answers[i] })),
        password,
      });
      const loginParams = new URLSearchParams({ reset: '1' });
      if (next) loginParams.set('next', next);
      navigate(`/login?${loginParams}`, { replace: true });
    } catch (err) {
      if (isApiError(err, 400) && err.body.requirements?.length) {
        resetForm.setError('password', { message: `${err.body.requirements.join('. ')}.` });
      } else {
        resetForm.setError('root', { message: errorMessage(err) });
      }
    }
  });

  const changeEmail = () => {
    setEmail('');
    setQuestions([]);
    setRequestError('');
    resetForm.reset({ answers: [], password: '', confirm: '' });
  };

  return (
    <div className="auth-page">
      <AuthIntro />
      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-card-body">
            <h2 className="h4 mb-2">{email ? 'Reset your password' : 'Forgot your password?'}</h2>
            {requestError && <Alert variant="danger" role="alert">{requestError}</Alert>}
            {resetErrors.root?.message && <Alert variant="danger" role="alert">{resetErrors.root.message}</Alert>}
            {email ? (
              <>
                <p className="text-body-secondary text-break">
                  Answer the security questions for <strong>{email}</strong>. Answers aren’t case-sensitive.
                </p>
                <Form key="reset" noValidate onSubmit={onReset}>
                  {questions.map((question, i) => {
                    const error = resetErrors.answers?.[i];
                    return (
                      <Form.Group key={question.id} className="mb-3" controlId={`reset-answer-${i}`}>
                        <Form.Label>{question.text}</Form.Label>
                        <Form.Control
                          autoComplete="off"
                          autoFocus={i === 0}
                          isInvalid={!!error}
                          aria-invalid={!!error}
                          aria-describedby={`reset-answer-${i}-error`}
                          {...resetForm.register(`answers.${i}`, {
                            validate: (value) => value.trim().length > 0 || 'Enter your answer.',
                          })}
                        />
                        <Form.Control.Feedback type="invalid" id={`reset-answer-${i}-error`}>{error?.message}</Form.Control.Feedback>
                      </Form.Group>
                    );
                  })}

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
                <div className="mt-3 small">
                  <Button type="button" variant="link" size="sm" className="p-0" onClick={changeEmail} disabled={busy}>Change email</Button>
                </div>
              </>
            ) : (
              <Form key="request" noValidate onSubmit={findAccount}>
                <p className="text-body-secondary">Enter your account email, then answer your security questions to choose a new password.</p>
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

                <Button type="submit" className="w-100" size="lg" disabled={busy}>
                  {lookup.isPending && <Spinner size="sm" className="me-2" aria-hidden="true" />}
                  {lookup.isPending ? 'Looking up…' : 'Continue'}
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
