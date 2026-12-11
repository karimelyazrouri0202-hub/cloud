import { and, count, countDistinct, desc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import { Search, UserRound } from 'lucide-react';
import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import { StatCard } from '@/components/admin/analytics-ui';
import { FilterSelect } from '@/components/admin/filter-select';
import { EmptyState } from '@/components/admin/ui';
import { Badge, Input } from '@/components/ui';
import { getDb } from '@/db';
import { customers, orders } from '@/db/schema';
import { adminFormat } from '@/i18n/admin/format';
import { getT } from '@/i18n/admin/server';
import { hrefOf, queryOf } from '@/lib/analytics-links';
import { requireAdmin } from '@/lib/auth';
import { countryName, flag } from '@/lib/countries';
import { blacklistedPhones } from '@/lib/order-queries';
import { formatPhone } from '@/lib/phone';
import { MANAGERS } from '@/lib/roles';
import { cn, timeAgo } from '@/lib/utils';
import { msg } from '@/i18n/admin/msg';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('العملاء') };
}

const PAGE_SIZE = 50;

/** Orders of the list. Labels are Arabic keys. */
const SORTS = {
  last: msg('آخر طلب'),
  orders: msg('الأكثر طلباً'),
  delivered: msg('الأكثر استلاماً'),
  returned: msg('الأكثر إرجاعاً'),
} as const;
type SortKey = keyof typeof SORTS;

type Search = { q?: string; country?: string; sort?: string; page?: string };

