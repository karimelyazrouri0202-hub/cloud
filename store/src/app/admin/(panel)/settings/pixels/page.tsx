import { asc, desc } from 'drizzle-orm';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader, Panel } from '@/components/admin/ui';
import { SubmitButton } from '@/components/submit-button';
import { Badge, buttonClass } from '@/components/ui';
import { getDb } from '@/db';
import { pixels } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { countryName, flag } from '@/lib/countries';
import { PLATFORMS } from '@/lib/pixel-platforms';
import { MANAGERS } from '@/lib/roles';
import { cn } from '@/lib/utils';
import { createPixelAction, togglePixelAction } from './actions';
import { pixelChoices } from './choices';
import { PixelForm } from './pixel-form';
import { PlatformBadge, ServerStatus } from './pixel-ui';
import { getT } from '@/i18n/admin/server';
import { msg } from '@/i18n/admin/msg';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('البكسل والتتبع') };
}

const EVENTS = [
  { when: msg('زيارة أي صفحة'), meta: 'PageView', google: 'page_view' },
  { when: msg('فتح صفحة منتج'), meta: 'ViewContent', google: 'view_item' },
  { when: msg('بدء تعبئة نموذج الطلب'), meta: 'InitiateCheckout', google: 'begin_checkout' },
  { when: msg('إرسال الطلب، بقيمته وعملته'), meta: 'Purchase', google: 'conversion' },
];

export default async function PixelsPage() {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const db = await getDb();
  const [rows, choices] = await Promise.all([
    db.select().from(pixels).orderBy(desc(pixels.active), asc(pixels.id)),
    pixelChoices(),
  ]);
  const activeCount = rows.filter((p) => p.active).length;

  return (
    <>
      <PageHeader
        title={t('البكسل والتتبع')}
        description={
          rows.length
            ? t('{length} بكسل، منها {activeCount} مفعّلة. تصل أحداث المتجر إلى منصات الإعلانات لتحسين حملاتك.', { length: rows.length, activeCount })
            : t('أضف بكسل فيسبوك وتيك توك وجوجل، فتصل زيارات المتجر وطلباته إلى منصات الإعلانات لتحسين حملاتك.')
        }
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {rows.length === 0 ? (
            <EmptyState>{t('لا يوجد بكسل بعد. أضف أول بكسل من النموذج.')}</EmptyState>
          ) : (
            <div className="relative overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
              <table className="w-full min-w-[600px] text-sm">
                <thead className="border-b border-zinc-100 text-xs text-zinc-500">
                  <tr>
                    <th className="px-4 py-3 text-start font-medium">{t('البكسل')}</th>
                    <th className="px-4 py-3 text-start font-medium">{t('يعمل في')}</th>
                    <th className="px-4 py-3 text-start font-medium">{t('الطلبات من السيرفر')}</th>
                    <th className="px-4 py-3">
                      <span className="sr-only">{t('إجراءات')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {rows.map((pixel) => (
                    <tr key={pixel.id} className={cn('align-top', !pixel.active && 'text-zinc-400')}>
                      <td className="px-4 py-3">
                        <Link href={`/admin/settings/pixels/${pixel.id}`} className="group flex items-start gap-2.5">
                          <PlatformBadge platform={pixel.platform} className={cn(!pixel.active && 'opacity-50')} />
                          <span className="min-w-0">
                            <span className="block font-semibold group-hover:underline">
                              {pixel.name ?? t(PLATFORMS[pixel.platform].label)}
                            </span>
                            <span dir="ltr" className="block font-mono text-xs text-zinc-500 rtl:text-right">
                              {pixel.pixelId}
                              {pixel.conversionLabel ? `/${pixel.conversionLabel}` : ''}
                            </span>
                            {!pixel.active ? <Badge className="mt-1 bg-zinc-100 text-zinc-500 ring-zinc-500/20">{t('موقوف')}</Badge> : null}
                            {pixel.platform === 'google' && !pixel.conversionLabel ? (
                              <Badge className="mt-1 bg-amber-50 text-amber-900 ring-amber-600/20">{t('بدون تسمية تحويل')}</Badge>
                            ) : null}
                          </span>
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="block" title={pixel.countries.map((c) => countryName(c, t.locale)).join(t('، '))}>
                          {pixel.countries.length === 0
                            ? t('كل الدول')
                            : pixel.countries.length <= 3
                              ? pixel.countries.map((c) => `${flag(c)} ${countryName(c, t.locale)}`).join(t('، '))
                              : `${pixel.countries.slice(0, 6).map(flag).join(' ')}${pixel.countries.length > 6 ? ` +${pixel.countries.length - 6}` : ''}`}
                        </span>
                        <span className="mt-1 block text-zinc-500">
                          {pixel.productIds.length === 0
                            ? t('كل المنتجات')
                            : pixel.productIds.map((id) => choices.productName.get(id) ?? `#${id}`).join(t('، '))}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <ServerStatus pixel={pixel} t={t} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <Link href={`/admin/settings/pixels/${pixel.id}`} className={buttonClass('ghost', 'sm')}>
                            {t('تعديل')}
                          </Link>
                          <form action={togglePixelAction}>
                            <input type="hidden" name="id" value={pixel.id} />
                            <SubmitButton variant={pixel.active ? 'outline' : 'soft'} size="sm" className="min-w-16">
                              {pixel.active ? t('إيقاف') : t('تفعيل')}
                            </SubmitButton>
                          </form>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <Panel title={t('الأحداث التي تُرسل تلقائياً')}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead className="text-xs text-zinc-500">
                  <tr>
                    <th className="pb-2 text-start font-medium">{t('عندما يقوم الزائر بـ')}</th>
                    <th className="pb-2 text-start font-medium">{t('فيسبوك وتيك توك')}</th>
                    <th className="pb-2 text-start font-medium">{t('جوجل')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {EVENTS.map((e) => (
                    <tr key={e.meta}>
                      <td className="py-2">{t(e.when)}</td>
                      <td className="py-2 font-mono text-xs" dir="ltr">
                        {e.meta}
                      </td>
                      <td className="py-2 font-mono text-xs" dir="ltr">
                        {e.google}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="mt-4 list-disc space-y-1.5 ps-5 text-xs leading-relaxed text-zinc-500">
              <li>{t('القيمة تُرسل بعملة دولة الزبون، مع رقم المنتج واسمه وعدد القطع.')}</li>
              <li>{t('إعادة إرسال الطلب أو تحديث صفحة الشكر لا يُحسب مرتين.')}</li>
              <li>{t('بكسل محدد بمنتجات يعمل فقط في صفحات هذه المنتجات وطلباتها.')}</li>
            </ul>
          </Panel>
        </div>

        <Panel title={t('إضافة بكسل')} className="lg:self-start">
          <PixelForm
            action={createPixelAction}
            values={{
              platform: 'meta',
              pixelId: '',
              name: '',
              conversionLabel: '',
              testEventCode: '',
              countries: [],
              productIds: [],
              active: true,
              tokenEnd: null,
            }}
            countries={choices.countries}
            products={choices.products}
            submitLabel={t('إضافة البكسل')}
          />
        </Panel>
      </div>
    </>
  );
}
