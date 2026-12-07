import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { Alert, Button, Form, Spinner } from 'react-bootstrap';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { errorMessage, isApiError } from '../../api/client';
import { passwordRules } from '../../lib/passwordRules';
import { useSignup } from '../../queries/auth';
import { PasswordInput } from './PasswordField';

const schema = z
  .object({
    name: z.string().trim().min(1, 'Enter your name.').max(80, 'Use at most 80 characters.'),
    email: z
      .string()
      .trim()
      .min(1, 'Enter your Illinois email.')
      .pipe(z.email('Enter a valid email address.'))
      .refine((e) => e.toLowerCase().endsWith('@illinois.edu'), 'Use your @illinois.edu address.'),
    password: z.string().min(1, 'Choose a password.'),
    confirm: z.string().min(1, 'Type your password again.'),
  })
  .superRefine((v, ctx) => {
    if (!passwordRules(v.password, v.email).every((r) => r.ok)) {
      ctx.addIssue({ code: 'custom', path: ['password'], message: 'Your password doesn’t meet every requirement below.' });
    }
    if (v.confirm !== v.password) {
      ctx.addIssue({ code: 'custom', path: ['confirm'], message: 'The passwords do not match. Type the same password again.' });
    }
  });

type SignupValues = z.infer<typeof schema>;

export function SignupForm() {
  const signup = useSignup();
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SignupValues>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: { name: '', email: '', password: '', confirm: '' },
  });

  const [password, email] = useWatch({ control, name: ['password', 'email'] });
  const rules = passwordRules(password ?? '', email ?? '');

  const onSubmit = async (values: SignupValues) => {
    const normalizedEmail = values.email.trim().toLowerCase();
    try {
      await signup.mutateAsync({ name: values.name.trim(), email: normalizedEmail, password: values.password });
      navigate(`/verify?email=${encodeURIComponent(normalizedEmail)}`, { state: { codeSent: true } });
    } catch (err) {
      if (isApiError(err, 409)) {
        setError('email', { message: 'An account with this email already exists.' });
      } else if (isApiError(err, 400) && err.body.requirements?.length) {
        setError('password', { message: `${err.body.requirements.join('. ')}.` });
      } else if (isApiError(err, 429)) {
        setError('root', { message: 'We sent you a code less than a minute ago. Check your inbox, or wait a moment and try again.' });
      } else {
        setError('root', { message: errorMessage(err) });
      }
    }
  };

  return (
    <Form noValidate onSubmit={handleSubmit(onSubmit)}>
      {errors.root && (
        <Alert variant="danger" role="alert">
          {errors.root.message}
          {isApiError(signup.error, 429) && email && (
            <>
              {' '}
              <Link to={`/verify?email=${encodeURIComponent(email.trim().toLowerCase())}`}>Enter your code</Link>
            </>
          )}
        </Alert>
      )}

      <Form.Group className="mb-3" controlId="signup-name">
        <Form.Label>Name</Form.Label>
        <Form.Control autoComplete="name" isInvalid={!!errors.name} aria-describedby="signup-name-error" {...register('name')} />
        <Form.Control.Feedback type="invalid" id="signup-name-error">
          {errors.name?.message}
        </Form.Control.Feedback>
      </Form.Group>

      <Form.Group className="mb-3" controlId="signup-email">
        <Form.Label>Illinois email</Form.Label>
        <Form.Control
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="netid@illinois.edu"
          isInvalid={!!errors.email}
          aria-describedby="signup-email-help signup-email-error"
          {...register('email')}
        />
        {errors.email ? (
          <Form.Control.Feedback type="invalid" id="signup-email-error" className="d-block">
            {errors.email.message}{' '}
            {errors.email.message?.includes('already exists') && <Link to="/login">Log in instead</Link>}
          </Form.Control.Feedback>
        ) : (
          <Form.Text id="signup-email-help">Use your @illinois.edu address.</Form.Text>
        )}
      </Form.Group>

      <Form.Group className="mb-3" controlId="signup-password">
        <Form.Label>Password</Form.Label>
        <PasswordInput
          autoComplete="new-password"
          isInvalid={!!errors.password}
          aria-describedby="signup-password-rules signup-password-error"
          {...register('password')}
        />
        {errors.password && (
          <Form.Control.Feedback type="invalid" id="signup-password-error" className="d-block">
            {errors.password.message}
          </Form.Control.Feedback>
        )}
        <ul className="pw-rules" id="signup-password-rules" aria-label="Password requirements">
          {rules.map((r) => (
            <li key={r.id} className={r.ok ? 'ok' : ''}>
              <span aria-hidden="true">{r.ok ? '✓' : '○'}</span> {r.label}
              <span className="visually-hidden">{r.ok ? ' (met)' : ' (not met)'}</span>
            </li>
          ))}
        </ul>
      </Form.Group>

      <Form.Group className="mb-4" controlId="signup-confirm">
        <Form.Label>Confirm password</Form.Label>
        <PasswordInput
          autoComplete="new-password"
          isInvalid={!!errors.confirm}
          aria-describedby="signup-confirm-error"
          {...register('confirm')}
        />
        {errors.confirm && (
          <Form.Control.Feedback type="invalid" id="signup-confirm-error" className="d-block">
            {errors.confirm.message}
          </Form.Control.Feedback>
        )}
      </Form.Group>

      <Button type="submit" className="w-100" size="lg" disabled={isSubmitting}>
        {isSubmitting && <Spinner size="sm" className="me-2" aria-hidden="true" />}
        {isSubmitting ? 'Creating account…' : 'Create account'}
      </Button>
      <p className="small text-body-secondary mt-3 mb-0">We’ll email you a 6-digit code to confirm it’s you.</p>
    </Form>
  );
}
