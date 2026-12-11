'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { useT } from '@/i18n/admin/client';

/** Shows the page again every few seconds while it is in front (the live view), and says when it was updated. */
export function AutoRefresh({ seconds = 20 }: { seconds?: number }) {
  const router = useRouter();
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [updated, setUpdated] = useState(() => new Date());

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      startTransition(() => {
        router.refresh();
        setUpdated(new Date());
      });
    };
    const timer = window.setInterval(refresh, seconds * 1000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [router, seconds]);

  const time = new Intl.DateTimeFormat(t.locale === 'ar' ? 'ar-MA-u-nu-latn' : t.locale, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(updated);
  return (
    <p className="flex items-center gap-2 text-xs text-zinc-500" aria-live="off">
      <span className="relative flex size-2" aria-hidden>
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
      </span>
      {pending
        ? t('جارٍ التحديث…')
        : t('يتحدّث تلقائياً كل {n} ثانية · آخر تحديث {time}', { n: seconds, time: <span suppressHydrationWarning>{time}</span> })}
    </p>
  );
}
