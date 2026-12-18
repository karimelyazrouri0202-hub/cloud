'use client';

import { useId, useState, type ReactNode } from 'react';
import { ImageField, VideoUploader } from '@/components/admin/media-fields';
import { Button, Field, Input, Select } from '@/components/ui';
import {
  AUTOPLAY_SECONDS,
  emptySlide,
  type Announcement,
  HOME_LIMITS,
  OVERLAYS,
  PRODUCT_COUNTS,
  type BannersSection,
  type CountdownSection,
  type FaqSection,
  type FeaturesSection,
  type HeroSection,
  type HomeSection,
  type IconItem,
  type ImageTextSection,
  type MarqueeSection,
  type ProductsSection,
  type ReviewsSection,
  type SlideshowSection,
  type StepsSection,
  type TextSection,
  type TrustSection,
  type VideoSection,
} from '@/lib/home';
import { cn } from '@/lib/utils';
import { FEATURE_ICONS, HOUR, Items, localTime, ProductPicker, TranslatedField, useMounted } from '../products/page-editor';
import type { HomeProduct, ReadyTexts } from './types';
import { useT } from '@/i18n/admin/client';
import { msg } from '@/i18n/admin/msg';

/** Id of the list of link suggestions, written once in the editor. */
export const LINK_LIST_ID = 'home-links';

/* ───────────────────────── Small fields ───────────────────────── */

function LinkField({ label, value, onChange }: { label?: string; value: string; onChange: (link: string) => void }) {
  const t = useT();
  const id = useId();
  return (
    <Field label={label ?? t('الرابط')} htmlFor={id}>
      <Input
        id={id}
        dir="ltr"
        list={LINK_LIST_ID}
        value={value}
        maxLength={1000}
        placeholder="#products"
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-zinc-700">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-brand-600" />
      {label}
    </label>
  );
}

