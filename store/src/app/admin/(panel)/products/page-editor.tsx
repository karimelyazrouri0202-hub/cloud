'use client';

import { useT } from '@/i18n/admin/client';
import { ArrowDown, ArrowUp, ChevronDown, Eye, EyeOff, GripVertical, Lock, Plus, Trash } from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { ImageField, VideoUploader } from '@/components/admin/media-fields';
import { Panel } from '@/components/admin/ui';
import { Badge, Button, Field, Input, Select, Textarea } from '@/components/ui';
import type { ContentLocale, LocalizedText, Market, ProductPage } from '@/db/schema';
import { localeDir } from '@/i18n/config';
import { formatMoney } from '@/lib/money';
import { bumpPriceFor, getMarketPricing } from '@/lib/pricing';
import { brandShades, PAGE_LIMITS, UPSELL_MINUTES, type PageSection } from '@/lib/product-page';
import { cn } from '@/lib/utils';
import type { T } from '@/i18n/admin/translate';
import { msg } from '@/i18n/admin/msg';
import { tabName } from '@/i18n/admin/names';

/** Static names (no Intl), so the server and the browser render the same labels. */

export const hasText = (...texts: (LocalizedText | undefined)[]) => texts.some((text) => Object.values(text ?? {}).some((value) => value?.trim()));

const noSubscribe = () => () => {};
/** False on the server and while the page hydrates, true afterwards: for what depends on the browser (time zone, clock). */
export const useMounted = () => useSyncExternalStore(noSubscribe, () => true, () => false);

/** Small square button with an icon. */
export const ICON_BUTTON =
  'grid size-8 shrink-0 place-items-center rounded-lg text-zinc-500 transition hover:bg-zinc-200/70 hover:text-zinc-900 disabled:pointer-events-none disabled:opacity-30';

/** The list with its item at `from` moved to `to`. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/* ───────────────────────── Fields ───────────────────────── */

/** Language tab the form is on: every translated field edits its text in this language. */
export const TextLanguage = createContext<ContentLocale>('ar');

/**
 * Field of a text that exists in several languages. In the other languages, the Arabic text
 * is shown in grey as a reminder of what to translate.
 */
export function TranslatedField({
  label,
  value,
  onChange,
  rows,
  placeholder,
  hint,
  max = 150,
}: {
  label: string;
  value: LocalizedText | undefined;
  onChange: (value: LocalizedText) => void;
  /** Height of a text of several lines. Without it: a single line. */
  rows?: number;
  placeholder?: string;
  hint?: ReactNode;
  max?: number;
}) {
  const t = useT();
  const id = useId();
  const language = useContext(TextLanguage);
  const props = {
    id,
    dir: localeDir(language),
    value: value?.[language] ?? '',
    maxLength: max,
    placeholder: (language !== 'ar' && value?.ar) || (localeDir(language) === 'rtl' ? placeholder : undefined),
  };
  const set = (text: string) => onChange({ ...value, [language]: text });
  return (
    <Field label={`${label} (${tabName(t, language)})`} htmlFor={id} hint={hint}>
      {rows ? (
        <Textarea {...props} rows={rows} onChange={(e) => set(e.target.value)} className="leading-7" />
      ) : (
        <Input {...props} onChange={(e) => set(e.target.value)} />
      )}
    </Field>
  );
}

/** What the customer sees of a part now: what was added here, a ready-made text, or nothing until it is filled in. */
type Status = 'own' | 'ready' | 'empty';

/** Part of the page that opens on click, with what the customer sees now. */
function Section({
  id,
  title,
  about,
  status,
  readyLabel,
  hidden,
  children,
}: {
  id: string;
  title: string;
  about: string;
  status: Status;
  readyLabel?: string;
  hidden: boolean;
  children: ReactNode;
}) {
  const t = useT();
  readyLabel ??= t('نص جاهز');
  return (
    <details id={id} className="group scroll-mt-20 rounded-xl border border-zinc-200">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3">
        <span className="min-w-0 flex-1">
          <span className={cn('block font-medium', hidden ? 'text-zinc-500' : 'text-zinc-900')}>{title}</span>
          <span className="block text-xs text-zinc-500">{about}</span>
        </span>
        {hidden ? (
          <Badge className="bg-zinc-100 text-zinc-600 ring-zinc-200">
            <EyeOff className="size-3.5" />
            {t('مخفي')}
          </Badge>
        ) : status === 'own' ? (
          <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">{t('مضاف')}</Badge>
        ) : status === 'ready' ? (
          <Badge className="bg-sky-50 text-sky-700 ring-sky-200">{readyLabel}</Badge>
        ) : (
          <Badge className="bg-zinc-50 text-zinc-500 ring-zinc-200">{t('فارغ')}</Badge>
        )}
        <ChevronDown className="size-4 shrink-0 text-zinc-400 transition group-open:rotate-180" />
      </summary>
      <div className="space-y-4 border-t border-zinc-100 p-4">
        {hidden ? (
          <p className="rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-600">{t('هذا القسم مخفي عن الزبائن. أظهره بزر العين في «ترتيب الأقسام».')}</p>
        ) : null}
        {children}
      </div>
    </details>
  );
}

/**
 * List of items with buttons to move and delete each one, and a button to add one. Changes are applied to the latest
 * list, because an image upload can end after the next texts were typed.
 */
export function Items<T>({
  items,
  onChange,
  empty,
  max,
  add,
  children,
}: {
  items: T[];
  onChange: (update: (items: T[]) => T[]) => void;
  /** A new, empty item. */
  empty: T;
  max: number;
  add: string;
  children: (item: T, update: (patch: Partial<T>) => void) => ReactNode;
}) {
  const t = useT();
  return (
    <div className="space-y-3">
      {items.map((item, i) => (
        <div key={i} className="relative rounded-xl bg-zinc-50 p-3">
          <div className="space-y-3">
            {children(item, (patch) => onChange((list) => list.map((other, j) => (j === i ? { ...other, ...patch } : other))))}
          </div>
          {/* Beside the first label, so that the fields keep the whole width on phones. */}
          <div className="absolute end-1 top-1 flex">
            {items.length > 1 ? (
              <>
                <button type="button" className={ICON_BUTTON} aria-label={t('نقل إلى الأعلى')} disabled={i === 0} onClick={() => onChange((list) => moveItem(list, i, i - 1))}>
                  <ArrowUp className="size-4" />
                </button>
                <button
                  type="button"
                  className={ICON_BUTTON}
                  aria-label={t('نقل إلى الأسفل')}
                  disabled={i === items.length - 1}
                  onClick={() => onChange((list) => moveItem(list, i, i + 1))}
                >
                  <ArrowDown className="size-4" />
                </button>
              </>
            ) : null}
            <button
              type="button"
              className={cn(ICON_BUTTON, 'hover:text-rose-600')}
              aria-label={t('حذف')}
              onClick={() => onChange((list) => list.filter((_, j) => j !== i))}
            >
              <Trash className="size-4" />
            </button>
          </div>
        </div>
      ))}
      {items.length < max ? (
        <Button variant="outline" size="sm" onClick={() => onChange((list) => [...list, empty])}>
          <Plus className="size-4" />
          {add}
        </Button>
      ) : null}
    </div>
  );
}

