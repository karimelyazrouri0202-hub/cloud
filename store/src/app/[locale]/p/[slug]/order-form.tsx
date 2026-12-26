'use client';

import { Banknote, Check, Lock, Minus, Plus } from 'lucide-react';
import { Fragment, startTransition, useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Spinner } from '@/components/submit-button';
import { Alert, Field, Input, Select, Textarea } from '@/components/ui';
import type { ContentLocale } from '@/i18n/config';
import { fmt, plural } from '@/i18n/format';
import type { Messages } from '@/i18n/messages/ar';
import { imageAt } from '@/lib/image-size';
import { formatMoney, fromMinor } from '@/lib/money';
import { lineTotalFor, type MarketPricing } from '@/lib/pricing';
import { trackEvent } from '@/lib/tracking-browser';
import { cn } from '@/lib/utils';
import { placeOrder, type OrderFormState } from './actions';
import { showInGallery } from './gallery';

/** Tile of "included with your order". It is grey until the customer takes `minQty` pieces. */
export type IncludedItem = { icon: string; text: string; minQty: number; label: string };

/** "Add to your order": another product the customer adds with one tick, at `price` instead of `usualPrice`. */
export type BumpOffer = {
  productId: number;
  title: string;
  name: string;
  text: string;
  image: string;
  price: number;
  usualPrice: number;
  options: { name: string; values: string[] }[];
};

export type OrderFormProps = {
  /** Language or Arabic dialect of the texts (ar, ar-MA, fr…). Sent with the order. */
  locale: ContentLocale;
  productId: number;
  /** Product name in the admin language, sent to the pixels. */
  trackingName: string;
  market: string;
  pricing: MarketPricing;
  /** Words above the quantity offers. */
  offerLabel: string;
  /** Own title and small line of the offers, by number of pieces. */
  offerTexts: Record<number, { title: string; note: string }>;
  included: { title: string; items: IncludedItem[] };
  bump: BumpOffer | null;
  /** `images`: product image of each value ('' = none), shown when the customer picks it. */
  options: { name: string; values: string[]; images: string[] }[];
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
  orderNowLabel: string;
  /** The "order now" bar fixed at the bottom of phones' screens (admin: «الإعدادات» → «صفحة المنتج»). */
  stickyBar: boolean;
  /** The optional notes field (admin: «الإعدادات» → «استمارة الطلب»). */
  notes: boolean;
};

/** Above this many pieces, one choice of options is made for all of them. */
const MAX_PIECE_ROWS = 10;

