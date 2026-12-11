'use client';

import { Plus, Trash } from 'lucide-react';
import { useActionState, useState, type ReactNode } from 'react';
import { useFormSubmit } from '@/components/admin/action-form';
import { ImageUploader } from '@/components/admin/media-fields';
import { Panel } from '@/components/admin/ui';
import { FormPendingContext, SubmitButton } from '@/components/submit-button';
import { Alert, Button, Field, Input, Select, Textarea } from '@/components/ui';
import type { ContentLocale, Dialect, LocalizedText, OfferBadge, ProductOffer, ProductPage, Rounding } from '@/db/schema';
import { contentLocales, dialectNames, dialects, isDialect, localeDir, localeNames, locales, type Locale } from '@/i18n/config';
import { formatMoney, fromMinor, parseMoney } from '@/lib/money';
import { getMarketPricing } from '@/lib/pricing';
import { cn, slugify } from '@/lib/utils';
import { saveProductAction } from './actions';
import { langName, PageEditor, TextLanguage, TranslatedField, type OtherProduct, type StoreDefaults } from './page-editor';

export type OfferTexts = { badge: '' | OfferBadge; title: LocalizedText; note: LocalizedText };
export type OfferRow = OfferTexts & { qty: string; price: string };
export type OptionRow = { name: LocalizedText; values: string };
export type MarketPriceRow = { price: string; comparePrice: string };
export type ProductFormMarket = {
  id: number;
  label: string;
  currency: string;
  rate: number;
  rounding: Rounding;
  active: boolean;
  language: Locale;
  dialect: Dialect | null;
};
export type ProductFormValues = {
  id: number | null;
  slug: string;
  sku: string;
  name: LocalizedText;
  description: LocalizedText;
  price: string;
  comparePrice: string;
  cost: string;
  stock: string;
  trackStock: boolean;
  images: string[];
  /** Badge and texts of one piece, the first choice when there are offers. Its price is the product's price. */
  single: OfferTexts;
  offers: OfferRow[];
  options: OptionRow[];
  freeShipping: boolean;
  active: boolean;
  sortOrder: string;
  prices: Record<number, MarketPriceRow>;
  page: ProductPage;
};

const NAME_PLACEHOLDER: Partial<Record<Locale, string>> = {
  ar: 'مثلاً: ساعة ذكية برو',
  en: 'e.g. Smart Watch Pro',
  fr: 'ex. Montre connectée Pro',
  es: 'p. ej. Reloj inteligente Pro',
  pt: 'ex. Relógio inteligente Pro',
  it: 'es. Smartwatch Pro',
};
/** "Color", "Black", "White" in every storefront language, for the option placeholders. */
const OPTION_WORDS: Record<Locale, [string, string, string]> = {
  ar: ['اللون', 'أسود', 'أبيض'],
  en: ['Color', 'Black', 'White'],
  fr: ['Couleur', 'Noir', 'Blanc'],
  es: ['Color', 'Negro', 'Blanco'],
  pt: ['Cor', 'Preto', 'Branco'],
  sw: ['Rangi', 'Nyeusi', 'Nyeupe'],
  ha: ['Launi', 'Baƙi', 'Fari'],
  am: ['ቀለም', 'ጥቁር', 'ነጭ'],
  tr: ['Renk', 'Siyah', 'Beyaz'],
  fa: ['رنگ', 'مشکی', 'سفید'],
  ur: ['رنگ', 'سیاہ', 'سفید'],
  hi: ['रंग', 'काला', 'सफ़ेद'],
  bn: ['রং', 'কালো', 'সাদা'],
  id: ['Warna', 'Hitam', 'Putih'],
  ms: ['Warna', 'Hitam', 'Putih'],
  th: ['สี', 'ดำ', 'ขาว'],
  vi: ['Màu', 'Đen', 'Trắng'],
  zh: ['颜色', '黑色', '白色'],
  ru: ['Цвет', 'Чёрный', 'Белый'],
  it: ['Colore', 'Nero', 'Bianco'],
};
/** Tab order: Arabic, its dialects, then the other languages (same order as the server). */
const TAB_ORDER: ContentLocale[] = ['ar', ...dialects, ...locales.filter((l) => l !== 'ar')];