/* ───────────────────────── Order of the sections ───────────────────────── */

/** Name and short description of each part of the product page in the panel. `ready`: label of its ready-made content. */
const SECTIONS: Record<PageSection, { title: string; about: string; ready?: string }> = {
  benefits: { title: msg('مميزات تحت العنوان'), about: msg('أسطر قصيرة، لكل ميزة رمز') },
  countdown: { title: msg('عدّاد نهاية العرض'), about: msg('الأيام والساعات والدقائق الباقية على نهاية عرضك') },
  form: { title: msg('استمارة الطلب'), about: msg('عنوان العروض، وما يحصل عليه الزبون مجاناً، و«أضف إلى طلبك»، وعرض صفحة الشكر') },
  details: { title: msg('معلومات تُفتح بالضغط'), about: msg('دليل المقاسات، طريقة الاستعمال… التوصيل والاستبدال موجودان تلقائياً') },
  videos: { title: msg('فيديوهات'), about: msg('فيديوهات عمودية تعمل وحدها بدون صوت') },
  reviews: { title: msg('آراء الزبائن'), about: msg('صورة دائرية ونجوم ونص لكل زبون، ومتوسط التقييم تحت اسم المنتج') },
  faq: { title: msg('أسئلة شائعة'), about: msg('أسئلتك عن المنتج تظهر قبل أسئلة الدفع والتوصيل الجاهزة') },
  beforeAfter: { title: msg('قبل وبعد'), about: msg('صورتان فوق بعضهما يسحب الزبون الخط بينهما') },
  blocks: { title: msg('صور مع نص'), about: msg('صور كبيرة تشرح المنتج، مع عنوان ونص لكل صورة') },
  features: { title: msg('مميزات بالأيقونات'), about: msg('بطاقات برمز وعنوان ونص قصير لكل ميزة') },
  steps: { title: msg('كيف تطلب؟'), about: msg('4 خطوات، من الاستمارة إلى الدفع عند الاستلام') },
  guarantee: { title: msg('الضمان'), about: msg('ختم ذهبي بعدد أيام الضمان وزر طلب') },
  compare: { title: msg('جدول المقارنة'), about: msg('منتجك ✓ مقابل المنتجات الأخرى ✗') },
  cta: { title: msg('شريط «اطلب الآن»'), about: msg('شريط بلون الصفحة مع زر يعيد الزبون إلى الاستمارة') },
  related: { title: msg('منتجات أخرى'), about: msg('بطاقات منتجاتك الأخرى، ليشتري الزبون أكثر من منتج'), ready: msg('تلقائي') },
  marquee: { title: msg('الشريط المتحرك'), about: msg('جمل قصيرة تتحرك في آخر الصفحة') },
};

/** `list` with `key` at position `index`; the same list when nothing moves. */
export function moveTo<K>(list: K[], key: K, index: number): K[] {
  const rest = list.filter((item) => item !== key);
  const at = Math.max(0, Math.min(rest.length, index));
  return list.indexOf(key) === at ? list : [...rest.slice(0, at), key, ...rest.slice(at)];
}

/**
 * The parts of one area of the page, in their order. A part moves by dragging its handle (with the mouse or a
 * finger) or with its arrows; the eye shows or hides it, and its name opens it below.
 */
