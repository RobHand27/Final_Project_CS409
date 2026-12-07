import { forwardRef, useState, type ComponentPropsWithoutRef } from 'react';
import { Button, Form, InputGroup } from 'react-bootstrap';

type Props = Omit<ComponentPropsWithoutRef<'input'>, 'type' | 'size' | 'value'> & {
  isInvalid?: boolean;
  value?: string | number | string[];
};

/** Password input with a Show/Hide toggle. */
export const PasswordInput = forwardRef<HTMLInputElement, Props>(function PasswordInput({ isInvalid, ...props }, ref) {
  const [visible, setVisible] = useState(false);
  return (
    <InputGroup hasValidation>
      <Form.Control ref={ref} type={visible ? 'text' : 'password'} isInvalid={isInvalid} {...props} />
      <Button
        variant="outline-secondary"
        onClick={() => setVisible((v) => !v)}
        aria-pressed={visible}
        aria-label={visible ? 'Hide password' : 'Show password'}
        className="pw-toggle"
      >
        {visible ? 'Hide' : 'Show'}
      </Button>
    </InputGroup>
  );
});
