import { getT } from '@/i18n/admin/server';
import { asc, count, desc, sql } from 'drizzle-orm';
import { RefreshCw } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/admin/action-form';
import { PageHeader, Panel } from '@/components/admin/ui';
import { SubmitButton } from '@/components/submit-button';
import { Badge } from '@/components/ui';
import { getDb } from '@/db';
import { cities, markets, orders } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import {
  allCurrencies,
  COUNTRY_CURRENCY,
  countryName,
  flag,
  languageLabel,
  REGIONS,
  regionCountries,
  suggestLanguage,
  type Region,
} from '@/lib/countries';
import { allCountryCodes } from '@/lib/phone';
import { rateHints } from '@/lib/fx';
import { formatRate, ROUNDING_LABELS } from '@/lib/pricing';
import { MANAGERS } from '@/lib/roles';
import { getCheckoutSettings } from '@/lib/settings';
import { cn } from '@/lib/utils';
import { refreshRatesAction, toggleMarketAction } from './actions';
import { BulkAddForm, type BulkRegion } from './bulk-add-form';
import { countriesCount, marketChoices } from './choices';
import { NewMarketForm, type CountryChoice } from './new-market-form';
import { msg } from '@/i18n/admin/msg';
import { marketLanguage } from '@/i18n/admin/names';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('الأسواق والشحن') };
}

const SHOW = { all: msg('الكل'), active: msg('المفعّلة'), inactive: msg('الموقوفة') } as const;

type Show = keyof typeof SHOW;
const isRegion = (value: unknown): value is Region => typeof value === 'string' && Object.hasOwn(REGIONS, value);

