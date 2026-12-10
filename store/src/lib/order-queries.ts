import { and, asc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import { getDb } from '@/db';
import { blacklist, orderItems, orders, type OrderStatus } from '@/db/schema';

/** Search box: order number (1001), phone digits, or customer name. */
export function orderSearchCondition(query: string): SQL | undefined {
  const q = query.trim();
  if (!q) return undefined;
  const conditions: (SQL | undefined)[] = [ilike(orders.customerName, `%${q.replace(/[%_]/g, '')}%`)];
  const digits = q.replace(/\D/g, '').replace(/^0+/, '');
  if (digits.length >= 3) conditions.push(ilike(orders.phone, `%${digits}%`));
  if (/^#?\d+$/.test(q) && Number(q.replace('#', '')) > 1000) {
    conditions.push(eq(orders.id, Number(q.replace('#', '')) - 1000));
  }
  return or(...conditions);
}

export function statusCondition(status: OrderStatus | null): SQL | undefined {
  return status ? eq(orders.status, status) : undefined;
}

export function whereAll(...conditions: (SQL | undefined)[]): SQL | undefined {
  const list = conditions.filter(Boolean) as SQL[];
  return list.length ? and(...list) : undefined;
}

/** Delivered / returned / total orders for each phone: the customer's track record. */
export async function customerStats(phones: string[]) {
  const map = new Map<string, { total: number; delivered: number; returned: number }>();
  if (phones.length === 0) return map;
  const db = await getDb();
  const rows = await db
    .select({
      phone: orders.phone,
      total: sql<number>`count(*)`.mapWith(Number),
      delivered: sql<number>`count(*) filter (where ${orders.status} = 'delivered')`.mapWith(Number),
      returned: sql<number>`count(*) filter (where ${orders.status} = 'returned')`.mapWith(Number),
    })
    .from(orders)
    .where(inArray(orders.phone, phones))
    .groupBy(orders.phone);
  for (const r of rows) map.set(r.phone, r);
  return map;
}

export async function blacklistedPhones(phones: string[]): Promise<Set<string>> {
  if (phones.length === 0) return new Set();
  const db = await getDb();
  const rows = await db.select({ phone: blacklist.phone }).from(blacklist).where(inArray(blacklist.phone, phones));
  return new Set(rows.map((r) => r.phone).filter((p): p is string => !!p));
}

export async function itemsForOrders(orderIds: number[]) {
  const map = new Map<number, { productName: string; variant: string | null; quantity: number }[]>();
  if (orderIds.length === 0) return map;
  const db = await getDb();
  const rows = await db
    .select({
      orderId: orderItems.orderId,
      productName: orderItems.productName,
      variant: orderItems.variant,
      quantity: orderItems.quantity,
    })
    .from(orderItems)
    .where(inArray(orderItems.orderId, orderIds))
    .orderBy(asc(orderItems.id));
  for (const r of rows) map.set(r.orderId, [...(map.get(r.orderId) ?? []), r]);
  return map;
}
