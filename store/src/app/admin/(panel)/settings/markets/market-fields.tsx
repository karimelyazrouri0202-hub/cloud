'use client';

import { useT } from '@/i18n/admin/client';
import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Field, Input, Select } from '@/components/ui';
import type { Dialect, Locale, Rounding } from '@/db/schema';
import { ROUNDING_LABELS } from '@/lib/pricing';

export type Choice = { code: string; name: string };

export type MarketFieldValues = {
  currency: string;
  rate: number | null;
  autoRate: boolean;
  rounding: Rounding | 'auto';
  language: Locale;
  dialect: Dialect | null;
  /** Money inputs, already in major units ("25", "2.5"). */
  shippingFee: string;
  shippingCost: string;
};

const moneyInput = { type: 'number', inputMode: 'decimal', step: 'any', min: 0, dir: 'ltr' } as const;

/**
 * Currency, exchange rate (typed or automatic), rounding, storefront language and Arabic dialect,
 * and the flat delivery fee used when the market has no city list.
 * Shared by "add a country" and the country settings. Names are computed on the server (props),
 * so the server and the browser render the same text.
 */
export function MarketFields({
  idPrefix,
  values,
  currencies,
  languages,
  dialects,
  baseCurrency,
  allowAutoRounding = false,
  rateUpdatedAt,
  savedCurrency,
  rateHints = {},
}: {
  idPrefix: string;
  values: MarketFieldValues;
  currencies: Choice[];
  languages: Choice[];
  dialects: Choice[];
  baseCurrency: string;
  allowAutoRounding?: boolean;
  /** "6 ديسمبر 2026، 10:30", formatted on the server. */
  rateUpdatedAt?: string | null;
  /** Currency saved now (country settings), to warn that changing it fetches a new rate. */
  savedCurrency?: string;
  /** Suggested rate per currency (today's or rough), filled in when the currency changes. */
  rateHints?: Record<string, number>;
}) {
  const t = useT();
  const [currency, setCurrency] = useState(values.currency);
  const [autoRate, setAutoRate] = useState(values.autoRate);
  const [rate, setRate] = useState(values.rate === null ? '' : String(values.rate));
  const [rounding, setRounding] = useState<Rounding | 'auto'>(values.rounding);
  const [language, setLanguage] = useState<string>(values.language);
  const [dialect, setDialect] = useState<string>(values.dialect ?? '');

  const id = (name: string) => `${idPrefix}-${name}`;
  const isBase = currency === baseCurrency;
  const currencyChanged = savedCurrency !== undefined && savedCurrency !== currency;

  function pickCurrency(code: string) {
    setCurrency(code);
    if (code === baseCurrency) {
      setRate('1');
      if (rounding !== 'auto') setRounding('exact');
    } else if (code === values.currency && values.rate !== null) {
      setRate(String(values.rate)); // back to the saved currency: its saved rate
    } else {
      // A rate typed for another currency is wrong for this one: suggest this currency's rate.
      setRate(rateHints[code] ? String(rateHints[code]) : '');
    }
  }

  function pickLanguage(code: string) {
    setLanguage(code);
    if (code !== 'ar') setDialect('');
  }

  const rateHint = isBase ? (
    t('نفس عملة المتجر: السعر دائماً 1.')
  ) : autoRate ? (
    currencyChanged || !values.autoRate || values.rate === null ? (
      t('سيتم جلب سعر اليوم عند الحفظ، ثم يتحدث تلقائياً كل يوم.')
    ) : (
      <>{t('يتحدث تلقائياً كل يوم')}{rateUpdatedAt ? t(' · آخر تحديث: {rateUpdatedAt}', { rateUpdatedAt }) : ''}.</>
    )
  ) : (
    <>
      {t('يُستعمل فقط للمنتجات التي ليس لها سعر بعملة {currency}.', { currency })}{' '}
      <a
        href={`https://www.google.com/search?q=1+${baseCurrency}+to+${currency}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-brand-700 hover:underline"
      >
        {t('تحقق منه')}
        <ExternalLink className="size-3" />
      </a>
    </>
  );

  return (
    <div className="space-y-4">
      <Field label={t('العملة التي يدفع بها الزبون')} htmlFor={id('currency')} hint={currencyChanged ? t('تغيير العملة يحذف أسعار المنتجات وتكاليفها المكتوبة لهذه الدولة.') : undefined}>
        <Select id={id('currency')} name="currency" required value={currency} onChange={(e) => pickCurrency(e.target.value)}>
          {currencies.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} · {c.name}
            </option>
          ))}
        </Select>
      </Field>

      <div>
        <Field label={t('سعر الصرف: 1 {baseCurrency} = ؟ {currency}', { baseCurrency, currency })} htmlFor={id('rate')} hint={rateHint}>
          {isBase ? (
            <>
              <input type="hidden" name="rate" value="1" />
              <Input id={id('rate')} value="1" disabled dir="ltr" />
            </>
          ) : (
            <Input
              id={id('rate')}
              name="rate"
              type="number"
              inputMode="decimal"
              step="any"
              min={0}
              dir="ltr"
              required={!autoRate}
              disabled={autoRate}
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              placeholder={autoRate ? t('تلقائي') : '0.093'}
            />
          )}
        </Field>
        {!isBase ? (
          <label className="mt-2.5 flex items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              name="autoRate"
              checked={autoRate}
              onChange={(e) => setAutoRate(e.target.checked)}
              className="mt-0.5 size-4 accent-brand-600"
            />
            <span>
              {t('تحديث سعر الصرف كل يوم (اختياري)')}
              <span className="block text-xs text-zinc-500">{t('من مصدر مجاني لأسعار العملات. غير ضروري إذا كتبت أسعار المنتجات بعملة هذه الدولة.')}</span>
            </span>
          </label>
        ) : null}
      </div>

      <Field label={t('تقريب الأسعار')} htmlFor={id('rounding')}>
        <Select id={id('rounding')} name="rounding" value={rounding} onChange={(e) => setRounding(e.target.value as Rounding | 'auto')}>
          {allowAutoRounding ? <option value="auto">{t('تلقائي حسب قيمة العملة (موصى به)')}</option> : null}
          {(Object.keys(ROUNDING_LABELS) as Rounding[]).map((mode) => (
            <option key={mode} value={mode}>
              {t(ROUNDING_LABELS[mode])}
            </option>
          ))}
        </Select>
      </Field>

      <div className="space-y-4">
        <Field label={t('لغة المتجر')} htmlFor={id('language')}>
          <Select id={id('language')} name="language" value={language} onChange={(e) => pickLanguage(e.target.value)}>
            {languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </Select>
        </Field>
        {language === 'ar' ? (
          <Field label={t('اللهجة')} htmlFor={id('dialect')}>
            <Select id={id('dialect')} name="dialect" value={dialect} onChange={(e) => setDialect(e.target.value)}>
              <option value="">{t('العربية الفصحى')}</option>
              {dialects.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
      </div>
      <p className="-mt-2 text-xs text-zinc-500">
        {t('صفحة المنتج تظهر بهذه اللغة لزوار هذه الدولة')}{language === 'ar' ? t('، والعناوين والأزرار باللهجة المختارة') : ''}.
      </p>

      <fieldset className="rounded-xl border border-zinc-200 p-3.5">
        <legend className="px-1 text-sm font-medium text-zinc-700">{t('رسوم التوصيل عندما يكتب الزبون مدينته')}</legend>
        <p className="mb-3 text-xs text-zinc-500">
          {t('تُطبّق على كل طلبات هذه الدولة إذا اخترت «يكتبها الزبون» في صفحة الأسواق، وإلا فقط إذا لم تُضف مدناً لها.')}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('رسوم الزبون ({currency})', { currency })} htmlFor={id('fee')} hint={t('0 = توصيل مجاني')}>
            <Input id={id('fee')} name="shippingFee" {...moneyInput} defaultValue={values.shippingFee} />
          </Field>
          <Field label={t('تكلفتك ({currency})', { currency })} htmlFor={id('cost')} hint={t('ما تدفعه لشركة التوصيل')}>
            <Input id={id('cost')} name="shippingCost" {...moneyInput} defaultValue={values.shippingCost} />
          </Field>
        </div>
      </fieldset>
    </div>
  );
}
