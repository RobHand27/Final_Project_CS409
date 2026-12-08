import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Alert, Button, Form, Spinner } from 'react-bootstrap';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { errorMessage, isApiError } from '../../api/client';
import { safeNext } from '../../components/guards';
import { useLogin } from '../../queries/auth';
import { PasswordInput } from './PasswordField';

const schema = z.object({
  email: z.string().trim().min(1, 'Enter your email.').pipe(z.email('Enter a valid email address.')),
  password: z.string().min(1, 'Enter your password.'),
});
type LoginValues = z.infer<typeof schema>;

export function LoginForm() {
  const login = useLogin();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(schema), mode: 'onTouched', defaultValues: { email: '', password: '' } });

  const onSubmit = async ({ email, password }: LoginValues) => {
    const normalized = email.trim().toLowerCase();
    try {
      await login.mutateAsync({ email: normalized, password });
      navigate(safeNext(next), { replace: true });
    } catch (err) {
      if (isApiError(err, 403) && err.body.code === 'unverified') {
        navigate(`/verify?email=${encodeURIComponent(normalized)}&reason=unverified`);
      } else if (isApiError(err, 401)) {
        setError('root', { message: 'Incorrect email or password.' });
      } else {
        setError('root', { message: errorMessage(err) });
      }
    }
  };

  return (
    <Form noValidate onSubmit={handleSubmit(onSubmit)}>
      {params.get('verified') && !errors.root && <Alert variant="success">Your email is verified. Log in to continue.</Alert>}
      {params.get('reset') === '1' && !errors.root && <Alert variant="success" role="status">Password reset. Log in with your new password.</Alert>}
      {errors.root && (
        <Alert variant="danger" role="alert">
          {errors.root.message}
        </Alert>
      )}

      <Form.Group className="mb-3" controlId="login-email">
        <Form.Label>Email</Form.Label>
        <Form.Control
          type="email"
          autoComplete="email"
          inputMode="email"
          autoFocus
          isInvalid={!!errors.email}
          aria-describedby="login-email-error"
          {...register('email')}
        />
        <Form.Control.Feedback type="invalid" id="login-email-error">
          {errors.email?.message}
        </Form.Control.Feedback>
      </Form.Group>

      <Form.Group className="mb-4" controlId="login-password">
        <Form.Label>Password</Form.Label>
        <PasswordInput autoComplete="current-password" isInvalid={!!errors.password} aria-describedby="login-password-error" {...register('password')} />
        {errors.password && (
          <Form.Control.Feedback type="invalid" id="login-password-error" className="d-block">
            {errors.password.message}
          </Form.Control.Feedback>
        )}
        <div className="mt-2 small text-end">
          <Link to={`/forgot-password${next ? `?next=${encodeURIComponent(next)}` : ''}`}>Forgot password?</Link>
        </div>
      </Form.Group>

      <Button type="submit" className="w-100" size="lg" disabled={isSubmitting}>
        {isSubmitting && <Spinner size="sm" className="me-2" aria-hidden="true" />}
        {isSubmitting ? 'Logging in…' : 'Log in'}
      </Button>
      <p className="small text-body-secondary mt-3 mb-0">
        New to Duely? <Link to="/signup">Create an account</Link>
      </p>
    </Form>
  );
}