function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <Select
        id={id}
        value={String(value)}
        onChange={(e) => {
          const found = options.find(([option]) => String(option) === e.target.value);
          if (found) onChange(found[0]);
        }}
      >
        {options.map(([option, name]) => (
          <option key={String(option)} value={String(option)}>
            {name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** Two or three buttons of which one is pressed. */
function Toggle<T extends string>({ value, options, onChange }: { value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl bg-zinc-100 p-1 text-sm">
      {options.map(([option, name]) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn(
            'flex-1 rounded-lg px-3 py-1.5 font-medium whitespace-nowrap transition',
            value === option ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800',
          )}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs leading-relaxed text-sky-800">{children}</p>;

const READY_NOTE = msg('الحقل الفارغ يعرض النص الجاهز المكتوب بالرمادي، وهو مترجم إلى كل اللغات واللهجات.');

/** Cards with an emoji, a title and a text (store's advantages, icon features). */
function IconItems({
  items,
  onChange,
  max,
}: {
  items: IconItem[];
  onChange: (update: (items: IconItem[]) => IconItem[]) => void;
  max: number;
}) {
  const t = useT();
  return (
    <Items items={items} onChange={onChange} empty={{ icon: '✅', title: {}, text: {} }} max={max} add={t('إضافة بطاقة')}>
      {(item, update) => (
        <>
          <TranslatedField label={t('العنوان')} value={item.title} onChange={(title) => update({ title })} max={60} placeholder={t('توصيل سريع')} />
          <div className="grid grid-cols-[5.5rem_1fr] gap-3">
            <Field label={t('الرمز')}>
              <Select aria-label={t('الرمز')} value={item.icon} onChange={(e) => update({ icon: e.target.value })}>
                {[...new Set([item.icon, ...FEATURE_ICONS])].map((icon) => (
                  <option key={icon}>{icon}</option>
                ))}
              </Select>
            </Field>
            <TranslatedField label={t('النص، اختياري')} value={item.text} onChange={(text) => update({ text })} max={160} placeholder={t('خلال 24 إلى 72 ساعة')} />
          </div>
        </>
      )}
    </Items>
  );
}

/* ───────────────────────── Announcement bar ───────────────────────── */

/** Background, text and name of the ready color pairs. Empty = the store's dark color with white text. */
const BAR_COLORS: [string, string, string][] = [
  ['', '', msg('لون المتجر')],
  ['#111827', '#ffffff', msg('أسود')],
  ['#b91c1c', '#ffffff', msg('أحمر')],
  ['#c2410c', '#ffffff', msg('برتقالي')],
  ['#047857', '#ffffff', msg('أخضر')],
  ['#1d4ed8', '#ffffff', msg('أزرق')],
  ['#7e22ce', '#ffffff', msg('بنفسجي')],
  ['#be185d', '#ffffff', msg('وردي')],
  ['#fde047', '#111827', msg('أصفر')],
  ['#f4f4f5', '#18181b', msg('رمادي فاتح')],
];

/** Contrast ratio of two #rrggbb colors (WCAG), from 1 to 21. */
function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** The bar above every page of the store: its messages, how they are shown and its colors. */
export function AnnouncementForm({
  announcement,
  onChange,
  ready,
}: {
  announcement: Announcement;
  onChange: (update: (announcement: Announcement) => Announcement) => void;
  ready: ReadyTexts;
}) {
  const t = useT();
  const set = (fields: Partial<Announcement>) => onChange((prev) => ({ ...prev, ...fields }));
  const { background, color } = announcement;
  const unreadable = background !== '' && color !== '' && contrast(background, color) < 4.5;
  return (
    <>
      <Check label={t('إظهار الشريط فوق كل صفحات المتجر')} checked={announcement.enabled} onChange={(enabled) => set({ enabled })} />
      {announcement.messages.length === 0 ? <Note>{t('يظهر الآن النص الجاهز المترجم: «{announcement}». أضف رسائلك لتظهر مكانه.', { announcement: ready.announcement })}</Note> : null}
      <Items
        items={announcement.messages}
        onChange={(update) => onChange((prev) => ({ ...prev, messages: update(prev.messages) }))}
        empty={{ text: {}, link: '' }}
        max={HOME_LIMITS.messages}
        add={t('إضافة رسالة')}
      >
        {(message, update) => (
          <>
            <TranslatedField label={t('الرسالة')} value={message.text} onChange={(text) => update({ text })} max={120} placeholder={t('🚚 توصيل مجاني إلى كل المدن')} />
            <LinkField label={t('الرابط عند الضغط، اختياري')} value={message.link} onChange={(link) => update({ link })} />
          </>
        )}
      </Items>
      {announcement.messages.length !== 1 ? (
        <Field label={t('عرض الرسائل')}>
          <Toggle
            value={announcement.mode}
            options={[
              ['static', t('معاً')],
              ['rotate', t('واحدة بعد الأخرى')],
              ['marquee', t('شريط متحرك')],
            ]}
            onChange={(mode) => set({ mode })}
          />
        </Field>
      ) : (
        <Field label={t('عرض الرسالة')}>
          <Toggle
            value={announcement.mode === 'marquee' ? 'marquee' : 'static'}
            options={[
              ['static', t('ثابتة')],
              ['marquee', t('متحركة')],
            ]}
            onChange={(mode) => set({ mode })}
          />
        </Field>
      )}
      <div>
        <p className="mb-2 text-sm font-medium text-zinc-700">{t('الألوان')}</p>
        <div className="flex flex-wrap gap-2">
          {BAR_COLORS.map(([bg, fg, name]) => (
            <button
              key={name}
              type="button"
              title={t(name)}
              aria-label={t(name)}
              aria-pressed={background === bg && color === fg}
              onClick={() => set({ background: bg, color: fg })}
              style={bg ? { background: bg, color: fg } : undefined}
              className={cn(
                'grid size-9 place-items-center rounded-full text-sm font-bold ring-1 ring-zinc-300 ring-offset-2 transition',
                !bg && 'bg-brand-800 text-white',
                background === bg && color === fg ? 'ring-2 ring-brand-600' : 'hover:ring-zinc-400',
              )}
            >
              {t('أ')}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-sm text-zinc-600">
          <label className="flex items-center gap-2">
            <input
              type="color"
              value={background || '#1f2937'}
              onChange={(e) => set({ background: e.target.value, color: color || '#ffffff' })}
              className="h-8 w-10 cursor-pointer rounded border border-zinc-300 bg-white p-0.5"
            />
            {t('لون الخلفية')}
          </label>
          <label className="flex items-center gap-2">
            <input
              type="color"
              value={color || '#ffffff'}
              onChange={(e) => set({ color: e.target.value })}
              className="h-8 w-10 cursor-pointer rounded border border-zinc-300 bg-white p-0.5"
            />
            {t('لون النص')}
          </label>
        </div>
        {unreadable ? <p className="mt-2 text-sm text-amber-700">{t('النص صعب القراءة على هذه الخلفية: اختر لوناً أفتح أو أغمق.')}</p> : null}
      </div>
    </>
  );
}

/* ───────────────────────── One form per kind of section ───────────────────────── */

type FormProps<S extends HomeSection> = {
  section: S;
  /** Changes some fields, applied to the latest version of the section. */
  set: (fields: Partial<S>) => void;
  /** Applies an update to the latest version of the section: for lists, whose image uploads can end after more typing. */
  edit: (update: (section: S) => S) => void;
  products: HomeProduct[];
  ready: ReadyTexts;
};

function HeroForm({ section, set, products, ready }: FormProps<HeroSection>) {
  const t = useT();
  const [picture, setPicture] = useState<'product' | 'image'>(section.image ? 'image' : 'product');
  const live = products.filter((product) => product.active);
  return (
    <>
      <Note>{t(READY_NOTE)}</Note>
      <Check label={t('شارة صغيرة فوق العنوان')} checked={section.showBadge} onChange={(showBadge) => set({ showBadge })} />
      {section.showBadge ? (
        <TranslatedField label={t('الشارة')} value={section.badge} onChange={(badge) => set({ badge })} max={40} placeholder={ready.badge} />
      ) : null}
      <TranslatedField label={t('العنوان')} value={section.title} onChange={(title) => set({ title })} max={120} placeholder={ready.title} />
      <TranslatedField label={t('النص')} value={section.text} onChange={(text) => set({ text })} rows={3} max={300} placeholder={ready.subtitle} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TranslatedField label={t('نص الزر')} value={section.button} onChange={(button) => set({ button })} max={30} placeholder={ready.cta} />
        <LinkField label={t('رابط الزر')} value={section.link} onChange={(link) => set({ link })} />
      </div>
      <Check label={t('خمس نجوم بجانب الزر')} checked={section.stars} onChange={(stars) => set({ stars })} />
      <Field label={t('الصورة')}>
        <Toggle
          value={picture}
          options={[
            ['product', t('صورة منتج مع سعره')],
            ['image', t('صورتي')],
          ]}
          onChange={(next) => {
            setPicture(next);
            if (next === 'product') set({ image: '', mobileImage: '' });
          }}
        />
      </Field>
      {picture === 'product' ? (
        <Choice
          label={t('المنتج')}
          value={section.product ?? 0}
          options={[[0, t('أول منتج في المتجر (تلقائي)')], ...live.map((product) => [product.id, product.name] as const)]}
          onChange={(id) => set({ product: id || null })}
        />
      ) : (
        <>
          <Check
            label={t('صورة كبيرة بعرض الصفحة، والنص فوقها')}
            checked={section.wide}
            onChange={(wide) => set({ wide })}
          />
          <ImageField
            label={t('صورتك')}
            hint={section.wide ? t('عريضة، مثلاً 1920×1080') : t('مربعة، مثلاً 1200×1200')}
            value={section.image}
            onChange={(image) => set({ image })}
            maxSide={1920}
          />
          <ImageField
            label={t('صورة الهاتف، اختيارية')}
            hint={t('تظهر للزبائن على الهاتف بدل الصورة فوق. فارغة = نفس الصورة.')}
            value={section.mobileImage}
            onChange={(mobileImage) => set({ mobileImage })}
            maxSide={1200}
          />
        </>
      )}
    </>
  );
}

function SlideshowForm({ section, set, edit }: FormProps<SlideshowSection>) {
  const t = useT();
  return (
    <>
      <Items
        items={section.slides}
        onChange={(update) => edit((s) => ({ ...s, slides: update(s.slides) }))}
        empty={emptySlide()}
        max={HOME_LIMITS.slides}
        add={t('إضافة صورة')}
      >
        {(slide, update) => (
          <>
            <div className="pe-24">
              <ImageField label={t('صورة الكمبيوتر')} hint={t('عريضة، مثلاً 1920×800')} value={slide.image} onChange={(image) => update({ image })} maxSide={2400} />
            </div>
            <ImageField
              label={t('صورة الهاتف، اختيارية')}
              hint={t('طويلة، مثلاً 1080×1350. بدونها تظهر صورة الكمبيوتر مقصوصة.')}
              value={slide.mobileImage}
              onChange={(mobileImage) => update({ mobileImage })}
            />
            <TranslatedField label={t('العنوان، اختياري')} value={slide.title} onChange={(title) => update({ title })} max={100} placeholder={t('تخفيضات الصيف')} />
            <TranslatedField label={t('النص، اختياري')} value={slide.text} onChange={(text) => update({ text })} rows={2} max={240} />
            <div className="grid gap-3 sm:grid-cols-2">
              <TranslatedField label={t('نص الزر، اختياري')} value={slide.button} onChange={(button) => update({ button })} max={30} placeholder={t('تسوق الآن')} />
              <LinkField value={slide.link} onChange={(link) => update({ link })} />
            </div>
          </>
        )}
      </Items>
      <Note>{t('بدون نص زر يصبح كل الإطار رابطاً. اكتب على الصورة نفسها بخط كبير إذا أردت تصميماً خاصاً، واترك العنوان فارغاً.')}</Note>
      <div className="grid gap-3 sm:grid-cols-2">
        <Choice
          label={t('الارتفاع')}
          value={section.size}
          options={[
            ['small', t('منخفض')],
            ['medium', t('متوسط')],
            ['large', t('مرتفع')],
          ]}
          onChange={(size) => set({ size })}
        />
        <Choice
          label={t('مكان النص')}
          value={section.align}
          options={[
            ['start', t('بداية السطر')],
            ['center', t('الوسط')],
            ['end', t('نهاية السطر')],
          ]}
          onChange={(align) => set({ align })}
        />
        <Choice
          label={t('تغميق الصورة تحت النص')}
          value={section.overlay}
          options={OVERLAYS.map((n) => [n, n === 0 ? t('بدون') : n === 20 ? t('خفيف') : n === 40 ? t('متوسط') : t('قوي')] as const)}
          onChange={(overlay) => set({ overlay })}
        />
        <Choice
          label={t('التبديل التلقائي')}
          value={section.autoplay}
          options={AUTOPLAY_SECONDS.map((n) => [n, n === 0 ? t('بالسحب والأسهم فقط') : t('كل {n} ثوانٍ', { n })] as const)}
          onChange={(autoplay) => set({ autoplay })}
        />
      </div>
    </>
  );
}

function TrustForm({ section, set, edit, ready }: FormProps<TrustSection>) {
  const t = useT();
  return (
    <>
      {section.items.length === 0 ? (
        <>
          <Note>{t('تظهر الآن 4 بطاقات جاهزة ومترجمة:')}{' '}{ready.trust.map((item) => item.title).join(t('، '))}.</Note>
          <Button
            variant="outline"
            size="sm"
            onClick={() => set({ items: ready.trust.map((item) => ({ icon: item.icon, title: { ar: item.title }, text: { ar: item.text } })) })}
          >
            {t('تعديل البطاقات الجاهزة')}
          </Button>
        </>
      ) : (
        <>
          <IconItems items={section.items} onChange={(update) => edit((s) => ({ ...s, items: update(s.items) }))} max={HOME_LIMITS.trust} />
          <p className="text-xs text-zinc-500">{t('في اللغات التي لم تكتب بها بطاقاتك تظهر البطاقات الجاهزة المترجمة. احذف كل البطاقات للعودة إليها.')}</p>
        </>
      )}
    </>
  );
}

function ProductsForm({ section, set, products, ready }: FormProps<ProductsSection>) {
  const t = useT();
  const [choose, setChoose] = useState(section.products.length > 0);
  const chosen = section.products.filter((id) => products.some((product) => product.id === id));
  return (
    <>
      <TranslatedField label={t('العنوان')} value={section.title} onChange={(title) => set({ title })} max={80} placeholder={ready.products} />
      <TranslatedField label={t('النص تحت العنوان، اختياري')} value={section.text} onChange={(text) => set({ text })} max={160} placeholder={ready.productsSubtitle} />
      <Field label={t('المنتجات')}>
        <Toggle
          value={choose ? 'chosen' : 'all'}
          options={[
            ['all', t('كل المنتجات')],
            ['chosen', t('منتجات أختارها')],
          ]}
          onChange={(next) => {
            setChoose(next === 'chosen');
            if (next === 'all') set({ products: [] });
          }}
        />
      </Field>
      {choose ? (
        <>
          <p className="text-xs text-zinc-500">{t('اضغط على المنتجات بالترتيب الذي تريده.')}{' '}{chosen.length === 0 ? t('لم تختر شيئاً بعد، فتظهر كل المنتجات.') : ''}</p>
          <ProductPicker products={products} chosen={chosen} max={HOME_LIMITS.products} markSoldOut onChange={(ids) => set({ products: ids })} />
        </>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <Choice
          label={t('العدد')}
          value={section.limit}
          options={PRODUCT_COUNTS.map((n) => [n, n === 0 ? t('الكل') : String(n)] as const)}
          onChange={(limit) => set({ limit })}
        />
        <Choice
          label={t('الشكل')}
          value={section.layout}
          options={[
            ['grid', t('شبكة')],
            ['carousel', t('صف يتحرك بالسحب')],
          ]}
          onChange={(layout) => set({ layout })}
        />
        <Choice
          label={t('في الصف على الكمبيوتر')}
          value={section.columns}
          options={[
            [2, '2'],
            [3, '3'],
            [4, '4'],
          ]}
          onChange={(columns) => set({ columns })}
        />
      </div>
    </>
  );
}

function ImageTextForm({ section, set }: FormProps<ImageTextSection>) {
  const t = useT();
  return (
    <>
      <ImageField label={t('الصورة')} value={section.image} onChange={(image) => set({ image })} maxSide={1600} />
      <TranslatedField label={t('العنوان')} value={section.title} onChange={(title) => set({ title })} max={100} placeholder={t('جودة تستحق ثقتك')} />
      <TranslatedField label={t('النص')} value={section.text} onChange={(text) => set({ text })} rows={4} max={800} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TranslatedField label={t('نص الزر، اختياري')} value={section.button} onChange={(button) => set({ button })} max={30} placeholder={t('اكتشف المنتجات')} />
        <LinkField value={section.link} onChange={(link) => set({ link })} />
      </div>
      <Choice
        label={t('مكان الصورة على الكمبيوتر')}
        value={section.side}
        options={[
          ['start', t('في بداية السطر')],
          ['end', t('في نهاية السطر')],
        ]}
        onChange={(side) => set({ side })}
      />
    </>
  );
}

function BannersForm({ section, set, edit }: FormProps<BannersSection>) {
  const t = useT();
  return (
    <>
      <TranslatedField label={t('العنوان فوق الصور، اختياري')} value={section.title} onChange={(title) => set({ title })} max={80} />
      <Items
        items={section.items}
        onChange={(update) => edit((s) => ({ ...s, items: update(s.items) }))}
        empty={{ image: '', title: {}, link: '' }}
        max={HOME_LIMITS.banners}
        add={t('إضافة صورة')}
      >
        {(item, update) => (
          <>
            <div className="pe-24">
              <ImageField label={t('الصورة')} value={item.image} onChange={(image) => update({ image })} maxSide={2000} />
            </div>
            <TranslatedField label={t('النص تحت الصورة، اختياري')} value={item.title} onChange={(title) => update({ title })} max={60} />
            <LinkField value={item.link} onChange={(link) => update({ link })} />
          </>
        )}
      </Items>
      <p className="text-xs text-zinc-500">{t('استعمل صوراً بنفس المقاس لتظهر متساوية. صورة واحدة تأخذ كل العرض.')}</p>
    </>
  );
}

function FeaturesForm({ section, set, edit, ready }: FormProps<FeaturesSection>) {
  const t = useT();
  return (
    <>
      <TranslatedField label={t('العنوان')} value={section.title} onChange={(title) => set({ title })} max={80} placeholder={ready.features} />
      <IconItems items={section.items} onChange={(update) => edit((s) => ({ ...s, items: update(s.items) }))} max={HOME_LIMITS.features} />
      {section.items.length === 0 ? <p className="text-xs text-amber-700">{t('أضف بطاقة واحدة على الأقل، وإلا لا يظهر القسم.')}</p> : null}
    </>
  );
}

function ReviewsForm({ section, set, edit, ready }: FormProps<ReviewsSection>) {
  const t = useT();
  return (
    <>
      <TranslatedField label={t('العنوان')} value={section.title} onChange={(title) => set({ title })} max={80} placeholder={ready.reviews} />
      <Items
        items={section.items}
        onChange={(update) => edit((s) => ({ ...s, items: update(s.items) }))}
        empty={{ name: '', photo: '', rating: 5, text: {} }}
        max={HOME_LIMITS.reviews}
        add={t('إضافة رأي')}
      >
        {(item, update) => (
          <>
            <div className="grid grid-cols-[1fr_6.5rem] gap-3 pe-24 sm:pe-0">
              <Field label={t('الاسم')}>
                <Input value={item.name} maxLength={60} placeholder={t('سارة من الدار البيضاء')} onChange={(e) => update({ name: e.target.value })} />
              </Field>
              <Field label={t('النجوم')}>
                <Select value={item.rating} onChange={(e) => update({ rating: Number(e.target.value) })}>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {'★'.repeat(n)}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <TranslatedField label={t('الرأي')} value={item.text} onChange={(text) => update({ text })} rows={3} max={600} />
            <ImageField label={t('صورة الزبون، اختيارية')} value={item.photo} onChange={(photo) => update({ photo })} round />
          </>
        )}
      </Items>
      <p className="text-xs text-zinc-500">{t('انشر فقط آراء حقيقية لزبائنك. يظهر الرأي باللغة التي كتبته بها في كل اللغات، إلا إذا كتبت آراء بلغة الصفحة فتظهر هي وحدها.')}</p>
    </>
  );
}

function FaqForm({ section, set, edit, ready }: FormProps<FaqSection>) {
  const t = useT();
  return (
    <>
      <TranslatedField label={t('العنوان')} value={section.title} onChange={(title) => set({ title })} max={80} placeholder={ready.faq} />
      {section.items.length === 0 ? <Note>{t('تظهر الآن الأسئلة الجاهزة عن الدفع والتوصيل والاستبدال، مترجمة. أضف أسئلتك لتظهر مكانها.')}</Note> : null}
      <Items
        items={section.items}
        onChange={(update) => edit((s) => ({ ...s, items: update(s.items) }))}
        empty={{ q: {}, a: {} }}
        max={HOME_LIMITS.faq}
        add={t('إضافة سؤال')}
      >
        {(item, update) => (
          <>
            <TranslatedField label={t('السؤال')} value={item.q} onChange={(q) => update({ q })} max={160} />
            <TranslatedField label={t('الجواب')} value={item.a} onChange={(a) => update({ a })} rows={3} max={800} />
          </>
        )}
      </Items>
    </>
  );
}

function VideoForm({ section, set, edit, ready }: FormProps<VideoSection>) {
  const t = useT();
  return (
    <>
      <TranslatedField label={t('العنوان')} value={section.title} onChange={(title) => set({ title })} max={80} placeholder={ready.videos} />
      <VideoUploader value={section.videos} onChange={(update) => edit((s) => ({ ...s, videos: update(s.videos) }))} max={HOME_LIMITS.videos} />
      <Choice
        label={t('شكل الفيديو')}
        value={section.shape}
        options={[
          ['tall', t('طولي، مثل تيك توك')],
          ['wide', t('عريض، مثل يوتيوب')],
        ]}
        onChange={(shape) => set({ shape })}
      />
    </>
  );
}

function MarqueeForm({ section, set, ready }: FormProps<MarqueeSection>) {
  const t = useT();
  return (
    <TranslatedField
      label={t('الجمل')}
      value={section.text}
      onChange={(text) => set({ text })}
      rows={4}
      max={600}
      placeholder={ready.announcement.split('•').map((phrase) => `✦ ${phrase.trim()}`).join('\n')}
      hint={t('جملة في كل سطر. إذا تركته فارغاً تظهر جمل الشريط العلوي الجاهزة.')}
    />
  );
}

function TextForm({ section, set, ready }: FormProps<TextSection>) {
  const t = useT();
  return (
    <>
      <TranslatedField label={t('العنوان')} value={section.title} onChange={(title) => set({ title })} max={120} placeholder={ready.ctaTitle} />
      <TranslatedField label={t('النص')} value={section.text} onChange={(text) => set({ text })} rows={3} max={800} placeholder={ready.ctaText} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TranslatedField label={t('نص الزر، اختياري')} value={section.button} onChange={(button) => set({ button })} max={30} placeholder={ready.cta} />
        <LinkField value={section.link} onChange={(link) => set({ link })} />
      </div>
      <Choice
        label={t('الخلفية')}
        value={section.style}
        options={[
          ['band', t('شريط بلون المتجر')],
          ['plain', t('بيضاء')],
        ]}
        onChange={(style) => set({ style })}
      />
    </>
  );
}

function CountdownForm({ section, set, ready }: FormProps<CountdownSection>) {
  const t = useT();
  const mounted = useMounted();
  const id = useId();
  const ended = mounted && section.ends !== '' && Date.parse(section.ends) <= Date.now();
  return (
    <>
      <Field label={t('ينتهي العرض في')} htmlFor={id} hint={t('بعد هذا الوقت يختفي العدّاد وحده.')}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-56">
            <Input
              id={id}
              type="datetime-local"
              dir="ltr"
              value={mounted ? localTime(section.ends) : ''}
              onChange={(e) => set({ ends: e.target.value ? new Date(e.target.value).toISOString() : '' })}
            />
          </div>
          {[24, 72, 168].map((hours) => (
            <Button key={hours} variant="outline" size="sm" onClick={() => set({ ends: new Date(Date.now() + hours * HOUR).toISOString() })}>
              {hours === 24 ? t('بعد 24 ساعة') : t('بعد {value} أيام', { value: hours / 24 })}
            </Button>
          ))}
        </div>
      </Field>
      {ended ? <p className="text-sm text-amber-700">{t('هذا الوقت مضى، فالعدّاد لا يظهر الآن.')}</p> : null}
      <TranslatedField label={t('النص بجانب العدّاد')} value={section.title} onChange={(title) => set({ title })} max={60} placeholder={ready.countdown} />
    </>
  );
}

function StepsForm({ section, set, ready }: FormProps<StepsSection>) {
  const t = useT();
  return (
    <>
      <TranslatedField label={t('العنوان')} value={section.title} onChange={(title) => set({ title })} max={80} placeholder={ready.steps} />
      <Note>{t('الخطوات جاهزة ومترجمة: تملأ الاستمارة ← نتصل بك للتأكيد ← نشحن طلبك ← تستلمه وتدفع عند الباب.')}</Note>
    </>
  );
}

/** The settings of one section. `onChange` applies an update to the latest version of the section. */
export function SectionForm({
  section,
  onChange,
  products,
  ready,
}: {
  section: HomeSection;
  onChange: (update: (section: HomeSection) => HomeSection) => void;
  products: HomeProduct[];
  ready: ReadyTexts;
}) {
  const set = (fields: Partial<HomeSection>) => onChange((prev) => ({ ...prev, ...fields }) as HomeSection);
  // The update is given the section of this form's own type: its id and type never change.
  const edit = onChange as (update: (section: never) => HomeSection) => void;
  const props = { set, edit, products, ready };
  switch (section.type) {
    case 'hero':
      return <HeroForm section={section} {...props} />;
    case 'slideshow':
      return <SlideshowForm section={section} {...props} />;
    case 'trust':
      return <TrustForm section={section} {...props} />;
    case 'products':
      return <ProductsForm section={section} {...props} />;
    case 'imageText':
      return <ImageTextForm section={section} {...props} />;
    case 'banners':
      return <BannersForm section={section} {...props} />;
    case 'features':
      return <FeaturesForm section={section} {...props} />;
    case 'reviews':
      return <ReviewsForm section={section} {...props} />;
    case 'faq':
      return <FaqForm section={section} {...props} />;
    case 'video':
      return <VideoForm section={section} {...props} />;
    case 'marquee':
      return <MarqueeForm section={section} {...props} />;
    case 'text':
      return <TextForm section={section} {...props} />;
    case 'countdown':
      return <CountdownForm section={section} {...props} />;
    case 'steps':
      return <StepsForm section={section} {...props} />;
  }
}
