'use client';

import { Banknote, Lock, Minus, Plus } from 'lucide-react';
import { useActionState, useRef, useState } from 'react';
import { Spinner } from '@/components/submit-button';
import { Alert, Field, Input, Select, Textarea } from '@/components/ui';
import type { ContentLocale } from '@/i18n/config';
import { fmt, plural } from '@/i18n/format';
import type { Messages } from '@/i18n/messages/ar';
import { formatMoney, fromMinor } from '@/lib/money';
import { lineTotalFor, type MarketPricing } from '@/lib/pricing';
import { trackEvent } from '@/lib/tracking-browser';
import { cn } from '@/lib/utils';
import { placeOrder, type OrderFormState } from './actions';

export type OrderFormProps = {
  /** Language or Arabic dialect of the texts (ar, ar-MA, fr…). Sent with the order. */
  locale: ContentLocale;
  productId: number;
  /** Product name in the admin language, sent to the pixels. */
  trackingName: string;
  market: string;
  pricing: MarketPricing;
  options: { name: string; values: string[] }[];
  /** Cities of the market. Empty list: the customer types their city and pays the flat fee. */
  cities: { id: number; name: string; fee: number }[];
  flatShippingFee: number;
  freeShipping: boolean;
  phonePlaceholder: string;
  soldOut: boolean;
  tracking: Record<string, string>;
  t: Messages['order'];
  saveLabel: string;
  soldOutLabel: string;
};

