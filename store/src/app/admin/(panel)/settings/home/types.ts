import type { Locale } from '@/db/schema';
import type { OtherProduct } from '../../products/page-editor';

/** A product of the store in the editor's pickers and link suggestions. */
export type HomeProduct = OtherProduct & { slug: string };

/** A country of the preview: its storefront language and its name in the menu. */
export type PreviewMarket = { country: string; locale: Locale; label: string };

/** The store's ready texts in Arabic, shown in grey in the empty fields that use them. */
export type ReadyTexts = {
  announcement: string;
  badge: string;
  title: string;
  subtitle: string;
  cta: string;
  products: string;
  productsSubtitle: string;
  trust: { icon: string; title: string; text: string }[];
  features: string;
  reviews: string;
  faq: string;
  videos: string;
  steps: string;
  countdown: string;
  ctaTitle: string;
  ctaText: string;
};
