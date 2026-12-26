'use client';

import { useT } from '@/i18n/admin/client';
import { Plus, Trash } from 'lucide-react';
import { useActionState, useState, type ReactNode } from 'react';
import { useFormSubmit } from '@/components/admin/action-form';
import { ImageUploader } from '@/components/admin/media-fields';
import { Panel } from '@/components/admin/ui';
import { FormPendingContext, SubmitButton } from '@/components/submit-button';
import { Alert, Button, Field, Input, Select, Textarea } from '@/components/ui';
import type { ContentLocale, Dialect, LocalizedText, OfferBadge, ProductOffer, ProductPage, Rounding } from '@/db/schema';
import { contentLocales, dialectNames, dialects, isDialect, localeDir, localeNames, locales, type Locale } from '@/i18n/config';
import { imageAt } from '@/lib/image-size';
import { formatMoney, fromMinor, parseMoney } from '@/lib/money';
import { costFromBase, getMarketPricing } from '@/lib/pricing';
import { cn, slugify } from '@/lib/utils';
import { saveProductAction, type ProductSaveState } from './actions';
import {PageEditor, TextLanguage, TranslatedField, type OtherProduct, type StoreDefaults } from './page-editor';
import { listOf } from '@/i18n/admin/format';
import { tabName } from '@/i18n/admin/names';

export type OfferTexts = { badge: '' | OfferBadge; title: LocalizedText; note: LocalizedText };
export type OfferRow = OfferTexts & { qty: string; price: string };
/** `values` has one value per line; `images` has the product image of each line ('' = none). */
export type OptionRow = { name: LocalizedText; values: string; images: string[] };
/**
 * What the product does in one country: its fixed price, compare-at price and your cost of one piece, in that
 * country's currency ('' = automatic), and whether it is sold there at all (`hidden`).
 */
export type MarketPriceRow = { price: string; comparePrice: string; cost: string; hidden: boolean };
export const EMPTY_MARKET_ROW: MarketPriceRow = { price: '', comparePrice: '', cost: '', hidden: false };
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
  /** When the product was last saved ('' for a new one): a tab older than that cannot save over it. */
  version: string;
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
  const t = useT();
  return (
    <div className="grid grid-cols-2 items-end gap-3 rounded-xl bg-zinc-50 p-3 sm:grid-cols-[6rem_1fr_10rem_2.5rem]">
      {children}
      <Field label={t('شارة')} htmlFor={`${id}-badge`}>
        <Select id={`${id}-badge`} value={value.badge} onChange={(e) => onChange({ badge: e.target.value as OfferTexts['badge'] })}>
          <option value="">{t('بدون')}</option>
          <option value="popular">{t('الأكثر طلباً')}</option>
          <option value="best">{t('أفضل قيمة')}</option>
        </Select>
      </Field>
      {onDelete ? (
        <Button variant="ghost" className="px-2 text-zinc-500 hover:text-rose-600" aria-label={t('حذف العرض')} onClick={onDelete}>
          <Trash className="size-4" />
        </Button>
      ) : null}
      <div className="col-span-full grid gap-3 sm:grid-cols-2">
        <TranslatedField label={t('العنوان')} value={value.title} onChange={(title) => onChange({ title })} max={60} placeholder={t('تلقائي: عدد القطع')} />
        <TranslatedField label={t('سطر صغير تحته')} value={value.note} onChange={(note) => onChange({ note })} max={100} placeholder={t('تلقائي: مبلغ التوفير')} />
      </div>
    </div>
  );
}