export default async function MarketsPage({ searchParams }: { searchParams: Promise<{ show?: string; region?: string }> }) {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const params = await searchParams;
  const show: Show = params.show === 'active' || params.show === 'inactive' ? params.show : 'all';
  const region = isRegion(params.region) ? params.region : null;

  const db = await getDb();
  const [rows, cityCounts, orderCounts, checkout] = await Promise.all([
    db.select().from(markets).orderBy(desc(markets.isDefault), desc(markets.active), asc(markets.sortOrder), asc(markets.id)),
    db
      .select({
        marketId: cities.marketId,
        total: count(),
        active: sql<number>`count(*) filter (where ${cities.active})`.mapWith(Number),
      })
      .from(cities)
      .groupBy(cities.marketId),
    db.select({ marketId: orders.marketId, n: count() }).from(orders).groupBy(orders.marketId),
    getCheckoutSettings(),
  ]);
  const typed = checkout.cityInput === 'typed';
  const citiesBy = new Map(cityCounts.map((c) => [c.marketId, c]));
  const ordersBy = new Map(orderCounts.map((o) => [o.marketId, o.n]));
  const base = storeConfig.baseCurrency;

  const inRegion = region ? new Set(regionCountries(region)) : null;
  const visible = rows.filter(
    (m) => (!inRegion || inRegion.has(m.country)) && (show === 'all' || (show === 'active') === m.active),
  );
  const activeCount = rows.filter((m) => m.active).length;
  const autoCount = rows.filter((m) => m.autoRate).length;
  const href = (next: { show?: Show; region?: Region | null }) => {
    const query = new URLSearchParams();
    const s = next.show ?? show;
    const r = next.region !== undefined ? next.region : region;
    if (s !== 'all') query.set('show', s);
    if (r) query.set('region', r);
    const q = query.toString();
    return q ? `/admin/settings/markets?${q}` : '/admin/settings/markets';
  };

  // Forms: countries not added yet, with their usual currency, language and dialect.
  const taken = new Set(rows.map((m) => m.country));
  const choices = marketChoices(t);
  const known = new Set(allCurrencies());
  const currencyOf = (code: string) => (known.has(COUNTRY_CURRENCY[code]) ? COUNTRY_CURRENCY[code] : 'USD');
  const countries: CountryChoice[] = allCountryCodes()
    .filter((code) => !taken.has(code))
    .map((code) => ({ code, name: countryName(code, t.locale), currency: currencyOf(code), ...suggestLanguage(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  const regions: BulkRegion[] = (Object.keys(REGIONS) as Region[]).map((key) => ({
    key,
    label: t(REGIONS[key].label),
    countries: regionCountries(key)
      .map((code) => {
        const { language, dialect } = suggestLanguage(code);
        return {
          code,
          name: countryName(code, t.locale),
          flag: flag(code),
          currency: currencyOf(code),
          language: marketLanguage(t, language, dialect),
          taken: taken.has(code),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'ar')),
  }));

  const pill = (active: boolean) =>
    cn(
      'rounded-full px-3 py-1 text-sm font-medium transition-colors',
      active ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:bg-zinc-100',
    );

  return (
    <>
      <PageHeader
        title={t('الأسواق والشحن')}
        description={t('{length}، منها {activeCount} مفعّلة. كل دولة بعملتها ولغتها ولهجتها ورسوم توصيلها.', { length: countriesCount(t, rows.length), activeCount })}
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <nav className="flex flex-wrap gap-1" aria-label={t('الحالة')}>
              {(Object.keys(SHOW) as Show[]).map((key) => (
                <Link key={key} href={href({ show: key })} className={pill(show === key)} aria-current={show === key ? 'page' : undefined}>
                  {t(SHOW[key])}
                </Link>
              ))}
            </nav>
            <nav className="flex flex-wrap gap-1" aria-label={t('المنطقة')}>
              <Link href={href({ region: null })} className={pill(!region)} aria-current={!region ? 'page' : undefined}>
                {t('كل المناطق')}
              </Link>
              {(Object.keys(REGIONS) as Region[]).map((key) => (
                <Link key={key} href={href({ region: key })} className={pill(region === key)} aria-current={region === key ? 'page' : undefined}>
                  {t(REGIONS[key].label)}
                </Link>
              ))}
            </nav>
          </div>

          <div className="relative overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b border-zinc-100 text-xs text-zinc-500">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">{t('الدولة')}</th>
                  <th className="px-4 py-3 text-start font-medium">{t('اللغة')}</th>
                  <th className="px-4 py-3 text-start font-medium">{t('العملة وسعر الصرف')}</th>
                  <th className="px-4 py-3 text-start font-medium">{t('المدن')}</th>
                  <th className="px-4 py-3 text-start font-medium">{t('الطلبات')}</th>
                  <th className="px-4 py-3">
                    <span className="sr-only">{t('تفعيل')}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {visible.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-zinc-500">
                      {t('لا توجد دول بهذا الاختيار.')}
                    </td>
                  </tr>
                ) : null}
                {visible.map((m) => {
                  const c = citiesBy.get(m.id);
                  return (
                    <tr key={m.id} className={cn('hover:bg-zinc-50/60', !m.active && 'text-zinc-400')}>
                      <td className="px-4 py-3">
                        <Link href={`/admin/settings/markets/${m.id}`} className="flex flex-wrap items-center gap-2 font-semibold hover:underline">
                          <span aria-hidden>{flag(m.country)}</span>
                          {countryName(m.country, t.locale)}
                          {m.isDefault ? <Badge className="bg-brand-50 text-brand-800 ring-brand-600/20">{t('افتراضي')}</Badge> : null}
                          {!m.active ? <Badge className="bg-zinc-100 text-zinc-500 ring-zinc-500/20">{t('موقوف')}</Badge> : null}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs">{marketLanguage(t, m.language, m.dialect)}</td>
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-1.5 font-medium">
                          {m.currency}
                          {m.autoRate ? <Badge className="bg-sky-50 text-sky-800 ring-sky-600/20">{t('تلقائي')}</Badge> : null}
                        </span>
                        <span dir="ltr" className="block text-xs text-zinc-500 rtl:text-right">
                          1 {base} = {formatRate(m.rate)} {m.currency}
                        </span>
                        <span className="block text-xs text-zinc-400">{t(ROUNDING_LABELS[m.rounding])}</span>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {c && !typed ? `${c.active} / ${c.total}` : <span className="text-xs whitespace-nowrap text-zinc-500">{t('يكتبها الزبون::table')}</span>}
                      </td>
                      <td className="px-4 py-3 tabular-nums">{ordersBy.get(m.id) ?? 0}</td>
                      <td className="px-4 py-3 text-end">
                        {m.isDefault ? null : (
                          <form action={toggleMarketAction}>
                            <input type="hidden" name="id" value={m.id} />
                            <SubmitButton variant={m.active ? 'outline' : 'soft'} size="sm" className="min-w-16">
                              {m.active ? t('إيقاف') : t('تفعيل')}
                            </SubmitButton>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-6">
          <Panel title={t('المدينة في استمارة الطلب')}>
            <p className="text-sm text-zinc-700">
              {typed
                ? t('الزبون يكتب مدينته، ورسوم التوصيل واحدة لكل دولة.')
                : t('الزبون يختار مدينته من قائمة مدن دولته، برسوم لكل مدينة.')}
            </p>
            <Link href="/admin/settings/checkout" className="mt-2 inline-block text-sm font-medium text-brand-700 hover:underline">
              {t('تغيير في «استمارة الطلب»')}
            </Link>
          </Panel>
          <Panel title={t('إضافة دول دفعة واحدة')}>
            <BulkAddForm regions={regions} />
          </Panel>
          <Panel title={t('إضافة دولة')}>
            <NewMarketForm
              countries={countries}
              currencies={choices.currencies}
              languages={choices.languages}
              dialects={choices.dialects}
              baseCurrency={base}
              rateHints={rateHints()}
            />
          </Panel>
          <Panel title={t('أسعار الصرف')}>
            <p className="mb-2 text-sm text-zinc-600">
              {t('الأفضل: اكتب سعر كل منتج بعملة كل دولة في صفحة المنتج. سعر الصرف يُستعمل فقط للمنتجات التي ليس لها سعر بعملة الدولة، فيُحوَّل سعرها من {base}.', { base })}
            </p>
            <p className="mb-3 text-xs text-zinc-500">
              {autoCount > 0
                ? t('{autoCount} بتحديث يومي لسعر الصرف.', { autoCount: countriesCount(t, autoCount) })
                : t('لا توجد دولة بتحديث يومي لسعر الصرف (اختياري).')}
            </p>
            <ActionForm action={refreshRatesAction}>
              <SubmitButton variant="outline" className="w-full" pendingText={t('جاري التحديث…')} disabled={autoCount === 0}>
                <RefreshCw className="size-4" />
                {t('تحديث أسعار الصرف الآن')}
              </SubmitButton>
            </ActionForm>
          </Panel>
        </div>
      </div>
    </>
  );
}
