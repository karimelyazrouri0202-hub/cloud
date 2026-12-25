import { asc, eq } from 'drizzle-orm';
import { Banknote, CircleCheck, PhoneCall, Truck } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { WhatsAppIcon } from '@/components/icons';
import { Pixels } from '@/components/shop/pixels';
import { buttonClass, Card } from '@/components/ui';
import { getDb } from '@/db';
import { markets, orderItems, orders, products, type Order } from '@/db/schema';
import {
  baseLocale,
  defaultLocale,
  fmt,
  getMessages,
  isContentLocale,
  plural,
  shownLocale,
  tr,
  trOwn,
  type ContentLocale,
  type Locale,
} from '@/i18n';
import { getUpsellOffers } from '@/lib/catalog';
import { getStoreText } from '@/lib/markets';
import { getStoreInfo } from '@/lib/settings';
import { imageAt } from '@/lib/image-size';
import { formatMoney, fromMinor } from '@/lib/money';
import { canAddToOrder, upsellDeadline } from '@/lib/orders';
import { formatPhone, whatsappUrl } from '@/lib/phone';
import { pagePixels } from '@/lib/pixels';
import { fullPage } from '@/lib/product-page';
import { purchaseEventId } from '@/lib/tracking';
import { orderNumber } from '@/lib/utils';
import { UpsellOffer, type UpsellCard } from './upsell-offer';

/** The thank-you page offer of an order while it is open, in the customer's language. */
async function loadUpsell(order: Order, mainId: number | null, inOrder: number[], content: ContentLocale) {
  if (!mainId || !(await canAddToOrder(order))) return null;
  const db = await getDb();
  const [main] = await db.select().from(products).where(eq(products.id, mainId)).limit(1);
  const [market] = await db.select().from(markets).where(eq(markets.id, order.marketId)).limit(1);
  if (!main || !market || market.currency !== order.currency) return null;
  const offers = await getUpsellOffers(market, main, inOrder);
  if (offers.length === 0) return null;
  const cards: UpsellCard[] = offers.map(({ product, price, usualPrice, added }) => ({
    productId: product.id,
    name: tr(product.name, content),
    image: product.images[0] ?? null,
    price,
    usualPrice,
    options: product.options.map((option) => ({ name: tr(option.name, content), values: option.values.map((value) => tr(value, content)) })),
    added,
  }));
  return {
    cards,
    // As on the product page: the product's own title only in the language its name is shown in.
    title: trOwn(fullPage(main.page).upsell.title, shownLocale(main.name, content)),
    secondsLeft: Math.ceil((upsellDeadline(order).getTime() - Date.now()) / 1000),
  };
}

/**
 * The order confirmation. `track`: send the order to the pixels as a Purchase (once per browser), only on
 * /thank-you, whose URL holds no order token.
 */