/** Row of the product's images under the name of an option value: one can be chosen, a second click removes it. */
function OptionImagePicker({ label, images, value, onChange }: { label: string; images: string[]; value: string; onChange: (image: string) => void }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1.5 font-medium text-zinc-700">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {images.map((image, i) => (
          <button
            key={`${image}-${i}`}
            type="button"
            aria-label={`${label}: ${i + 1}`}
            aria-pressed={image === value}
            onClick={() => onChange(image === value ? '' : image)}
            className={cn('size-12 overflow-hidden rounded-lg bg-white ring-2 transition', image === value ? 'ring-brand-600' : 'opacity-60 ring-transparent hover:opacity-100')}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageAt(image, 160)} alt="" loading="lazy" className="size-full object-cover" />
          </button>
        ))}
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
  const t = useT();
  // The version these fields came from. It only moves with a save made here, never with a refresh of the page's data,
  // because the fields below keep their first values too.
  const [openedVersion] = useState(initial.version);
  const [state, formAction, pending] = useActionState(async (prev: ProductSaveState, formData: FormData): Promise<ProductSaveState> => {
    const result = await saveProductAction(prev, formData);
    return { ...result, version: result?.version ?? prev?.version };
  }, null);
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
  const fmtBase = (minor: number) => formatMoney(minor, baseCurrency, t.locale);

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

  /** Each value keeps its image when lines are added, removed or moved. */
  function setOptionValues(index: number, values: string) {
    const after = values.split('\n');
    setOptions((rows) =>
      rows.map((row, i) => {
        if (i !== index) return row;
        const before = row.values.split('\n');
        const images = after.map((line, n) => {
          const same = line.trim() ? before.indexOf(line) : -1;
          return row.images[same >= 0 ? same : after.length === before.length ? n : -1] ?? '';
        });
        return { ...row, values, images };
      }),
    );
  }

  function setOptionImage(index: number, line: number, image: string) {
    setOptions((rows) =>
      rows.map((row, i) =>
        i === index ? { ...row, images: row.values.split('\n').map((_, n) => (n === line ? image : (row.images[n] ?? ''))) } : row,
      ),
    );
  }

  function updatePrice(marketId: number, patch: Partial<MarketPriceRow>) {
    setPrices((all) => ({ ...all, [marketId]: { ...(all[marketId] ?? EMPTY_MARKET_ROW), ...patch } }));
  }

  /** Sells the product in every country, or in none of them: a product for one country starts from none. */
  function sellEverywhere(sold: boolean) {
    setPrices((all) => {
      const next = { ...all };
      for (const market of markets) next[market.id] = { ...(next[market.id] ?? EMPTY_MARKET_ROW), hidden: !sold };
      return next;
    });
  }

  // Price and cost of the product in each country's own currency (empty = converted from the base price and cost).
  const activeMarkets = markets.filter((m) => m.active);
  const inactiveMarkets = markets.filter((m) => !m.active);
  const soldCount = markets.filter((m) => !prices[m.id]?.hidden).length;
  const inactiveFixed = inactiveMarkets.filter((m) => prices[m.id]?.price.trim()).length;
  // Four columns only when the panel is wide enough (its own width, not the screen's: the form has a side column).
  const columns = '@xl:grid-cols-[minmax(0,1fr)_8rem_8rem_8rem]';
  const marketHeader = (
    <div className={cn('hidden gap-3 pb-1 text-xs font-medium text-zinc-500 @xl:grid', columns)}>
      <span>{t('الدولة')}</span>
      <span>{t('السعر')}</span>
      <span>{t('قبل التخفيض')}</span>
      <span>{t('تكلفة القطعة عليك')}</span>
    </div>
  );
  const marketRow = (market: ProductFormMarket) => {
    const auto = basePrice
      ? getMarketPricing({ price: basePrice, comparePrice: baseCompare, offers: offerList }, market)
      : null;
    const row = prices[market.id] ?? EMPTY_MARKET_ROW;
    // Profit of one piece in this country, with its own price and cost when they are written.
    const autoCost = baseCost ? costFromBase(baseCost, market) : null;
    const ownCost = row.cost.trim() ? parseMoney(row.cost, market.currency) : null;
    const piecePrice = amount(row.price, market.currency) ?? auto?.price ?? null;
    const pieceCost = ownCost !== null && !Number.isNaN(ownCost) && ownCost >= 0 ? ownCost : autoCost;
    const label = (text: string) => <span className="block text-xs text-zinc-500 @xl:hidden">{text}</span>;
    return (
      <div key={market.id} className={cn('grid items-center gap-x-3 gap-y-2 py-3', columns)}>
        <div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="size-4 accent-brand-600"
              checked={!row.hidden}
              onChange={(e) => updatePrice(market.id, { hidden: !e.target.checked })}
              aria-label={t('يُباع في {country}', { country: market.label })}
            />
            <span className={cn('font-medium', !market.active && 'text-zinc-400')}>{market.label}</span>
          </label>
          {row.hidden ? (
            <p className="text-xs text-zinc-500">{t('لا يُباع هنا: زبائن هذه الدولة لا يرون المنتج.')}</p>
          ) : null}
          <p className={cn('text-xs text-zinc-500', row.hidden && 'hidden')}>
            {auto ? (
              <>
                {t('إذا تُرك فارغاً:')}{' '}<span className="font-medium text-zinc-700">{formatMoney(auto.price, market.currency, t.locale)}</span>
                {auto.offers.length > 1
                  ? ` · ${t('العروض: {list}', {
                      list: listOf(
                        t.locale,
                        auto.offers.filter((o) => o.qty > 1).map((o) => `${o.qty}×${formatMoney(o.price, market.currency, t.locale)}`),
                      ),
                    })}`
                  : null}
              </>
            ) : (
              t('اكتب سعر البيع أولاً')
            )}
          </p>
          {piecePrice && pieceCost && !row.hidden ? (
            <p className="text-xs text-zinc-500">
              {t('ربح القطعة قبل الشحن والإعلانات: {fmtBase} ({percent})', {
                fmtBase: formatMoney(piecePrice - pieceCost, market.currency, t.locale),
                percent: percent((piecePrice - pieceCost) / piecePrice),
              })}
            </p>
          ) : null}
        </div>
        <div className={cn('grid grid-cols-3 items-end gap-2 @xl:contents', row.hidden && 'opacity-40')}>
          <label className="block space-y-1">
            {label(t('السعر'))}
            <Input
              aria-label={t('السعر بعملة {currency}', { currency: market.currency })}
              {...moneyInput}
              placeholder={auto ? `${fromMinor(auto.price, market.currency)} ${market.currency}` : market.currency}
              value={row.price}
              disabled={row.hidden}
              onChange={(e) => updatePrice(market.id, { price: e.target.value })}
            />
          </label>
          <label className="block space-y-1">
            {label(t('قبل التخفيض'))}
            <Input
              aria-label={t('السعر قبل التخفيض ({currency})', { currency: market.currency })}
              {...moneyInput}
              placeholder={t('قبل التخفيض')}
              value={row.comparePrice}
              disabled={row.hidden || !row.price.trim()}
              onChange={(e) => updatePrice(market.id, { comparePrice: e.target.value })}
            />
          </label>
          <label className="block space-y-1">
            {label(t('تكلفة القطعة عليك'))}
            <Input
              aria-label={t('تكلفة القطعة عليك ({currency})', { currency: market.currency })}
              {...moneyInput}
              placeholder={autoCost ? `${fromMinor(autoCost, market.currency)} ${market.currency}` : market.currency}
              value={row.cost}
              disabled={row.hidden}
              onChange={(e) => updatePrice(market.id, { cost: e.target.value })}
            />
          </label>
        </div>
      </div>
    );
  };

  // Shown above every group of translated texts: all of them follow the same language.
  const languageTabs = (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <div role="tablist" aria-label={t('لغة النص')} className="flex flex-wrap gap-1 rounded-xl bg-zinc-100 p-1 text-sm">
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
            {tabName(t, locale)}
            {!isDialect(locale) && !names[locale]?.trim() ? (
              <span className="absolute -top-0.5 end-0.5 size-1.5 rounded-full bg-amber-500" title={t('غير مكتمل')} />
            ) : null}
          </button>
        ))}
      </div>
      {addable.length > 0 ? (
        <select
          aria-label={t('إضافة لغة أو لهجة')}
          value=""
          onChange={(e) => addTab(e.target.value)}
          className="h-9 rounded-xl border border-zinc-300 bg-white px-2 text-sm text-zinc-700 focus:border-brand-600 focus:outline-none"
        >
          <option value="">{t('+ لغة أو لهجة')}</option>
          {addable.some(isDialect) ? (
            <optgroup label={t('لهجات عربية')}>
              {addable.filter(isDialect).map((code) => (
                <option key={code} value={code}>
                  {tabName(t, code)}
                </option>
              ))}
            </optgroup>
          ) : null}
          <optgroup label={t('لغات')}>
            {addable
              .filter((code) => !isDialect(code))
              .map((code) => (
                <option key={code} value={code}>
                  {tabName(t, code)}
                </option>
              ))}
          </optgroup>
        </select>
      ) : null}
    </div>
  );

  // A country with nothing written and sold as usual needs no row: its absence is the default.
  const pricesPayload = Object.entries(prices)
    .filter(([, p]) => p.hidden || p.price.trim() || p.cost.trim())
    .map(([marketId, p]) => ({ marketId: Number(marketId), price: p.price, comparePrice: p.comparePrice, cost: p.cost, hidden: p.hidden }));

  return (
    <form onSubmit={onSubmit} aria-busy={pending}>
      <FormPendingContext value={pending}>
        <TextLanguage value={tab}>
          {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
          {initial.id ? <input type="hidden" name="version" value={state?.version ?? openedVersion} /> : null}
          <input type="hidden" name="images" value={JSON.stringify(images)} />
          <input type="hidden" name="offers" value={JSON.stringify(offers.length > 0 ? [{ ...single, qty: '1', price: '' }, ...offers] : [])} />
          <input type="hidden" name="options" value={JSON.stringify(options)} />
          <input type="hidden" name="prices" value={JSON.stringify(pricesPayload)} />
          <input type="hidden" name="page" value={JSON.stringify(page)} />
          <input type="hidden" name="optionLocales" value={optionLocales.join(',')} />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <Panel title={t('الاسم والوصف')}>
                {languageTabs}
                {tabs.map((locale) => (
                  <div key={locale} hidden={tab !== locale} className="space-y-4">
                    {isDialect(locale) ? (
                      <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">
                        {t('نص خاص بزوار {dialectNames}. اختياري: الحقل الفارغ يعرض النص العربي.', { dialectNames: t(dialectNames[locale]) })}
                      </p>
                    ) : null}
                    <Field label={t('اسم المنتج ({locale})', { locale: tabName(t, locale) })} htmlFor={`name_${locale}`}>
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
                      label={t('الوصف ({locale})', { locale: tabName(t, locale) })}
                      htmlFor={`description_${locale}`}
                      hint={t('كل سطر فقرة. ابدأ السطر بـ ✓ أو - ليظهر كميزة بعلامة صح.')}
                    >
                      <Textarea
                        id={`description_${locale}`}
                        name={`description_${locale}`}
                        dir={localeDir(locale)}
                        defaultValue={initial.description[locale] ?? ''}
                        placeholder={isDialect(locale) ? t('اتركه فارغاً لعرض الوصف العربي') : undefined}
                        rows={8}
                        maxLength={5000}
                      />
                    </Field>
                  </div>
                ))}
                <p className="mt-4 text-xs text-zinc-500">
                  {t('تظهر هنا لغات ولهجات الدول المفعّلة. اللغة الفارغة تظهر للزبون بالإنجليزية أو العربية، واللهجة الفارغة بالعربية.')}
                </p>
              </Panel>

              <Panel title={t('الصور')}>
                <ImageUploader value={images} onChange={setImages} />
              </Panel>

              <Panel
                title={t('عروض الكمية')}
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
                    {t('إضافة عرض')}
                  </Button>
                }
              >
                {offers.length === 0 ? (
                  <p className="text-sm text-zinc-500">
                    {t('عروض مثل «قطعتان بـ 499» ترفع قيمة الطلب. بدون عروض يختار الزبون الكمية بنفسه بالسعر العادي.')}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {languageTabs}
                    <OfferCard id="offer-single" value={single} onChange={(patch) => setSingle((prev) => ({ ...prev, ...patch }))}>
                      <p className="col-span-full self-center text-sm sm:col-span-2">
                        <span className="block font-medium text-zinc-900">{t('قطعة واحدة{value}', { value: basePrice ? ` · ${fmtBase(basePrice)}` : null })}</span>
                        <span className="text-xs text-zinc-500">{t('تُباع دائماً بسعر البيع الأساسي.')}</span>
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
                          <Field label={t('عدد القطع')} htmlFor={`offer-${i}-qty`}>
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
                          <Field label={t('السعر الإجمالي ({baseCurrency})', { baseCurrency })} htmlFor={`offer-${i}-price`}>
                            <Input
                              id={`offer-${i}-price`}
                              {...moneyInput}
                              value={offer.price}
                              onChange={(e) => updateOffer(i, { price: e.target.value })}
                            />
                          </Field>
                          {total && qty >= 2 ? (
                            <p className="order-last col-span-full text-xs text-zinc-500">
                              {t('≈ {fmtBase} للقطعة', { fmtBase: fmtBase(Math.round(total / qty)) })}
                              {saving && saving > 0 ? (
                                <span className="font-medium text-brand-700">{' '}{t('· توفير {saving}', { saving: percent(saving) })}</span>
                              ) : saving !== null && saving < 0 ? (
                                <span className="font-medium text-amber-700">{' '}{t('· أغلى من شراء القطع منفردة!')}</span>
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
                title={t('الخيارات (اللون، المقاس…)')}
                actions={
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={options.length >= 5}
                    onClick={() => setOptions((rows) => [...rows, { name: {}, values: '', images: [] }])}
                  >
                    <Plus className="size-4" />
                    {t('إضافة خيار')}
                  </Button>
                }
              >
                {options.length === 0 ? (
                  <p className="text-sm text-zinc-500">{t('أضف خياراً إذا كان الزبون يجب أن يختار لوناً أو مقاساً قبل الطلب.')}</p>
                ) : (
                  <div className="space-y-4">
                    {options.map((option, i) => (
                      <div key={i} className="space-y-3 rounded-xl bg-zinc-50 p-3">
                        <div className="flex items-end gap-2">
                          <div className="grid flex-1 gap-2 sm:grid-cols-3">
                            {optionLocales.map((locale) => (
                              <Input
                                key={locale}
                                aria-label={t('اسم الخيار ({localeNames})', { localeNames: localeNames[locale] })}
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
                            aria-label={t('حذف الخيار')}
                            onClick={() => setOptions((rows) => rows.filter((_, j) => j !== i))}
                          >
                            <Trash className="size-4" />
                          </Button>
                        </div>
                        <Field hint={t('قيمة في كل سطر، بالترتيب: {columns}. الترجمة اختيارية.', { columns: optionLocales.map((l) => localeNames[l]).join(' | ') })}>
                          <Textarea
                            aria-label={t('قيم الخيار')}
                            rows={4}
                            value={option.values}
                            onChange={(e) => setOptionValues(i, e.target.value)}
                            placeholder={[1, 2].map((n) => optionLocales.map((l) => OPTION_WORDS[l][n]).join(' | ')).join('\n')}
                            className="text-sm leading-7"
                          />
                        </Field>
                        {images.length > 0 && option.values.trim() ? (
                          <details open={option.images.some((image) => images.includes(image))} className="text-sm">
                            <summary className="cursor-pointer font-semibold text-zinc-700">{t('صورة لكل قيمة (اختياري)')}</summary>
                            <p className="mt-1 text-xs text-zinc-500">{t('حين يختار الزبون هذه القيمة، تظهر صورتها في مكان صور المنتج.')}</p>
                            <ul className="mt-3 space-y-3">
                              {option.values.split('\n').map((line, n) => {
                                const label = line.split('|').find((part) => part.trim())?.trim();
                                return label ? (
                                  <li key={n}>
                                    <OptionImagePicker label={label} images={images} value={option.images[n] ?? ''} onChange={(image) => setOptionImage(i, n, image)} />
                                  </li>
                                ) : null;
                              })}
                            </ul>
                          </details>
                        ) : null}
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
                <Panel title={t('الدول: البيع والسعر والتكلفة')}>
                  <div className="mb-4 space-y-2 text-sm text-zinc-500">
                    <p>{t('أزل علامة أي دولة لا تبيع فيها هذا المنتج: زبائنها لا يرونه في الصفحة الرئيسية ولا في صفحته، ولا يمكنهم طلبه.')}</p>
                    <p>{t('اكتب سعر المنتج بعملة كل دولة تبيع فيها. إذا تركت الخانة فارغة، يُحوَّل السعر من {baseCurrency} بسعر الصرف في إعدادات الدولة.', { baseCurrency })}</p>
                    <p>{t('اكتب «تكلفة القطعة عليك» في الدولة التي تختلف فيها، مثلاً إذا كنت تستورد إليها بسعر أعلى. إذا تركتها فارغة، تُستعمل تكلفة المنتج. كل طلب يحفظ تكلفة دولته، فيكون ربح كل دولة صحيحاً.')}</p>
                  </div>
                  <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-zinc-500">
                      {t('يُباع في {soldCount} من {length} دولة', { soldCount, length: markets.length })}
                    </span>
                    <Button type="button" variant="outline" size="sm" onClick={() => sellEverywhere(true)}>
                      {t('كل الدول')}
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => sellEverywhere(false)}>
                      {t('لا شيء')}
                    </Button>
                  </div>
                  <div className="@container">
                    {marketHeader}
                    <div className="divide-y divide-zinc-100">{activeMarkets.map(marketRow)}</div>
                    {inactiveMarkets.length > 0 ? (
                      <details className="mt-3 rounded-xl border border-zinc-200">
                        <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-zinc-600">
                          {t('الدول الموقوفة ({length})', { length: inactiveMarkets.length })}
                          {inactiveFixed > 0 ? <span className="ms-1 font-normal text-zinc-500">{t('· {inactiveFixed} بسعر مكتوب', { inactiveFixed })}</span> : null}
                        </summary>
                        <div className="px-3 pt-2">
                          {marketHeader}
                          <div className="divide-y divide-zinc-100">{inactiveMarkets.map(marketRow)}</div>
                        </div>
                      </details>
                    ) : null}
                  </div>
                </Panel>
              ) : null}
            </div>

            <div className="space-y-6">
              <Panel title={t('السعر والمخزون')}>
                <div className="space-y-4">
                  <Field
                    label={t('سعر البيع ({baseCurrency})', { baseCurrency })}
                    htmlFor="price"
                    hint={baseCompare && basePrice && baseCompare > basePrice ? t('خصم {percent} يظهر للزبون', { percent: percent(1 - basePrice / baseCompare) }) : undefined}
                  >
                    <Input id="price" name="price" {...moneyInput} required value={price} onChange={(e) => setPrice(e.target.value)} />
                  </Field>
                  <Field label={t('السعر قبل التخفيض (اختياري)')} htmlFor="comparePrice">
                    <Input
                      id="comparePrice"
                      name="comparePrice"
                      {...moneyInput}
                      value={comparePrice}
                      onChange={(e) => setComparePrice(e.target.value)}
                    />
                  </Field>
                  <Field
                    label={t('تكلفة القطعة عليك')}
                    htmlFor="cost"
                    hint={
                      basePrice && baseCost
                        ? t('ربح القطعة قبل الشحن والإعلانات: {fmtBase} ({percent})', { fmtBase: fmtBase(basePrice - baseCost), percent: percent((basePrice - baseCost) / basePrice) })
                        : t('لا تظهر للزبون. تُستعمل لحساب الأرباح.')
                    }
                  >
                    <Input id="cost" name="cost" {...moneyInput} value={cost} onChange={(e) => setCost(e.target.value)} />
                  </Field>
                  <Field label={t('رمز المنتج SKU (اختياري)')} htmlFor="sku" hint={t('نفس الرمز الموجود في COD Services أو شركة التوصيل. يُرسل مع كل طلب.')}>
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
                  <Field label={t('الكمية المتوفرة')} htmlFor="stock" hint={t('تُخصم تلقائياً عند تأكيد الطلب وتعود عند الإلغاء أو الإرجاع.')}>
                    <Input id="stock" name="stock" type="number" min={0} step={1} dir="ltr" defaultValue={initial.stock} />
                  </Field>
                  <label className="flex items-start gap-2.5 text-sm">
                    <input type="checkbox" name="trackStock" defaultChecked={initial.trackStock} className="mt-0.5 size-4 accent-brand-600" />
                    <span>
                      {t('تتبّع المخزون')}
                      <span className="block text-xs text-zinc-500">{t('يتوقف قبول الطلبات عندما تنفد الكمية.')}</span>
                    </span>
                  </label>
                </div>
              </Panel>

              <Panel title={t('الظهور والرابط')}>
                <div className="space-y-4">
                  <label className="flex items-start gap-2.5 text-sm">
                    <input type="checkbox" name="active" defaultChecked={initial.active} className="mt-0.5 size-4 accent-brand-600" />
                    <span>
                      {t('ظاهر في المتجر')}
                      <span className="block text-xs text-zinc-500">{t('أوقفه لإخفاء المنتج دون حذفه.')}</span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 text-sm">
                    <input type="checkbox" name="freeShipping" defaultChecked={initial.freeShipping} className="mt-0.5 size-4 accent-brand-600" />
                    <span>
                      {t('توصيل مجاني')}
                      <span className="block text-xs text-zinc-500">{t('لا تُضاف رسوم التوصيل على هذا المنتج.')}</span>
                    </span>
                  </label>
                  <Field label={t('رابط المنتج')} htmlFor="slug" hint={t('حروف لاتينية وأرقام وشرطات. تغييره يوقف الروابط القديمة في الإعلانات.')}>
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
                  <Field label={t('الترتيب')} htmlFor="sortOrder" hint={t('الأصغر يظهر أولاً في المتجر.')}>
                    <Input id="sortOrder" name="sortOrder" type="number" step={1} dir="ltr" defaultValue={initial.sortOrder} />
                  </Field>
                </div>
              </Panel>
            </div>
          </div>

          <div className="sticky bottom-3 z-10 mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-zinc-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
            <SubmitButton pendingText={t('جاري الحفظ…')}>{initial.id ? t('حفظ التعديلات') : t('إنشاء المنتج')}</SubmitButton>
            {state?.error ? (
              <>
                <Alert className="flex-1 py-2">{state.error}</Alert>
                {state.stale ? (
                  <Button variant="outline" onClick={() => window.location.reload()}>
                    {t('تحديث الصفحة')}
                  </Button>
                ) : null}
              </>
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
