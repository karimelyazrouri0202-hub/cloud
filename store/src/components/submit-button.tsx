'use client';

import { createContext, useContext, type ComponentProps } from 'react';
import { useFormStatus } from 'react-dom';
import { buttonClass } from './ui';

/** Lets forms submitted from a transition (see ActionForm) report their pending state to their buttons. */
export const FormPendingContext = createContext(false);

/** Submit button that disables itself and shows a spinner while its form is being sent. */
export function SubmitButton({
  children,
  pendingText,
  variant,
  size,
  className,
  ...props
}: ComponentProps<'button'> & {
  pendingText?: string;
  variant?: Parameters<typeof buttonClass>[0];
  size?: Parameters<typeof buttonClass>[1];
}) {
  const status = useFormStatus();
  const contextPending = useContext(FormPendingContext);
  const pending = status.pending || contextPending;
  return (
    <button type="submit" disabled={pending || props.disabled} className={buttonClass(variant, size, className)} {...props}>
      {pending ? <Spinner /> : null}
      {pending && pendingText ? pendingText : children}
    </button>
  );
}

export function Spinner({ className = 'size-4' }: { className?: string }) {
  return (
    <svg className={`${className} animate-spin`} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="4" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