export function OrderForm(props: OrderFormProps) {
  const { t, pricing, locale, options, bump } = props;
  const [state, formAction, pending] = useActionState<OrderFormState, FormData>(placeOrder, null);
  const hasOffers = pricing.offers.length > 1;
  const [quantity, setQuantity] = useState(hasOffers ? pricing.offers[0].qty : 1);
  // Chosen value of each option, one row per piece. The first value is chosen until the customer changes it.
  const [choices, setChoices] = useState<number[][]>(() => [options.map(() => 0)]);
  const [cityId, setCityId] = useState('');
  const [fields, setFields] = useState({ name: '', phone: '', cityName: '', address: '', notes: '' });
  const [bumpOn, setBumpOn] = useState(false);
  const [bumpChoices, setBumpChoices] = useState<number[]>(() => bump?.options.map(() => 0) ?? []);

  const money = (minor: number) => formatMoney(minor, pricing.currency, locale);
  const typedCity = props.cities.length === 0;
  const city = props.cities.find((c) => String(c.id) === cityId);
  const everyCityFree = props.freeShipping || props.cities.every((c) => c.fee === 0);
  const lineTotal = lineTotalFor(pricing, quantity);
  const subtotal = lineTotal + (bump && bumpOn ? bump.price : 0);
  const shipping = props.freeShipping
    ? 0
    : typedCity
      ? props.flatShippingFee
      : (city?.fee ?? (everyCityFree ? 0 : null));
  const total = subtotal + (shipping ?? 0);
  const errors = state?.fieldErrors ?? {};
  const set = (key: keyof typeof fields) => (e: { target: { value: string } }) =>
    setFields((f) => ({ ...f, [key]: e.target.value }));

  /** Pieces added later start with the same options as the first one. */
  function changeQuantity(next: number) {
    setQuantity(next);
    setChoices((rows) => [...rows, ...Array.from({ length: Math.max(0, next - rows.length) }, () => [...rows[0]])]);
  }
  function choose(piece: number, option: number, value: number) {
    setChoices((rows) => rows.map((row, i) => (i === piece ? row.map((v, j) => (j === option ? value : v)) : row)));
    const image = options[option].images[value];
    if (image) showInGallery(image);
  }
  // On phones the gallery is above the screen while the customer fills in the form: each piece shows its image too.
  const pictured = options.findIndex((option) => option.images.some(Boolean));
  const pieceRows = quantity <= MAX_PIECE_ROWS ? choices.slice(0, quantity) : choices.slice(0, 1);

  // React empties the lists of a form after its action. Sent this way, the city, offer and options stay chosen
  // while the customer corrects a field. `action` still works if the page's JavaScript is not loaded yet.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  // Bring the customer to the first field to correct: on phones it can be above the screen.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.fieldErrors) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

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
        price: fromMinor(lineTotal, pricing.currency) / quantity,
        contentIds: [String(props.productId)],
        contentName: props.trackingName,
        quantity,
      },
    });
  };

  /** Color, size… of every piece, inside the chosen offer. */
  const pieceOptions =
    options.length > 0 ? (
      <div
        // The names of colors are longer than sizes: their list gets more room on narrow phones.
        style={{ gridTemplateColumns: ['auto', ...options.map((_, i) => `minmax(0, ${i === pictured ? 1.6 : 1}fr)`)].join(' ') }}
        className="mx-4 grid items-center gap-x-3 gap-y-2 border-t border-dashed border-brand-300 pt-3 pb-4 text-sm font-semibold text-zinc-600"
      >
        <span className="min-w-4">#</span>
        {options.map((option, i) => (
          <span key={i}>{option.name}</span>
        ))}
        {pieceRows.map((row, piece) => (
          <Fragment key={piece}>
            <span className="flex items-center gap-1.5">
              {quantity <= MAX_PIECE_ROWS ? piece + 1 : `×${quantity}`}
              {pictured >= 0 ? <PieceImage src={options[pictured].images[row[pictured]]} /> : null}
            </span>
            {options.map((option, i) => (
              <Select
                key={i}
                name={`option${i}`}
                aria-label={`${option.name} ${piece + 1}`}
                value={row[i]}
                onChange={(e) => choose(piece, i, Number(e.target.value))}
              >
                {option.values.map((value, j) => (
                  <option key={j} value={j}>
                    {value}
                  </option>
                ))}
              </Select>
            ))}
          </Fragment>
        ))}
      </div>
    ) : null;

  /** Title, small line and price of `qty` pieces. */
  const offerLine = (qty: number, price: number): ReactNode => {
    const full = (pricing.comparePrice ?? pricing.price) * qty;
    const texts = props.offerTexts[qty];
    const note = texts?.note || (full > price ? fmt(props.saveLabel, { amount: money(full - price) }) : '');
    return (
      <>
        <span className="min-w-0 flex-1">
          <span className="block text-lg leading-snug font-bold text-zinc-900">{texts?.title || plural(t.pieces, qty, locale)}</span>
          {note ? (
            <span className="mt-0.5 block text-sm text-zinc-600" suppressHydrationWarning>
              {note}
            </span>
          ) : null}
        </span>
        <span className="text-end whitespace-nowrap">
          <span className="block text-lg leading-snug font-bold text-zinc-900" suppressHydrationWarning>
            {money(price)}
          </span>
          {full > price ? (
            <s className="text-sm text-zinc-500" suppressHydrationWarning>
              {money(full)}
            </s>
          ) : null}
        </span>
      </>
    );
  };

  /** "Add to your order", above the amount to pay: the other product, added with one tick. */
  const bumpBox = bump ? (
    <div className={cn('rounded-xl border-2 border-dashed transition-colors', bumpOn ? 'border-brand-600 bg-brand-50' : 'border-brand-300 bg-white')}>
      <label className="flex cursor-pointer items-center gap-3 p-3 has-focus-visible:outline-2 has-focus-visible:outline-brand-600">
        <input
          type="checkbox"
          name="bump"
          value={bump.productId}
          checked={bumpOn}
          onChange={(e) => setBumpOn(e.target.checked)}
          className="sr-only"
        />
        <span
          aria-hidden
          className={cn(
            'grid size-6 shrink-0 place-items-center rounded-md border-2 transition-colors',
            bumpOn ? 'border-brand-600 bg-brand-600 text-white' : 'border-zinc-400 bg-white',
          )}
        >
          {bumpOn ? <Check className="size-4" strokeWidth={3} /> : null}
        </span>
        {bump.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageAt(bump.image, 160)} alt="" className="size-16 shrink-0 rounded-lg object-cover ring-1 ring-zinc-200" />
        ) : null}
        <span className="min-w-0 flex-1">
          <span className="block leading-snug font-bold text-zinc-900">{bump.title}</span>
          <span className="mt-0.5 block text-sm leading-snug text-zinc-700">{bump.name}</span>
          {bump.text ? <span className="mt-0.5 block text-xs leading-snug text-zinc-500">{bump.text}</span> : null}
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-bold text-brand-700" suppressHydrationWarning>
              {money(bump.price)}
            </span>
            {bump.usualPrice > bump.price ? (
              <>
                <s className="text-sm text-zinc-500" suppressHydrationWarning>
                  {money(bump.usualPrice)}
                </s>
                <span dir="ltr" className="rounded bg-rose-600 px-1.5 py-0.5 text-xs leading-4 font-bold text-white">
                  -{Math.round((1 - bump.price / bump.usualPrice) * 100)}%
                </span>
              </>
            ) : null}
          </span>
        </span>
      </label>
      {bumpOn && bump.options.length > 0 ? (
        <div className="mx-3 grid gap-3 border-t border-dashed border-brand-300 py-3 sm:grid-cols-2">
          {bump.options.map((option, i) => (
            <label key={i} className="block text-sm font-semibold text-zinc-600">
              <span className="mb-1 block">{option.name}</span>
              <Select
                name={`bumpOption${i}`}
                value={bumpChoices[i] ?? 0}
                onChange={(e) => setBumpChoices((row) => row.map((v, j) => (j === i ? Number(e.target.value) : v)))}
              >
                {option.values.map((value, j) => (
                  <option key={j} value={j}>
                    {value}
                  </option>
                ))}
              </Select>
            </label>
          ))}
        </div>
      ) : null}
    </div>
  ) : null;

  const { items } = props.included;
  return (
    // One box for both: as a child of the page's column, the fixed bar would get its spacing and float above the bottom.
    <div>
      <form
        ref={form}
        id="order"
        action={formAction}
        onSubmit={onSubmit}
        onFocus={startCheckout}
        onClick={startCheckout}
        noValidate
        className="relative scroll-mt-20 space-y-4"
      >
        <input type="hidden" name="productId" value={props.productId} />
        <input type="hidden" name="market" value={props.market} />
        <input type="hidden" name="locale" value={locale} />
        {/* With offers, their radio buttons send it. */}
        {hasOffers ? null : <input type="hidden" name="quantity" value={quantity} />}
        {Object.entries(props.tracking).map(([key, value]) => (
          <input key={key} type="hidden" name={key} value={value} />
        ))}
        <div aria-hidden className="absolute -start-[9999px] size-0 overflow-hidden">
          <label>
            Website
            <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        <fieldset>
          <legend className="mb-5 flex w-full items-center gap-3 text-sm font-bold text-zinc-900 uppercase before:h-px before:flex-1 before:bg-zinc-400 after:h-px after:flex-1 after:bg-zinc-400">
            {props.offerLabel}
          </legend>
          {hasOffers ? (
            <div className="space-y-4">
              {pricing.offers.map((offer) => {
                const active = quantity === offer.qty;
                return (
                  <div
                    key={offer.qty}
                    className={cn(
                      'relative rounded-xl border-2 transition-colors',
                      active ? 'border-brand-600 bg-brand-50' : 'border-zinc-200 bg-white hover:border-brand-300',
                    )}
                  >
                    {offer.badge ? (
                      <span className="absolute -top-3 end-4 rounded-md bg-brand-600 px-2.5 py-1 text-xs leading-4 font-bold text-white">
                        {t.badges[offer.badge]}
                      </span>
                    ) : null}
                    <label className="flex cursor-pointer items-center gap-3 p-4 has-focus-visible:outline-2 has-focus-visible:outline-brand-600">
                      <input
                        type="radio"
                        name="quantity"
                        value={offer.qty}
                        checked={active}
                        onChange={() => changeQuantity(offer.qty)}
                        className="sr-only"
                      />
                      <span
                        aria-hidden
                        className={cn(
                          'grid size-5 shrink-0 place-items-center rounded-full border-2 bg-white',
                          active ? 'border-zinc-900' : 'border-zinc-400',
                        )}
                      >
                        {active ? <span className="size-2.5 rounded-full bg-brand-600" /> : null}
                      </span>
                      {offerLine(offer.qty, offer.price)}
                    </label>
                    {active ? pieceOptions : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border-2 border-brand-600 bg-brand-50">
              <div className="flex items-center gap-3 p-4">{offerLine(quantity, lineTotal)}</div>
              <div className="mx-4 flex items-center justify-between border-t border-dashed border-brand-300 py-3">
                <span className="text-sm font-semibold text-zinc-600">{t.quantity}</span>
                <div className="flex items-center rounded-xl border border-zinc-300 bg-white">
                  <button
                    type="button"
                    aria-label="-"
                    onClick={() => changeQuantity(Math.max(1, quantity - 1))}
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
                    onClick={() => changeQuantity(Math.min(10, quantity + 1))}
                    className="grid size-10 place-items-center text-zinc-600 hover:text-zinc-900"
                  >
                    <Plus className="size-4" />
                  </button>
                </div>
              </div>
              {pieceOptions}
            </div>
          )}
          {errors.option ? <p className="mt-2 text-sm font-medium text-rose-600">{errors.option}</p> : null}
        </fieldset>

        {items.length > 0 ? (
          <div className="rounded-xl bg-brand-100 p-3.5">
            <p className="mb-3 text-center font-bold text-zinc-900">
              <span aria-hidden>🎁</span> {props.included.title}
            </p>
            <ul style={{ gridTemplateColumns: `repeat(${items.length === 4 ? 2 : Math.min(items.length, 3)}, minmax(0, 1fr))` }} className="grid gap-2.5">
              {items.map((item, i) => {
                const locked = quantity < item.minQty;
                return (
                  <li
                    key={i}
                    className={cn('flex flex-col items-center rounded-lg bg-white px-2 py-3.5 text-center transition-opacity', locked && 'opacity-50')}
                  >
                    <span aria-hidden className={cn('text-2xl leading-none', locked && 'grayscale')}>
                      {item.icon}
                    </span>
                    <span className="mt-2.5 text-xs leading-snug font-semibold text-zinc-900 sm:text-[13px]">{item.text}</span>
                    <span className="mt-auto pt-1.5 text-xs font-bold text-brand-700 uppercase">
                      {locked ? (
                        <span dir="ltr" className="inline-flex items-center gap-1">
                          <Lock className="size-3" />
                          {item.minQty}+
                        </span>
                      ) : (
                        item.label
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <div className="space-y-5 rounded-xl border-2 border-brand-200 bg-white p-4 sm:p-5">
          <div>
            <h2 className="text-lg font-bold text-zinc-900">{t.title}</h2>
            <p className="text-sm text-zinc-600">{t.subtitle}</p>
          </div>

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
            {props.notes ? (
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
            ) : null}
          </div>

          {bumpBox}

          <dl className="space-y-2 rounded-xl bg-brand-50 p-4 text-sm">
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
            <div className="flex justify-between gap-4 border-t border-brand-200 pt-2 text-base font-bold text-zinc-900">
              <dt>{t.total}</dt>
              <dd suppressHydrationWarning>{money(total)}</dd>
            </div>
          </dl>

          {state?.error ? <Alert>{state.error}</Alert> : null}

          <button
            type="submit"
            disabled={pending || props.soldOut}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 text-lg font-bold text-white uppercase shadow-lg shadow-brand-600/25 transition hover:bg-brand-700 disabled:opacity-60"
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
        </div>
      </form>
      {props.soldOut || !props.stickyBar ? null : <StickyOrderBar label={`${props.orderNowLabel} · ${money(subtotal)}`} />}
    </div>
  );
}

/** Small image of the chosen color, beside the piece's lists. */
function PieceImage({ src }: { src: string }) {
  return (
    <span className="size-9 shrink-0 overflow-hidden rounded-lg bg-white ring-1 ring-zinc-200">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={imageAt(src, 160)} alt="" className="size-full object-cover" /> : null}
    </span>
  );
}

/** "Order now" bar at the bottom of phones, hidden while the order form itself is on screen. */
function StickyOrderBar({ label }: { label: string }) {
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    const form = document.getElementById('order');
    if (!form) return;
    const observer = new IntersectionObserver(([entry]) => setHidden(entry.isIntersecting), {
      rootMargin: '0px 0px -15% 0px',
    });
    observer.observe(form);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      aria-hidden={hidden}
      className={cn(
        'fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200 bg-white/95 p-3 backdrop-blur transition-transform duration-300 lg:hidden',
        hidden ? 'translate-y-full' : 'translate-y-0',
      )}
    >
      <a
        href="#order"
        tabIndex={hidden ? -1 : undefined}
        className="flex h-12 w-full items-center justify-center rounded-xl bg-brand-600 font-bold text-white uppercase shadow-lg shadow-brand-600/25"
        suppressHydrationWarning
      >
        {label}
      </a>
    </div>
  );
}
