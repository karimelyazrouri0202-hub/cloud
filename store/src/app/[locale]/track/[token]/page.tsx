import { asc, eq } from 'drizzle-orm';
import { Check, CircleX, PackageSearch, RotateCcw } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { WhatsAppIcon } from '@/components/icons';
import { buttonClass, Card } from '@/components/ui';
import { getDb } from '@/db';
import { orderItems, orders, products, type OrderStatus } from '@/db/schema';
import { baseLocale, getMessages, isContentLocale, isLocale, plural, tr } from '@/i18n';
import { getStoreText } from '@/lib/markets';
import { formatMoney } from '@/lib/money';
import { formatPhone, whatsappUrl } from '@/lib/phone';
import { getStoreInfo } from '@/lib/settings';
import { cn, formatDateTime, orderNumber } from '@/lib/utils';

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** The steps every order walks through, in order. The three endings below are shown on their own. */
const WALK = ['new', 'confirmed', 'shipped', 'delivered'] as const;
/** An order that ended badly: no walk, one clear line instead. */
const ENDED = { returned: RotateCcw, cancelled: CircleX } as const;
type EndedStatus = keyof typeof ENDED;
const hasEnded = (status: OrderStatus): status is EndedStatus => status in ENDED;

/** How far along the walk the order is. `no_answer` and `postponed` are still the first step for the customer. */
function reached(status: OrderStatus): number {
  const at = (WALK as readonly OrderStatus[]).indexOf(status);
  return at === -1 ? 0 : at;
}

export default async function TrackOrderPage({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale: raw, token } = await params;
  if (!isLocale(raw)) notFound();
  const db = await getDb();
  const [order] = await db.select().from(orders).where(eq(orders.token, token)).limit(1);
  if (!order) notFound();

  const content = isContentLocale(order.locale) && baseLocale(order.locale) === raw ? order.locale : (await getStoreText(raw)).content;
  const t = getMessages(content);
  const { whatsapp } = await getStoreInfo();
  const items = await db
    .select({
      id: orderItems.id,
      quantity: orderItems.quantity,
      lineTotal: orderItems.lineTotal,
      productName: orderItems.productName,
      name: products.name,
      images: products.images,
    })
    .from(orderItems)
    .leftJoin(products, eq(products.id, orderItems.productId))
    .where(eq(orderItems.orderId, order.id))
    .orderBy(asc(orderItems.id));

  const number = orderNumber(order.id);
  const ending = hasEnded(order.status) ? { Icon: ENDED[order.status], label: t.track.steps[order.status] } : null;
  const at = reached(order.status);

  return (
    <div className="container-page max-w-xl py-10 sm:py-16">
      <div className="text-center">
        <h1 className="text-2xl font-bold sm:text-3xl">{t.track.title}</h1>
        <p className="mt-3 text-zinc-600">
          {t.thanks.number}:{' '}
          <strong dir="ltr" className="text-zinc-900">
            #{number}
          </strong>
        </p>
        <p className="mt-1 text-sm text-zinc-500">
          {t.track.placed}: {formatDateTime(order.createdAt, content)}
        </p>
      </div>

      <Card className="mt-8 p-5 sm:p-6">
        {ending ? (
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-zinc-100 text-zinc-600">
              <ending.Icon className="size-5" />
            </span>
            <span className="font-semibold text-zinc-900">{ending.label}</span>
          </div>
        ) : (
          <ol className="space-y-5">
            {WALK.map((step, i) => {
              const done = i <= at;
              return (
                <li key={step} className="flex items-start gap-3">
                  <span className="flex flex-col items-center self-stretch">
                    <span
                      className={cn(
                        'grid size-8 shrink-0 place-items-center rounded-full ring-1',
                        done ? 'bg-emerald-500 text-white ring-emerald-500' : 'bg-white text-zinc-300 ring-zinc-200',
                      )}
                    >
                      <Check className="size-4" />
                    </span>
                    {i < WALK.length - 1 ? <span className={cn('mt-1 w-px flex-1', i < at ? 'bg-emerald-500' : 'bg-zinc-200')} /> : null}
                  </span>
                  <span className={cn('pt-1.5 text-sm', done ? 'font-semibold text-zinc-900' : 'text-zinc-400')}>{t.track.steps[step]}</span>
                </li>
              );
            })}
          </ol>
        )}
      </Card>

      <Card className="mt-6 overflow-hidden">
        <div className="border-b border-zinc-200 bg-zinc-50 px-5 py-3 font-semibold">{t.thanks.summary}</div>
        <ul className="divide-y divide-zinc-100">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-4 px-5 py-4">
              {item.images?.[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.images[0]} alt="" className="size-14 rounded-xl object-cover ring-1 ring-zinc-200" />
              ) : null}
              <div className="flex-1">
                <p className="font-medium text-zinc-900">{item.name ? tr(item.name, content) : item.productName}</p>
                <p className="text-sm text-zinc-500">{plural(t.order.pieces, item.quantity, content)}</p>
              </div>
              <span className="font-semibold">{formatMoney(item.lineTotal, order.currency, content)}</span>
            </li>
          ))}
        </ul>
        <div className="flex justify-between border-t border-zinc-200 px-5 py-4 font-semibold">
          <span>{t.order.total}</span>
          <span>{formatMoney(order.total, order.currency, content)}</span>
        </div>
      </Card>

      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {whatsapp ? (
          <a
            href={whatsappUrl(whatsapp, t.thanks.whatsappMessage.replace('{number}', number))}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass('outline')}
          >
            <WhatsAppIcon className="size-5" />
            {formatPhone(whatsapp)}
          </a>
        ) : null}
        <Link href={`/${raw}`} className={buttonClass('ghost')}>
          <PackageSearch className="size-4" />
          {t.thanks.back}
        </Link>
      </div>
    </div>
  );
}
