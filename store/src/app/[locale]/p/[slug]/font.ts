import { Poppins } from 'next/font/google';

/** Round, bold letters for the product pages in languages written in Latin letters (not downloaded by the others). */
export const poppins = Poppins({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-poppins',
  display: 'swap',
  preload: false,
});

/** Languages whose letters are all in the font. */
export const POPPINS_LOCALES = ['en', 'fr', 'es', 'pt', 'tr', 'id', 'ms', 'sw'];
