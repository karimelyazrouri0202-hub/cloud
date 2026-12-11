import { and, asc, desc, eq, isNotNull, ne, sql } from 'drizzle-orm';
import { ArrowRight, Ban, Phone } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Fragment } from 'react';
import { ActionForm } from '@/components/admin/action-form';
import { ConfirmSubmit } from '@/components/admin/buttons';
import { PageHeader, Panel, StatusBadge } from '@/components/admin/ui';
import { WhatsAppIcon } from '@/components/icons';
import { SubmitButton } from '@/components/submit-button';
import { Alert, Badge, buttonClass, Field, Input, Select, Textarea } from '@/components/ui';
import { getDb } from '@/db';
import {
  admins,
  cities,
  integrations,
  markets,
  orderDeliveries,
  orderEvents,
  orderItems,
  orders,
  products,
  type OrderStatus,
} from '@/db/schema';
import { baseLocale, contentLocaleName, defaultLocale, fmt, getMessages, isContentLocale, localeDir, plural, tr } from '@/i18n';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { countryName, flag } from '@/lib/countries';
import { canSendOrder, takesCountry } from '@/lib/integrations';
import { formatMoney } from '@/lib/money';
import { blacklistedPhones, customerStats } from '@/lib/order-queries';
import { upsellDeadline } from '@/lib/orders';
import { formatPhone, whatsappUrl } from '@/lib/phone';
import { toBase } from '@/lib/reports';
import { MANAGERS } from '@/lib/roles';
import { citiesTyped, getStoreInfo } from '@/lib/settings';
import { ACTION_LABELS, CONFIRMED_STATUSES, EDITABLE_STATUSES, STATUS_META, TRANSITIONS } from '@/lib/status';
import { formatDateTime, orderNumber, timeAgo } from '@/lib/utils';
import { DeliveryBadge, integrationName, KindBadge } from '../../settings/integrations/integration-ui';
import { addNoteAction, blacklistOrderAction, changeStatusAction, sendOrderAction, updateOrderAction } from '../actions';

export const metadata: Metadata = { title: 'تفاصيل الطلب' };

