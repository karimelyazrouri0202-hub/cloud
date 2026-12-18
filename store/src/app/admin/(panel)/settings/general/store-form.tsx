'use client';

import { Check, ExternalLink } from 'lucide-react';
import { useState, useTransition, type FormEvent } from 'react';
import { ImageField } from '@/components/admin/media-fields';
import { Panel } from '@/components/admin/ui';
import { SOCIAL_NAMES, SocialIcon } from '@/components/social-icons';
import { Spinner } from '@/components/submit-button';
import { Button, buttonClass, Field, Input } from '@/components/ui';
import type { ContentLocale } from '@/db/schema';
import { localeDir } from '@/i18n/config';
import { tr } from '@/i18n/format';
import { brandShades, COLOR_PATTERN } from '@/lib/product-page';
import { SOCIAL_NETWORKS, type SocialNetwork, type StoreInfo } from '@/lib/store-settings';
import { cn } from '@/lib/utils';
import {TextLanguage, TranslatedField } from '../../products/page-editor';
import { saveStoreInfoAction } from './actions';
import { useT } from '@/i18n/admin/client';
import { msg } from '@/i18n/admin/msg';
import { tabName } from '@/i18n/admin/names';

/** The store's own green (globals.css), shown when no color is chosen. */
const DEFAULT_SHADES: Record<string, string> = { 50: '#ecfdf5', 600: '#059669', 700: '#047857' };

const COLORS: { value: string; name: string }[] = [
  { value: '', name: msg('الأخضر، اللون الأصلي للمتجر') },
  { value: '#2563eb', name: msg('أزرق') },
  { value: '#4f46e5', name: msg('نيلي') },
  { value: '#7c3aed', name: msg('بنفسجي') },
  { value: '#db2777', name: msg('وردي') },
  { value: '#dc2626', name: msg('أحمر') },
  { value: '#ea580c', name: msg('برتقالي') },
  { value: '#0d9488', name: msg('فيروزي') },
  { value: '#18181b', name: msg('أسود') },
];

const SOCIAL_PLACEHOLDERS: Record<SocialNetwork, string> = {
  facebook: 'https://facebook.com/…',
  instagram: 'https://instagram.com/…',
  tiktok: 'https://tiktok.com/@…',
  youtube: 'https://youtube.com/@…',
};