export function OrderForm(props: OrderFormProps) {
  const { t, pricing, locale } = props;
  const [state, formAction, pending] = useActionState<OrderFormState, FormData>(placeOrder, null);
  const hasOffers = pricing.offers.length > 1;
  const [quantity, setQuantity] = useState(hasOffers ? pricing.offers[0].qty : 1);
  const [selected, setSelected] = useState<number[]>(() => props.options.map(() => -1));
  const [cityId, setCityId] = useState('');
  const [fields, setFields] = useState({ name: '', phone: '', cityName: '', address: '', notes: '' });

  const money = (minor: number) => formatMoney(minor, pricing.currency, locale);
  const typedCity = props.cities.length === 0;
  const city = props.cities.find((c) => String(c.id) === cityId);
  const everyCityFree = props.freeShipping || props.cities.every((c) => c.fee === 0);
  const subtotal = lineTotalFor(pricing, quantity);
  const shipping = props.freeShipping
    ? 0
    : typedCity
      ? props.flatShippingFee
      : (city?.fee ?? (everyCityFree ? 0 : null));
  const total = subtotal + (shipping ?? 0);
  const errors = state?.fieldErrors ?? {};
  const set = (key: keyof typeof fields) => (e: { target: { value: string } }) =>
    setFields((f) => ({ ...f, [key]: e.target.value }));

  // InitiateCheckout for the pixels, the first time the customer touches the form.
  const checkoutStarted = useRef(false);
  const startCheckout = () => {
    if (checkoutStarted.current) return;
    checkoutStarted.current = true;
    trackEvent({
      name: 'InitiateCheckout',
      data: {
        value: fromMinor(subtotal, pricing.currency),
        currency: pricing.currency,
        price: fromMinor(subtotal, pricing.currency) / quantity,
        contentIds: [String(props.productId)],
        contentName: props.trackingName,
        quantity,
      },
    });
  };

  return (
    <form
      id="order"
      action={formAction}
      onFocus={startCheckout}
      onClick={startCheckout}
      noValidate
      className="relative scroll-mt-24 space-y-5 rounded-2xl border-2 border-brand-600/25 bg-white p-4 shadow-xl shadow-brand-900/5 sm:p-6"
    >
      <div>
        <h2 className="text-lg font-bold text-zinc-900">{t.title}</h2>
        <p className="text-sm text-zinc-500">{t.subtitle}</p>
      </div>

      <input type="hidden" name="productId" value={props.productId} />
      <input type="hidden" name="market" value={props.market} />
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="quantity" value={quantity} />
      <input type="hidden" name="options" value={selected.join(',')} />
      {Object.entries(props.tracking).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
      <div aria-hidden className="absolute -start-[9999px] size-0 overflow-hidden">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {hasOffers ? (
        <fieldset>
          <legend className="mb-2.5 text-sm font-semibold text-zinc-800">{t.offerTitle}</legend>
          <div className="space-y-2.5">
            {pricing.offers.map((offer) => {
              const full = pricing.price * offer.qty;
              const saving = full - offer.price;
              const active = quantity === offer.qty;
              return (
                <label
                  key={offer.qty}
                  className={cn(
                    'relative flex cursor-pointer items-center gap-3 rounded-xl border-2 p-3.5 transition',
                    active ? 'border-brand-600 bg-brand-50/70' : 'border-zinc-200 hover:border-zinc-300',
                  )}
                >
                  <input
                    type="radio"
                    name="offer"
                    value={offer.qty}
                    checked={active}
                    onChange={() => setQuantity(offer.qty)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden
                    className={cn(
                      'grid size-5 shrink-0 place-items-center rounded-full border-2',
                      active ? 'border-brand-600' : 'border-zinc-300',
                    )}
                  >
                    {active ? <span className="size-2.5 rounded-full bg-brand-600" /> : null}
                  </span>
                  <span className="flex-1">
                    <span className="block font-semibold text-zinc-900">{plural(t.pieces, offer.qty, locale)}</span>
                    {saving > 0 ? (
                      <span className="block text-xs font-semibold text-emerald-700">
                        {fmt(props.saveLabel, { amount: money(saving) })}
                      </span>
                    ) : null}
                  </span>
                  <span className="text-end">
                    <span className="block font-bold text-zinc-900">{money(offer.price)}</span>
                    {saving > 0 ? <s className="text-xs text-zinc-400">{money(full)}</s> : null}
                  </span>
                  {offer.badge ? (
                    <span className="absolute -top-2.5 end-3 rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                      {t.badges[offer.badge]}
                    </span>
                  ) : null}
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-zinc-800">{t.quantity}</span>
          <div className="flex items-center rounded-xl border border-zinc-300">
            <button
              type="button"
              aria-label="-"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className="grid size-10 place-items-center text-zinc-600 hover:text-zinc-900"
            >
              <Minus className="size-4" />
            </button>
            <span className="w-10 text-center font-semibold" aria-live="polite">
              {quantity}
            </span>
            <button
              type="button"
              aria-label="+"
              onClick={() => setQuantity((q) => Math.min(10, q + 1))}
              className="grid size-10 place-items-center text-zinc-600 hover:text-zinc-900"
            >
              <Plus className="size-4" />
            </button>
          </div>
        </div>
      )}

      {props.options.map((option, i) => (
        <fieldset key={option.name}>
          <legend className="mb-2 text-sm font-semibold text-zinc-800">
            {option.name}
            {selected[i] >= 0 ? <span className="font-normal text-zinc-500"> : {option.values[selected[i]]}</span> : null}
          </legend>
          <div className="flex flex-wrap gap-2">
            {option.values.map((value, j) => (
              <button
                key={value}
                type="button"
                aria-pressed={selected[i] === j}
                onClick={() => setSelected((s) => s.map((x, k) => (k === i ? j : x)))}
                className={cn(
                  'rounded-xl border-2 px-4 py-2 text-sm font-medium transition',
                  selected[i] === j
                    ? 'border-brand-600 bg-brand-50 text-brand-800'
                    : 'border-zinc-200 text-zinc-700 hover:border-zinc-300',
                )}
              >
                {value}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
      {errors.option ? <p className="-mt-2 text-sm font-medium text-rose-600">{errors.option}</p> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.name} htmlFor="name" error={errors.name} className="sm:col-span-2">
          <Input
            id="name"
            name="name"
            autoComplete="name"
            placeholder={t.namePlaceholder}
            value={fields.name}
            onChange={set('name')}
            aria-invalid={!!errors.name}
          />
        </Field>
        <Field label={t.phone} htmlFor="phone" error={errors.phone}>
          <Input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            placeholder={props.phonePlaceholder}
            value={fields.phone}
            onChange={set('phone')}
            aria-invalid={!!errors.phone}
            className="rtl:text-right"
          />
        </Field>
        {typedCity ? (
          <Field label={t.city} htmlFor="cityName" error={errors.city}>
            <Input
              id="cityName"
              name="cityName"
              autoComplete="address-level2"
              placeholder={t.cityInput}
              value={fields.cityName}
              onChange={set('cityName')}
              aria-invalid={!!errors.city}
            />
          </Field>
        ) : (
          <Field label={t.city} htmlFor="cityId" error={errors.city}>
            <Select
              id="cityId"
              name="cityId"
              value={cityId}
              onChange={(e) => setCityId(e.target.value)}
              aria-invalid={!!errors.city}
            >
              <option value="">{t.cityPlaceholder}</option>
              {props.cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={t.address} htmlFor="address" error={errors.address} className="sm:col-span-2">
          <Input
            id="address"
            name="address"
            autoComplete="street-address"
            placeholder={t.addressPlaceholder}
            value={fields.address}
            onChange={set('address')}
            aria-invalid={!!errors.address}
          />
        </Field>
        <Field label={t.notes} htmlFor="notes" className="sm:col-span-2">
          <Textarea
            id="notes"
            name="notes"
            rows={2}
            placeholder={t.notesPlaceholder}
            value={fields.notes}
            onChange={set('notes')}
            className="min-h-0"
          />
        </Field>
      </div>

      <dl className="space-y-2 rounded-xl bg-zinc-50 p-4 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-zinc-600">{t.subtotal}</dt>
          <dd className="font-medium" suppressHydrationWarning>
            {money(subtotal)}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-zinc-600">{t.shipping}</dt>
          <dd suppressHydrationWarning>
            {shipping === 0 ? (
              <span className="font-semibold text-emerald-700">{t.free}</span>
            ) : shipping === null ? (
              <span className="text-zinc-500">{t.byCity}</span>
            ) : (
              money(shipping)
            )}
          </dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-zinc-200 pt-2 text-base font-bold text-zinc-900">
          <dt>{t.total}</dt>
          <dd suppressHydrationWarning>{money(total)}</dd>
        </div>
      </dl>

      {state?.error ? <Alert>{state.error}</Alert> : null}

      <button
        type="submit"
        disabled={pending || props.soldOut}
        className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 text-lg font-bold text-white shadow-lg shadow-brand-600/25 transition hover:bg-brand-700 disabled:opacity-60"
      >
        {props.soldOut ? (
          props.soldOutLabel
        ) : pending ? (
          <>
            <Spinner className="size-5" />
            {t.submitting}
          </>
        ) : (
          <span suppressHydrationWarning>
            {t.submit} · {money(total)}
          </span>
        )}
      </button>

      <div className="space-y-1.5 text-center text-xs text-zinc-500">
        <p className="flex items-center justify-center gap-1.5 font-medium text-zinc-700">
          <Banknote className="size-4 text-brand-600" />
          {t.cod}
        </p>
        <p className="flex items-center justify-center gap-1.5">
          <Lock className="size-3.5" />
          {t.privacy}
        </p>
      </div>
    </form>
  );
}
