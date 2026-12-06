'use client';

import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { ActionForm } from '@/components/admin/action-form';
import { SubmitButton } from '@/components/submit-button';
import { Field, Input, Select } from '@/components/ui';
import type { Rounding } from '@/db/schema';
import { ROUNDING_LABELS } from '@/lib/pricing';
import { createMarketAction } from './actions';

type Choice = { code: string; name: string };

/** Add a country: its currency is pre-filled, then the admin sets the exchange rate and the rounding. */
export function NewMarketForm({
  countries,
  currencies,
  countryCurrency,
  baseCurrency,
}: {
  countries: Choice[];
  currencies: Choice[];
  countryCurrency: Record<string, string>;
  baseCurrency: string;
}) {
  const [country, setCountry] = useState('');
  const [currency, setCurrency] = useState(baseCurrency);
  const [rate, setRate] = useState('1');
  const [rounding, setRounding] = useState<Rounding>('exact');

  function pickCurrency(code: string) {
    setCurrency(code);
    if (code === baseCurrency) {
      setRate('1');
      setRounding('exact');
    } else {
      setRate((r) => (r === '1' ? '' : r));
      setRounding('end9');
    }
  }

  function pickCountry(code: string) {
    setCountry(code);
    const suggested = countryCurrency[code];
    if (suggested && currencies.some((c) => c.code === suggested)) pickCurrency(suggested);
  }

  return (
    <ActionForm action={createMarketAction} className="space-y-4">
      <Field label="الدولة" htmlFor="new-country">
        <Select id="new-country" name="country" required value={country} onChange={(e) => pickCountry(e.target.value)}>
          <option value="" disabled>
            اختر الدولة…
          </option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name} ({c.code})
            </option>
          ))}
        </Select>
      </Field>
      <Field label="العملة التي يدفع بها الزبون" htmlFor="new-currency">
        <Select id="new-currency" name="currency" required value={currency} onChange={(e) => pickCurrency(e.target.value)}>
          {currencies.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} · {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label={`سعر الصرف: 1 ${baseCurrency} = ؟ ${currency}`}
        htmlFor="new-rate"
        hint={
          currency === baseCurrency ? (
            'نفس عملة المتجر: اترك 1.'
          ) : (
            <a
              href={`https://www.google.com/search?q=1+${baseCurrency}+to+${currency}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-brand-700 hover:underline"
            >
              تحقق من سعر الصرف الحالي
              <ExternalLink className="size-3" />
            </a>
          )
        }
      >
        <Input
          id="new-rate"
          name="rate"
          type="number"
          inputMode="decimal"
          step="any"
          min={0}
          dir="ltr"
          required
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          placeholder="0.093"
        />
      </Field>
      <Field label="تقريب الأسعار" htmlFor="new-rounding">
        <Select id="new-rounding" name="rounding" value={rounding} onChange={(e) => setRounding(e.target.value as Rounding)}>
          {(Object.keys(ROUNDING_LABELS) as Rounding[]).map((mode) => (
            <option key={mode} value={mode}>
              {ROUNDING_LABELS[mode]}
            </option>
          ))}
        </Select>
      </Field>
      <SubmitButton className="w-full" pendingText="جاري الإضافة…">
        إضافة السوق
      </SubmitButton>
    </ActionForm>
  );
}
