'use client';

import { useT } from '@/i18n/admin/client';
import { useState } from 'react';
import { ActionForm } from '@/components/admin/action-form';
import { SubmitButton } from '@/components/submit-button';
import { Field, Select } from '@/components/ui';
import type { Dialect, Locale } from '@/db/schema';
import { createMarketAction } from './actions';
import { MarketFields, type Choice } from './market-fields';

/** A country not added yet, with its suggested currency, language and Arabic dialect. */
export type CountryChoice = Choice & { currency: string; language: Locale; dialect: Dialect | null };

/** Add one country: its currency, language and dialect are pre-filled, everything stays editable. */
export function NewMarketForm({
  countries,
  currencies,
  languages,
  dialects,
  baseCurrency,
  rateHints,
}: {
  countries: CountryChoice[];
  currencies: Choice[];
  languages: Choice[];
  dialects: Choice[];
  baseCurrency: string;
  /** Suggested rate per currency, so nobody has to look one up. */
  rateHints: Record<string, number>;
}) {
  const t = useT();
  const [country, setCountry] = useState('');
  const picked = countries.find((c) => c.code === country);

  return (
    <ActionForm action={createMarketAction} className="space-y-4">
      <Field label={t('الدولة')} htmlFor="new-country" hint={picked ? undefined : t('العملة واللغة واللهجة تُقترح تلقائياً، ويمكنك تغييرها.')}>
        <Select id="new-country" name="country" required value={country} onChange={(e) => setCountry(e.target.value)}>
          <option value="" disabled>
            {t('اختر الدولة…')}
          </option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name} ({c.code})
            </option>
          ))}
        </Select>
      </Field>
      {picked ? (
        <MarketFields
          key={picked.code}
          idPrefix="new"
          values={{
            currency: picked.currency,
            rate: picked.currency === baseCurrency ? 1 : (rateHints[picked.currency] ?? null),
            autoRate: false,
            rounding: 'auto',
            language: picked.language,
            dialect: picked.dialect,
            shippingFee: '0',
            shippingCost: '0',
          }}
          currencies={currencies}
          languages={languages}
          dialects={dialects}
          baseCurrency={baseCurrency}
          allowAutoRounding
          rateHints={rateHints}
        />
      ) : null}
      <SubmitButton className="w-full" disabled={!picked} pendingText={t('جاري الإضافة…')}>
        {t('إضافة الدولة')}
      </SubmitButton>
    </ActionForm>
  );
}
