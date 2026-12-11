import { eq } from 'drizzle-orm';
import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConfirmSubmit } from '@/components/admin/buttons';
import { PageHeader, Panel } from '@/components/admin/ui';
import { Badge } from '@/components/ui';
import { getDb } from '@/db';
import { pixels } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { PLATFORMS, tokenEnd } from '@/lib/pixel-platforms';
import { MANAGERS } from '@/lib/roles';
import { formatDateTime } from '@/lib/utils';
import { deletePixelAction, updatePixelAction } from '../actions';
import { pixelChoices } from '../choices';
import { PixelForm } from '../pixel-form';
import { PlatformBadge, ServerStatus } from '../pixel-ui';

export const metadata: Metadata = { title: 'إعدادات البكسل' };

export default async function PixelPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin(MANAGERS);
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  const db = await getDb();
  const [pixel] = await db.select().from(pixels).where(eq(pixels.id, id)).limit(1);
  if (!pixel) notFound();
  const choices = await pixelChoices();
  const platform = PLATFORMS[pixel.platform];

  return (
    <>
      <Link href="/admin/settings/pixels" className="mb-3 inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900">
        <ArrowRight className="size-4" />
        البكسل والتتبع
      </Link>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            <PlatformBadge platform={pixel.platform} />
            {pixel.name ?? platform.label}
            {!pixel.active ? <Badge className="bg-zinc-100 text-zinc-500 ring-zinc-500/20">موقوف</Badge> : null}
          </span>
        }
        description={`${platform.label} · المعرّف ${pixel.pixelId} · أضيف ${formatDateTime(pixel.createdAt)}`}
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Panel title="إعدادات البكسل" className="lg:col-span-2">
          <PixelForm
            action={updatePixelAction}
            values={{
              id: pixel.id,
              platform: pixel.platform,
              pixelId: pixel.pixelId,
              name: pixel.name ?? '',
              conversionLabel: pixel.conversionLabel ?? '',
              testEventCode: pixel.testEventCode ?? '',
              countries: pixel.countries,
              productIds: pixel.productIds,
              active: pixel.active,
              tokenEnd: tokenEnd(pixel.accessToken),
            }}
            countries={choices.countries}
            products={choices.products}
            submitLabel="حفظ"
          />
        </Panel>
        <div className="space-y-6 lg:self-start">
          {platform.server ? (
            <Panel title="الطلبات من السيرفر">
              <ServerStatus pixel={pixel} />
              <p className="mt-3 text-xs leading-relaxed text-zinc-500">
                {pixel.accessToken
                  ? 'بعد كل طلب جديد يظهر هنا هل وصل إلى المنصة، أو رسالة الخطأ التي أرجعتها.'
                  : 'أضف رمز الوصول في الإعدادات ليصل كل طلب من السيرفر أيضاً، حتى إذا حجب المتصفح البكسل.'}
              </p>
            </Panel>
          ) : null}
          <Panel title="حذف البكسل">
            <p className="mb-3 text-sm text-zinc-600">تتوقف أحداث هذا البكسل فوراً. لإيقافه مؤقتاً، أزل علامة «البكسل مفعّل» بدلاً من الحذف.</p>
            <form action={deletePixelAction}>
              <input type="hidden" name="id" value={pixel.id} />
              <ConfirmSubmit message="حذف هذا البكسل؟" variant="danger" size="md" className="w-full">
                حذف البكسل
              </ConfirmSubmit>
            </form>
          </Panel>
        </div>
      </div>
    </>
  );
}
