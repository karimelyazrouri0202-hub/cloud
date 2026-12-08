import Link from 'next/link';
import { ColumnChart, MeterList, StatTile } from '@/components/admin/charts';
import { EmptyState, PageHeader, Panel, StatusBadge } from '@/components/admin/ui';
import { ORDER_STATUSES } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { countryName, flag } from '@/lib/countries';
import { formatMoney, formatMoneyCompact } from '@/lib/money';
import { getDashboard, parseRange, RANGES, type Summary } from '@/lib/reports';
import { MANAGERS } from '@/lib/roles';
import { cn, orderNumber, timeAgo } from '@/lib/utils';

const percent = new Intl.NumberFormat('ar-u-nu-latn', { style: 'percent', maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat('ar-u-nu-latn', { notation: 'compact', maximumFractionDigits: 1 });

function changeOf(current: number, previous: number) {
  if (previous === 0) return null;
  const change = (current - previous) / previous;
  if (Math.abs(change) < 0.0005) return null;
  return { text: `${change > 0 ? '+' : ''}${(change * 100).toFixed(1)}%`, up: change > 0, good: change > 0 };
}

function pointsOf(current: number | null, previous: number | null) {
  if (current === null || previous === null) return null;
  const diff = (current - previous) * 100;
  if (Math.abs(diff) < 0.05) return null;
  return { text: `${diff > 0 ? '+' : ''}${diff.toFixed(1)} pt`, up: diff > 0, good: diff > 0 };
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireAdmin(MANAGERS);
  const range = parseRange((await searchParams).range);
  const data = await getDashboard(range);
  const s: Summary = data.summary;
  const p: Summary = data.previous;
  const base = storeConfig.baseCurrency;
  const maxStatus = Math.max(0, ...data.byStatus.values());
  const maxProduct = Math.max(0, ...data.topProducts.map((t) => t.orders));

  return (
    <>
      <PageHeader title="لوحة التحكم" description="نظرة عامة على الطلبات والمبيعات والأرباح" />

      <div className="mb-6 inline-flex rounded-xl border border-zinc-200 bg-white p-1 text-sm">
        {(Object.keys(RANGES) as (keyof typeof RANGES)[]).map((key) => (
          <Link
            key={key}
            href={`/admin?range=${key}`}
            className={cn(
              'rounded-lg px-3.5 py-1.5 font-medium transition',
              key === range ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:bg-zinc-100',
            )}
          >
            {RANGES[key].label}
          </Link>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatTile label="الطلبات" value={integer.format(s.orders)} delta={changeOf(s.orders, p.orders)} hint="لا توجد بيانات للمقارنة" />
        <StatTile
          label="نسبة التأكيد"
          value={s.confirmationRate === null ? '—' : percent.format(s.confirmationRate)}
          delta={pointsOf(s.confirmationRate, p.confirmationRate)}
          hint={`${s.confirmed} طلب مؤكد`}
        />
        <StatTile
          label="نسبة التسليم"
          value={s.deliveryRate === null ? '—' : percent.format(s.deliveryRate)}
          delta={pointsOf(s.deliveryRate, p.deliveryRate)}
          hint={`${s.delivered} مُسلَّم · ${s.returned} مرتجع`}
        />
        <StatTile
          label="المبيعات المُسلَّمة"
          value={formatMoneyCompact(s.revenue, base)}
          delta={changeOf(s.revenue, p.revenue)}
          hint="المبالغ المحصّلة فعلاً"
        />
        <StatTile
          label="الربح التقديري"
          value={formatMoneyCompact(s.profit, base)}
          delta={changeOf(s.profit, p.profit)}
          hint="قبل مصاريف الإعلانات"
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Panel title={range === 'today' ? 'الطلبات حسب الساعة' : 'الطلبات حسب اليوم'} className="lg:col-span-2">
          <ColumnChart points={data.buckets} valueLabel="طلب" tableCaption="عدد الطلبات في كل فترة" />
        </Panel>
        <Panel title="توزيع الحالات">
          {s.orders === 0 ? (
            <EmptyState>لا توجد طلبات في هذه الفترة.</EmptyState>
          ) : (
            <MeterList
              rows={ORDER_STATUSES.filter((status) => data.byStatus.get(status)).map((status) => ({
                key: status,
                name: <StatusBadge status={status} />,
                value: data.byStatus.get(status) ?? 0,
                max: maxStatus,
                figure: (
                  <>
                    {data.byStatus.get(status)}
                    <span className="ms-1.5 text-xs font-normal text-zinc-400">
                      {percent.format((data.byStatus.get(status) ?? 0) / s.orders)}
                    </span>
                  </>
                ),
              }))}
            />
          )}
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="أكثر المنتجات طلباً">
          {data.topProducts.length === 0 ? (
            <EmptyState>لا توجد طلبات في هذه الفترة.</EmptyState>
          ) : (
            <MeterList
              rows={data.topProducts.map((t) => ({
                key: String(t.productId ?? t.name),
                name: <span title={t.name}>{t.name}</span>,
                value: t.orders,
                max: maxProduct,
                figure: (
                  <>
                    {t.orders}
                    <span className="ms-1.5 text-xs font-normal text-zinc-400">{t.delivered} مُسلَّم</span>
                  </>
                ),
              }))}
            />
          )}
        </Panel>
        <Panel title="حسب الدولة" bodyClassName="p-0">
          {data.markets.length === 0 ? (
            <div className="p-5">
              <EmptyState>لا توجد طلبات في هذه الفترة.</EmptyState>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-xs text-zinc-500">
                <tr className="border-b border-zinc-100">
                  <th className="px-5 py-2.5 text-start font-medium">الدولة</th>
                  <th className="px-3 py-2.5 text-end font-medium">الطلبات</th>
                  <th className="px-3 py-2.5 text-end font-medium">التسليم</th>
                  <th className="px-5 py-2.5 text-end font-medium">المبيعات المُسلَّمة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {data.markets.map((m) => (
                  <tr key={m.country}>
                    <td className="px-5 py-3">
                      <span className="me-2" aria-hidden>
                        {flag(m.country)}
                      </span>
                      {countryName(m.country)}
                    </td>
                    <td className="px-3 py-3 text-end tabular-nums">{m.orders}</td>
                    <td className="px-3 py-3 text-end tabular-nums">
                      {m.delivered + m.returned ? percent.format(m.delivered / (m.delivered + m.returned)) : '—'}
                    </td>
                    <td className="px-5 py-3 text-end font-medium tabular-nums">{formatMoney(m.revenue, m.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>

      <Panel
        title="آخر الطلبات"
        className="mt-6"
        bodyClassName="p-0"
        actions={
          <Link href="/admin/orders" className="text-sm font-medium text-brand-700 hover:text-brand-800">
            كل الطلبات
          </Link>
        }
      >
        {data.recent.length === 0 ? (
          <div className="p-5">
            <EmptyState>لا توجد طلبات بعد. شارك رابط منتج وستظهر الطلبات هنا.</EmptyState>
          </div>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {data.recent.map((o) => (
              <li key={o.id}>
                <Link href={`/admin/orders/${o.id}`} className="flex items-center gap-4 px-5 py-3 text-sm hover:bg-zinc-50">
                  <span className="w-14 font-semibold text-zinc-900" dir="ltr">
                    #{orderNumber(o.id)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {o.customerName} <span className="text-zinc-400">· {o.cityName}</span>
                  </span>
                  <span className="hidden text-zinc-500 sm:block">{timeAgo(o.createdAt)}</span>
                  <span className="font-medium tabular-nums">{formatMoney(o.total, o.currency)}</span>
                  <StatusBadge status={o.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <p className="mt-4 text-xs text-zinc-400">
        الربح التقديري = المبيعات المُسلَّمة − تكلفة المنتجات − تكلفة الشحن (بما فيها الطرود المرتجعة)، محسوب بعملة المتجر
        الأساسية ({base}).
      </p>
    </>
  );
}
