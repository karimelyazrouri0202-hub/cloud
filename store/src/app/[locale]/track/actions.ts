'use server';

import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { getDb } from '@/db';
import { orders } from '@/db/schema';
import { isLocale, type Locale } from '@/i18n';
import { normalizeAnyPhone, toLatinDigits } from '@/lib/phone';

export type TrackState = { error: true } | null;

/**
 * Finds the customer's order from its number and their phone, and sends them to its own address.
 *
 * Both are needed: the numbers run in order, so the number alone would let anyone read the next customer's
 * order. The answer never says which of the two was wrong, so the page cannot be used to test phone numbers.
 */
export async function findOrderAction(_prev: TrackState, formData: FormData): Promise<TrackState> {
  const locale = String(formData.get('locale') ?? '');
  const rawNumber = toLatinDigits(String(formData.get('number') ?? '')).replace(/\D+/g, '');
  const rawPhone = String(formData.get('phone') ?? '').trim();
  if (!rawNumber || !rawPhone) return { error: true };

  // The customer sees `1000 + id`; `#` and spaces are already gone.
  const id = Number(rawNumber) - 1000;
  if (!Number.isSafeInteger(id) || id < 1) return { error: true };

  const db = await getDb();
  const [order] = await db.select({ token: orders.token, phone: orders.phone, country: orders.country }).from(orders).where(eq(orders.id, id)).limit(1);
  if (!order) return { error: true };
  // The phone is stored in full international form; the customer may type it either way.
  const typed = normalizeAnyPhone(rawPhone, order.country);
  if (!typed || typed !== order.phone) return { error: true };

  redirect(`/${isLocale(locale) ? (locale as Locale) : 'ar'}/track/${order.token}`);
}
