'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { baseLocale, defaultLocale, fmt, getMessages, isContentLocale, type ContentLocale } from '@/i18n';
import { queueOrder, sendDeliveriesAfter } from '@/lib/integrations';
import { createOrder, LAST_ORDER_COOKIE } from '@/lib/orders';
import { sendOrderEvents } from '@/lib/pixels';
import { getRequestInfo, getSiteOrigin } from '@/lib/request';
import { announceOrder } from '@/lib/telegram';

export type OrderFieldErrors = Partial<Record<'name' | 'phone' | 'city' | 'address' | 'option', string>>;
export type OrderFormState = { error?: string; fieldErrors?: OrderFieldErrors } | null;

const FIELD_ERRORS = ['name', 'phone', 'city', 'address'] as const;
const CLICK_ID = /^[\w.-]{1,500}$/;

export async function placeOrder(_prev: OrderFormState, formData: FormData): Promise<OrderFormState> {
  const text = (key: string) => String(formData.get(key) ?? '');
  // Language or Arabic dialect the customer saw (ar-MA, fr…): errors answer in it and the order keeps it.
  const sent = text('locale');
  const locale: ContentLocale = isContentLocale(sent) ? sent : defaultLocale;
  const messages = getMessages(locale).order;
  const t = messages.errors;

  // Honeypot: real visitors never fill this hidden field, bots do.
  if (text('website')) return { error: t.generic };

  const info = await getRequestInfo();
  const fbclid = text('fbclid');
  // Fields "option0", "option1"…: the chosen value of each option, once per piece.
  const options: number[][] = [];
  while (formData.has(`option${options.length}`)) options.push(formData.getAll(`option${options.length}`).map(Number));
  const cityId = Number(text('cityId')) || null;
  // "Add to your order": the product's id when ticked, and the chosen value of each of its options.
  const bumpId = Number(text('bump')) || 0;
  const bumpOptions: number[] = [];
  while (formData.has(`bumpOption${bumpOptions.length}`)) bumpOptions.push(Number(formData.get(`bumpOption${bumpOptions.length}`)));

  let result: Awaited<ReturnType<typeof createOrder>>;
  try {
    result = await createOrder({
      productId: Number(text('productId')),
      quantity: Number(text('quantity')),
      pieceOptions: options[0]?.map((_, piece) => options.map((values) => values[piece])) ?? [],
      bump: bumpId ? { productId: bumpId, options: bumpOptions } : null,
      marketCountry: text('market').toUpperCase(),
      cityId,
      cityName: text('cityName'),
      name: text('name'),
      phone: text('phone'),
      address: text('address'),
      notes: text('notes'),
      locale,
      ip: info.ip,
      userAgent: info.userAgent,
      fbp: info.fbp,
      fbc: info.fbc ?? (fbclid ? `fb.1.${Date.now()}.${fbclid}` : null),
      utm: {
        source: text('utm_source'),
        medium: text('utm_medium'),
        campaign: text('utm_campaign'),
        content: text('utm_content'),
      },
    });
  } catch (error) {
    console.error('[order] failed to create order', error);
    return { error: t.generic };
  }

  if (!result.ok) {
    const { error } = result;
    // Countries without a city list: the customer types the city, so ask them to type it.
    if (error === 'city' && formData.has('cityName')) return { fieldErrors: { city: messages.cityInput } };
    if ((FIELD_ERRORS as readonly string[]).includes(error)) {
      return { fieldErrors: { [error]: t[error as (typeof FIELD_ERRORS)[number]] } };
    }
    if (error === 'option') return { fieldErrors: { option: fmt(t.option, { option: result.optionName ?? '' }) } };
    return { error: t[error] };
  }

  const jar = await cookies();
  if (!result.duplicate) {
    // Meta and TikTok server events, sent once the customer already sees the thank-you page.
    const ttclid = text('ttclid') || jar.get('ttclid')?.value || '';
    const context = {
      sourceUrl: (await headers()).get('referer')?.slice(0, 1000) ?? null,
      ttclid: CLICK_ID.test(ttclid) ? ttclid : null,
      ttp: jar.get('_ttp')?.value?.slice(0, 200) ?? null,
    };
    const { orderId, holdUntil } = result;
    after(() => sendOrderEvents(orderId, context));
    // The team's phones hear of the order at once, even while the thank-you page offers products to add.
    after(() => announceOrder(orderId, 'new', getSiteOrigin));
    // Google Sheets, COD Services and webhooks: after the thank-you page offer, when there is one.
    const deliveries = await queueOrder(orderId, 'new', holdUntil);
    if (deliveries.length > 0) after(() => sendDeliveriesAfter(deliveries, holdUntil));
  }

  jar.set(LAST_ORDER_COOKIE, result.token, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 7 * 24 * 3600 });
  redirect(`/${baseLocale(locale)}/thank-you`);
}
