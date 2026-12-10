'use client';

import { useEffect, useSyncExternalStore } from 'react';

const noSubscribe = () => () => {};

/**
 * On the pages of the home page editor's preview: links do not leave the page (except to a part of it), and a
 * click on a section or on the announcement bar opens its settings in the editor around the preview.
 */
export function PreviewGuard({ mode }: { mode: 'draft' | 'live' }) {
  // False on the server; true when the preview was opened in its own tab rather than inside the editor.
  const alone = useSyncExternalStore(noSubscribe, () => window.parent === window, () => false);

  useEffect(() => {
    const click = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const part = target?.closest('[data-section-id]');
      if (part && window.parent !== window) {
        window.parent.postMessage({ type: 'store-preview:select', section: part.getAttribute('data-section-id') }, window.location.origin);
      }
      const link = target?.closest('a[href]');
      if (link && !link.getAttribute('href')?.startsWith('#')) event.preventDefault();
    };
    const submit = (event: SubmitEvent) => event.preventDefault();
    document.addEventListener('click', click, true);
    document.addEventListener('submit', submit, true);
    return () => {
      document.removeEventListener('click', click, true);
      document.removeEventListener('submit', submit, true);
    };
  }, []);

  if (!alone || mode !== 'draft') return null;
  return (
    <div lang="ar" dir="rtl" className="fixed start-4 bottom-4 z-50 rounded-full bg-zinc-900/90 px-4 py-2 text-sm font-medium text-white shadow-lg">
      معاينة تغييراتك قبل النشر · الروابط معطلة هنا
    </div>
  );
}
