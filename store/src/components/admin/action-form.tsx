'use client';

import { startTransition, useActionState, useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { FormPendingContext } from '@/components/submit-button';
import { Alert } from '@/components/ui';

export type ActionState = { error?: string; success?: string } | null;
export type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

/**
 * Submits a form to a server action from a transition and returns the clicked button's name/value too.
 * Unlike `<form action={…}>`, React does not reset the fields afterwards, so a validation error keeps what was typed.
 */
export function useFormSubmit(formAction: (formData: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const formData = new FormData(event.currentTarget, submitter);
    startTransition(() => formAction(formData));
  };
}

/** A form bound to a server action, showing its success or error message underneath. */
export function ActionForm({
  action,
  children,
  className,
  id,
  resetOnSuccess = false,
}: {
  action: FormAction;
  children: ReactNode;
  className?: string;
  id?: string;
  /** Clear the fields after a successful submit (e.g. "add a note"). */
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, null);
  const ref = useRef<HTMLFormElement>(null);
  const onSubmit = useFormSubmit(formAction);

  useEffect(() => {
    if (resetOnSuccess && state?.success) ref.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form ref={ref} onSubmit={onSubmit} className={className} id={id} aria-busy={pending}>
      <FormPendingContext value={pending}>{children}</FormPendingContext>
      {state?.error ? <Alert className="mt-3">{state.error}</Alert> : null}
      {state?.success ? (
        <Alert tone="success" className="mt-3">
          {state.success}
        </Alert>
      ) : null}
    </form>
  );
}
