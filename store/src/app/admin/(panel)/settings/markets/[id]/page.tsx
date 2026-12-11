import { asc, count, eq } from 'drizzle-orm';
import { ArrowRight, ExternalLink, Star, Trash } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/admin/action-form';
import { ConfirmSubmit } from '@/components/admin/buttons';
import { PageHeader, Panel } from '@/components/admin/ui';
import { SubmitButton } from '@/components/submit-button';
import { Alert, Badge, buttonClass, Field, Input, Textarea } from '@/components/ui';
import { getDb } from '@/db';
import { cities, markets, orders, productPrices, products } from '@/db/schema';
import { defaultLocale, getMessages, localeDir, localeNames, tr } from '@/i18n';
import { requireAdmin } from '@/lib/auth';
import { storeConfig } from '@/lib/config';
import { cityNameLocales, countryName, currencyName, flag, languageLabel } from '@/lib/countries';
import { formatMoney, moneyInputValue } from '@/lib/money';
import { rateHints } from '@/lib/fx';
import { formatRate, getMarketPricing } from '@/lib/pricing';
import { MANAGERS } from '@/lib/roles';
import { citiesTyped } from '@/lib/settings';
import { cn, timeAgo } from '@/lib/utils';
import {
  addCitiesAction,
  bulkFeesAction,
  cityAction,
  deleteMarketAction,
  setDefaultMarketAction,
  updateMarketAction,
} from '../actions';
import { citiesCount, marketChoices } from '../choices';
import { MarketFields } from '../market-fields';

export const metadata: Metadata = { title: 'إعدادات السوق' };

const moneyInput = { type: 'number', inputMode: 'decimal', step: 'any', min: 0, dir: 'ltr' } as const;
/** City table columns: one name input per language (3 or 4), fees, active, buttons. */
const CITY_GRID: Record<number, string> = {
  3: 'md:grid-cols-[repeat(3,minmax(0,1fr))_6rem_6rem_3.5rem_7rem]',
  4: 'md:grid-cols-[repeat(4,minmax(0,1fr))_6rem_6rem_3.5rem_7rem]',
};