export function StoreForm({
  initial,
  languages,
  readyAbout,
  fixed,
}: {
  initial: StoreInfo;
  /** Language tabs of the name and of the words about the store. */
  languages: ContentLocale[];
  /** The store's ready words about it, shown when none are written. */
  readyAbout: string;
  /** Settings that do not change here, shown for information. */
  fixed: { currency: string; timeZone: string };
}) {
  const t = useT();
  const [store, setStore] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [language, setLanguage] = useState<ContentLocale>(languages[0] ?? 'ar');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(store) !== JSON.stringify(saved);
  const set = (patch: Partial<StoreInfo>) => {
    setStore((current) => ({ ...current, ...patch }));
    setMessage(null);
  };
  const customColor = store.color !== '' && !COLORS.some((c) => c.value === store.color);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await saveStoreInfoAction(JSON.stringify(store));
      if (result.ok) {
        setStore(result.store);
        setSaved(result.store);
        setMessage({ ok: true, text: t('تم الحفظ. التغييرات ظاهرة الآن في المتجر.') });
      } else {
        setMessage({ ok: false, text: result.error });
      }
    });
  }

  return (
    <form onSubmit={onSubmit}>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="min-w-0 space-y-6">
          <Panel title={t('الاسم والنبذة')}>
            {/* One row that scrolls sideways: a store in many countries has many languages. */}
            <div
              role="tablist"
              aria-label={t('لغة النصوص')}
              className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-zinc-200/60 p-1 text-sm [scrollbar-width:thin]"
            >
              {languages.map((code) => (
                <button
                  key={code}
                  type="button"
                  role="tab"
                  aria-selected={language === code}
                  onClick={() => setLanguage(code)}
                  className={cn(
                    'shrink-0 rounded-lg px-3 py-1 font-medium whitespace-nowrap transition',
                    language === code ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800',
                  )}
                >
                  {tabName(t, code)}
                </button>
              ))}
            </div>
            <TextLanguage value={language}>
              <div className="space-y-4">
                <TranslatedField
                  label={t('اسم المتجر')}
                  value={store.name}
                  onChange={(name) => set({ name })}
                  max={60}
                  hint={t('في أعلى المتجر وأسفله، وفي عنوان الصفحات ورسائل واتساب. لغة بدون اسم تأخذ اسم لغة أخرى.')}
                />
                <TranslatedField
                  label={t('نبذة عن المتجر')}
                  value={store.about}
                  onChange={(about) => set({ about })}
                  rows={3}
                  max={300}
                  placeholder={readyAbout}
                  hint={t('في أسفل كل الصفحات. فارغة = النص الجاهز المترجم.')}
                />
              </div>
            </TextLanguage>
          </Panel>

          <Panel title={t('الشعار واللون')}>
            <div className="grid gap-6 sm:grid-cols-2">
              <div className="space-y-3">
                <ImageField
                  label={t('الشعار، اختياري')}
                  hint={t('صورة PNG بخلفية شفافة تظهر أفضل. بدون شعار: الحرف الأول من الاسم على لون المتجر.')}
                  value={store.logo}
                  onChange={(logo) => set({ logo })}
                  maxSide={600}
                />
                {store.logo ? (
                  <label className="flex items-start gap-2 text-sm text-zinc-700">
                    <input
                      type="checkbox"
                      checked={store.logoOnly}
                      onChange={(e) => set({ logoOnly: e.target.checked })}
                      className="mt-0.5 size-4 shrink-0 accent-brand-600"
                    />
                    {t('الشعار فيه اسم المتجر: لا يُكتب الاسم بجانبه')}
                  </label>
                ) : null}
                <label className="flex items-start gap-2 text-sm text-zinc-700">
                  <input
                    type="checkbox"
                    checked={store.logoCentered}
                    onChange={(e) => set({ logoCentered: e.target.checked })}
                    className="mt-0.5 size-4 shrink-0 accent-brand-600"
                  />
                  {t('الشعار في وسط الشريط العلوي على الهاتف')}
                </label>
              </div>
              <fieldset className="min-w-0">
                <legend className="text-sm font-medium text-zinc-700">{t('لون المتجر')}</legend>
                <p className="text-xs text-zinc-500">{t('للأزرار والأسعار والأشرطة الملونة. لكل منتج أن يكون له لونه في صفحته.')}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {COLORS.map((c) => {
                    const selected = store.color === c.value;
                    return (
                      <button
                        key={c.value || 'default'}
                        type="button"
                        title={t(c.name)}
                        aria-label={t(c.name)}
                        aria-pressed={selected}
                        onClick={() => set({ color: c.value })}
                        className={cn(
                          'grid size-9 place-items-center rounded-full ring-offset-2 transition',
                          selected ? 'ring-2 ring-zinc-900' : 'hover:ring-2 hover:ring-zinc-300',
                        )}
                        style={{ background: c.value || DEFAULT_SHADES[600] }}
                      >
                        {selected ? <Check className="size-4 text-white" /> : null}
                      </button>
                    );
                  })}
                  <label
                    title={t('لون آخر')}
                    className={cn(
                      'relative grid size-9 cursor-pointer place-items-center overflow-hidden rounded-full ring-offset-2 transition',
                      customColor ? 'ring-2 ring-zinc-900' : 'hover:ring-2 hover:ring-zinc-300',
                    )}
                    style={{
                      background: customColor ? store.color : 'conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #3b82f6, #a855f7, #ef4444)',
                    }}
                  >
                    <input
                      type="color"
                      aria-label={t('لون آخر')}
                      value={COLOR_PATTERN.test(store.color) ? store.color : DEFAULT_SHADES[600]}
                      onChange={(e) => set({ color: e.target.value })}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    />
                    {customColor ? <Check className="size-4 text-white" /> : null}
                  </label>
                </div>
                <Input
                  aria-label={t('رمز اللون')}
                  dir="ltr"
                  maxLength={7}
                  placeholder={DEFAULT_SHADES[600]}
                  value={store.color}
                  onChange={(e) => set({ color: e.target.value.trim() })}
                  aria-invalid={store.color !== '' && !COLOR_PATTERN.test(store.color)}
                  className="mt-3 w-32 font-mono text-sm"
                />
                {store.color !== '' && !COLOR_PATTERN.test(store.color) ? (
                  <p className="mt-1.5 text-xs font-medium text-rose-600">{t('اكتب اللون بهذا الشكل: #2563eb')}</p>
                ) : null}
              </fieldset>
            </div>
          </Panel>

          <Panel title={t('التواصل')}>
            <p className="mb-4 text-sm text-zinc-500">
              {t('في أسفل كل الصفحات، وزر واتساب في صفحة الشكر. اترك الخانة فارغة لإخفائها عن الزبائن.')}
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('واتساب')} htmlFor="whatsapp" hint={t('مع رمز الدولة، مثل +212612345678')}>
                <Input
                  id="whatsapp"
                  dir="ltr"
                  inputMode="tel"
                  autoComplete="off"
                  placeholder="+212612345678"
                  value={store.whatsapp}
                  onChange={(e) => set({ whatsapp: e.target.value })}
                />
              </Field>
              <Field label={t('الهاتف')} htmlFor="phone">
                <Input
                  id="phone"
                  dir="ltr"
                  inputMode="tel"
                  autoComplete="off"
                  placeholder="+212522000000"
                  value={store.phone}
                  onChange={(e) => set({ phone: e.target.value })}
                />
              </Field>
              <Field label={t('البريد الإلكتروني')} htmlFor="email" className="sm:col-span-2">
                <Input
                  id="email"
                  type="email"
                  dir="ltr"
                  autoComplete="off"
                  placeholder="contact@example.com"
                  value={store.email}
                  onChange={(e) => set({ email: e.target.value })}
                />
              </Field>
            </div>
          </Panel>

          <Panel title={t('حسابات التواصل الاجتماعي')}>
            <p className="mb-4 text-sm text-zinc-500">{t('أيقونات في أسفل المتجر تفتح صفحاتك. الصق رابط كل صفحة كاملاً.')}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {SOCIAL_NETWORKS.map((network) => (
                <div key={network} className="flex items-center gap-2">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-zinc-100 text-zinc-700" title={SOCIAL_NAMES[network]}>
                    <SocialIcon network={network} />
                  </span>
                  <Input
                    type="url"
                    dir="ltr"
                    aria-label={SOCIAL_NAMES[network]}
                    placeholder={SOCIAL_PLACEHOLDERS[network]}
                    value={store.social[network]}
                    onChange={(e) => set({ social: { ...store.social, [network]: e.target.value } })}
                  />
                </div>
              ))}
            </div>
          </Panel>

          <Panel title={t('ثابت في المتجر')}>
            <dl className="grid gap-5 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-zinc-500">{t('العملة الأساسية')}</dt>
                <dd className="mt-0.5 font-semibold text-zinc-900">{fixed.currency}</dd>
                <dd className="mt-1 text-xs leading-relaxed text-zinc-500">
                  {t('تُكتب بها أسعار المنتجات وتكاليفها، وتُحوَّل إلى عملة كل دولة. لا تتغير من هنا لأن كل المبالغ المحفوظة مكتوبة بها.')}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500">{t('توقيت لوحة التحكم')}</dt>
                <dd className="mt-0.5 font-semibold text-zinc-900">
                  <span dir="ltr">{fixed.timeZone}</span>
                </dd>
                <dd className="mt-1 text-xs leading-relaxed text-zinc-500">{t('توقيت التواريخ والتقارير والطلبات المرسلة إلى Google Sheets.')}</dd>
              </div>
            </dl>
          </Panel>
        </div>

        <aside className="space-y-3 xl:sticky xl:top-8">
          <p className="text-sm font-semibold text-zinc-700">{t('معاينة')}</p>
          <Preview store={store} language={language} />
          <a href="/" target="_blank" className={buttonClass('outline', 'sm', 'w-full')}>
            <ExternalLink className="size-4" />
            {t('فتح المتجر')}
          </a>
        </aside>
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex flex-wrap items-center justify-end gap-3">
          {message ? (
            <p role="status" className={cn('me-auto text-sm font-medium', message.ok ? 'text-emerald-700' : 'text-rose-600')}>
              {message.text}
            </p>
          ) : dirty ? (
            <p className="me-auto text-sm text-amber-700">{t('تغييرات غير محفوظة')}</p>
          ) : null}
          {dirty && !pending ? (
            <Button
              variant="ghost"
              onClick={() => {
                setStore(saved);
                setMessage(null);
              }}
            >
              {t('تراجع')}
            </Button>
          ) : null}
          <Button type="submit" disabled={pending || !dirty}>
            {pending ? <Spinner /> : null}
            {pending ? t('جاري الحفظ…') : t('حفظ')}
          </Button>
        </div>
      </div>
    </form>
  );
}

