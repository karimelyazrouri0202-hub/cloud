'use client';

import { useActionState } from 'react';
import { SubmitButton } from '@/components/submit-button';
import { Alert, Card, Field, Input } from '@/components/ui';
import { loginAction, type LoginState } from '../actions';

export function LoginForm() {
  const [state, action] = useActionState<LoginState, FormData>(loginAction, null);
  return (
    <Card className="p-6 shadow-sm">
      <form action={action} className="space-y-4">
        <Field label="البريد الإلكتروني" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="username" dir="ltr" required />
        </Field>
        <Field label="كلمة المرور" htmlFor="password">
          <Input id="password" name="password" type="password" autoComplete="current-password" dir="ltr" required />
        </Field>
        {state?.error ? <Alert>{state.error}</Alert> : null}
        <SubmitButton className="w-full" size="lg" pendingText="جاري الدخول…">
          دخول
        </SubmitButton>
      </form>
    </Card>
  );
}