const ACTION_STYLE: Record<OrderStatus, Parameters<typeof buttonClass>[0]> = {
  confirmed: 'primary',
  shipped: 'secondary',
  delivered: 'primary',
  no_answer: 'outline',
  postponed: 'outline',
  new: 'outline',
  cancelled: 'outline',
  returned: 'danger',
};

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  const db = await getDb();
  const [order] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!order) notFound();
  const [typedCity, store] = await Promise.all([citiesTyped(), getStoreInfo()]);

  const [items, events, [market], cityRows, stats, blocked, history, integrationRows, deliveries] = await Promise.all([
    db
      .select({
        id: orderItems.id,
        productId: orderItems.productId,
        productName: orderItems.productName,
        variant: orderItems.variant,
        quantity: orderItems.quantity,
        lineTotal: orderItems.lineTotal,
        source: orderItems.source,
        name: products.name,
        image: sql<string | null>`${products.images}->>0`,
      })
      .from(orderItems)
      .leftJoin(products, eq(products.id, orderItems.productId))
      .where(eq(orderItems.orderId, id))
      .orderBy(asc(orderItems.id)),
    db
      .select({
        id: orderEvents.id,
        type: orderEvents.type,
        fromStatus: orderEvents.fromStatus,
        toStatus: orderEvents.toStatus,
        note: orderEvents.note,
        createdAt: orderEvents.createdAt,
        adminName: admins.name,
      })
      .from(orderEvents)
      .leftJoin(admins, eq(admins.id, orderEvents.adminId))
      .where(eq(orderEvents.orderId, id))
      .orderBy(desc(orderEvents.id)),
    db.select().from(markets).where(eq(markets.id, order.marketId)).limit(1),
    db
      .select({ id: cities.id, name: cities.name, active: cities.active })
      .from(cities)
      .where(eq(cities.marketId, order.marketId))
      .orderBy(asc(cities.sortOrder), asc(cities.id)),
    customerStats([order.phone]),
    blacklistedPhones([order.phone]),
    db
      .select({ id: orders.id, status: orders.status, total: orders.total, currency: orders.currency, createdAt: orders.createdAt })
      .from(orders)
      .where(and(eq(orders.phone, order.phone), ne(orders.id, id)))
      .orderBy(desc(orders.id))
      .limit(5),
    db.select().from(integrations).where(isNotNull(integrations.url)).orderBy(asc(integrations.id)),
    db.select().from(orderDeliveries).where(eq(orderDeliveries.orderId, id)),
  ]);

  const number = orderNumber(order.id);
  const money = (minor: number) => formatMoney(minor, order.currency);
  const s = stats.get(order.phone) ?? { total: 1, delivered: 0, returned: 0 };
  const isBlocked = blocked.has(order.phone);
  const editable = EDITABLE_STATUSES.includes(order.status);
  const transitions = TRANSITIONS[order.status];
  const isManager = MANAGERS.includes(admin.role);
  // Language or Arabic dialect the customer ordered in (ar-MA, fr…).
  const customerLocale = isContentLocale(order.locale) ? order.locale : defaultLocale;
  const base = storeConfig.baseCurrency;
  // Google Sheets, COD Services and webhooks that have this order or can receive it.
  const links = integrationRows.flatMap((integration) => {
    const delivery = deliveries.find((d) => d.integrationId === integration.id) ?? null;
    return delivery || (integration.active && takesCountry(integration, order.country)) ? [{ integration, delivery }] : [];
  });

  // WhatsApp confirmation message, written in the language the customer ordered in.
  const t = getMessages(customerLocale);
  const itemsText = items
    .map((i) => {
      const name = i.name ? tr(i.name, customerLocale) : i.productName;
      const variant = i.variant && baseLocale(customerLocale) === defaultLocale ? ` (${i.variant})` : '';
      return `${plural(t.order.pieces, i.quantity, customerLocale)} ${name}${variant}`;
    })
    .join(localeDir(customerLocale) === 'rtl' ? '، ' : ', ');
  const confirmText = fmt(t.confirmWhatsapp, {
    name: order.customerName.split(' ')[0],
    store: tr(store.name, customerLocale),
    number,
    items: itemsText,
    total: formatMoney(order.total, order.currency, customerLocale),
  });

  return (
    <>
      <Link href="/admin/orders" className="mb-3 inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900">
        <ArrowRight className="size-4" />
        كل الطلبات
      </Link>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span dir="ltr">#{number}</span>
            <StatusBadge status={order.status} className="text-sm" />
          </span>
        }
        description={
          <>
            {formatDateTime(order.createdAt)} ({timeAgo(order.createdAt)}) ·{' '}
            <span aria-hidden>{flag(order.country)}</span> {countryName(order.country)} · لغة الزبون:{' '}
            <strong className="font-semibold text-zinc-700">{contentLocaleName(customerLocale)}</strong>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Panel title="الزبون">
            {isBlocked ? (
              <Alert className="mb-4">هذا الرقم في القائمة السوداء. تحقّق جيداً قبل التأكيد.</Alert>
            ) : s.returned > 0 ? (
              <Alert tone="warning" className="mb-4">
                هذا الزبون رفض استلام {s.returned} طلب من قبل.
              </Alert>
            ) : null}
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-lg font-semibold text-zinc-900">{order.customerName}</p>
                <p dir="ltr" className="text-zinc-600 rtl:text-right">
                  {formatPhone(order.phone)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a href={`tel:${order.phone}`} className={buttonClass('outline', 'md')}>
                  <Phone className="size-4" />
                  اتصال
                </a>
                <a
                  href={whatsappUrl(order.phone, confirmText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClass('primary', 'md', 'bg-[#25D366] hover:bg-[#1ebe5b]')}
                >
                  <WhatsAppIcon className="size-4" />
                  رسالة تأكيد
                </a>
              </div>
            </div>
            <dl className="mt-5 grid gap-4 border-t border-zinc-100 pt-5 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-zinc-500">المدينة</dt>
                <dd className="mt-0.5 font-medium">{order.cityName}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">العنوان</dt>
                <dd className="mt-0.5 font-medium">{order.address}</dd>
              </div>
              {order.notes ? (
                <div className="sm:col-span-2">
                  <dt className="text-zinc-500">ملاحظات الزبون</dt>
                  <dd className="mt-0.5 font-medium">{order.notes}</dd>
                </div>
              ) : null}
              <div className="sm:col-span-2">
                <dt className="text-zinc-500">سجل الزبون</dt>
                <dd className="mt-1.5 flex flex-wrap gap-2">
                  <Badge className="bg-zinc-100 text-zinc-700 ring-zinc-500/20">{s.total} طلبات</Badge>
                  <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-600/20">{s.delivered} مُسلَّم</Badge>
                  <Badge className="bg-rose-50 text-rose-700 ring-rose-600/20">{s.returned} مرتجع</Badge>
                  {s.total === 1 ? <Badge className="bg-sky-50 text-sky-700 ring-sky-600/20">زبون جديد</Badge> : null}
                </dd>
              </div>
            </dl>
            {history.length > 0 ? (
              <ul className="mt-4 divide-y divide-zinc-100 rounded-xl border border-zinc-100 text-sm">
                {history.map((h) => (
                  <li key={h.id}>
                    <Link href={`/admin/orders/${h.id}`} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-zinc-50">
                      <span dir="ltr" className="font-medium">
                        #{orderNumber(h.id)}
                      </span>
                      <span className="text-zinc-500">{timeAgo(h.createdAt)}</span>
                      <span className="tabular-nums">{formatMoney(h.total, h.currency)}</span>
                      <StatusBadge status={h.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </Panel>

          <Panel title="المنتجات" bodyClassName="p-0">
            <ul className="divide-y divide-zinc-100">
              {items.map((item) => (
                <li key={item.id} className="flex items-center gap-4 px-5 py-4">
                  {item.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.image} alt="" className="size-14 rounded-xl object-cover ring-1 ring-zinc-200" />
                  ) : (
                    <span className="size-14 rounded-xl bg-zinc-100" />
                  )}
                  <div className="min-w-0 flex-1">
                    {item.productId ? (
                      <Link href={`/admin/products/${item.productId}`} className="font-medium text-zinc-900 hover:underline">
                        {item.productName}
                      </Link>
                    ) : (
                      <p className="font-medium text-zinc-900">{item.productName}</p>
                    )}
                    {item.variant ? <p className="text-sm text-zinc-500">{item.variant}</p> : null}
                    {item.source === 'bump' ? (
                      <Badge className="mt-1 bg-amber-50 text-amber-800 ring-amber-200">أضف إلى طلبك</Badge>
                    ) : item.source === 'upsell' ? (
                      <Badge className="mt-1 bg-violet-50 text-violet-700 ring-violet-200">أضافه من صفحة الشكر</Badge>
                    ) : null}
                  </div>
                  <span className="text-sm text-zinc-500">× {item.quantity}</span>
                  <span className="w-28 text-end font-semibold tabular-nums">{money(item.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <dl className="space-y-2 border-t border-zinc-100 px-5 py-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-zinc-500">المنتجات</dt>
                <dd className="tabular-nums">{money(order.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">التوصيل (يدفعه الزبون)</dt>
                <dd className="tabular-nums">{order.shippingFee ? money(order.shippingFee) : 'مجاني'}</dd>
              </div>
              <div className="flex justify-between border-t border-zinc-100 pt-2 text-base font-bold">
                <dt>المبلغ عند الاستلام</dt>
                <dd className="tabular-nums">{money(order.total)}</dd>
              </div>
              {order.currency !== base ? (
                <p className="text-end text-xs text-zinc-400">
                  ≈ {formatMoney(toBase(order.total, order.currency, order.fxRate), base)}
                </p>
              ) : null}
            </dl>
          </Panel>

          {editable ? (
            <Panel title="تعديل الطلب">
              <ActionForm action={updateOrderAction} className="space-y-4">
                <input type="hidden" name="orderId" value={order.id} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="الاسم" htmlFor="edit-name">
                    <Input id="edit-name" name="name" defaultValue={order.customerName} required />
                  </Field>
                  <Field label="الهاتف" htmlFor="edit-phone">
                    <Input id="edit-phone" name="phone" defaultValue={formatPhone(order.phone, 'national')} dir="ltr" className="rtl:text-right" required />
                  </Field>
                  <Field label="المدينة" htmlFor="edit-city">
                    {!typedCity && cityRows.length > 0 ? (
                      <Select id="edit-city" name="cityId" defaultValue={order.cityId ?? ''} required>
                        {order.cityId === null ? <option value="">{order.cityName}</option> : null}
                        {cityRows.map((c) => (
                          <option key={c.id} value={c.id}>
                            {tr(c.name, 'ar')}
                            {c.active ? '' : ' (غير مفعلة)'}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      // Typed cities (store setting, or a market without a list): free text, as the customer typed it.
                      <Input id="edit-city" name="cityName" defaultValue={order.cityName} required />
                    )}
                  </Field>
                  <Field label="العنوان" htmlFor="edit-address">
                    <Input id="edit-address" name="address" defaultValue={order.address} required />
                  </Field>
                  {items.map((item) => (
                    <Fragment key={item.id}>
                      <Field label={`الكمية: ${item.productName}`} htmlFor={`qty-${item.id}`}>
                        <Input id={`qty-${item.id}`} name={`qty_${item.id}`} type="number" min={1} max={50} defaultValue={item.quantity} />
                      </Field>
                      {item.variant ? (
                        <Field label="الخيارات (اللون، المقاس…)" htmlFor={`variant-${item.id}`}>
                          <Input id={`variant-${item.id}`} name={`variant_${item.id}`} maxLength={500} defaultValue={item.variant} />
                        </Field>
                      ) : null}
                    </Fragment>
                  ))}
                  <Field label="ملاحظات" htmlFor="edit-notes" className="sm:col-span-2">
                    <Textarea id="edit-notes" name="notes" defaultValue={order.notes ?? ''} rows={2} />
                  </Field>
                </div>
                <p className="text-xs text-zinc-500">تغيير الكمية يعيد حساب السعر حسب عروض المنتج الحالية في هذا السوق.</p>
                <SubmitButton variant="outline" pendingText="جاري الحفظ…">
                  حفظ التعديلات
                </SubmitButton>
              </ActionForm>
            </Panel>
          ) : null}

          <Panel title="سجل الطلب">
            <ol className="relative space-y-5 border-s border-zinc-200 ps-5">
              {events.map((e) => (
                <li key={e.id} className="relative">
                  <span className="absolute -start-[25px] top-1.5 size-2.5 rounded-full bg-zinc-300 ring-4 ring-white" />
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    {e.type === 'created' ? <span className="font-medium">تم إنشاء الطلب من المتجر</span> : null}
                    {e.type === 'duplicate' ? <span className="font-medium text-amber-700">محاولة طلب مكرر</span> : null}
                    {e.type === 'edit' ? <span className="font-medium">تعديل بيانات الطلب</span> : null}
                    {e.type === 'note' ? <span className="font-medium">ملاحظة</span> : null}
                    {e.type === 'status' && e.toStatus ? (
                      <>
                        {e.fromStatus ? <StatusBadge status={e.fromStatus} /> : null}
                        <span className="text-zinc-400">←</span>
                        <StatusBadge status={e.toStatus} />
                      </>
                    ) : null}
                    <span className="text-xs text-zinc-400">
                      {e.adminName ? `${e.adminName} · ` : ''}
                      {formatDateTime(e.createdAt)}
                    </span>
                  </div>
                  {e.note ? <p className="mt-1 text-sm text-zinc-600">{e.note}</p> : null}
                </li>
              ))}
            </ol>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="الإجراء التالي">
            {transitions.length === 0 ? (
              <p className="text-sm text-zinc-500">هذا الطلب مغلق ({STATUS_META[order.status].label}).</p>
            ) : (
              <ActionForm action={changeStatusAction} className="space-y-4" resetOnSuccess>
                <input type="hidden" name="orderId" value={order.id} />
                {order.callAttempts > 0 ? (
                  <p className="text-sm text-amber-700">محاولات اتصال بدون رد: {order.callAttempts}</p>
                ) : null}
                {transitions.includes('shipped') ? (
                  <div className="grid gap-3">
                    <Field label="شركة التوصيل" htmlFor="courier">
                      <Input id="courier" name="courier" defaultValue={order.courier ?? ''} placeholder="مثلاً: Amana" />
                    </Field>
                    <Field label="رقم التتبع" htmlFor="trackingNumber">
                      <Input id="trackingNumber" name="trackingNumber" defaultValue={order.trackingNumber ?? ''} dir="ltr" />
                    </Field>
                  </div>
                ) : null}
                <Field label="ملاحظة (اختياري)" htmlFor="status-note">
                  <Textarea id="status-note" name="note" rows={2} placeholder="مثلاً: طلب الاتصال بعد 6 مساءً" />
                </Field>
                <div className="grid gap-2">
                  {transitions.map((to) => (
                    <SubmitButton key={to} name="to" value={to} variant={ACTION_STYLE[to]} className="w-full">
                      {ACTION_LABELS[to]}
                    </SubmitButton>
                  ))}
                </div>
              </ActionForm>
            )}
            {order.courier || order.trackingNumber ? (
              <p className="mt-4 border-t border-zinc-100 pt-4 text-sm text-zinc-600">
                الشحن: {order.courier ?? '—'} · <span dir="ltr">{order.trackingNumber ?? '—'}</span>
              </p>
            ) : null}
          </Panel>

          {links.length > 0 ? (
            <Panel title="إرسال الطلب" bodyClassName="p-0">
              <ul className="divide-y divide-zinc-100 text-sm">
                {links.map(({ integration, delivery }) => {
                  const sent = !!delivery?.sentAt;
                  // The store is sending it by itself right now.
                  const sending = !!delivery && !sent && !delivery.error && !!delivery.nextAttemptAt && delivery.nextAttemptAt > new Date();
                  // It waits for the end of the thank-you page offer, to arrive with what the customer adds.
                  const held =
                    sending && integration.sendOn === 'new' && !!delivery.nextAttemptAt && delivery.nextAttemptAt >= upsellDeadline(order);
                  const canSend = canSendOrder(integration, order.status) && !sending && (!sent || isManager);
                  return (
                    <li key={integration.id} className="px-5 py-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {integration.name ? (
                          <span className="font-medium text-zinc-900">{integrationName(integration)}</span>
                        ) : (
                          <KindBadge kind={integration.kind} />
                        )}
                        {delivery ? (
                          <DeliveryBadge delivery={delivery} waiting={held} />
                        ) : (
                          <span className="text-xs text-zinc-500">
                            {integration.sendOn === 'confirmed' && !CONFIRMED_STATUSES.includes(order.status) ? 'يُرسل بعد التأكيد' : 'لم يُرسل'}
                          </span>
                        )}
                      </div>
                      {delivery?.error && !sent ? <p className="mt-1.5 text-xs text-rose-700">{delivery.error}</p> : null}
                      {held && delivery?.nextAttemptAt ? (
                        <p className="mt-1.5 text-xs text-zinc-500">
                          يُرسل بعد انتهاء عرض صفحة الشكر ({formatDateTime(delivery.nextAttemptAt)})، ليصل مع ما يضيفه الزبون.
                        </p>
                      ) : null}
                      {canSend ? (
                        <ActionForm action={sendOrderAction} className="mt-2.5">
                          <input type="hidden" name="orderId" value={order.id} />
                          <input type="hidden" name="integrationId" value={integration.id} />
                          {sent ? (
                            <ConfirmSubmit
                              variant="ghost"
                              name="again"
                              value="1"
                              className="-ms-3 text-zinc-500"
                              message="هذا الطلب وصل من قبل. إذا أرسلته مرة أخرى سيظهر مرتين. متابعة؟"
                            >
                              إرسال مرة أخرى
                            </ConfirmSubmit>
                          ) : (
                            <SubmitButton variant="outline" size="sm" pendingText="جاري الإرسال…">
                              {delivery?.error ? 'إعادة المحاولة' : 'إرسال'}
                            </SubmitButton>
                          )}
                        </ActionForm>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {editable && deliveries.some((d) => d.sentAt) ? (
                <p className="border-t border-zinc-100 px-5 py-3 text-xs text-zinc-500">تعديل الطلب هنا لا يغيّر النسخة التي أُرسلت.</p>
              ) : null}
            </Panel>
          ) : null}

          <Panel title="ملاحظة داخلية">
            <ActionForm action={addNoteAction} className="space-y-3" resetOnSuccess>
              <input type="hidden" name="orderId" value={order.id} />
              <Textarea name="note" rows={2} placeholder="تظهر للفريق فقط" required />
              <SubmitButton variant="outline" size="sm" pendingText="…">
                إضافة
              </SubmitButton>
            </ActionForm>
          </Panel>

          <Panel title="مصدر الطلب">
            <dl className="space-y-2 text-sm">
              {[
                ['المصدر', order.utmSource],
                ['الحملة', order.utmCampaign],
                ['الإعلان', order.utmContent],
                ['IP', order.ip],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="text-zinc-500">{label}</dt>
                  <dd dir="ltr" className="truncate font-medium">
                    {value || '—'}
                  </dd>
                </div>
              ))}
            </dl>
          </Panel>

          {isManager && !isBlocked ? (
            <Panel title="القائمة السوداء">
              <ActionForm action={blacklistOrderAction} className="space-y-3">
                <input type="hidden" name="orderId" value={order.id} />
                <Input name="reason" placeholder="السبب (مثلاً: طلبات وهمية)" />
                <label className="flex items-center gap-2 text-sm text-zinc-600">
                  <input type="checkbox" name="withIp" className="size-4 rounded accent-rose-600" />
                  حظر عنوان IP أيضاً
                </label>
                <SubmitButton variant="outline" size="sm" className="w-full text-rose-700" pendingText="…">
                  <Ban className="size-4" />
                  حظر هذا الرقم
                </SubmitButton>
              </ActionForm>
            </Panel>
          ) : null}
          {market ? null : <Alert>السوق المرتبط بهذا الطلب لم يعد موجوداً.</Alert>}
        </div>
      </div>
    </>
  );
}