function OrderList({
  title,
  hint,
  keys,
  hidden,
  status,
  onMove,
  onToggle,
  onOpen,
}: {
  title: string;
  hint: string;
  keys: PageSection[];
  hidden: PageSection[];
  status: Record<PageSection, Status>;
  onMove: (key: PageSection, index: number) => void;
  onToggle: (key: PageSection) => void;
  onOpen: (key: PageSection) => void;
}) {
  const t = useT();
  const list = useRef<HTMLOListElement>(null);
  const [dragging, setDragging] = useState<PageSection | null>(null);
  const stopDragging = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDragging.current?.(), []);

  // The window follows the pointer, so the drag goes on over whatever is under it.
  const startDragging = (key: PageSection) => (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setDragging(key);
    const follow = (event: PointerEvent) => {
      const others = [...(list.current?.querySelectorAll<HTMLElement>('[data-key]') ?? [])].filter((row) => row.dataset.key !== key);
      const above = others.filter((row) => {
        const box = row.getBoundingClientRect();
        return box.top + box.height / 2 < event.clientY;
      });
      onMove(key, above.length);
    };
    const stop = () => {
      setDragging(null);
      window.removeEventListener('pointermove', follow);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      stopDragging.current = null;
    };
    window.addEventListener('pointermove', follow);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    stopDragging.current = stop;
  };

  return (
    <div>
      <p className="font-medium text-zinc-900">{title}</p>
      <p className="mb-2 text-xs text-zinc-500">{hint}</p>
      <ol ref={list} className={cn('space-y-1.5', dragging && 'select-none')}>
        {keys.map((key, i) => {
          const off = hidden.includes(key);
          const name = t(SECTIONS[key].title);
          return (
            <li
              key={key}
              data-key={key}
              className={cn(
                'flex items-center gap-1 rounded-lg border p-1',
                dragging === key ? 'relative z-10 border-brand-400 bg-white shadow-lg ring-2 ring-brand-100' : 'border-zinc-200',
                dragging !== key && (off ? 'bg-zinc-50' : 'bg-white'),
              )}
            >
              <span
                aria-hidden
                title={t('اسحب لتغيير المكان')}
                onPointerDown={startDragging(key)}
                className="grid size-8 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 active:cursor-grabbing"
              >
                <GripVertical className="size-4" />
              </span>
              <button
                type="button"
                onClick={() => onOpen(key)}
                className={cn('min-w-0 flex-1 truncate py-1 text-start text-sm', off ? 'text-zinc-400' : 'font-medium text-zinc-800 hover:text-brand-700')}
              >
                {name}
              </button>
              {off ? (
                <span className="shrink-0 text-xs text-zinc-400">{t('مخفي')}</span>
              ) : status[key] === 'empty' ? (
                <span className="shrink-0 text-xs text-zinc-400">{t('فارغ')}</span>
              ) : null}
              <button type="button" className={ICON_BUTTON} aria-label={t('{name}: إلى الأعلى', { name })} disabled={i === 0} onClick={() => onMove(key, i - 1)}>
                <ArrowUp className="size-4" />
              </button>
              <button
                type="button"
                className={ICON_BUTTON}
                aria-label={t('{name}: إلى الأسفل', { name })}
                disabled={i === keys.length - 1}
                onClick={() => onMove(key, i + 1)}
              >
                <ArrowDown className="size-4" />
              </button>
              {key === 'form' ? (
                <span title={t('الاستمارة تظهر دائماً')} className="grid size-8 shrink-0 place-items-center text-zinc-300">
                  <Lock className="size-4" />
                </span>
              ) : (
                <button
                  type="button"
                  className={cn(ICON_BUTTON, !off && 'text-zinc-800')}
                  aria-label={off ? t('إظهار {name}', { name }) : t('إخفاء {name}', { name })}
                  title={off ? t('إظهار') : t('إخفاء')}
                  onClick={() => onToggle(key)}
                >
                  {off ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ───────────────────────── Sections of the product page ───────────────────────── */

const COLORS = ['#a37951', '#111827', '#b91c1c', '#c2410c', '#be185d', '#7e22ce', '#1d4ed8', '#0f766e'];
const MAX_DAYS = 3650;
const ICONS = [...'🎁🚚📦💵🔄⭐✅💝🎒👜🔋🔌🧴🧼🧽🧦🎧⌚🍼🐾✨🔥📖🧰🪛💊🍯☕'];
export const FEATURE_ICONS = [...'✅💪🌿⚡💧🧵📏🎯👍💯🏆🔒😊💡🧸🌱💎🔧🌍🤝👌🪶🧲⌛', ...ICONS];
export const HOUR = 3_600_000;

/** ISO time → value of a datetime-local field, in the time zone of the admin's computer. */
export function localTime(iso: string) {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return '';
  return new Date(time - new Date(time).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** Another product of the store, for "other products" and "add to your order". `price`: in the base currency. */
/** The store's name (in Arabic) and guarantee, shown in the parts of a product page left empty. */
export type StoreDefaults = { name: string; guaranteeDays: number };

export type OtherProduct = { id: number; name: string; image: string; active: boolean; price: number; hasSku: boolean; soldOut: boolean };
/** Country whose currency is the store's base one, to show the price of "add to your order" in it. */
export type PreviewMarket = Pick<Market, 'currency' | 'rate' | 'rounding'> & { label: string };
/** Discounts offered for "add to your order" and the thank-you page offer, in percent. */
const BUMP_DISCOUNTS = [0, 10, 15, 20, 25, 30, 40, 50];

/** Options of a discount list, with the current value even if it is not one of the usual ones. */
const discountOptions = (t: T, current: number) =>
  [...new Set([...BUMP_DISCOUNTS, current])]
    .sort((a, b) => a - b)
    .map((n) => (
      <option key={n} value={n}>
        {n === 0 ? t('بدون خصم') : `${n}%`}
      </option>
    ));

/** A few of the store's other products, chosen in the order they are tapped: the number shows the place. */
export function ProductPicker({
  products,
  chosen,
  max,
  markSoldOut = false,
  onChange,
}: {
  products: OtherProduct[];
  chosen: number[];
  max: number;
  markSoldOut?: boolean;
  onChange: (ids: number[]) => void;
}) {
  const t = useT();
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {products.map((product) => {
        const n = chosen.indexOf(product.id) + 1;
        return (
          <button
            key={product.id}
            type="button"
            aria-pressed={n > 0}
            disabled={n === 0 && chosen.length >= max}
            onClick={() => onChange(n > 0 ? chosen.filter((id) => id !== product.id) : [...chosen, product.id])}
            className={cn(
              'flex items-center gap-3 rounded-xl border p-2 text-start text-sm transition disabled:opacity-50',
              n > 0 ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500' : 'border-zinc-200 bg-white hover:bg-zinc-50',
            )}
          >
            {product.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={product.image} alt="" className="size-12 shrink-0 rounded-lg object-cover" />
            ) : (
              <span className="size-12 shrink-0 rounded-lg bg-zinc-100" />
            )}
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 font-medium text-zinc-800">{product.name}</span>
              {!product.active ? (
                <span className="block text-xs text-amber-700">{t('مخفي من المتجر')}</span>
              ) : markSoldOut && product.soldOut ? (
                <span className="block text-xs text-amber-700">{t('نفد من المخزون')}</span>
              ) : null}
            </span>
            <span
              className={cn(
                'grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold',
                n > 0 ? 'bg-brand-600 text-white' : 'border border-zinc-300',
              )}
            >
              {n > 0 ? n : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Everything below the name, photos, offers and options that makes the product's landing page. */
export function PageEditor({
  page,
  onChange,
  languageTabs,
  otherProducts,
  previewMarket,
  storeDefaults,
}: {
  page: ProductPage;
  onChange: (update: (page: ProductPage) => ProductPage) => void;
  languageTabs: ReactNode;
  otherProducts: OtherProduct[];
  previewMarket: PreviewMarket | null;
  /** What a part left empty shows: the store's name and guarantee («الإعدادات»). */
  storeDefaults: StoreDefaults;
}) {
  const t = useT();
  const mounted = useMounted();
  const set = (patch: Partial<ProductPage>) => onChange((prev) => ({ ...prev, ...patch }));
  /** Edits one part of the page from its latest value. */
  const edit =
    <K extends keyof ProductPage>(key: K) =>
    (update: (part: ProductPage[K]) => ProductPage[K]) =>
      onChange((prev) => ({ ...prev, [key]: update(prev[key]) }));
  /** Changes some fields of one part of the page. */
  const patch =
    <K extends 'beforeAfter' | 'compare' | 'countdown' | 'features' | 'guarantee' | 'related' | 'cta' | 'bump' | 'upsell'>(key: K) =>
    (fields: Partial<ProductPage[K]>) =>
      edit(key)((prev) => ({ ...prev, ...fields }));
  const { beforeAfter, compare, countdown, features, guarantee, related, cta, bump, upsell, layout } = page;
  /** An icon the owner uploaded is an address, not one of the ready emojis. */
  const isUploaded = (icon: string) => icon.startsWith('/') || icon.startsWith('http');
  const setGuarantee = patch('guarantee');
  const setBeforeAfter = patch('beforeAfter');
  const setCompare = patch('compare');
  const setCountdown = patch('countdown');
  const setFeatures = patch('features');
  const setRelated = patch('related');
  const setCta = patch('cta');
  const setBump = patch('bump');
  const setUpsell = patch('upsell');
  const customColor = page.color !== '' && !COLORS.includes(page.color);
  // Products that were deleted since they were chosen are left out.
  const chosen = related.products.filter((id) => otherProducts.some((product) => product.id === id));
  const upsellProducts = upsell.products.flatMap((id) => otherProducts.filter((product) => product.id === id));
  const upsellChosen = upsellProducts.map((product) => product.id);
  const ended = mounted && countdown.ends !== '' && Date.parse(countdown.ends) <= Date.now();
  const bumpProduct = otherProducts.find((product) => product.id === bump.product) ?? null;
  const bumpPricing = bumpProduct && previewMarket ? getMarketPricing({ ...bumpProduct, comparePrice: null, offers: [] }, previewMarket) : null;
  const bumpPrice = bumpPricing && previewMarket ? bumpPriceFor(bumpPricing, bump.discount, previewMarket) : 0;

  const status: Record<PageSection, Status> = {
    benefits: hasText(page.benefits) ? 'own' : 'ready',
    countdown: countdown.ends ? 'own' : 'empty',
    form:
      hasText(page.offerLabel) || page.included.some((item) => hasText(item.text)) || bumpProduct || upsellChosen.length > 0 ? 'own' : 'ready',
    details: page.details.some((item) => hasText(item.title)) ? 'own' : 'ready',
    videos: page.videos.length > 0 ? 'own' : 'empty',
    reviews: page.reviews.some((review) => review.name && hasText(review.text)) ? 'own' : 'empty',
    faq: page.faq.some((item) => hasText(item.q)) ? 'own' : 'ready',
    beforeAfter: beforeAfter.before && beforeAfter.after ? 'own' : 'empty',
    blocks: page.blocks.some((block) => block.image) ? 'own' : 'empty',
    features: features.items.some((item) => hasText(item.title)) ? 'own' : 'empty',
    steps: 'ready',
    guarantee:
      page.guaranteeDays === 0
        ? 'empty'
        : guarantee.image || hasText(guarantee.title, guarantee.text) || page.guaranteeDays !== null
          ? 'own'
          : 'ready',
    compare: hasText(compare.rows) ? 'own' : 'empty',
    cta: hasText(cta.title, cta.text) ? 'own' : 'ready',
    related: chosen.length > 0 ? 'own' : otherProducts.length > 0 ? 'ready' : 'empty',
    marquee: hasText(page.marquee) ? 'own' : 'ready',
  };

  const reorder = (area: 'top' | 'body') => (key: PageSection, index: number) =>
    onChange((prev) => {
      const list = moveTo<PageSection>(prev.layout[area], key, index);
      return list === prev.layout[area] ? prev : { ...prev, layout: { ...prev.layout, [area]: list } };
    });
  const toggle = (key: PageSection) =>
    edit('layout')((prev) => ({
      ...prev,
      hidden: prev.hidden.includes(key) ? prev.hidden.filter((other) => other !== key) : [...prev.hidden, key],
    }));
  const open = (key: PageSection) => {
    const card = document.getElementById(`section-${key}`);
    if (!(card instanceof HTMLDetailsElement)) return;
    card.open = true;
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const cards: Record<PageSection, ReactNode> = {
    benefits: (
      <TranslatedField
        label={t('المميزات')}
        value={page.benefits}
        onChange={(benefits) => set({ benefits })}
        rows={4}
        max={600}
        placeholder={t('🐾 راحة أكثر أثناء الخروج\n📏 ثلاثة مقاسات، من 2 إلى 9 كغ\n🛡️ حزام مدمج وثابت')}
        hint={t('ميزة في كل سطر، ويفضَّل 4 أسطر. ابدأ السطر برمز (اضغط زر ويندوز مع النقطة لفتح الرموز). إذا تركته فارغاً تظهر أول 4 أسطر ✓ من الوصف.')}
      />
    ),

    countdown: (
      <>
        <Field
          label={t('ينتهي العرض في')}
          htmlFor="countdownEnds"
          hint={t('اختر وقتاً حقيقياً لنهاية عرضك، وغيّر السعر عند انتهائه. بعد هذا الوقت يختفي العدّاد وحده، ولا يظهر إذا نفد المنتج.')}
        >
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-56">
              <Input
                id="countdownEnds"
                type="datetime-local"
                dir="ltr"
                value={mounted ? localTime(countdown.ends) : ''}
                onChange={(e) => setCountdown({ ends: e.target.value ? new Date(e.target.value).toISOString() : '' })}
              />
            </div>
            {[24, 72, 168].map((hours) => (
              <Button key={hours} variant="outline" size="sm" onClick={() => setCountdown({ ends: new Date(Date.now() + hours * HOUR).toISOString() })}>
                {hours === 24 ? t('بعد 24 ساعة') : t('بعد {value} أيام', { value: hours / 24 })}
              </Button>
            ))}
            {countdown.ends ? (
              <Button variant="ghost" size="sm" className="text-rose-700" onClick={() => setCountdown({ ends: '' })}>
                {t('إزالة')}
              </Button>
            ) : null}
          </div>
        </Field>
        {ended ? <p className="text-sm text-amber-700">{t('هذا الوقت مضى، فالعدّاد لا يظهر الآن. اختر وقتاً جديداً أو أزله.')}</p> : null}
        <TranslatedField
          label={t('النص بجانب العدّاد، اختياري')}
          value={countdown.title}
          onChange={(title) => setCountdown({ title })}
          max={60}
          placeholder={t('ينتهي العرض خلال')}
        />
      </>
    ),

    form: (
      <>
        <TranslatedField
          label={t('عنوان العروض')}
          value={page.offerLabel}
          onChange={(offerLabel) => set({ offerLabel })}
          max={60}
          placeholder={t('عرض الخريف')}
          hint={t('الكلمات التي فوق عروض الكمية. عنوان كل عرض والسطر الصغير تحته تكتبهما في «عروض الكمية».')}
        />
        <div className="space-y-2">
          <p className="text-sm font-medium text-zinc-800">{t('مشمول مع الطلب')}</p>
          <p className="text-xs text-zinc-500">
            {t('ما يحصل عليه الزبون مجاناً، وهدية عند شراء أكثر من قطعة. تظهر كلمة «مجاني» تحت كل خانة. الخانة التي تحتاج قطعتين أو أكثر تظهر رمادية حتى يختار الزبون العدد.')}
          </p>
          <Items
            items={page.included}
            onChange={edit('included')}
            empty={{ icon: '🎁', text: {}, minQty: 1 }}
            max={PAGE_LIMITS.included}
            add={t('إضافة خانة')}
          >
            {(item, update) => (
              <>
                <TranslatedField label={t('النص')} value={item.text} onChange={(text) => update({ text })} max={60} placeholder={t('هدية مفاجأة عند شراء قطعتين')} />
                <div className="grid grid-cols-[2fr_3fr] gap-3 sm:grid-cols-2">
                  <Field label={t('الرمز')}>
                    <Select aria-label={t('الرمز')} value={item.icon} onChange={(e) => update({ icon: e.target.value })}>
                      {[...new Set([item.icon, ...ICONS])].map((icon) => (
                        <option key={icon}>{icon}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={t('تُعطى ابتداءً من')}>
                    <Select aria-label={t('تُعطى ابتداءً من')} value={item.minQty} onChange={(e) => update({ minQty: Number(e.target.value) })}>
                      {[...new Set([1, 2, 3, 4, 5, 6, item.minQty])].map((n) => (
                        <option key={n} value={n}>
                          {n === 1 ? t('قطعة واحدة') : n === 2 ? t('قطعتين') : n <= 10 ? t('{n} قطع', { n }) : t('{n} قطعة', { n })}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
              </>
            )}
          </Items>
        </div>
        <div className="space-y-3 border-t border-zinc-100 pt-4">
          <div className="space-y-1">
            <p className="text-sm font-medium text-zinc-800">{t('أضف إلى طلبك')}</p>
            <p className="text-xs leading-relaxed text-zinc-500">
              {t('منتج آخر يضيفه الزبون بعلامة ✓ فوق مبلغ الطلب، بسعر أقل من سعره العادي. يصل في نفس الطرد، فيرتفع مبلغ الطلب بدون إعلان ولا توصيل إضافي. إذا كان للمنتج خيارات (لون، مقاس…) يختارها الزبون داخل الخانة.')}
            </p>
          </div>
          {otherProducts.length === 0 ? (
            <p className="text-sm text-zinc-500">{t('لا توجد منتجات أخرى في متجرك بعد. أضف منتجاً آخر لتعرضه هنا.')}</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-[3fr_2fr]">
                <Field label={t('المنتج')} htmlFor="bumpProduct">
                  <Select id="bumpProduct" value={bumpProduct?.id ?? ''} onChange={(e) => setBump({ product: Number(e.target.value) || null, packSku: '' })}>
                    <option value="">{t('بدون')}</option>
                    {otherProducts.map((product) => (
                      <option key={product.id} value={product.id}>
                        {`${product.name}${!product.active ? t(' (مخفي من المتجر)') : product.soldOut ? t(' (نفد)') : ''}`}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t('الخصم على سعره')} htmlFor="bumpDiscount">
                  <Select id="bumpDiscount" value={bump.discount} onChange={(e) => setBump({ discount: Number(e.target.value) })}>
                    {discountOptions(t, bump.discount)}
                  </Select>
                </Field>
              </div>
              {bumpProduct ? (
                <>
                  {bumpPricing && previewMarket ? (
                    <p className="rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
                      {t('يراه الزبون في {label} بـ', { label: previewMarket.label })}{' '}
                      <span className="font-semibold text-zinc-900">{formatMoney(bumpPrice, previewMarket.currency, t.locale)}</span>
                      {bumpPricing.price > bumpPrice ? (
                        <>
                          {' '}{t('بدل')}{' '}<s>{formatMoney(bumpPricing.price, previewMarket.currency, t.locale)}</s>
                        </>
                      ) : null}
                      {t('، وفي الدول الأخرى بنفس الخصم من سعره فيها، مقرّباً كأسعار تلك الدولة.')}
                    </p>
                  ) : null}
                  {!bumpProduct.active ? (
                    <p className="text-sm text-amber-700">{t('هذا المنتج مخفي من المتجر، فلا يظهر العرض حتى تُظهره.')}</p>
                  ) : bumpProduct.soldOut ? (
                    <p className="text-sm text-amber-700">{t('هذا المنتج نفد من المخزون، فلا يظهر العرض حتى تزيد كميته.')}</p>
                  ) : null}
                  <Field
                    label={t('رمز الباك في COD Services (SKU واحد للمنتجين)، اختياري')}
                    htmlFor="bumpPackSku"
                    hint={t('عندما يأخذ الزبون المنتجين يُرسل هذا الرمز وحده إلى COD Services، بكمية 1. وإذا أخذ هذا المنتج وحده يُرسل رمزه العادي. فارغ = يُرسل رمز كل منتج.')}
                  >
                    <Input
                      id="bumpPackSku"
                      dir="ltr"
                      maxLength={60}
                      autoComplete="off"
                      spellCheck={false}
                      value={bump.packSku}
                      onChange={(e) => setBump({ packSku: e.target.value.trim() })}
                      placeholder="pack-1"
                      className="font-mono"
                    />
                  </Field>
                  {bumpProduct.hasSku || bump.packSku ? null : (
                    <p className="text-xs text-zinc-500">{t('هذا المنتج بدون رمز SKU. إذا كانت طلباتك تُرسل إلى COD Services فأضف له رمزاً في صفحته.')}</p>
                  )}
                  <TranslatedField
                    label={t('الجملة بجانب العلامة، اختياري')}
                    value={bump.title}
                    onChange={(title) => setBump({ title })}
                    max={80}
                    placeholder={t('نعم، أضف هذا إلى طلبي')}
                    hint={t('فارغ = «نعم، أضف هذا إلى طلبي» مترجمة إلى كل اللغات.')}
                  />
                  <TranslatedField
                    label={t('نص قصير تحت اسم المنتج، اختياري')}
                    value={bump.text}
                    onChange={(text) => setBump({ text })}
                    rows={2}
                    max={200}
                    placeholder={t('يحمي الساعة من الخدوش، وأغلب زبائننا يأخذونه معها.')}
                  />
                </>
              ) : null}
            </>
          )}
        </div>
        <div className="space-y-3 border-t border-zinc-100 pt-4">
          <div className="space-y-1">
            <p className="text-sm font-medium text-zinc-800">{t('عرض صفحة الشكر')}</p>
            <p className="text-xs leading-relaxed text-zinc-500">
              {t('بعد إرسال الطلب تظهر هذه المنتجات في صفحة الشكر لمدة {UPSELL_MINUTES} دقائق مع عدّاد. يضيف الزبون أي منتج منها إلى نفس طلبه بضغطة واحدة، بدون استمارة جديدة وبدون توصيل إضافي.', { UPSELL_MINUTES })}
            </p>
          </div>
          {otherProducts.length === 0 ? (
            <p className="text-sm text-zinc-500">{t('لا توجد منتجات أخرى في متجرك بعد. أضف منتجاً آخر لتعرضه هنا.')}</p>
          ) : (
            <>
              <p className="text-sm font-medium text-zinc-800">
                {t('المنتجات ({length}/{upsell})', { length: upsellChosen.length, upsell: PAGE_LIMITS.upsell })}
              </p>
              <ProductPicker
                products={otherProducts}
                chosen={upsellChosen}
                max={PAGE_LIMITS.upsell}
                markSoldOut
                onChange={(products) => setUpsell({ products })}
              />
              {upsellProducts.length > 0 ? (
                <>
                  <Field label={t('الخصم على أسعارها')} htmlFor="upsellDiscount" className="sm:max-w-[40%]">
                    <Select id="upsellDiscount" value={upsell.discount} onChange={(e) => setUpsell({ discount: Number(e.target.value) })}>
                      {discountOptions(t, upsell.discount)}
                    </Select>
                  </Field>
                  {previewMarket ? (
                    <div className="rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
                      <p>{t('يراها الزبون في {label} بهذه الأسعار، وفي الدول الأخرى بنفس الخصم من سعرها فيها، مقرّباً كأسعار تلك الدولة:', { label: previewMarket.label })}</p>
                      <ul className="mt-1 space-y-0.5">
                        {upsellProducts.map((product) => {
                          const pricing = getMarketPricing({ ...product, comparePrice: null, offers: [] }, previewMarket);
                          const price = bumpPriceFor(pricing, upsell.discount, previewMarket);
                          return (
                            <li key={product.id}>
                              {product.name}: <span className="font-semibold text-zinc-900">{formatMoney(price, previewMarket.currency, t.locale)}</span>
                              {pricing.price > price ? (
                                <>
                                  {' '}{t('بدل')}{' '}<s>{formatMoney(pricing.price, previewMarket.currency, t.locale)}</s>
                                </>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ) : null}
                  {upsellProducts.some((product) => !product.active || product.soldOut) ? (
                    <p className="text-sm text-amber-700">{t('المنتج المخفي من المتجر أو الذي نفد لا يظهر في العرض حتى تُظهره أو تزيد كميته.')}</p>
                  ) : null}
                  {upsellProducts.some((product) => !product.hasSku) ? (
                    <p className="text-xs text-zinc-500">
                      {t('بعض هذه المنتجات بدون رمز SKU. إذا كانت طلباتك تُرسل إلى COD Services فأضف لها رموزاً في صفحاتها.')}
                    </p>
                  ) : null}
                  <TranslatedField
                    label={t('عنوان العرض، اختياري')}
                    value={upsell.title}
                    onChange={(title) => setUpsell({ title })}
                    max={80}
                    placeholder={t('أضف إلى طلبك قبل الشحن')}
                    hint={t('فارغ = «أضف إلى طلبك قبل الشحن» مترجمة إلى كل اللغات.')}
                  />
                  <p className="text-xs leading-relaxed text-zinc-500">
                    {t('طلبات هذا المنتج تظهر في لوحة التحكم فوراً، وتصل إلى جوجل شيت وCOD Services والروابط الأخرى بعد {UPSELL_MINUTES} دقائق، ومعها ما أضافه الزبون.', { UPSELL_MINUTES })}
                  </p>
                </>
              ) : null}
            </>
          )}
        </div>
      </>
    ),

    details: (
      <Items items={page.details} onChange={edit('details')} empty={{ title: {}, text: {} }} max={PAGE_LIMITS.details} add={t('إضافة معلومة')}>
        {(item, update) => (
          <>
            <TranslatedField label={t('العنوان')} value={item.title} onChange={(title) => update({ title })} placeholder={t('📏 دليل المقاسات')} />
            <TranslatedField
              label={t('النص')}
              value={item.text}
              onChange={(text) => update({ text })}
              rows={5}
              max={3000}
              placeholder={t('المقاس | الوزن | محيط الصدر\nS | 2 إلى 4 كغ | 30 سم\nM | 4 إلى 6 كغ | 36 سم')}
              hint={t('لعمل جدول: افصل الخانات بعلامة | كما في المثال، والسطر الأول عناوين الجدول.')}
            />
          </>
        )}
      </Items>
    ),

    videos: (
      <>
        <VideoUploader value={page.videos} onChange={edit('videos')} max={PAGE_LIMITS.videos} />
        <TranslatedField
          label={t('العنوان فوق الفيديوهات، اختياري')}
          value={page.videosTitle}
          onChange={(videosTitle) => set({ videosTitle })}
          placeholder={t('لا يخرجون بدونه 🐾')}
        />
      </>
    ),

    reviews: (
      <>
        <p className="text-xs text-zinc-500">{t('أضف آراء زبائن حقيقيين، واستعمل صورهم فقط بموافقتهم. يظهر الرأي باللغة التي كتبته بها في صفحات كل اللغات. وإذا كتبت آراء بلغة صفحة (مثلاً الفرنسية)، تظهر فيها هذه الآراء وحدها.')}</p>
        <Items
          items={page.reviews}
          onChange={edit('reviews')}
          empty={{ name: '', photo: '', rating: 5, text: {} }}
          max={PAGE_LIMITS.reviews}
          add={t('إضافة رأي')}
        >
          {(item, update) => (
            <>
              <ImageField label={t('صورة الزبون، اختيارية')} value={item.photo} onChange={(photo) => update({ photo })} round />
              <div className="grid grid-cols-[1fr_auto] gap-3">
                <Field label={t('الاسم')}>
                  <Input aria-label={t('الاسم')} value={item.name} maxLength={60} placeholder={t('سارة م.')} onChange={(e) => update({ name: e.target.value })} />
                </Field>
                <Field label={t('التقييم')}>
                  <Select aria-label={t('التقييم')} value={item.rating} onChange={(e) => update({ rating: Number(e.target.value) })} className="text-amber-500">
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {'★'.repeat(n) + '☆'.repeat(5 - n)}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <TranslatedField
                label={t('النص')}
                value={item.text}
                onChange={(text) => update({ text })}
                rows={3}
                max={600}
                placeholder={t('وصلني في يومين، والجودة أحسن مما توقعت.')}
              />
            </>
          )}
        </Items>
      </>
    ),

    faq: (
      <Items items={page.faq} onChange={edit('faq')} empty={{ q: {}, a: {} }} max={PAGE_LIMITS.faq} add={t('إضافة سؤال')}>
        {(item, update) => (
          <>
            <TranslatedField label={t('السؤال')} value={item.q} onChange={(q) => update({ q })} max={200} placeholder={t('هل هو مناسب لقط كبير؟')} />
            <TranslatedField label={t('الجواب')} value={item.a} onChange={(a) => update({ a })} rows={2} max={1000} placeholder={t('نعم، المقاس L يحمل حتى 9 كغ.')} />
          </>
        )}
      </Items>
    ),

    beforeAfter: (
      <>
        <div className="grid gap-4 sm:grid-cols-2">
          <ImageField label={t('صورة «قبل»')} value={beforeAfter.before} onChange={(before) => setBeforeAfter({ before })} />
          <ImageField label={t('صورة «بعد»')} value={beforeAfter.after} onChange={(after) => setBeforeAfter({ after })} />
        </div>
        <p className="text-xs text-zinc-500">{t('استعمل صورتين بنفس الحجم ونفس الزاوية.')}</p>
        <TranslatedField label={t('العنوان، اختياري')} value={beforeAfter.title} onChange={(title) => setBeforeAfter({ title })} placeholder={t('تريد أن تأخذه معك؟')} />
        <TranslatedField label={t('النص، اختياري')} value={beforeAfter.text} onChange={(text) => setBeforeAfter({ text })} rows={2} max={600} />
      </>
    ),

    blocks: (
      <Items items={page.blocks} onChange={edit('blocks')} empty={{ image: '', layout: 'wide', title: {}, text: {} }} max={PAGE_LIMITS.blocks} add={t('إضافة صورة')}>
        {(item, update) => (
          <>
            <ImageField label={t('الصورة')} value={item.image} onChange={(image) => update({ image })} />
            <Field label={t('الشكل')}>
              <Select aria-label={t('الشكل')} value={item.layout} onChange={(e) => update({ layout: e.target.value as 'wide' | 'side' })}>
                <option value="wide">{t('صورة كبيرة في الوسط والنص فوقها')}</option>
                <option value="side">{t('صورة بجانب النص')}</option>
              </Select>
            </Field>
            <TranslatedField label={t('العنوان، اختياري')} value={item.title} onChange={(title) => update({ title })} placeholder={t('6 طرق لحمله')} />
            <TranslatedField label={t('النص، اختياري')} value={item.text} onChange={(text) => update({ text })} rows={2} max={600} />
          </>
        )}
      </Items>
    ),

    features: (
      <>
        <TranslatedField
          label={t('العنوان فوق البطاقات، اختياري')}
          value={features.title}
          onChange={(title) => setFeatures({ title })}
          max={80}
          placeholder={t('لماذا يختاره زبائننا؟')}
        />
        <Items
          items={features.items}
          onChange={(update) => edit('features')((prev) => ({ ...prev, items: update(prev.items) }))}
          empty={{ icon: '✅', title: {}, text: {} }}
          max={PAGE_LIMITS.features}
          add={t('إضافة ميزة')}
        >
          {(item, update) => (
            <>
              <TranslatedField label={t('العنوان')} value={item.title} onChange={(title) => update({ title })} max={60} placeholder={t('مريحة طوال اليوم')} />
              <div className="grid grid-cols-[5.5rem_1fr] gap-3">
                <Field label={t('الرمز')}>
                  <Select
                    aria-label={t('الرمز')}
                    value={isUploaded(item.icon) ? '' : item.icon}
                    onChange={(e) => update({ icon: e.target.value })}
                  >
                    {isUploaded(item.icon) ? <option value="">{t('صورة مرفوعة')}</option> : null}
                    {[...new Set([isUploaded(item.icon) ? FEATURE_ICONS[0] : item.icon, ...FEATURE_ICONS])].map((icon) => (
                      <option key={icon}>{icon}</option>
                    ))}
                  </Select>
                </Field>
                <TranslatedField
                  label={t('النص، اختياري')}
                  value={item.text}
                  onChange={(text) => update({ text })}
                  max={200}
                  placeholder={t('قماش خفيف يسمح بمرور الهواء.')}
                />
              </div>
              <ImageField
                label={t('أيقونة من عندك، بدل الرمز')}
                value={isUploaded(item.icon) ? item.icon : ''}
                onChange={(icon) => update({ icon: icon || FEATURE_ICONS[0] })}
              />
            </>
          )}
        </Items>
        <p className="text-xs text-zinc-500">{t('يفضَّل 3 أو 4 أو 6 مميزات. اكتب فقط ما هو صحيح عن منتجك.')}</p>
      </>
    ),

    steps: (
      <p className="text-sm leading-relaxed text-zinc-600">
        {t('نص جاهز ومترجم إلى كل اللغات، ولا يحتاج شيئاً منك: تملأ الاستمارة ← نتصل بك لتأكيد الطلب ← نشحن طلبك ← تستلمه وتدفع عند الباب. يطمئن الزبون الذي يطلب لأول مرة.')}
      </p>
    ),

    guarantee: (
      <>
        <Field
          label={t('عدد أيام الضمان')}
          htmlFor="guaranteeDays"
          hint={t('فارغ = ضمان المتجر ({guaranteeDays} أيام)، و0 يخفي القسم. النص يعد الزبون باستبدال المنتج مجاناً إذا وصل تالفاً أو معيباً خلال هذه المدة.', { guaranteeDays: storeDefaults.guaranteeDays })}
        >
          <Input
            id="guaranteeDays"
            type="number"
            min={0}
            max={MAX_DAYS}
            step={1}
            dir="ltr"
            className="max-w-40"
            placeholder={String(storeDefaults.guaranteeDays)}
            value={page.guaranteeDays ?? ''}
            onChange={(e) => set({ guaranteeDays: e.target.value === '' ? null : Math.min(MAX_DAYS, Math.max(0, Math.trunc(Number(e.target.value)))) })}
          />
        </Field>
        <ImageField
          label={t('صورة بدل الختم الذهبي، اختيارية')}
          value={guarantee.image}
          onChange={(image) => setGuarantee({ image })}
        />
        <TranslatedField
          label={t('العنوان، اختياري')}
          value={guarantee.title}
          onChange={(title) => setGuarantee({ title })}
          max={80}
          placeholder={t('فارغ = النص الجاهز')}
        />
        <TranslatedField
          label={t('النص، اختياري')}
          value={guarantee.text}
          onChange={(text) => setGuarantee({ text })}
          max={300}
          rows={3}
          placeholder={t('فارغ = النص الجاهز الذي يذكر عدد الأيام')}
        />
      </>
    ),

    compare: (
      <>
        <TranslatedField
          label={t('المميزات')}
          value={compare.rows}
          onChange={(rows) => setCompare({ rows })}
          rows={4}
          max={800}
          placeholder={t('يدعم الصدر والأرجل\nفتحات مبطنة ضد الاحتكاك\nوضعية طبيعية ومريحة')}
          hint={t('ميزة في كل سطر. اكتب فقط ما هو صحيح عن منتجك ولا يوجد في المنتجات الأخرى.')}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TranslatedField label={t('العنوان، اختياري')} value={compare.title} onChange={(title) => setCompare({ title })} placeholder={t('ليست مجرد حقيبة')} />
          <TranslatedField
            label={t('اسم عمودك، اختياري')}
            value={compare.ours}
            onChange={(ours) => setCompare({ ours })}
            max={30}
            placeholder={storeDefaults.name}
          />
        </div>
        <TranslatedField label={t('النص، اختياري')} value={compare.text} onChange={(text) => setCompare({ text })} rows={2} max={600} />
      </>
    ),

    cta: (
      <>
        <TranslatedField label={t('العنوان، اختياري')} value={cta.title} onChange={(title) => setCta({ title })} max={80} placeholder={t('جاهز للطلب؟')} />
        <TranslatedField
          label={t('النص، اختياري')}
          value={cta.text}
          onChange={(text) => setCta({ text })}
          rows={2}
          max={300}
          placeholder={t('توصيل سريع، ولا تدفع شيئاً حتى يصلك طلبك.')}
          hint={t('فارغ = نص جاهز ومترجم إلى كل اللغات. الزر يعيد الزبون إلى استمارة الطلب، ويفيد في صفحة طويلة.')}
        />
      </>
    ),

    related: (
      <>
        <TranslatedField label={t('العنوان، اختياري')} value={related.title} onChange={(title) => setRelated({ title })} max={60} placeholder={t('قد يعجبك أيضاً')} />
        {otherProducts.length === 0 ? (
          <p className="text-sm text-zinc-500">{t('لا توجد منتجات أخرى في متجرك بعد. أضف منتجاً آخر ليظهر هنا.')}</p>
        ) : (
          <div className="space-y-2">
            <p className="text-sm font-medium text-zinc-800">
              {t('المنتجات ({length}/{related})', { length: chosen.length, related: PAGE_LIMITS.related })}
            </p>
            <p className="text-xs text-zinc-500">{t('اضغط على المنتجات بالترتيب الذي تريده. إذا لم تختر شيئاً تظهر تلقائياً أول 4 منتجات أخرى من متجرك.')}</p>
            <ProductPicker products={otherProducts} chosen={chosen} max={PAGE_LIMITS.related} onChange={(products) => setRelated({ products })} />
          </div>
        )}
      </>
    ),

    marquee: (
      <TranslatedField
        label={t('الجمل')}
        value={page.marquee}
        onChange={(marquee) => set({ marquee })}
        rows={3}
        max={400}
        placeholder={t('🐾 أعطه الراحة التي يستحقها\n🚚 توصيل مجاني\n❤️ خذه معك أينما ذهبت')}
        hint={t('جملة في كل سطر.')}
      />
    ),
  };

  const areas: { title: string; hint: string; area: 'top' | 'body'; keys: PageSection[] }[] = [
    { title: t('تحت اسم المنتج'), hint: t('بجانب الصور في الحاسوب، وتحتها في الهاتف. الاسم والتقييم يبقيان فوقها.'), area: 'top', keys: layout.top },
    { title: t('أسفل الصفحة'), hint: t('تحت الصور، حتى آخر الصفحة.'), area: 'body', keys: layout.body },
  ];

  return (
    <Panel title={t('أقسام صفحة المنتج')}>
      <p className="mb-4 text-sm leading-relaxed text-zinc-500">
        {t('كل قسم اختياري، وتغيّر مكانه أو تخفيه من «ترتيب الأقسام». «نص جاهز» يعني أن القسم يظهر الآن بنص عام مترجم إلى كل اللغات، وما تكتبه هنا يأخذ مكانه. «فارغ» يعني أنه لا يظهر حتى تملأه. القسم الذي لم تترجمه إلى لغة الزبون لا يظهر له بلغة أخرى.')}
      </p>
      {languageTabs}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 px-4 py-3">
          <span className="me-2 font-medium text-zinc-900">{t('لون الصفحة')}</span>
          {['', ...COLORS].map((color) => (
            <button
              key={color}
              type="button"
              title={color || t('لون المتجر')}
              aria-label={color || t('لون المتجر')}
              aria-pressed={page.color === color}
              onClick={() => set({ color })}
              style={color ? { backgroundColor: color } : undefined}
              className={cn(
                'size-8 rounded-full ring-offset-2 transition',
                !color && 'bg-brand-600',
                page.color === color ? 'ring-2 ring-zinc-900' : 'hover:ring-2 hover:ring-zinc-300',
              )}
            />
          ))}
          <label
            style={customColor ? { backgroundColor: page.color } : undefined}
            className={cn(
              'relative cursor-pointer rounded-full border border-zinc-300 px-3 py-1 text-sm ring-offset-2',
              customColor ? 'text-white ring-2 ring-zinc-900' : 'text-zinc-700 hover:bg-zinc-50',
            )}
          >
            {t('لون آخر')}
            <input
              type="color"
              value={page.color || COLORS[0]}
              onChange={(e) => set({ color: e.target.value })}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
          </label>
          {page.color && brandShades(page.color)?.[600] !== page.color ? (
            <span className="w-full text-xs text-amber-700">{t('هذا اللون فاتح، وسيظهر أغمق قليلاً ليبقى النص الأبيض مقروءاً فوقه.')}</span>
          ) : null}
        </div>

        <details open className="group rounded-xl border border-zinc-200">
          <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-zinc-900">{t('ترتيب الأقسام')}</span>
              <span className="block text-xs text-zinc-500">{t('اسحب القسم من المقبض أو حرّكه بالأسهم، وأخفِ ما لا تريده بزر العين')}</span>
            </span>
            <ChevronDown className="size-4 shrink-0 text-zinc-400 transition group-open:rotate-180" />
          </summary>
          <div className="space-y-5 border-t border-zinc-100 p-4">
            {areas.map(({ title, hint, area, keys }) => (
              <OrderList
                key={area}
                title={title}
                hint={hint}
                keys={keys}
                hidden={layout.hidden}
                status={status}
                onMove={reorder(area)}
                onToggle={toggle}
                onOpen={open}
              />
            ))}
          </div>
        </details>

        {areas.map(({ title, area, keys }) => (
          <div key={area} className="space-y-3 pt-3">
            <h3 className="text-sm font-semibold text-zinc-500">{title}</h3>
            {keys.map((key) => (
              <Section
                key={key}
                id={`section-${key}`}
                title={t(SECTIONS[key].title)}
                about={t(SECTIONS[key].about)}
                readyLabel={SECTIONS[key].ready && t(SECTIONS[key].ready)}
                status={status[key]}
                hidden={layout.hidden.includes(key)}
              >
                {cards[key]}
              </Section>
            ))}
          </div>
        ))}
      </div>
    </Panel>
  );
}