/** Positive amount in minor units, or null. */
function amount(value: string, currency: string): number | null {
  const minor = parseMoney(value, currency);
  return minor !== null && !Number.isNaN(minor) && minor > 0 ? minor : null;
}

const percent = (value: number) => `${Math.round(value * 100)}%`;
const moneyInput = { type: 'number', inputMode: 'decimal', step: 'any', min: 0, dir: 'ltr' } as const;

/** One card of the quantity offers: `children` are its number of pieces and price. */
function OfferCard({
  id,
  value,
  onChange,
  onDelete,
  children,
}: {
  id: string;
  value: OfferTexts;
  onChange: (patch: Partial<OfferTexts>) => void;
  onDelete?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-2 items-end gap-3 rounded-xl bg-zinc-50 p-3 sm:grid-cols-[6rem_1fr_10rem_2.5rem]">
      {children}
      <Field label="شارة" htmlFor={`${id}-badge`}>
        <Select id={`${id}-badge`} value={value.badge} onChange={(e) => onChange({ badge: e.target.value as OfferTexts['badge'] })}>
          <option value="">بدون</option>
          <option value="popular">الأكثر طلباً</option>
          <option value="best">أفضل قيمة</option>
        </Select>
      </Field>
      {onDelete ? (
        <Button variant="ghost" className="px-2 text-zinc-500 hover:text-rose-600" aria-label="حذف العرض" onClick={onDelete}>
          <Trash className="size-4" />
        </Button>
      ) : null}
      <div className="col-span-full grid gap-3 sm:grid-cols-2">
        <TranslatedField label="العنوان" value={value.title} onChange={(title) => onChange({ title })} max={60} placeholder="تلقائي: عدد القطع" />
        <TranslatedField label="سطر صغير تحته" value={value.note} onChange={(note) => onChange({ note })} max={100} placeholder="تلقائي: مبلغ التوفير" />
      </div>
    </div>
  );
}

