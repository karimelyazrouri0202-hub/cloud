import { eq } from 'drizzle-orm';
import { Banknote, CircleCheck, PhoneCall, Truck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { WhatsAppIcon } from '@/components/icons';
import { buttonClass, Card } from '@/components/ui';
import { getDb } from '@/db';
import { orderItems, orders, products } from '@/db/schema';
import { baseLocale, defaultLocale, fmt, getMessages, isContentLocale, isLocale, plural, tr } from '@/i18n';
import { storeConfig } from '@/lib/config';
import { getStoreText } from '@/lib/markets';
import { formatMoney } from '@/lib/money';
import { formatPhone, whatsappUrl } from '@/lib/phone';
import { orderNumber } from '@/lib/utils';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ThankYouPage({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale: raw, token } = await params;
  const locale = isLocale(raw) ? raw : defaultLocale;
  const db = await getDb();
  const [order] = await db.select().from(orders).where(eq(orders.token, token)).limit(1);
  if (!order) notFound();
  // Same dialect as the order form (ar-MA…) when the customer stays on that language.
  const content =
    isContentLocale(order.locale) && baseLocale(order.locale) === locale
      ? order.locale
      : (await getStoreText(locale)).content;
  const t = getMessages(content);
  const items = await db
    .select({
      id: orderItems.id,
      quantity: orderItems.quantity,
      lineTotal: orderItems.lineTotal,
      variant: orderItems.variant,
      productName: orderItems.productName,
      name: products.name,
      images: products.images,
    })
    .from(orderItems)
    .leftJoin(products, eq(products.id, orderItems.productId))
    .where(eq(orderItems.orderId, order.id));

  const number = orderNumber(order.id);
  const money = (minor: number) => formatMoney(minor, order.currency, content);
  const firstName = order.customerName.split(' ')[0];
  const steps = [PhoneCall, Truck, Banknote];

  return (
    <div className="container-page max-w-2xl py-10 sm:py-16">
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
                <img src={item.images[0]} alt="" className="size-16 rounded-xl object-cover ring-1 ring-zinc-200" />
              ) : null}
              <div className="flex-1">
                <p className="font-medium text-zinc-900">{item.name ? tr(item.name, content) : item.productName}</p>
                <p className="text-sm text-zinc-500">
                  {plural(t.order.pieces, item.quantity, content)}
                  {item.variant && locale === defaultLocale ? ` · ${item.variant}` : ''}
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
        <a
          href={whatsappUrl(storeConfig.contact.whatsapp, fmt(t.thanks.whatsappMessage, { number }))}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass('primary', 'lg', 'flex-1 bg-[#25D366] text-white hover:bg-[#1ebe5b]')}
        >
          <WhatsAppIcon />
          {t.thanks.whatsapp}
        </a>
        <Link href={`/${locale}`} className={buttonClass('outline', 'lg', 'flex-1')}>
          {t.thanks.back}
        </Link>
      </div>
    </div>
  );
}