/** Customers of the store, from their orders: what they ordered, received, returned and paid, as Shopify's «Clients». */
export default async function CustomersPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdmin(MANAGERS);
  const t = await getT();
  const f = adminFormat(t.locale);
  const params = await searchParams;
  const q = (params.q ?? '').trim().slice(0, 100);
  const sort: SortKey = params.sort && Object.hasOwn(SORTS, params.sort) ? (params.sort as SortKey) : 'last';
  const page = Math.max(1, Math.floor(Number(params.page) || 1));
  const db = await getDb();

  const countries = (await db.selectDistinct({ country: orders.country }).from(orders)).map((row) => row.country).sort();
  const country = params.country && countries.includes(params.country) ? params.country : null;

  const digits = q.replace(/\D/g, '').replace(/^0+/, '');
  const search: SQL | undefined = q
    ? or(ilike(customers.name, `%${q.replace(/[%_]/g, '')}%`), digits.length >= 3 ? ilike(customers.phone, `%${digits}%`) : undefined)
    : undefined;
  const where = and(search, country ? eq(orders.country, country) : undefined);

  const lastOrder = sql<Date>`max(${orders.createdAt})`.mapWith(orders.createdAt);
  const orderCount = count(orders.id);
  const delivered = sql<number>`count(*) filter (where ${orders.status} = 'delivered')`.mapWith(Number);
  const returned = sql<number>`count(*) filter (where ${orders.status} = 'returned')`.mapWith(Number);
  const orderBy = {
    last: [desc(lastOrder)],
    orders: [desc(orderCount), desc(lastOrder)],
    delivered: [desc(delivered), desc(lastOrder)],
    returned: [desc(returned), desc(lastOrder)],
  }[sort];

  const perCustomer = db
    .select({ customerId: orders.customerId, n: count().as('n') })
    .from(orders)
    .where(country ? eq(orders.country, country) : undefined)
    .groupBy(orders.customerId)
    .as('per_customer');

  const [rows, [{ total }], [stats]] = await Promise.all([
    db
      .select({
        id: customers.id,
        name: customers.name,
        phone: customers.phone,
        orders: orderCount,
        delivered,
        returned,
        lastOrder,
        lastOrderId: sql<number>`max(${orders.id})`.mapWith(Number),
      })
      .from(customers)
      .innerJoin(orders, eq(orders.customerId, customers.id))
      .where(where)
      .groupBy(customers.id)
      .orderBy(...orderBy)
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ total: countDistinct(orders.customerId) }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).where(where),
    db
      .select({
        customers: count(),
        returning: sql<number>`count(*) filter (where ${perCustomer.n} > 1)`.mapWith(Number),
        orders: sql<number>`coalesce(sum(${perCustomer.n}), 0)`.mapWith(Number),
      })
      .from(perCustomer),
  ]);

  const ids = rows.map((row) => row.id);
  const [money, lastOrders, blocked] = await Promise.all([
    ids.length
      ? db
          .select({
            customerId: orders.customerId,
            currency: orders.currency,
            orders: count(),
            spent: sql<number>`coalesce(sum(${orders.total}) filter (where ${orders.status} = 'delivered'), 0)`.mapWith(Number),
          })
          .from(orders)
          .where(and(inArray(orders.customerId, ids), country ? eq(orders.country, country) : undefined))
          .groupBy(orders.customerId, orders.currency)
      : [],
    ids.length
      ? db
          .select({ id: orders.id, country: orders.country, cityName: orders.cityName })
          .from(orders)
          .where(inArray(orders.id, rows.map((row) => row.lastOrderId)))
      : [],
    blacklistedPhones(rows.map((row) => row.phone)),
  ]);
  const spentOf = new Map<number, { currency: string; spent: number }[]>();
  for (const row of money.filter((row) => row.spent > 0).sort((a, b) => b.orders - a.orders)) {
    spentOf.set(row.customerId, [...(spentOf.get(row.customerId) ?? []), { currency: row.currency, spent: row.spent }]);
  }
  const lastOf = new Map(lastOrders.map((row) => [row.id, row]));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const keep = { q: q || null, country, sort: sort === 'last' ? null : sort };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-zinc-900">
          <UserRound className="size-5 text-zinc-500" aria-hidden />
          {t('العملاء')}
        </h1>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <StatCard label={t('العملاء')} definition={t('كل من طلب من المتجر مرة على الأقل.')} value={f.number(stats.customers)} />
        <StatCard
          label={t('العملاء العائدون')}
          definition={t('من طلبوا أكثر من مرة.')}
          value={
            <>
              {f.number(stats.returning)}
              <span className="ms-2 text-base font-medium text-zinc-500">
                {stats.customers ? f.percent(stats.returning / stats.customers) : '—'}
              </span>
            </>
          }
        />
        <StatCard
          label={t('متوسط الطلبات لكل عميل')}
          value={stats.customers ? f.number(Math.round((stats.orders / stats.customers) * 100) / 100) : '—'}
        />
      </div>

      <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-[0_1px_0_rgb(0_0_0/0.04)]">
        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-100 p-3">
          <Form action="/admin/customers" className="relative min-w-56 flex-1" role="search">
            {country ? <input type="hidden" name="country" value={country} /> : null}
            {sort !== 'last' ? <input type="hidden" name="sort" value={sort} /> : null}
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
            <Input
              type="search"
              name="q"
              defaultValue={q}
              placeholder={t('ابحث بالاسم أو رقم الهاتف')}
              aria-label={t('ابحث بالاسم أو رقم الهاتف')}
              className="h-9 ps-9"
            />
          </Form>
          {countries.length > 1 ? (
            <FilterSelect
              id="customers-country"
              label={t('الدولة')}
              name="country"
              value={country ?? ''}
              options={[
                { value: '', label: t('كل الدول') },
                ...countries.map((code) => ({ value: code, label: countryName(code, t.locale) })),
              ]}
              path="/admin/customers"
              query={queryOf({ ...keep, country: null })}
            />
          ) : null}
          <FilterSelect
            id="customers-sort"
            label={t('الترتيب')}
            name="sort"
            value={sort === 'last' ? '' : sort}
            options={(Object.keys(SORTS) as SortKey[]).map((key) => ({ value: key === 'last' ? '' : key, label: t(SORTS[key]) }))}
            path="/admin/customers"
            query={queryOf({ ...keep, sort: null })}
          />
        </div>

        {rows.length === 0 ? (
          <div className="p-4">
            <EmptyState>{q || country ? t('لا يوجد عملاء بهذا البحث.') : t('لا يوجد عملاء بعد: يظهر هنا كل من يطلب من متجرك.')}</EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] text-sm">
              <thead className="bg-zinc-50 text-xs text-zinc-500">
                <tr className="border-b border-zinc-200">
                  <th scope="col" className="px-4 py-2.5 text-start font-medium">
                    {t('العميل')}
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-start font-medium">
                    {t('المدينة')}
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-end font-medium">
                    {t('الطلبات')}
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-end font-medium">
                    {t('استلم')}
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-end font-medium">
                    {t('أرجع')}
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-end font-medium">
                    {t('المبلغ المدفوع')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-end font-medium">
                    {t('آخر طلب')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {rows.map((row) => {
                  const last = lastOf.get(row.lastOrderId);
                  const spent = spentOf.get(row.id) ?? [];
                  return (
                    <tr key={row.id} className="hover:bg-zinc-50/60">
                      <th scope="row" className="px-4 py-2.5 text-start font-normal">
                        <Link href={`/admin/orders?q=${encodeURIComponent(row.phone)}`} className="group block">
                          <span className="flex items-center gap-2">
                            <span className="font-medium text-zinc-900 group-hover:text-brand-700 group-hover:underline">{row.name}</span>
                            {blocked.has(row.phone) ? <Badge className="bg-rose-50 text-rose-700">{t('محظور')}</Badge> : null}
                          </span>
                          <span className="block text-xs text-zinc-500" dir="ltr">
                            {formatPhone(row.phone)}
                          </span>
                        </Link>
                      </th>
                      <td className="px-3 py-2.5 text-zinc-600">
                        {last ? (
                          <>
                            <span className="me-1.5" aria-hidden>
                              {flag(last.country)}
                            </span>
                            {last.cityName}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-end font-medium tabular-nums">{f.number(row.orders)}</td>
                      <td className="px-3 py-2.5 text-end text-emerald-700 tabular-nums">{f.number(row.delivered)}</td>
                      <td className={cn('px-3 py-2.5 text-end tabular-nums', row.returned ? 'text-rose-700' : 'text-zinc-400')}>
                        {f.number(row.returned)}
                      </td>
                      <td className="px-3 py-2.5 text-end whitespace-nowrap tabular-nums">
                        {spent.length ? spent.map((item) => f.money(item.spent, item.currency)).join(' + ') : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-end whitespace-nowrap text-zinc-500">{timeAgo(row.lastOrder, t.locale)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {pages > 1 ? (
          <nav aria-label={t('الصفحات')} className="flex items-center justify-between gap-3 border-t border-zinc-100 px-4 py-2.5 text-sm">
            <span className="text-zinc-500">{t('صفحة {page} من {pages}', { page: String(page), pages: String(pages) })}</span>
            <span className="flex gap-2">
              {page > 1 ? (
                <Link href={hrefOf('/admin/customers', { ...keep, page: page - 1 > 1 ? String(page - 1) : null })} className="font-medium text-zinc-700 hover:text-zinc-950">
                  {t('السابقة')}
                </Link>
              ) : null}
              {page < pages ? (
                <Link href={hrefOf('/admin/customers', { ...keep, page: String(page + 1) })} className="font-medium text-zinc-700 hover:text-zinc-950">
                  {t('التالية')}
                </Link>
              ) : null}
            </span>
          </nav>
        ) : null}
      </section>
    </>
  );
}
