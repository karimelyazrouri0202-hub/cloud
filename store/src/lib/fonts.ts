import { IBM_Plex_Sans_Arabic } from 'next/font/google';

/** One family for Arabic, English and French so every language looks consistent. */
export const plex = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plex',
  display: 'swap',
});
