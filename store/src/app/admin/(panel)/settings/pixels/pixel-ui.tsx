import { Badge } from '@/components/ui';
import type { Pixel, PixelPlatform } from '@/db/schema';
import { PLATFORMS } from '@/lib/pixel-platforms';
import { cn, timeAgo } from '@/lib/utils';
import type { T } from '@/i18n/admin/translate';

/** "Meta", "TikTok", "Google" in the platform's color. */
export function PlatformBadge({ platform, className }: { platform: PixelPlatform; className?: string }) {
  return (
    <span className={cn('inline-flex h-6 shrink-0 items-center rounded-md px-2 text-xs font-bold', PLATFORMS[platform].badge, className)}>
      {PLATFORMS[platform].short}
    </span>
  );
}

/**
 * Whether orders also reach the platform from the server, and how the last one went. The page passes its `t`: the
 * pixel form (a client component) imports this file too, so it must not import the server translations.
 */
export function ServerStatus({ pixel, t }: { pixel: Pick<Pixel, 'platform' | 'accessToken' | 'testEventCode' | 'serverSentAt' | 'serverError'>; t: T }) {
  if (!PLATFORMS[pixel.platform].server) return <span className="text-xs text-zinc-400">{t('غير متاح لهذه المنصة')}</span>;
  if (!pixel.accessToken) {
    return <Badge className="bg-zinc-100 text-zinc-500 ring-zinc-500/20">{t('غير مفعّل')}</Badge>;
  }
  return (
    <span className="flex flex-col items-start gap-1">
      <span className="flex flex-wrap items-center gap-1">
        {!pixel.serverSentAt ? (
          <Badge className="bg-sky-50 text-sky-800 ring-sky-600/20">{t('مفعّل')}</Badge>
        ) : pixel.serverError ? (
          <Badge className="bg-rose-50 text-rose-700 ring-rose-600/20">{t('خطأ')}</Badge>
        ) : (
          <Badge className="bg-emerald-50 text-emerald-800 ring-emerald-600/20">{t('يعمل')}</Badge>
        )}
        {pixel.testEventCode ? <Badge className="bg-amber-50 text-amber-900 ring-amber-600/20">{t('وضع الاختبار')}</Badge> : null}
      </span>
      <span className="text-xs text-zinc-500">
        {!pixel.serverSentAt ? t('لم يُرسل أي طلب بعد') : t('آخر طلب: {serverSentAt}', { serverSentAt: timeAgo(pixel.serverSentAt, t.locale) })}
      </span>
      {pixel.serverSentAt && pixel.serverError ? (
        <span dir="auto" className="line-clamp-2 max-w-64 text-xs text-rose-700" title={pixel.serverError}>
          {pixel.serverError}
        </span>
      ) : null}
    </span>
  );
}
