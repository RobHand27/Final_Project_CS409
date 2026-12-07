import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, Form, Spinner } from 'react-bootstrap';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { errorMessage, isApiError } from '../../api/client';
import { useDocumentTitle } from '../../lib/hooks';
import { useResendCode, useVerify } from '../../queries/auth';
import { AuthIntro } from './AuthPage';

const RESEND_COOLDOWN_S = 60; // matches RESEND_COOLDOWN_MS in the backend

export function VerifyEmailPage() {
  useDocumentTitle('Verify your email');
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const verify = useVerify();
  const resend = useResendCode();

  const [email, setEmail] = useState(params.get('email') ?? '');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(() => ((location.state as { codeSent?: boolean } | null)?.codeSent ? RESEND_COOLDOWN_S : 0));
  const emailFromLink = Boolean(params.get('email'));

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  const submit = async (value: string) => {
    setError(null);
    if (!/^\d{6}$/.test(value)) {
      setError('Enter the 6-digit code from the email.');
      return;
    }
    try {
      const res = await verify.mutateAsync({ email: email.trim().toLowerCase(), code: value });
      if (res.user) navigate('/welcome/connect', { replace: true });
      else navigate('/login?verified=1', { replace: true });
    } catch (err) {
      setCode('');
      if (isApiError(err, 400)) setError('That code is wrong or has expired. Check the newest email, or send a new code.');
      else if (isApiError(err, 429)) setError('Too many wrong tries. Send a new code and use that one.');
      else setError(errorMessage(err));
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit(code);
  };

  const onResend = async () => {
    setError(null);
    setNotice(null);
    try {
      await resend.mutateAsync(email.trim().toLowerCase());
      setNotice(`We sent a new code to ${email}. It expires in 10 minutes.`);
      setCooldown(RESEND_COOLDOWN_S);
    } catch (err) {
      if (isApiError(err, 429)) {
        setCooldown(RESEND_COOLDOWN_S);
        setError('A code was sent less than a minute ago. You can ask for another when the timer runs out.');
      } else setError(errorMessage(err));
    }
  };

  return (
    <div className="auth-page">
      <AuthIntro />
      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-card-body">
            <h2 className="h4 mb-2">Check your email</h2>
            {params.get('reason') === 'unverified' ? (
              <Alert variant="info">Your email isn’t verified yet. Enter the code we sent you, or send a new one.</Alert>
            ) : (
              <p className="text-body-secondary">
                We sent a 6-digit code to {emailFromLink ? <strong>{email}</strong> : 'your email'}. It expires in 10 minutes.
              </p>
            )}
            {error && (
              <Alert variant="danger" role="alert">
                {error}
              </Alert>
            )}
            {notice && !error && (
              <Alert variant="success" role="status">
                {notice}
              </Alert>
            )}

            <Form noValidate onSubmit={onSubmit}>
              {!emailFromLink && (
                <Form.Group className="mb-3" controlId="verify-email">
                  <Form.Label>Email</Form.Label>
                  <Form.Control type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </Form.Group>
              )}
              <Form.Group className="mb-3" controlId="verify-code">
                <Form.Label>Verification code</Form.Label>
                <Form.Control
                  className="code-input"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  value={code}
                  disabled={verify.isPending}
                  isInvalid={!!error}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                    setCode(digits);
                    if (digits.length === 6) void submit(digits);
                  }}
                />
              </Form.Group>
              <Button type="submit" size="lg" className="w-100" disabled={verify.isPending || !email}>
                {verify.isPending && <Spinner size="sm" className="me-2" aria-hidden="true" />}
                {verify.isPending ? 'Checking…' : 'Verify email'}
              </Button>
            </Form>

            <div className="d-flex flex-wrap align-items-center gap-2 mt-3 small">
              <span className="text-body-secondary">Didn’t get it? Check spam, or</span>
              <Button variant="link" size="sm" className="p-0" onClick={onResend} disabled={cooldown > 0 || resend.isPending || !email}>
                {cooldown > 0 ? `send a new code in ${cooldown}s` : resend.isPending ? 'sending…' : 'send a new code'}
              </Button>
            </div>
            <p className="small text-body-secondary mt-2 mb-0">
              Wrong email? <Link to="/signup">Sign up again</Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
