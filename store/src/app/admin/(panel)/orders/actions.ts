'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import type { ActionState } from '@/components/admin/action-form';
import { getDb } from '@/db';
import { blacklist, integrations, ORDER_STATUSES, orders, type OrderStatus } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { canSendOrder, queueOrder, sendDeliveries, sendOrderNow } from '@/lib/integrations';
import { addOrderNote, changeOrderStatus, updateOrderDetails } from '@/lib/orders';
import { MANAGERS } from '@/lib/roles';
import { STATUS_META } from '@/lib/status';
import { getT } from '@/i18n/admin/server';
import { storedText } from '@/i18n/admin/stored';

const text = (formData: FormData, key: string) => String(formData.get(key) ?? '');

function refresh(orderId: number) {
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath('/admin/orders');
}

export async function changeStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  const admin = await requireAdmin();
  const orderId = Number(text(formData, 'orderId'));
  const to = text(formData, 'to') as OrderStatus;
  if (!ORDER_STATUSES.includes(to)) return { error: t('حالة غير صحيحة') };
  const result = await changeOrderStatus({
    orderId,
    to,
    adminId: admin.id,
    note: text(formData, 'note'),
    courier: text(formData, 'courier'),
    trackingNumber: text(formData, 'trackingNumber'),
  });
  if (!result.ok) return { error: storedText(t, result.error) };
  if (to === 'confirmed') {
    const deliveries = await queueOrder(orderId, 'confirmed');
    if (deliveries.length > 0) after(() => sendDeliveries(deliveries));
  }
  refresh(orderId);
  return { success: t('تم: {label}', { label: t(STATUS_META[to].label) }) };
}

export async function updateOrderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  const admin = await requireAdmin();
  const orderId = Number(text(formData, 'orderId'));
  const quantities = new Map<number, number>();
  const variants = new Map<number, string>();
  for (const [key, value] of formData.entries()) {
    const [, field, id] = /^(qty|variant)_(\d+)$/.exec(key) ?? [];
    if (field === 'qty') quantities.set(Number(id), Number(value));
    if (field === 'variant') variants.set(Number(id), String(value));
  }
  const result = await updateOrderDetails({
    orderId,
    adminId: admin.id,
    name: text(formData, 'name'),
    phone: text(formData, 'phone'),
    cityId: Number(text(formData, 'cityId')) || null,
    cityName: text(formData, 'cityName'),
    address: text(formData, 'address'),
    notes: text(formData, 'notes'),
    quantities,
    variants,
  });
  if (!result.ok) return { error: storedText(t, result.error) };
  refresh(orderId);
  return { success: t('تم حفظ التعديلات') };
}

export async function addNoteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  const admin = await requireAdmin();
  const orderId = Number(text(formData, 'orderId'));
  const result = await addOrderNote(orderId, admin.id, text(formData, 'note'));
  if (!result.ok) return { error: storedText(t, result.error) };
  refresh(orderId);
  return { success: t('تمت إضافة الملاحظة') };
}

/** Sends the order to an integration now. Repeating an order that already arrived is for managers only. */
export async function sendOrderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  const again = formData.get('again') === '1';
  await requireAdmin(again ? MANAGERS : undefined);
  const orderId = Number(text(formData, 'orderId'));
  const integrationId = Number(text(formData, 'integrationId'));
  const db = await getDb();
  const [order] = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId)).limit(1);
  const [integration] = await db.select().from(integrations).where(eq(integrations.id, integrationId)).limit(1);
  if (!order || !integration) return { error: t('الطلب أو الربط غير موجود') };
  // The page may be older than the order: someone else could have cancelled it since.
  if (!canSendOrder(integration, order.status)) return { error: t('تغيّرت حالة الطلب أو الربط، فلم يُرسل. حدّث الصفحة.') };
  const result = await sendOrderNow(orderId, integrationId, { again });
  refresh(orderId);
  revalidatePath(`/admin/settings/integrations/${integrationId}`);
  return result.ok ? { success: t('وصل الطلب') } : { error: storedText(t, result.error) };
}

export async function blacklistOrderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  const admin = await requireAdmin(MANAGERS);
  const orderId = Number(text(formData, 'orderId'));
  const db = await getDb();
  const [order] = await db.select({ phone: orders.phone, ip: orders.ip }).from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) return { error: t('الطلب غير موجود') };
  const reason = text(formData, 'reason').trim() || t('من الطلب #{value}', { value: 1000 + orderId });
  await db.insert(blacklist).values({ phone: order.phone, reason, createdBy: admin.id }).onConflictDoNothing();
  if (formData.get('withIp') && order.ip) {
    await db.insert(blacklist).values({ ip: order.ip, reason, createdBy: admin.id }).onConflictDoNothing();
  }
  refresh(orderId);
  revalidatePath('/admin/settings/blacklist');
  return { success: t('تمت إضافة الرقم إلى القائمة السوداء') };
}
