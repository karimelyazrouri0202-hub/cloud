import { getT } from '@/i18n/admin/server';
import { desc } from 'drizzle-orm';
import type { NextRequest } from 'next/server';
import { getDb } from '@/db';
import { ORDER_STATUSES, orders, type OrderStatus } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { fromMinor } from '@/lib/money';
import { itemsForOrders, orderSearchCondition, statusCondition, whereAll } from '@/lib/order-queries';
import { formatPhone } from '@/lib/phone';
import { STATUS_META } from '@/lib/status';
import { orderNumber } from '@/lib/utils';

/** Neutralizes spreadsheet formulas and quotes the value for CSV. */
function cell(value: string | number | null | undefined): string {
  let text = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

/** CSV of orders for the courier's bulk import (opens correctly in Excel, Arabic included). */
export async function GET(request: NextRequest) {
  const t = await getT();
  await requireAdmin();
  const params = request.nextUrl.searchParams;
  const status = ORDER_STATUSES.includes(params.get('status') as OrderStatus) ? (params.get('status') as OrderStatus) : null;
  const db = await getDb();
  const rows = await db
    .select()
    .from(orders)
    .where(whereAll(orderSearchCondition(params.get('q') ?? ''), statusCondition(status)))
    .orderBy(desc(orders.id))
    .limit(5000);
  const items = await itemsForOrders(rows.map((o) => o.id));

  const header = [
    t('رقم الطلب'),
    t('التاريخ'),
    t('الحالة'),
    t('الاسم'),
    t('الهاتف'),
    t('الدولة'),
    t('المدينة'),
    t('العنوان::address'),
    t('المنتجات'),
    t('الكمية'),
    t('المبلغ عند الاستلام'),
    t('العملة'),
    t('شركة التوصيل'),
    t('رقم التتبع'),
    t('ملاحظات'),
  ];
  const lines = rows.map((o) => {
    const list = items.get(o.id) ?? [];
    return [
      orderNumber(o.id),
      o.createdAt.toISOString().replace('T', ' ').slice(0, 16),
      t(STATUS_META[o.status].label),
      o.customerName,
      formatPhone(o.phone, 'national'),
      o.country,
      o.cityName,
      o.address,
      list.map((i) => `${i.productName}${i.variant ? ` (${i.variant})` : ''} x${i.quantity}`).join(' | '),
      list.reduce((sum, i) => sum + i.quantity, 0),
      fromMinor(o.total, o.currency),
      o.currency,
      o.courier,
      o.trackingNumber,
      o.notes,
    ]
      .map(cell)
      .join(',');
  });

  const csv = `﻿${[header.map(cell).join(','), ...lines].join('\r\n')}`;
  const date = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="orders-${status ?? 'all'}-${date}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
