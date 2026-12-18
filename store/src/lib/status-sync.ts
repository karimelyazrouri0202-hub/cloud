import crypto from 'node:crypto';
import { and, eq, inArray, isNotNull, ne } from 'drizzle-orm';
import { getDb } from '@/db';
import { integrations, orders, type OrderStatus, type StatusPullResult } from '@/db/schema';
import { changeOrderStatus, courierMayChange } from './orders';
import { orderNumber } from './utils';

/**
 * Brings the delivery company's own status back into the store.
 *
 * The store only ever sends orders out: to a Google Sheet the company reads, or to a webhook. The company then
 * confirms, packs, ships and collects, and nothing of that ever reached the store, so every order stayed "new".
 * Here the store asks, once a minute, what happened to the orders it sent, and writes the answer on them.
 *
 * The answer is matched by the store's own order number, which travels with the order in the sheet's `Order ID`
 * column. An order the company does not name is left exactly as it is.
 */

/** Words the delivery companies use, as the answering side normalises them, and what each means in this store. */
const COURIER_STATUS: Record<string, OrderStatus> = {
  new: 'new',
  no_answer: 'no_answer',
  postponed: 'postponed',
  confirmed: 'confirmed',
  in_warehouse: 'shipped',
  in_transit: 'shipped',
  shipped: 'shipped',
  delivered: 'delivered',
  // The company has paid the money over: the parcel certainly arrived.
  paid: 'delivered',
  returned: 'returned',
  cancelled: 'cancelled',
  duplicate: 'cancelled',
};

type Answer = { orders?: { ref?: unknown; status?: unknown; date?: unknown }[]; until?: unknown; more?: unknown };

/** The order a number belongs to; `orderNumber` is `1000 + id`. */
function idOfRef(ref: string): number | null {
  const digits = ref.replace(/\D+/g, '');
  if (!digits) return null;
  const id = Number(digits) - 1000;
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** One signed question, the same signature the store already uses to send an order. */
async function ask(url: string, secret: string, since: Date | null): Promise<Answer> {
  const body = JSON.stringify({ event: 'status.pull', since: since ? since.toISOString() : null });
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Webhook-Signature': `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`,
    },
    body,
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as Answer;
}

/**
 * Asks one integration and writes what it answers. Returns the line shown on its card.
 * `read`: statuses the company gave. `changed`: orders this moved. `unknown`: numbers that match no order here.
 */
async function pullOne(integration: { id: number; statusUrl: string; secret: string; statusSince: Date | null }): Promise<StatusPullResult> {
  const at = new Date().toISOString();
  let answer: Answer;
  try {
    answer = await ask(integration.statusUrl, integration.secret, integration.statusSince);
  } catch (e) {
    return { at, read: 0, changed: 0, unknown: 0, error: (e as Error).message.slice(0, 200) };
  }

  const rows = Array.isArray(answer.orders) ? answer.orders : [];
  // The same order can arrive twice (one line per product): keep the furthest status of the two.
  const wanted = new Map<number, OrderStatus>();
  let unknown = 0;
  for (const row of rows) {
    const id = typeof row?.ref === 'string' || typeof row?.ref === 'number' ? idOfRef(String(row.ref)) : null;
    const to = typeof row?.status === 'string' ? COURIER_STATUS[row.status.trim().toLowerCase()] : undefined;
    if (!id || !to) {
      unknown++;
      continue;
    }
    const had = wanted.get(id);
    wanted.set(id, had && !courierMayChange(had, to) ? had : to);
  }

  const db = await getDb();
  let changed = 0;
  if (wanted.size) {
    // Only the orders this store really has: a number from another store's sheet must not move anything here.
    const here = await db
      .select({ id: orders.id, status: orders.status })
      .from(orders)
      .where(inArray(orders.id, [...wanted.keys()]));
    const mine = new Set(here.map((o) => o.id));
    unknown += wanted.size - mine.size;

    for (const order of here) {
      const to = wanted.get(order.id)!;
      if (!courierMayChange(order.status, to)) continue;
      const result = await changeOrderStatus({
        orderId: order.id,
        to,
        adminId: null,
        fromCourier: true,
        note: `شركة التوصيل: ${orderNumber(order.id)}`,
      });
      if (result.ok) changed++;
    }
  }

  // Only move the cursor on a clean answer: a failed call must read the same window again next minute.
  const until = typeof answer.until === 'string' && !isNaN(Date.parse(answer.until)) ? new Date(answer.until) : null;
  const result: StatusPullResult = { at, read: rows.length, changed, unknown };
  await db.update(integrations).set({ statusSince: until ?? integration.statusSince, statusLast: result }).where(eq(integrations.id, integration.id));
  return result;
}

/**
 * Every active integration that has a status address. Called once a minute by `/api/cron`, and by the admin's
 * "ask now" button. One integration failing never stops the others.
 */
export async function pullCourierStatuses(onlyId?: number): Promise<void> {
  const db = await getDb();
  const rows = await db
    .select({ id: integrations.id, statusUrl: integrations.statusUrl, secret: integrations.secret, statusSince: integrations.statusSince })
    .from(integrations)
    .where(
      and(eq(integrations.active, true), isNotNull(integrations.statusUrl), ne(integrations.statusUrl, ''), ...(onlyId ? [eq(integrations.id, onlyId)] : [])),
    );
  for (const row of rows) {
    try {
      await pullOne({ ...row, statusUrl: row.statusUrl! });
    } catch (e) {
      console.error('status pull failed', row.id, (e as Error).message);
    }
  }
}
