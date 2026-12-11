import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '../globals.css';
import { AdminI18nProvider } from '@/i18n/admin/client';
import { adminDir } from '@/i18n/admin/config';
import { messagesFor } from '@/i18n/admin/messages';
import { getAdminLocale, getT } from '@/i18n/admin/server';
import { plex } from '@/lib/fonts';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  const panel = t('لوحة التحكم');
  return { title: { default: panel, template: `%s | ${panel}` }, robots: { index: false, follow: false } };
}

export default async function AdminRootLayout({ children }: { children: ReactNode }) {
  // Each team member reads the panel in their own language (Arabic, French, English or Spanish).
  const locale = await getAdminLocale();
  return (
    <html lang={locale} dir={adminDir(locale)} data-scroll-behavior="smooth" className={plex.variable}>
      <body className="min-h-dvh bg-zinc-50 font-sans text-zinc-900">
        <AdminI18nProvider locale={locale} messages={messagesFor(locale)}>
          {children}
        </AdminI18nProvider>
      </body>
    </html>
  );
}
