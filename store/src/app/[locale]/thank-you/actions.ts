'use server';

import { refresh } from 'next/cache';
import { cookies } from 'next/headers';
import { after } from 'next/server';
import { defaultLocale, fmt, getMessages, isContentLocale, type ContentLocale } from '@/i18n';
import { addUpsellItem, LAST_ORDER_COOKIE } from '@/lib/orders';
import { getSiteOrigin } from '@/lib/request';
import { announceOrder } from '@/lib/telegram';

export type UpsellState = { error: string } | null;

/**
 * Thank-you page: adds a product of the offer to the customer's last order. The order comes from the cookie,
 * never from the page; the server checks the offer, its price and its time again.
 */
export async function addUpsell(_prev: UpsellState, formData: FormData): Promise<UpsellState> {
  const sent = String(formData.get('locale') ?? '');
  const locale: ContentLocale = isContentLocale(sent) ? sent : defaultLocale;
  const t = getMessages(locale);
  const token = (await cookies()).get(LAST_ORDER_COOKIE)?.value;
  if (!token) return { error: t.thanks.upsell.closed };

  // Fields "option0", "option1"…: the index of the chosen value of each option. Empty: not chosen.
  const options: number[] = [];
  for (let raw = formData.get('option0'); raw !== null; raw = formData.get(`option${options.length}`)) {
    options.push(raw === '' ? -1 : Number(raw));
  }

  let result: Awaited<ReturnType<typeof addUpsellItem>>;
  try {
    result = await addUpsellItem({ token, productId: Number(formData.get('productId')), options, locale });
  } catch (error) {
    console.error('[order] failed to add a product from the thank-you page', error);
    return { error: t.order.errors.generic };
  }
  if (!result.ok) {
    if (result.error === 'closed') return { error: t.thanks.upsell.closed };
    if (result.error === 'option') return { error: fmt(t.order.errors.option, { option: result.optionName ?? '' }) };
    return { error: t.order.errors[result.error] };
  }
  const { orderId, added } = result;
  if (added) after(() => announceOrder(orderId, 'added', getSiteOrigin));
  // The page is shown again with the product in the order summary and the new total.
  refresh();
  return null;
}
