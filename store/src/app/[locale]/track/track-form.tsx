'use client';

import { useActionState } from 'react';
import { Alert, Field, Input } from '@/components/ui';
import { SubmitButton } from '@/components/submit-button';
import { findOrderAction, type TrackState } from './actions';

/** The customer types the order number and their phone; the action sends them to their order's own page. */
export function TrackForm({
  locale,
  texts,
}: {
  locale: string;
  texts: { number: string; phone: string; submit: string; searching: string; notFound: string; placeholder: string };
}) {
  const [state, formAction] = useActionState<TrackState, FormData>(findOrderAction, null);
  return (
    <form action={formAction} className="mt-6 space-y-4">
      <input type="hidden" name="locale" value={locale} />
      <Field label={texts.number} htmlFor="track-number">
        <Input id="track-number" name="number" required inputMode="numeric" autoComplete="off" dir="ltr" placeholder="1001" />
      </Field>
      <Field label={texts.phone} htmlFor="track-phone">
        <Input id="track-phone" name="phone" required type="tel" autoComplete="tel" dir="ltr" placeholder={texts.placeholder} />
      </Field>
      {state?.error ? <Alert tone="warning">{texts.notFound}</Alert> : null}
      <SubmitButton className="w-full" pendingText={texts.searching}>
        {texts.submit}
      </SubmitButton>
    </form>
  );
}
