import { Alert, Form } from 'react-bootstrap';
import { type FieldErrors, type Path, type UseFormReturn, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { errorMessage } from '../../api/client';
import type { SecurityAnswer } from '../../api/types';
import { useSecurityQuestions } from '../../queries/auth';

export const SECURITY_QUESTION_COUNT = 3;

export const emptySecurityAnswers = (): SecurityAnswer[] =>
  Array.from({ length: SECURITY_QUESTION_COUNT }, () => ({ questionId: '', answer: '' }));

/** Three different questions, each with a non-empty answer. */
export const securityAnswersSchema = z
  .array(
    z.object({
      questionId: z.string().min(1, 'Choose a question.'),
      answer: z.string().trim().min(1, 'Enter an answer.').max(100, 'Use at most 100 characters.'),
    }),
  )
  .length(SECURITY_QUESTION_COUNT)
  .superRefine((answers, ctx) => {
    answers.forEach((a, i) => {
      if (a.questionId && answers.findIndex((b) => b.questionId === a.questionId) !== i) {
        ctx.addIssue({ code: 'custom', path: [i, 'questionId'], message: 'Choose a different question for each one.' });
      }
    });
  });

interface WithSecurityAnswers {
  securityAnswers: SecurityAnswer[];
}

/** Question pickers and answer boxes for a form that has a `securityAnswers` field. */
export function SecurityQuestionsFields<T extends WithSecurityAnswers>({ form, idPrefix }: { form: UseFormReturn<T>; idPrefix: string }) {
  const questions = useSecurityQuestions();
  const chosen = (useWatch({ control: form.control, name: 'securityAnswers' as Path<T> }) as SecurityAnswer[] | undefined) ?? [];
  const errors = (form.formState.errors as FieldErrors<WithSecurityAnswers>).securityAnswers;

  return (
    <fieldset className="mb-3">
      <legend className="form-label fs-6 fw-semibold mb-1">Security questions</legend>
      <p className="small text-body-secondary mb-2">
        Choose {SECURITY_QUESTION_COUNT} questions. You’ll answer them to reset your password. Answers aren’t case-sensitive.
      </p>
      {questions.isError && (
        <Alert variant="danger" role="alert">
          Couldn’t load the security questions. {errorMessage(questions.error)}
        </Alert>
      )}
      {Array.from({ length: SECURITY_QUESTION_COUNT }, (_, i) => {
        const takenElsewhere = new Set(chosen.filter((_, j) => j !== i).map((a) => a?.questionId));
        const rowErrors = errors?.[i];
        const selectId = `${idPrefix}-question-${i}`;
        const answerId = `${idPrefix}-answer-${i}`;
        return (
          <div key={i} className="mb-3">
            <Form.Group controlId={selectId} className="mb-2">
              <Form.Label className="small mb-1">Question {i + 1}</Form.Label>
              <Form.Select
                isInvalid={!!rowErrors?.questionId}
                aria-describedby={`${selectId}-error`}
                disabled={!questions.data}
                {...form.register(`securityAnswers.${i}.questionId` as Path<T>)}
              >
                <option value="">{questions.isPending ? 'Loading questions…' : 'Choose a question'}</option>
                {questions.data
                  ?.filter((q) => !takenElsewhere.has(q.id))
                  .map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.text}
                    </option>
                  ))}
              </Form.Select>
              <Form.Control.Feedback type="invalid" id={`${selectId}-error`}>
                {rowErrors?.questionId?.message}
              </Form.Control.Feedback>
            </Form.Group>
            <Form.Group controlId={answerId}>
              <Form.Label className="visually-hidden">Answer {i + 1}</Form.Label>
              <Form.Control
                autoComplete="off"
                placeholder="Your answer"
                isInvalid={!!rowErrors?.answer}
                aria-describedby={`${answerId}-error`}
                {...form.register(`securityAnswers.${i}.answer` as Path<T>)}
              />
              <Form.Control.Feedback type="invalid" id={`${answerId}-error`}>
                {rowErrors?.answer?.message}
              </Form.Control.Feedback>
            </Form.Group>
          </div>
        );
      })}
    </fieldset>
  );
}
