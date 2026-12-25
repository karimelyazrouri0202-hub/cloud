'use client';

import { CircleCheck, Clock, Plus } from 'lucide-react';
import { useActionState, useEffect, useState } from 'react';
import { Spinner } from '@/components/submit-button';
import { buttonClass, Select } from '@/components/ui';
import type { ContentLocale } from '@/i18n/config';
import type { Messages } from '@/i18n/messages/ar';
import { imageAt } from '@/lib/image-size';
import { formatMoney } from '@/lib/money';
import { cn } from '@/lib/utils';
import { addUpsell } from './actions';

export type UpsellCard = {
  productId: number;
  name: string;
  image: string | null;
  price: number;
  usualPrice: number;
  /** Options of the product (color, size…) in the customer's language. */
  options: { name: string; values: string[] }[];
  /** Already in the order. */
  added: boolean;
};

type Texts = Messages['thanks']['upsell'];

/**
 * Offer of the thank-you page: products the customer adds to their order with one tap, while the countdown runs.
 * `secondsLeft` comes from the server, so the countdown does not depend on the phone's clock.
 */
export function UpsellOffer({
  cards,
  title,
  secondsLeft,
  currency,
  locale,
  texts,
}: {
  cards: UpsellCard[];
  title: string;
  secondsLeft: number;
  currency: string;
  locale: ContentLocale;
  texts: Texts;
}) {
  const [left, setLeft] = useState(secondsLeft);
  useEffect(() => {
    const end = Date.now() + secondsLeft * 1000;
    const tick = () => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [secondsLeft]);

  if (left <= 0) return null;
  const time = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  const [before, after = ''] = texts.ends.split('{time}');

  return (
    <section className="mt-8 rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50/60 p-4 sm:p-5">
      {/* On phones the countdown goes under the texts, so the title keeps the whole width. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 sm:flex-1">
          <h2 className="text-lg leading-snug font-bold text-zinc-900">{title}</h2>
          <p className="mt-1 text-sm text-zinc-600">{texts.text}</p>
        </div>
        <p
          role="timer"
          className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full bg-white px-3 py-1 text-sm font-semibold text-rose-700 ring-1 ring-rose-200"
        >
          <Clock className="size-4" />
          <span>
            {before}
            <span dir="ltr" className="inline-block min-w-[2.6em] text-center tabular-nums">
              {time}
            </span>
            {after}
          </span>
        </p>
      </div>
      <ul className="mt-4 space-y-3">
        {cards.map((card) => (
          <li key={card.productId}>
            <OfferCard card={card} currency={currency} locale={locale} texts={texts} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function OfferCard({ card, currency, locale, texts }: { card: UpsellCard; currency: string; locale: ContentLocale; texts: Texts }) {
  const [state, action, pending] = useActionState(addUpsell, null);
  const money = (minor: number) => formatMoney(minor, currency, locale);
  const discount = card.usualPrice > card.price ? Math.round((1 - card.price / card.usualPrice) * 100) : 0;

  return (
    <form
      action={action}
      className={cn('rounded-xl border bg-white p-3 transition-colors', card.added ? 'border-emerald-300 ring-1 ring-emerald-300' : 'border-zinc-200')}
    >
      <input type="hidden" name="productId" value={card.productId} />
      <input type="hidden" name="locale" value={locale} />
      <div className="flex items-center gap-3">
        {card.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageAt(card.image, 160)} alt="" className="size-20 shrink-0 rounded-lg object-cover ring-1 ring-zinc-200" />
        ) : null}
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 leading-snug font-semibold text-zinc-900">{card.name}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-bold text-brand-700">{money(card.price)}</span>
            {discount > 0 ? (
              <>
                <s className="text-sm text-zinc-500">{money(card.usualPrice)}</s>
                <span dir="ltr" className="rounded bg-rose-600 px-1.5 py-0.5 text-xs leading-4 font-bold text-white">
                  -{discount}%
                </span>
              </>
            ) : null}
          </p>
        </div>
      </div>
      {card.added ? (
        <p className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-emerald-50 py-2.5 text-sm font-semibold text-emerald-700">
          <CircleCheck className="size-5" />
          {texts.added}
        </p>
      ) : (
        <>
          {card.options.length > 0 ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {card.options.map((option, i) => (
                <label key={i} className="block text-sm font-semibold text-zinc-600">
                  <span className="mb-1 block">{option.name}</span>
                  <Select name={`option${i}`} defaultValue={0} disabled={pending}>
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
          <button type="submit" disabled={pending} className={buttonClass('primary', 'md', 'mt-3 w-full')}>
            {pending ? <Spinner /> : <Plus className="size-4" strokeWidth={3} />}
            {texts.add}
          </button>
          {state?.error ? (
            <p role="alert" className="mt-2 text-sm text-rose-700">
              {state.error}
            </p>
          ) : null}
        </>
      )}
    </form>
  );
}
