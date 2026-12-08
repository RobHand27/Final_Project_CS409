import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Alert, Button, Form, Spinner } from 'react-bootstrap';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { errorMessage, isApiError } from '../../api/client';
import { safeNext, useCurrentUser } from '../../components/guards';
import { BrandMark } from '../../components/ui';
import { useDocumentTitle } from '../../lib/hooks';
import { useSetSecurityQuestions } from '../../queries/auth';
import { PasswordInput } from './PasswordField';
import { SecurityQuestionsFields, emptySecurityAnswers, securityAnswersSchema } from './SecurityQuestionsFields';

const schema = z.object({
  password: z.string().min(1, 'Enter your current password.'),
  securityAnswers: securityAnswersSchema,
});

/** Set up (older accounts, sent here by RequireAuth) or change the signed-in user's security questions. */
export function SecurityQuestionsSetupPage() {
  const user = useCurrentUser();
  const firstTime = !user.hasSecurityQuestions;
  useDocumentTitle(firstTime ? 'Set up security questions' : 'Update security questions');
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const save = useSetSecurityQuestions();
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: { password: '', securityAnswers: emptySecurityAnswers() },
  });
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = form;

  const onSubmit = handleSubmit(async (values) => {
    try {
      await save.mutateAsync(values);
      navigate(safeNext(params.get('next')), { replace: true });
    } catch (err) {
      if (isApiError(err, 400) && err.body.code === 'wrong_password') {
        setError('password', { message: 'That password is incorrect.' });
      } else {
        setError('root', { message: errorMessage(err) });
      }
    }
  });

  return (
    <div className="onboarding">
      <div className="onboarding-inner" style={{ maxWidth: 560 }}>
        <div className="mb-4">
          <BrandMark />
        </div>
        <h1 className="h2">{firstTime ? 'Set up security questions' : 'Update security questions'}</h1>
        <p className="lead-text">
          {firstTime
            ? 'Duely now uses security questions to reset forgotten passwords. Choose yours to keep using your account.'
            : 'Your new answers replace the old ones.'}
        </p>

        <Form noValidate onSubmit={onSubmit}>
          {errors.root && (
            <Alert variant="danger" role="alert">
              {errors.root.message}
            </Alert>
          )}
          <Form.Group className="mb-3" controlId="setup-password">
            <Form.Label>Current password</Form.Label>
            <PasswordInput
              autoComplete="current-password"
              isInvalid={!!errors.password}
              aria-describedby="setup-password-error"
              {...register('password')}
            />
            {errors.password && (
              <Form.Control.Feedback type="invalid" id="setup-password-error" className="d-block">
                {errors.password.message}
              </Form.Control.Feedback>
            )}
          </Form.Group>

          <SecurityQuestionsFields form={form} idPrefix="setup" />

          <div className="d-flex align-items-center gap-3">
            <Button type="submit" size="lg" disabled={isSubmitting}>
              {isSubmitting && <Spinner size="sm" className="me-2" aria-hidden="true" />}
              {isSubmitting ? 'Saving…' : 'Save security questions'}
            </Button>
            {!firstTime && <Link to={safeNext(params.get('next'))}>Cancel</Link>}
          </div>
        </Form>
      </div>
    </div>
  );
}
