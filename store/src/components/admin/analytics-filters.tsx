import { CalendarDays, Check, ChevronDown, GitCompareArrows } from 'lucide-react';
import Form from 'next/form';
import Link from 'next/link';
import { getT } from '@/i18n/admin/server';
import { hrefOf, linkParams, queryOf } from '@/lib/analytics-links';
import { countryName, currencyName } from '@/lib/countries';
import {
  COMPARISONS,
  PRESETS,
  rangeLabel,
  reportCurrencies,
  type CompareKey,
  type DashboardChoices,
  type DashboardFilter,
  type DateRange,
  type PresetKey,
} from '@/lib/reports';
import { getReportSettings } from '@/lib/settings';
import { cn } from '@/lib/utils';
import { CurrencySelect } from './currency-select';
import { FilterSelect } from './filter-select';

const PILL =
  'flex h-9 cursor-pointer list-none items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 text-sm font-medium text-zinc-800 shadow-[0_1px_0_rgb(0_0_0/0.04)] hover:bg-zinc-50 [&::-webkit-details-marker]:hidden';
const MENU = 'absolute start-0 top-full z-30 mt-2 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg';
const ITEM = 'flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-100';

/**
 * The row of choices above the analytics, as in Shopify: the period (ready ones or two days of the calendar), what
 * it is compared with, the country and the product. Every choice is in the link, so a report can be saved or shared.
 */
export async function AnalyticsFilters({
  path,
  range,
  compare,
  filter,
  choices,
  show = { compare: true, country: true, product: true },
}: {
  path: string;
  range: DateRange;
  compare: CompareKey;
  filter: DashboardFilter;
  choices: DashboardChoices;
  show?: { compare?: boolean; country?: boolean; product?: boolean };
}) {
  const t = await getT();
  const params = linkParams(range, compare, filter);
  const { range: _range, from: _from, to: _to, ...others } = params as Record<string, string | null | undefined>;
  const countryOptions = [
    { value: '', label: t('كل الدول') },
    ...choices.markets.map((m) => ({
      value: m.country,
      label: `${countryName(m.country, t.locale)} (${m.currency})${m.active ? '' : ` · ${t('موقوفة')}`}`,
    })),
  ];
  const productOptions = [
    { value: '', label: t('كل المنتجات') },
    ...choices.products.map((product) => ({ value: String(product.id), label: `${product.name}${product.active ? '' : ` · ${t('موقوف')}`}` })),
  ];

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* Remounted for each period, so the menu closes once a period is chosen. */}
      <details key={`${range.from}|${range.to}`} className="relative">
        <summary className={PILL}>
          <CalendarDays className="size-4 text-zinc-500" aria-hidden />
          {range.key === 'custom' ? rangeLabel(range, t.locale) : t(PRESETS[range.key].label)}
          <ChevronDown className="size-4 text-zinc-400" aria-hidden />
        </summary>
        <div className={cn(MENU, 'w-72')}>
          <nav aria-label={t('الفترة')} className="grid grid-cols-2 gap-0.5">
            {(Object.keys(PRESETS) as PresetKey[]).map((key) => (
              <Link
                key={key}
                href={hrefOf(path, { ...others, range: key })}
                aria-current={key === range.key ? 'page' : undefined}
                className={cn(ITEM, key === range.key && 'bg-zinc-100 font-medium text-zinc-900')}
              >
                <span className="flex-1">{t(PRESETS[key].label)}</span>
                {key === range.key ? <Check className="size-4 text-brand-700" aria-hidden /> : null}
              </Link>
            ))}
          </nav>
          <Form action={path} className="mt-1.5 space-y-2 border-t border-zinc-100 p-2 pt-3">
            {Object.entries(others).map(([key, value]) => (value ? <input key={key} type="hidden" name={key} value={value} /> : null))}
            <p className="text-xs font-medium text-zinc-500">{t('فترة أخرى')}</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-zinc-500">
                {t('من')}
                <input
                  type="date"
                  name="from"
                  defaultValue={range.from}
                  max={range.today}
                  required
                  dir="ltr"
                  className="mt-1 h-9 w-full rounded-lg border border-zinc-200 px-2 text-sm text-zinc-900 focus:border-brand-600 focus:outline-none"
                />
              </label>
              <label className="text-xs text-zinc-500">
                {t('إلى')}
                <input
                  type="date"
                  name="to"
                  defaultValue={range.to}
                  max={range.today}
                  required
                  dir="ltr"
                  className="mt-1 h-9 w-full rounded-lg border border-zinc-200 px-2 text-sm text-zinc-900 focus:border-brand-600 focus:outline-none"
                />
              </label>
            </div>
            <button type="submit" className="h-9 w-full rounded-lg bg-zinc-900 text-sm font-medium text-white hover:bg-zinc-700">
              {t('تطبيق')}
            </button>
          </Form>
        </div>
      </details>

      {show.compare !== false ? (
        <details key={`compare-${compare}-${range.from}`} className="relative">
          <summary className={PILL}>
            <GitCompareArrows className="size-4 text-zinc-500" aria-hidden />
            <span className="text-zinc-500">{t('مقارنة بـ')}</span>
            {t(COMPARISONS[compare])}
            <ChevronDown className="size-4 text-zinc-400" aria-hidden />
          </summary>
          <div className={cn(MENU, 'w-72')}>
            {(Object.keys(COMPARISONS) as CompareKey[]).map((key) => (
              <Link
                key={key}
                href={hrefOf(path, { ...params, compare: key === 'previous' ? null : key })}
                aria-current={key === compare ? 'true' : undefined}
                className={cn(ITEM, key === compare && 'bg-zinc-100 font-medium text-zinc-900')}
              >
                <span className="flex-1">{t(COMPARISONS[key])}</span>
                {key === compare ? <Check className="size-4 text-brand-700" aria-hidden /> : null}
              </Link>
            ))}
          </div>
        </details>
      ) : null}

      {show.country !== false && choices.markets.length > 1 ? (
        <FilterSelect
          id="filter-country"
          label={t('الدولة')}
          name="country"
          value={filter.country ?? ''}
          options={countryOptions}
          path={path}
          query={queryOf({ ...params, country: null })}
        />
      ) : null}
      {show.product !== false && choices.products.length > 1 ? (
        <FilterSelect
          id="filter-product"
          label={t('المنتج')}
          name="product"
          value={filter.productId === null ? '' : String(filter.productId)}
          options={productOptions}
          path={path}
          query={queryOf({ ...params, product: null })}
        />
      ) : null}
      <ReportCurrency choices={choices} />
    </div>
  );
}

/** The currency of the amounts («عملة التقارير»): automatic, the dollar, the euro, or a currency of the store. */
export async function ReportCurrency({ choices }: { choices: DashboardChoices }) {
  const t = await getT();
  const currencies = reportCurrencies(choices);
  const { currency } = await getReportSettings();
  return (
    <CurrencySelect
      value={currencies.includes(currency) ? currency : ''}
      options={[
        { value: '', label: t('تلقائية') },
        ...currencies.map((code) => ({ value: code, label: `${currencyName(code, t.locale)} (${code})` })),
      ]}
    />
  );
}
