import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '../globals.css';
import { plex } from '@/lib/fonts';

export const metadata: Metadata = {
  title: { default: 'لوحة التحكم', template: '%s | لوحة التحكم' },
  robots: { index: false, follow: false },
};

export default function AdminRootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" data-scroll-behavior="smooth" className={plex.variable}>
      <body className="min-h-dvh bg-zinc-50 font-sans text-zinc-900">{children}</body>
    </html>
  );
}
