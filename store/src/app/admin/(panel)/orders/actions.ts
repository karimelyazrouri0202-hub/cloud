'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import type { ActionState } from '@/components/admin/action-form';
import { getDb } from '@/db';
import { blacklist, ORDER_STATUSES, orders, type OrderStatus } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { addOrderNote, changeOrderStatus, updateOrderDetails } from '@/lib/orders';
import { MANAGERS } from '@/lib/roles';
import { STATUS_META } from '@/lib/status';

const text = (formData: FormData, key: string) => String(formData.get(key) ?? '');

function refresh(orderId: number) {
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath('/admin/orders');
}

export async function changeStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const orderId = Number(text(formData, 'orderId'));
  const to = text(formData, 'to') as OrderStatus;
  if (!ORDER_STATUSES.includes(to)) return { error: 'حالة غير صحيحة' };
  const result = await changeOrderStatus({
    orderId,
    to,
    adminId: admin.id,
    note: text(formData, 'note'),
    courier: text(formData, 'courier'),
    trackingNumber: text(formData, 'trackingNumber'),
  });
  if (!result.ok) return { error: result.error };
  refresh(orderId);
  return { success: `تم: ${STATUS_META[to].label}` };
}

export async function updateOrderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const orderId = Number(text(formData, 'orderId'));
  const quantities = new Map<number, number>();
  for (const [key, value] of formData.entries()) {
    const match = /^qty_(\d+)$/.exec(key);
    if (match) quantities.set(Number(match[1]), Number(value));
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
  });
  if (!result.ok) return { error: result.error };
  refresh(orderId);
  return { success: 'تم حفظ التعديلات' };
}

export async function addNoteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const orderId = Number(text(formData, 'orderId'));
  const result = await addOrderNote(orderId, admin.id, text(formData, 'note'));
  if (!result.ok) return { error: result.error };
  refresh(orderId);
  return { success: 'تمت إضافة الملاحظة' };
}

export async function blacklistOrderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin(MANAGERS);
  const orderId = Number(text(formData, 'orderId'));
  const db = await getDb();
  const [order] = await db.select({ phone: orders.phone, ip: orders.ip }).from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) return { error: 'الطلب غير موجود' };
  const reason = text(formData, 'reason').trim() || `من الطلب #${1000 + orderId}`;
  await db.insert(blacklist).values({ phone: order.phone, reason, createdBy: admin.id }).onConflictDoNothing();
  if (formData.get('withIp') && order.ip) {
    await db.insert(blacklist).values({ ip: order.ip, reason, createdBy: admin.id }).onConflictDoNothing();
  }
  refresh(orderId);
  revalidatePath('/admin/blacklist');
  return { success: 'تمت إضافة الرقم إلى القائمة السوداء' };
}
