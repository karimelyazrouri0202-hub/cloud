import type { OrderStatus } from '@/db/schema';
import { msg } from '@/i18n/admin/msg';

export const STATUS_META: Record<OrderStatus, { label: string; className: string; dot: string }> = {
  new: { label: msg('جديد'), className: 'bg-sky-50 text-sky-700 ring-sky-600/20', dot: 'bg-sky-500' },
  no_answer: { label: msg('لا يجيب'), className: 'bg-amber-50 text-amber-800 ring-amber-600/20', dot: 'bg-amber-500' },
  postponed: { label: msg('مؤجل'), className: 'bg-violet-50 text-violet-700 ring-violet-600/20', dot: 'bg-violet-500' },
  confirmed: { label: msg('مؤكد'), className: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20', dot: 'bg-emerald-500' },
  shipped: { label: msg('تم الشحن'), className: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20', dot: 'bg-indigo-500' },
  delivered: { label: msg('تم التسليم'), className: 'bg-green-100 text-green-800 ring-green-700/20', dot: 'bg-green-600' },
  returned: { label: msg('مرتجع'), className: 'bg-rose-50 text-rose-700 ring-rose-600/20', dot: 'bg-rose-500' },
  cancelled: { label: msg('ملغى'), className: 'bg-zinc-100 text-zinc-600 ring-zinc-500/20', dot: 'bg-zinc-400' },
};

/** Which status an order can move to from each status. */
export const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  new: ['confirmed', 'no_answer', 'postponed', 'cancelled'],
  no_answer: ['confirmed', 'no_answer', 'postponed', 'cancelled'],
  postponed: ['confirmed', 'no_answer', 'postponed', 'cancelled'],
  confirmed: ['shipped', 'cancelled'],
  shipped: ['delivered', 'returned'],
  delivered: ['returned'],
  returned: [],
  cancelled: ['new'],
};

export const ACTION_LABELS: Record<OrderStatus, string> = {
  new: msg('إعادة فتح الطلب'),
  no_answer: msg('لم يجب'),
  postponed: msg('تأجيل'),
  confirmed: msg('تأكيد الطلب'),
  shipped: msg('تم الشحن'),
  delivered: msg('تم التسليم'),
  returned: msg('مرتجع (رفض الاستلام)'),
  cancelled: msg('إلغاء'),
};

/** Orders still in progress: a new order for the same phone + product is a duplicate. */
export const OPEN_STATUSES: OrderStatus[] = ['new', 'no_answer', 'postponed', 'confirmed'];
/** Orders whose details can still be edited (before shipping). */
export const EDITABLE_STATUSES: OrderStatus[] = ['new', 'no_answer', 'postponed', 'confirmed'];
/** Orders that passed the confirmation call. */
export const CONFIRMED_STATUSES: OrderStatus[] = ['confirmed', 'shipped', 'delivered', 'returned'];
