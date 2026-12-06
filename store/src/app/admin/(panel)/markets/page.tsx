import { asc, count, desc, sql } from 'drizzle-orm';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader, Panel } from '@/components/admin/ui';
import { Badge } from '@/components/ui';
import { getDb } from '@/db';
import { cities, markets, orders } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { allCurrencies, COUNTRY_CURRENCY, countryName, currencyName, flag } from '@/lib/countries';
import { allCountryCodes } from '@/lib/phone';
import { formatRate, ROUNDING_LABELS } from '@/lib/pricing';
import { MANAGERS } from '@/lib/roles';
import { cn } from '@/lib/utils';
import { NewMarketForm } from './new-market-form';

export const metadata: Metadata = { title: 'الأسواق والشحن' };

export default async function MarketsPage() {
  await requireAdmin(MANAGERS);
  const db = await getDb();
  const [rows, cityCounts, orderCounts] = await Promise.all([
    db.select().from(markets).orderBy(desc(markets.isDefault), asc(markets.sortOrder), asc(markets.id)),
    db
      .select({
        marketId: cities.marketId,
        total: count(),
        active: sql<number>`count(*) filter (where ${cities.active})`.mapWith(Number),
      })
      .from(cities)
      .groupBy(cities.marketId),
    db.select({ marketId: orders.marketId, n: count() }).from(orders).groupBy(orders.marketId),
  ]);
  const citiesBy = new Map(cityCounts.map((c) => [c.marketId, c]));
  const ordersBy = new Map(orderCounts.map((o) => [o.marketId, o.n]));
  const base = storeConfig.baseCurrency;

  const taken = new Set(rows.map((m) => m.country));
  const countries = allCountryCodes()
    .filter((code) => !taken.has(code))
    .map((code) => ({ code, name: countryName(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  const currencies = allCurrencies().map((code) => ({ code, name: currencyName(code) }));

  return (
    <>
      <PageHeader
        title="الأسواق والشحن"
        description="كل سوق دولة بعملتها ومدنها ورسوم توصيلها. الزبون يرى الأسعار ويدفع بعملة بلده."
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white lg:col-span-2 lg:self-start">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="border-b border-zinc-100 text-xs text-zinc-500">
              <tr>
                <th className="px-4 py-3 text-start font-medium">الدولة</th>
                <th className="px-4 py-3 text-start font-medium">العملة وسعر الصرف</th>
                <th className="px-4 py-3 text-start font-medium">التقريب</th>
                <th className="px-4 py-3 text-start font-medium">المدن</th>
                <th className="px-4 py-3 text-start font-medium">الطلبات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((m) => {
                const c = citiesBy.get(m.id);
                return (
                  <tr key={m.id} className={cn('hover:bg-zinc-50/60', !m.active && 'text-zinc-400')}>
                    <td className="px-4 py-3">
                      <Link href={`/admin/markets/${m.id}`} className="flex flex-wrap items-center gap-2 font-semibold hover:underline">
                        <span aria-hidden>{flag(m.country)}</span>
                        {countryName(m.country)}
                        {m.isDefault ? <Badge className="bg-brand-50 text-brand-800 ring-brand-600/20">افتراضي</Badge> : null}
                        {!m.active ? <Badge className="bg-zinc-100 text-zinc-500 ring-zinc-500/20">موقوف</Badge> : null}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium">{m.currency}</span>
                      <span dir="ltr" className="block text-xs text-zinc-500 rtl:text-right">
                        1 {base} = {formatRate(m.rate)} {m.currency}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">{ROUNDING_LABELS[m.rounding]}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {c ? (
                        `${c.active} / ${c.total}`
                      ) : (
                        <span className="font-medium text-amber-700">لا توجد مدن</span>
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{ordersBy.get(m.id) ?? 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Panel title="إضافة دولة">
          <NewMarketForm countries={countries} currencies={currencies} countryCurrency={COUNTRY_CURRENCY} baseCurrency={base} />
        </Panel>
      </div>
    </>
  );
}