/** The top of the store, a product and its button, with the chosen name, logo and color. */
function Preview({ store, language }: { store: StoreInfo; language: ContentLocale }) {
  const t = useT();
  const shades = brandShades(store.color) ?? DEFAULT_SHADES;
  const name = tr(store.name, language);
  const social = SOCIAL_NETWORKS.filter((network) => store.social[network].trim());
  return (
    <div dir={localeDir(language)} className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
      <div className="flex h-14 items-center border-b border-zinc-100 px-4">
        <span className="flex min-w-0 items-center gap-2 font-bold text-zinc-900">
          {store.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={store.logo} alt="" className="h-8 w-auto max-w-[8rem] object-contain" />
          ) : (
            <span className="grid size-8 shrink-0 place-items-center rounded-lg text-sm text-white" style={{ background: shades[600] }}>
              {name.charAt(0)}
            </span>
          )}
          {store.logo && store.logoOnly ? null : <span className="truncate">{name}</span>}
        </span>
      </div>
      <div className="space-y-3 p-4">
        <div className="aspect-[4/3] rounded-xl bg-zinc-100" />
        <div className="h-2.5 w-2/3 rounded-full bg-zinc-200" />
        <div className="flex items-center gap-2">
          <span className="text-lg font-bold" style={{ color: shades[700] }}>
            199
          </span>
          <span className="rounded-md px-1.5 py-0.5 text-xs font-semibold" style={{ background: shades[50], color: shades[700] }}>
            -30%
          </span>
        </div>
        <span className="block rounded-xl py-2.5 text-center text-sm font-semibold text-white" style={{ background: shades[600] }}>
          {t('اطلب الآن')}
        </span>
      </div>
      {social.length > 0 ? (
        <div className="flex items-center justify-center gap-3 border-t border-zinc-100 bg-zinc-50 py-3 text-zinc-500">
          {social.map((network) => (
            <SocialIcon key={network} network={network} className="size-4" />
          ))}
        </div>
      ) : null}
    </div>
  );
}