export async function ThankYouView({ locale, token, track }: { locale: Locale; token: string; track: boolean }) {
  const db = await getDb();
  const [order] = await db.select().from(orders).where(eq(orders.token, token)).limit(1);
  if (!order) notFound();
  // Same dialect as the order form (ar-MA…) when the customer stays on that language.
  const content =
    isContentLocale(order.locale) && baseLocale(order.locale) === locale
      ? order.locale
      : (await getStoreText(locale)).content;
  const t = getMessages(content);
  const { whatsapp } = await getStoreInfo();
  const items = await db
    .select({
      id: orderItems.id,
      productId: orderItems.productId,
      quantity: orderItems.quantity,
      lineTotal: orderItems.lineTotal,
      variant: orderItems.variant,
      productName: orderItems.productName,
      source: orderItems.source,
      name: products.name,
      images: products.images,
    })
    .from(orderItems)
    .leftJoin(products, eq(products.id, orderItems.productId))
    .where(eq(orderItems.orderId, order.id))
    .orderBy(asc(orderItems.id));

  const number = orderNumber(order.id);
  const money = (minor: number) => formatMoney(minor, order.currency, content);
  const firstName = order.customerName.split(' ')[0];
  const steps = [PhoneCall, Truck, Banknote];

  // The Purchase event describes the order as it was placed. Products added below come later: with them the
  // event would change, and the pixels would send this page again.
  const bought = items.filter((i) => i.source !== 'upsell');
  const addedTotal = items.reduce((sum, i) => (i.source === 'upsell' ? sum + i.lineTotal : sum), 0);
  const productIds = bought.flatMap((i) => (i.productId ? [i.productId] : []));
  const pixels = track ? await pagePixels(order.country, productIds) : [];
  const first = items[0];
  const pieces = bought.reduce((sum, i) => sum + i.quantity, 0);
  // Only on /thank-you, right after ordering: links with the order's token are old ones.
  const upsell = track
    ? await loadUpsell(
        order,
        first?.productId ?? null,
        items.flatMap((i) => (i.productId ? [i.productId] : [])),
        content,
      )
    : null;

  return (
    <div className="container-page max-w-2xl py-10 sm:py-16">
      {pixels.length > 0 ? (
        <Pixels
          pixels={pixels}
          once={purchaseEventId(order.id)}
          events={[
            {
              name: 'Purchase',
              eventId: purchaseEventId(order.id),
              data: {
                value: fromMinor(order.total - addedTotal, order.currency),
                currency: order.currency,
                price: first ? fromMinor(first.lineTotal, order.currency) / Math.max(1, first.quantity) : undefined,
                contentIds: productIds.map(String),
                contentName: first?.productName,
                quantity: pieces,
                orderId: number,
              },
            },
          ]}
        />
      ) : null}
      <div className="text-center">
        <div className="mx-auto grid size-16 place-items-center rounded-full bg-emerald-100 text-emerald-600">
          <CircleCheck className="size-9" />
        </div>
        <h1 className="mt-5 text-2xl font-bold text-balance sm:text-3xl">{fmt(t.thanks.title, { name: firstName })}</h1>
        <p className="mt-3 text-zinc-600">
          {t.thanks.number}:{' '}
          <strong dir="ltr" className="text-zinc-900">
            #{number}
          </strong>
        </p>
        <p className="mx-auto mt-3 max-w-md text-zinc-600">{t.thanks.next}</p>
      </div>

      {upsell ? (
        <UpsellOffer
          cards={upsell.cards}
          title={upsell.title || t.thanks.upsell.title}
          secondsLeft={upsell.secondsLeft}
          currency={order.currency}
          locale={content}
          texts={t.thanks.upsell}
        />
      ) : null}

      <ol className="mt-8 grid gap-3 sm:grid-cols-3">
        {t.thanks.steps.map((step, i) => {
          const Icon = steps[i];
          return (
            <li key={step} className="flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-4 sm:flex-col sm:text-center">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                <Icon className="size-5" />
              </span>
              <span className="text-sm font-medium text-zinc-700">{step}</span>
            </li>
          );
        })}
      </ol>

      <Card className="mt-8 overflow-hidden">
        <div className="border-b border-zinc-200 bg-zinc-50 px-5 py-3 font-semibold">{t.thanks.summary}</div>
        <ul className="divide-y divide-zinc-100">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-4 px-5 py-4">
              {item.images?.[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imageAt(item.images[0], 160)} alt="" className="size-16 rounded-xl object-cover ring-1 ring-zinc-200" />
              ) : null}
              <div className="flex-1">
                <p className="font-medium text-zinc-900">{item.name ? tr(item.name, content) : item.productName}</p>
                <p className="text-sm text-zinc-500">
                  {plural(t.order.pieces, item.quantity, content)}
                  {item.variant && locale === defaultLocale ? ` · ${item.variant.replaceAll(' ×', '\u00a0×')}` : ''}
                </p>
              </div>
              <span className="font-semibold">{money(item.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-2 border-t border-zinc-200 px-5 py-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-zinc-600">{t.order.subtotal}</dt>
            <dd>{money(order.subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-zinc-600">{t.order.shipping}</dt>
            <dd>{order.shippingFee === 0 ? <span className="font-semibold text-emerald-700">{t.order.free}</span> : money(order.shippingFee)}</dd>
          </div>
          <div className="flex justify-between border-t border-zinc-200 pt-2 text-base font-bold">
            <dt>{t.order.total}</dt>
            <dd>{money(order.total)}</dd>
          </div>
        </dl>
        <div className="border-t border-zinc-200 bg-zinc-50 px-5 py-4 text-sm text-zinc-600">
          <p className="mb-1 font-semibold text-zinc-900">{t.thanks.deliverTo}</p>
          <p>{order.customerName}</p>
          <p dir="ltr" className="rtl:text-right">
            {formatPhone(order.phone)}
          </p>
          <p>
            {order.cityName} — {order.address}
          </p>
        </div>
      </Card>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        {whatsapp ? (
          <a
            href={whatsappUrl(whatsapp, fmt(t.thanks.whatsappMessage, { number }))}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass('primary', 'lg', 'flex-1 bg-[#25D366] text-white hover:bg-[#1ebe5b]')}
          >
            <WhatsAppIcon />
            {t.thanks.whatsapp}
          </a>
        ) : null}
        <Link href={`/${locale}`} className={buttonClass('outline', 'lg', 'flex-1')}>
          {t.thanks.back}
        </Link>
      </div>
      {/* The customer keeps this address: with their order number and phone they find the order again any day. */}
      <p className="mt-5 text-center text-sm text-zinc-500">
        <Link href={`/${locale}/track/${order.token}`} className="font-medium text-brand-700 underline underline-offset-2">
          {t.track.link}
        </Link>
      </p>
    </div>
  );
}