export function ProductForm({
  initial,
  markets,
  baseCurrency,
  textLocales,
  optionLocales,
  otherProducts,
  storeDefaults,
}: {
  initial: ProductFormValues;
  markets: ProductFormMarket[];
  baseCurrency: string;
  /** Language tabs shown first: Arabic, English, French and the languages/dialects of the active countries. */
  textLocales: ContentLocale[];
  /** Columns of the option values, in order (languages without dialects). */
  optionLocales: Locale[];
  /** The store's other products, to suggest on this product's page. */
  otherProducts: OtherProduct[];
  storeDefaults: StoreDefaults;
}) {
  const [state, formAction, pending] = useActionState(saveProductAction, null);
  const onSubmit = useFormSubmit(formAction);

  const [tabs, setTabs] = useState<ContentLocale[]>(textLocales);
  const [tab, setTab] = useState<ContentLocale>('ar');
  const addable = contentLocales.filter((code) => !tabs.includes(code));
  const [names, setNames] = useState<LocalizedText>(initial.name);
  const [slug, setSlug] = useState(initial.slug);
  const [slugTouched, setSlugTouched] = useState(initial.id !== null);
  const [price, setPrice] = useState(initial.price);
  const [comparePrice, setComparePrice] = useState(initial.comparePrice);
  const [cost, setCost] = useState(initial.cost);
  const [images, setImages] = useState(initial.images);
  const [single, setSingle] = useState(initial.single);
  const [offers, setOffers] = useState(initial.offers);
  const [options, setOptions] = useState(initial.options);
  const [prices, setPrices] = useState(initial.prices);
  const [page, setPage] = useState(initial.page);

  const basePrice = amount(price, baseCurrency);
  const baseCompare = amount(comparePrice, baseCurrency);
  const baseCost = amount(cost, baseCurrency);
  const offerList: ProductOffer[] = offers.flatMap((o) => {
    const qty = Number(o.qty);
    const total = amount(o.price, baseCurrency);
    return Number.isInteger(qty) && qty >= 2 && total ? [{ qty, price: total, badge: o.badge || null }] : [];
  });
  const fmtBase = (minor: number) => formatMoney(minor, baseCurrency);

  function addTab(code: string) {
    const locale = contentLocales.find((c) => c === code);
    if (!locale) return;
    setTabs((list) => TAB_ORDER.filter((c) => c === locale || list.includes(c)));
    setTab(locale);
  }

  function setName(locale: ContentLocale, value: string) {
    const next = { ...names, [locale]: value };
    setNames(next);
    if (!slugTouched) setSlug(slugify(next.en || next.fr || ''));
  }

  function updateOffer(index: number, patch: Partial<OfferRow>) {
    setOffers((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function updateOption(index: number, patch: Partial<OptionRow>) {
    setOptions((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function updatePrice(marketId: number, patch: Partial<MarketPriceRow>) {
    setPrices((all) => ({ ...all, [marketId]: { ...(all[marketId] ?? { price: '', comparePrice: '' }), ...patch } }));
  }

  // Price of the product in each country's own currency (empty = converted from the base price).
  const activeMarkets = markets.filter((m) => m.active);
  const inactiveMarkets = markets.filter((m) => !m.active);
  const inactiveFixed = inactiveMarkets.filter((m) => prices[m.id]?.price.trim()).length;
  const marketRow = (market: ProductFormMarket) => {
    const auto = basePrice
      ? getMarketPricing({ price: basePrice, comparePrice: baseCompare, offers: offerList }, market)
      : null;
    const row = prices[market.id] ?? { price: '', comparePrice: '' };
    return (
      <div key={market.id} className="grid items-center gap-3 py-3 sm:grid-cols-[1fr_9rem_9rem]">
        <div>
          <p className={cn('font-medium', !market.active && 'text-zinc-400')}>
            {market.label}
          </p>
          <p className="text-xs text-zinc-500">
            {auto ? (
              <>
                إذا تُرك فارغاً: <span className="font-medium text-zinc-700">{formatMoney(auto.price, market.currency)}</span>
                {auto.offers.length > 1
                  ? ` · العروض: ${auto.offers
                      .filter((o) => o.qty > 1)
                      .map((o) => `${o.qty}×${formatMoney(o.price, market.currency)}`)
                      .join('، ')}`
                  : null}
              </>
            ) : (
              'اكتب سعر البيع أولاً'
            )}
          </p>
        </div>
        <Input
          aria-label={`السعر بعملة ${market.currency}`}
          {...moneyInput}
          placeholder={auto ? `${fromMinor(auto.price, market.currency)} ${market.currency}` : market.currency}
          value={row.price}
          onChange={(e) => updatePrice(market.id, { price: e.target.value })}
        />
        <Input
          aria-label={`السعر قبل التخفيض (${market.currency})`}
          {...moneyInput}
          placeholder="قبل التخفيض"
          value={row.comparePrice}
          disabled={!row.price.trim()}
          onChange={(e) => updatePrice(market.id, { comparePrice: e.target.value })}
        />
      </div>
    );
  };

  // Shown above every group of translated texts: all of them follow the same language.
  const languageTabs = (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <div role="tablist" aria-label="لغة النص" className="flex flex-wrap gap-1 rounded-xl bg-zinc-100 p-1 text-sm">
        {tabs.map((locale) => (
          <button
            key={locale}
            type="button"
            role="tab"
            aria-selected={tab === locale}
            onClick={() => setTab(locale)}
            className={cn(
              'relative rounded-lg px-3 py-1 font-medium transition',
              tab === locale ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800',
            )}
          >
            {langName(locale)}
            {!isDialect(locale) && !names[locale]?.trim() ? (
              <span className="absolute -top-0.5 end-0.5 size-1.5 rounded-full bg-amber-500" title="غير مكتمل" />
            ) : null}
          </button>
        ))}
      </div>
      {addable.length > 0 ? (
        <select
          aria-label="إضافة لغة أو لهجة"
          value=""
          onChange={(e) => addTab(e.target.value)}
          className="h-9 rounded-xl border border-zinc-300 bg-white px-2 text-sm text-zinc-700 focus:border-brand-600 focus:outline-none"
        >
          <option value="">+ لغة أو لهجة</option>
          {addable.some(isDialect) ? (
            <optgroup label="لهجات عربية">
              {addable.filter(isDialect).map((code) => (
                <option key={code} value={code}>
                  {langName(code)}
                </option>
              ))}
            </optgroup>
          ) : null}
          <optgroup label="لغات">
            {addable
              .filter((code) => !isDialect(code))
              .map((code) => (
                <option key={code} value={code}>
                  {langName(code)}
                </option>
              ))}
          </optgroup>
        </select>
      ) : null}
    </div>
  );

  const pricesPayload = Object.entries(prices)
    .filter(([, p]) => p.price.trim())
    .map(([marketId, p]) => ({ marketId: Number(marketId), price: p.price, comparePrice: p.comparePrice }));

  return (
    <form onSubmit={onSubmit} aria-busy={pending}>
      <FormPendingContext value={pending}>
        <TextLanguage value={tab}>
          {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
          <input type="hidden" name="images" value={JSON.stringify(images)} />
          <input type="hidden" name="offers" value={JSON.stringify(offers.length > 0 ? [{ ...single, qty: '1', price: '' }, ...offers] : [])} />
          <input type="hidden" name="options" value={JSON.stringify(options)} />
          <input type="hidden" name="prices" value={JSON.stringify(pricesPayload)} />
          <input type="hidden" name="page" value={JSON.stringify(page)} />
          <input type="hidden" name="optionLocales" value={optionLocales.join(',')} />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <Panel title="الاسم والوصف">
                {languageTabs}
                {tabs.map((locale) => (
                  <div key={locale} hidden={tab !== locale} className="space-y-4">
                    {isDialect(locale) ? (
                      <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">
                        نص خاص بزوار {dialectNames[locale]}. اختياري: الحقل الفارغ يعرض النص العربي.
                      </p>
                    ) : null}
                    <Field label={`اسم المنتج (${langName(locale)})`} htmlFor={`name_${locale}`}>
                      <Input
                        id={`name_${locale}`}
                        name={`name_${locale}`}
                        dir={localeDir(locale)}
                        value={names[locale] ?? ''}
                        onChange={(e) => setName(locale, e.target.value)}
                        placeholder={isDialect(locale) ? names.ar || NAME_PLACEHOLDER.ar : (NAME_PLACEHOLDER[locale] ?? NAME_PLACEHOLDER.en)}
                        maxLength={150}
                      />
                    </Field>
                    <Field
                      label={`الوصف (${langName(locale)})`}
                      htmlFor={`description_${locale}`}
                      hint="كل سطر فقرة. ابدأ السطر بـ ✓ أو - ليظهر كميزة بعلامة صح."
                    >
                      <Textarea
                        id={`description_${locale}`}
                        name={`description_${locale}`}
                        dir={localeDir(locale)}
                        defaultValue={initial.description[locale] ?? ''}
                        placeholder={isDialect(locale) ? 'اتركه فارغاً لعرض الوصف العربي' : undefined}
                        rows={8}
                        maxLength={5000}
                      />
                    </Field>
                  </div>
                ))}
                <p className="mt-4 text-xs text-zinc-500">
                  تظهر هنا لغات ولهجات الدول المفعّلة. اللغة الفارغة تظهر للزبون بالإنجليزية أو العربية، واللهجة الفارغة بالعربية.
                </p>
              </Panel>

              <Panel title="الصور">
                <ImageUploader value={images} onChange={setImages} />
              </Panel>

              <Panel
                title="عروض الكمية"
                actions={
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={offers.length >= 10}
                    onClick={() => {
                      const next = Math.max(1, ...offers.map((o) => Number(o.qty) || 1)) + 1;
                      setOffers((rows) => [...rows, { qty: String(Math.min(next, 50)), price: '', badge: '', title: {}, note: {} }]);
                    }}
                  >
                    <Plus className="size-4" />
                    إضافة عرض
                  </Button>
                }
              >
                {offers.length === 0 ? (
                  <p className="text-sm text-zinc-500">
                    عروض مثل «قطعتان بـ 499» ترفع قيمة الطلب. بدون عروض يختار الزبون الكمية بنفسه بالسعر العادي.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {languageTabs}
                    <OfferCard id="offer-single" value={single} onChange={(patch) => setSingle((prev) => ({ ...prev, ...patch }))}>
                      <p className="col-span-full self-center text-sm sm:col-span-2">
                        <span className="block font-medium text-zinc-900">قطعة واحدة{basePrice ? ` · ${fmtBase(basePrice)}` : null}</span>
                        <span className="text-xs text-zinc-500">تُباع دائماً بسعر البيع الأساسي.</span>
                      </p>
                    </OfferCard>
                    {offers.map((offer, i) => {
                      const qty = Number(offer.qty);
                      const total = amount(offer.price, baseCurrency);
                      const saving = basePrice && total && qty >= 2 ? 1 - total / (basePrice * qty) : null;
                      return (
                        <OfferCard
                          key={i}
                          id={`offer-${i}`}
                          value={offer}
                          onChange={(patch) => updateOffer(i, patch)}
                          onDelete={() => setOffers((rows) => rows.filter((_, j) => j !== i))}
                        >
                          <Field label="عدد القطع" htmlFor={`offer-${i}-qty`}>
                            <Input
                              id={`offer-${i}-qty`}
                              type="number"
                              min={2}
                              max={50}
                              dir="ltr"
                              value={offer.qty}
                              onChange={(e) => updateOffer(i, { qty: e.target.value })}
                            />
                          </Field>
                          <Field label={`السعر الإجمالي (${baseCurrency})`} htmlFor={`offer-${i}-price`}>
                            <Input
                              id={`offer-${i}-price`}
                              {...moneyInput}
                              value={offer.price}
                              onChange={(e) => updateOffer(i, { price: e.target.value })}
                            />
                          </Field>
                          {total && qty >= 2 ? (
                            <p className="order-last col-span-full text-xs text-zinc-500">
                              ≈ {fmtBase(Math.round(total / qty))} للقطعة
                              {saving && saving > 0 ? (
                                <span className="font-medium text-brand-700"> · توفير {percent(saving)}</span>
                              ) : saving !== null && saving < 0 ? (
                                <span className="font-medium text-amber-700"> · أغلى من شراء القطع منفردة!</span>
                              ) : null}
                            </p>
                          ) : null}
                        </OfferCard>
                      );
                    })}
                  </div>
                )}
              </Panel>

              <Panel
                title="الخيارات (اللون، المقاس…)"
                actions={
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={options.length >= 5}
                    onClick={() => setOptions((rows) => [...rows, { name: {}, values: '' }])}
                  >
                    <Plus className="size-4" />
                    إضافة خيار
                  </Button>
                }
              >
                {options.length === 0 ? (
                  <p className="text-sm text-zinc-500">أضف خياراً إذا كان الزبون يجب أن يختار لوناً أو مقاساً قبل الطلب.</p>
                ) : (
                  <div className="space-y-4">
                    {options.map((option, i) => (
                      <div key={i} className="space-y-3 rounded-xl bg-zinc-50 p-3">
                        <div className="flex items-end gap-2">
                          <div className="grid flex-1 gap-2 sm:grid-cols-3">
                            {optionLocales.map((locale) => (
                              <Input
                                key={locale}
                                aria-label={`اسم الخيار (${localeNames[locale]})`}
                                dir={localeDir(locale)}
                                maxLength={60}
                                placeholder={OPTION_WORDS[locale][0]}
                                value={option.name[locale] ?? ''}
                                onChange={(e) => updateOption(i, { name: { ...option.name, [locale]: e.target.value } })}
                              />
                            ))}
                          </div>
                          <Button
                            variant="ghost"
                            className="text-zinc-500 hover:text-rose-600"
                            aria-label="حذف الخيار"
                            onClick={() => setOptions((rows) => rows.filter((_, j) => j !== i))}
                          >
                            <Trash className="size-4" />
                          </Button>
                        </div>
                        <Field hint={`قيمة في كل سطر، بالترتيب: ${optionLocales.map((l) => localeNames[l]).join(' | ')}. الترجمة اختيارية.`}>
                          <Textarea
                            aria-label="قيم الخيار"
                            rows={4}
                            value={option.values}
                            onChange={(e) => updateOption(i, { values: e.target.value })}
                            placeholder={[1, 2].map((n) => optionLocales.map((l) => OPTION_WORDS[l][n]).join(' | ')).join('\n')}
                            className="text-sm leading-7"
                          />
                        </Field>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>

              <PageEditor
                page={page}
                onChange={setPage}
                languageTabs={languageTabs}
                otherProducts={otherProducts}
                previewMarket={markets.find((m) => m.active && m.currency === baseCurrency) ?? null}
                storeDefaults={storeDefaults}
              />

              {markets.length > 0 ? (
                <Panel title="السعر بعملة كل دولة">
                  <p className="mb-4 text-sm text-zinc-500">
                    اكتب سعر المنتج بعملة كل دولة تبيع فيها. إذا تركت الخانة فارغة، يُحوَّل السعر من {baseCurrency} بسعر الصرف في إعدادات
                    الدولة.
                  </p>
                  <div className="divide-y divide-zinc-100">{activeMarkets.map(marketRow)}</div>
                  {inactiveMarkets.length > 0 ? (
                    <details className="mt-3 rounded-xl border border-zinc-200">
                      <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-zinc-600">
                        الدول الموقوفة ({inactiveMarkets.length})
                        {inactiveFixed > 0 ? <span className="ms-1 font-normal text-zinc-500">· {inactiveFixed} بسعر مكتوب</span> : null}
                      </summary>
                      <div className="divide-y divide-zinc-100 px-3">{inactiveMarkets.map(marketRow)}</div>
                    </details>
                  ) : null}
                </Panel>
              ) : null}
            </div>

            <div className="space-y-6">
              <Panel title="السعر والمخزون">
                <div className="space-y-4">
                  <Field
                    label={`سعر البيع (${baseCurrency})`}
                    htmlFor="price"
                    hint={baseCompare && basePrice && baseCompare > basePrice ? `خصم ${percent(1 - basePrice / baseCompare)} يظهر للزبون` : undefined}
                  >
                    <Input id="price" name="price" {...moneyInput} required value={price} onChange={(e) => setPrice(e.target.value)} />
                  </Field>
                  <Field label="السعر قبل التخفيض (اختياري)" htmlFor="comparePrice">
                    <Input
                      id="comparePrice"
                      name="comparePrice"
                      {...moneyInput}
                      value={comparePrice}
                      onChange={(e) => setComparePrice(e.target.value)}
                    />
                  </Field>
                  <Field
                    label="تكلفة القطعة عليك"
                    htmlFor="cost"
                    hint={
                      basePrice && baseCost
                        ? `ربح القطعة قبل الشحن والإعلانات: ${fmtBase(basePrice - baseCost)} (${percent((basePrice - baseCost) / basePrice)})`
                        : 'لا تظهر للزبون. تُستعمل لحساب الأرباح.'
                    }
                  >
                    <Input id="cost" name="cost" {...moneyInput} value={cost} onChange={(e) => setCost(e.target.value)} />
                  </Field>
                  <Field label="رمز المنتج SKU (اختياري)" htmlFor="sku" hint="نفس الرمز الموجود في COD Services أو شركة التوصيل. يُرسل مع كل طلب.">
                    <Input
                      id="sku"
                      name="sku"
                      dir="ltr"
                      maxLength={60}
                      autoComplete="off"
                      spellCheck={false}
                      defaultValue={initial.sku}
                      placeholder="watch-1"
                      className="font-mono"
                    />
                  </Field>
                  <Field label="الكمية المتوفرة" htmlFor="stock" hint="تُخصم تلقائياً عند تأكيد الطلب وتعود عند الإلغاء أو الإرجاع.">
                    <Input id="stock" name="stock" type="number" min={0} step={1} dir="ltr" defaultValue={initial.stock} />
                  </Field>
                  <label className="flex items-start gap-2.5 text-sm">
                    <input type="checkbox" name="trackStock" defaultChecked={initial.trackStock} className="mt-0.5 size-4 accent-brand-600" />
                    <span>
                      تتبّع المخزون
                      <span className="block text-xs text-zinc-500">يتوقف قبول الطلبات عندما تنفد الكمية.</span>
                    </span>
                  </label>
                </div>
              </Panel>

              <Panel title="الظهور والرابط">
                <div className="space-y-4">
                  <label className="flex items-start gap-2.5 text-sm">
                    <input type="checkbox" name="active" defaultChecked={initial.active} className="mt-0.5 size-4 accent-brand-600" />
                    <span>
                      ظاهر في المتجر
                      <span className="block text-xs text-zinc-500">أوقفه لإخفاء المنتج دون حذفه.</span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 text-sm">
                    <input type="checkbox" name="freeShipping" defaultChecked={initial.freeShipping} className="mt-0.5 size-4 accent-brand-600" />
                    <span>
                      توصيل مجاني
                      <span className="block text-xs text-zinc-500">لا تُضاف رسوم التوصيل على هذا المنتج.</span>
                    </span>
                  </label>
                  <Field label="رابط المنتج" htmlFor="slug" hint="حروف لاتينية وأرقام وشرطات. تغييره يوقف الروابط القديمة في الإعلانات.">
                    <div dir="ltr" className="flex items-center rounded-xl border border-zinc-300 bg-zinc-50 ps-3 focus-within:border-brand-600">
                      <span className="text-sm text-zinc-500">/p/</span>
                      <input
                        id="slug"
                        name="slug"
                        value={slug}
                        onChange={(e) => {
                          setSlug(e.target.value);
                          setSlugTouched(true);
                        }}
                        onBlur={() => setSlug(slugify(slug))}
                        placeholder="smart-watch-pro"
                        className="h-11 min-w-0 flex-1 rounded-e-xl bg-white px-2 text-[15px] focus:outline-none"
                      />
                    </div>
                  </Field>
                  <Field label="الترتيب" htmlFor="sortOrder" hint="الأصغر يظهر أولاً في المتجر.">
                    <Input id="sortOrder" name="sortOrder" type="number" step={1} dir="ltr" defaultValue={initial.sortOrder} />
                  </Field>
                </div>
              </Panel>
            </div>
          </div>

          <div className="sticky bottom-3 z-10 mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-zinc-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
            <SubmitButton pendingText="جاري الحفظ…">{initial.id ? 'حفظ التعديلات' : 'إنشاء المنتج'}</SubmitButton>
            {state?.error ? (
              <Alert className="flex-1 py-2">{state.error}</Alert>
            ) : state?.success && !pending ? (
              <Alert tone="success" className="flex-1 py-2">
                {state.success}
              </Alert>
            ) : null}
          </div>
        </TextLanguage>
      </FormPendingContext>
    </form>
  );
}