export default async function MarketPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  await requireAdmin(MANAGERS);
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  const db = await getDb();
  const [market] = await db.select().from(markets).where(eq(markets.id, id)).limit(1);
  if (!market) notFound();

  const typed = await citiesTyped();
  const [cityRows, productRows, overrides, [{ n: orderCount }], { created }] = await Promise.all([
    db.select().from(cities).where(eq(cities.marketId, id)).orderBy(asc(cities.sortOrder), asc(cities.id)),
    db.select().from(products).where(eq(products.active, true)).orderBy(asc(products.sortOrder), asc(products.id)).limit(6),
    db.select().from(productPrices).where(eq(productPrices.marketId, id)),
    db.select({ n: count() }).from(orders).where(eq(orders.marketId, id)),
    searchParams,
  ]);
  const base = storeConfig.baseCurrency;
  const currency = market.currency;
  const fee = (minor: number) => (minor ? formatMoney(minor, currency) : 'مجاني');
  const activeCities = cityRows.filter((c) => c.active).length;
  const overrideBy = new Map(overrides.map((o) => [o.productId, o]));
  const language = languageLabel(market.language, market.dialect);
  // City names are typed in the market's own language first (e.g. Turkish | Arabic | English | French).
  const nameColumns = cityNameLocales(market.language);
  const cityGrid = CITY_GRID[nameColumns.length] ?? CITY_GRID[3];
  const cityWord = (l: (typeof nameColumns)[number], n: number) => `${getMessages(l).order.city} ${n}`;
  const citiesPlaceholder =
    market.country === 'MA'
      ? 'الدار البيضاء | Casablanca | Casablanca\nالرباط | Rabat | Rabat\nمراكش'
      : `${nameColumns.map((l) => cityWord(l, 1)).join(' | ')}\n${cityWord(nameColumns[0], 2)}`;
  const choices = marketChoices();

  return (
    <>
      <Link href="/admin/settings/markets" className="mb-3 inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900">
        <ArrowRight className="size-4" />
        الأسواق
      </Link>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span aria-hidden>{flag(market.country)}</span>
            {countryName(market.country)}
            {market.isDefault ? <Badge className="bg-brand-50 text-brand-800 ring-brand-600/20">السوق الافتراضي</Badge> : null}
            {!market.active ? <Badge className="bg-zinc-100 text-zinc-500 ring-zinc-500/20">موقوف</Badge> : null}
          </span>
        }
        description={`${currency} · ${currencyName(currency)} · ${language} · ${
          cityRows.length ? `${citiesCount(activeCities)} مفعّلة` : 'بدون قائمة مدن'
        } · ${orderCount} طلب`}
        actions={
          <>
            <a href={`/${market.language}?m=${market.country}`} target="_blank" rel="noopener" className={buttonClass('outline')}>
              <ExternalLink className="size-4" />
              فتح المتجر لهذه الدولة
            </a>
            {!market.isDefault ? (
              <form action={setDefaultMarketAction}>
                <input type="hidden" name="id" value={market.id} />
                <SubmitButton variant="outline">
                  <Star className="size-4" />
                  تعيين كافتراضي
                </SubmitButton>
              </form>
            ) : null}
          </>
        }
      />
      {created ? (
        <Alert tone="success" className="mb-6">
          تمت إضافة الدولة. الزبون يكتب مدينته وتُطبّق رسوم التوصيل الموحدة ({fee(market.shippingFee)}) من الإعدادات، أو أضف
          قائمة مدن برسوم لكل مدينة.
        </Alert>
      ) : typed ? (
        <Alert tone="info" className="mb-6">
          الزبائن يكتبون مدينتهم بأنفسهم (اخترت ذلك في{' '}
          <Link href="/admin/settings/markets" className="font-medium underline">
            الأسواق والشحن
          </Link>
          )، ورسوم التوصيل في هذه الدولة: {fee(market.shippingFee)}. غيّرها من «العملة والأسعار».
          {cityRows.length ? ' قائمة المدن لا تظهر للزبائن الآن.' : ''}
        </Alert>
      ) : activeCities === 0 ? (
        <Alert tone="info" className="mb-6">
          {cityRows.length ? 'كل المدن موقوفة' : 'لا توجد قائمة مدن'}: الزبون يكتب مدينته بنفسه، ورسوم التوصيل الموحدة:{' '}
          {fee(market.shippingFee)}. غيّرها من «العملة والأسعار»، أو أضف المدن من الأسفل.
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Panel title="إضافة مدن">
            <ActionForm action={addCitiesAction} className="space-y-4" resetOnSuccess>
              <input type="hidden" name="marketId" value={market.id} />
              <Field
                label="المدن (مدينة في كل سطر)"
                htmlFor="city-names"
                hint={`بالترتيب: ${nameColumns.map((l) => localeNames[l]).join(' | ')}. الترجمة اختيارية، والمدن الموجودة من قبل يتم تجاهلها.`}
              >
                <Textarea
                  id="city-names"
                  name="names"
                  rows={6}
                  required
                  dir={localeDir(nameColumns[0])}
                  placeholder={citiesPlaceholder}
                  className="text-sm leading-7"
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={`رسوم التوصيل على الزبون (${currency})`} htmlFor="city-fee" hint="0 = توصيل مجاني">
                  <Input id="city-fee" name="shippingFee" {...moneyInput} defaultValue="0" />
                </Field>
                <Field label={`تكلفة التوصيل عليك (${currency})`} htmlFor="city-cost" hint="ما تدفعه لشركة التوصيل، لحساب الربح">
                  <Input id="city-cost" name="shippingCost" {...moneyInput} defaultValue="0" />
                </Field>
              </div>
              <SubmitButton pendingText="جاري الإضافة…">إضافة المدن</SubmitButton>
            </ActionForm>
          </Panel>

          {cityRows.length > 0 ? (
            <Panel title="رسوم موحدة لكل المدن">
              <ActionForm action={bulkFeesAction}>
                <input type="hidden" name="marketId" value={market.id} />
                <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
                  <Field label={`رسوم الزبون (${currency})`} htmlFor="bulk-fee">
                    <Input id="bulk-fee" name="shippingFee" {...moneyInput} />
                  </Field>
                  <Field label={`تكلفتك (${currency})`} htmlFor="bulk-cost">
                    <Input id="bulk-cost" name="shippingCost" {...moneyInput} />
                  </Field>
                  <SubmitButton variant="outline" pendingText="…">
                    تطبيق على {cityRows.length} مدينة
                  </SubmitButton>
                </div>
                <p className="mt-2 text-xs text-zinc-500">
                  الحقل الفارغ لا يتغير. الرسوم الحالية لأول مدينة: {fee(cityRows[0].shippingFee)}.
                </p>
              </ActionForm>
            </Panel>
          ) : null}
        </div>

        <div className="space-y-6">
          <Panel title="العملة والأسعار">
            <ActionForm action={updateMarketAction} className="space-y-4">
              <input type="hidden" name="id" value={market.id} />
              <MarketFields
                idPrefix="edit"
                values={{
                  currency,
                  rate: market.rate,
                  autoRate: market.autoRate,
                  rounding: market.rounding,
                  language: market.language,
                  dialect: market.dialect,
                  shippingFee: moneyInputValue(market.shippingFee, currency),
                  shippingCost: moneyInputValue(market.shippingCost, currency),
                }}
                currencies={choices.currencies}
                languages={choices.languages}
                dialects={choices.dialects}
                baseCurrency={base}
                rateUpdatedAt={market.rateUpdatedAt ? timeAgo(market.rateUpdatedAt) : null}
                savedCurrency={currency}
                rateHints={rateHints()}
              />
              <Field label="الترتيب في قائمة الدول" htmlFor="sortOrder">
                <Input id="sortOrder" name="sortOrder" type="number" step={1} dir="ltr" defaultValue={market.sortOrder} />
              </Field>
              <label className="flex items-start gap-2.5 text-sm">
                <input type="checkbox" name="active" defaultChecked={market.active} className="mt-0.5 size-4 accent-brand-600" />
                <span>
                  السوق مفعّل
                  <span className="block text-xs text-zinc-500">يظهر في قائمة «التوصيل إلى» ويقبل الطلبات.</span>
                </span>
              </label>
              <SubmitButton variant="outline" pendingText="جاري الحفظ…">
                حفظ الإعدادات
              </SubmitButton>
            </ActionForm>
          </Panel>

          {productRows.length > 0 ? (
            <Panel title="معاينة الأسعار">
              <p className="mb-3 text-xs text-zinc-500" dir="ltr">
                1 {base} = {formatRate(market.rate)} {currency}
              </p>
              <ul className="space-y-2.5 text-sm">
                {productRows.map((p) => {
                  const override = overrideBy.get(p.id);
                  const pricing = getMarketPricing(p, market, override ?? null);
                  return (
                    <li key={p.id} className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate text-zinc-600">{tr(p.name, defaultLocale)}</span>
                      <span className="shrink-0 text-end tabular-nums">
                        <span className="font-semibold">{formatMoney(pricing.price, currency)}</span>
                        <span className="block text-xs text-zinc-400">
                          {override ? 'سعر ثابت' : `من ${formatMoney(p.price, base)}`}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ) : null}

          <Panel title="حذف السوق">
            {market.isDefault ? (
              <p className="text-sm text-zinc-500">لا يمكن حذف السوق الافتراضي. عيّن سوقاً آخر كافتراضي أولاً.</p>
            ) : orderCount > 0 ? (
              <p className="text-sm text-zinc-500">هذا السوق فيه {orderCount} طلب، لذلك لا يمكن حذفه. أوقفه من الإعدادات بدلاً من ذلك.</p>
            ) : (
              <ActionForm action={deleteMarketAction}>
                <input type="hidden" name="id" value={market.id} />
                <p className="mb-3 text-sm text-zinc-500">يحذف السوق مع مدنه وأسعاره الثابتة.</p>
                <ConfirmSubmit message={`حذف سوق ${countryName(market.country)} نهائياً؟`} className="text-rose-700">
                  <Trash className="size-4" />
                  حذف السوق
                </ConfirmSubmit>
              </ActionForm>
            )}
          </Panel>
        </div>
      </div>

      <Panel
        title={`المدن (${cityRows.length})`}
        className="mt-6"
        bodyClassName="p-0"
        actions={cityRows.length > 0 ? <span className="text-xs text-zinc-500">الرسوم بعملة {currency}</span> : undefined}
      >
        {cityRows.length === 0 ? (
          <p className="p-5 text-sm text-zinc-500">لم تُضف أي مدينة بعد.</p>
        ) : (
          <>
            <div className={cn('hidden gap-2 border-b border-zinc-100 px-5 py-2 text-xs text-zinc-500 md:grid', cityGrid)}>
              {nameColumns.map((l) => (
                <span key={l}>{localeNames[l]}</span>
              ))}
              <span>رسوم الزبون</span>
              <span>تكلفتك</span>
              <span>مفعّلة</span>
              <span />
            </div>
            <div className="divide-y divide-zinc-100">
              {cityRows.map((city) => (
                <ActionForm key={city.id} action={cityAction} className={cn('px-5 py-2.5', !city.active && 'bg-zinc-50')}>
                  <input type="hidden" name="id" value={city.id} />
                  <div className={cn('grid grid-cols-2 items-center gap-2', cityGrid)}>
                    {nameColumns.map((l, i) => (
                      <Input
                        key={l}
                        name={`name_${l}`}
                        aria-label={`اسم المدينة (${localeNames[l]})`}
                        placeholder={localeNames[l]}
                        dir={localeDir(l)}
                        defaultValue={city.name[l] ?? ''}
                        className={cn('h-9 text-sm', i === 0 && 'col-span-2 md:col-span-1')}
                      />
                    ))}
                    <Input
                      name="shippingFee"
                      aria-label="رسوم التوصيل على الزبون"
                      {...moneyInput}
                      defaultValue={moneyInputValue(city.shippingFee, currency)}
                      className="h-9 text-sm"
                    />
                    <Input
                      name="shippingCost"
                      aria-label="تكلفة التوصيل عليك"
                      {...moneyInput}
                      defaultValue={moneyInputValue(city.shippingCost, currency)}
                      className="h-9 text-sm"
                    />
                    <label className="flex items-center gap-1.5 text-xs text-zinc-600">
                      <input type="checkbox" name="active" defaultChecked={city.active} className="size-4 accent-brand-600" />
                      <span className="md:sr-only">مفعّلة</span>
                    </label>
                    <div className="flex justify-end gap-1">
                      <SubmitButton name="intent" value="save" variant="outline" size="sm">
                        حفظ
                      </SubmitButton>
                      <ConfirmSubmit
                        name="intent"
                        value="delete"
                        variant="ghost"
                        message={`حذف مدينة «${tr(city.name, defaultLocale)}»؟`}
                        className="px-2 text-zinc-400 hover:text-rose-600"
                      >
                        <Trash className="size-4" />
                        <span className="sr-only">حذف</span>
                      </ConfirmSubmit>
                    </div>
                  </div>
                </ActionForm>
              ))}
            </div>
          </>
        )}
      </Panel>
    </>
  );
}
