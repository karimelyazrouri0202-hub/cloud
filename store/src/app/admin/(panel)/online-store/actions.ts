'use server';

import { z } from 'zod';
import type { LocalizedText } from '@/db/schema';
import { contentLocales } from '@/i18n/config';
import { requireAdmin } from '@/lib/auth';
import {
  ANNOUNCEMENT_MODES,
  AUTOPLAY_SECONDS,
  HOME_LIMITS,
  LINK_PATTERN,
  OVERLAYS,
  PRODUCT_COUNTS,
  SLIDE_SIZES,
  TEXT_ALIGNS,
  type Announcement,
  type HomeSection,
  type HomeSettings,
} from '@/lib/home';
import { COLOR_PATTERN, parseVideo } from '@/lib/product-page';
import { MANAGERS } from '@/lib/roles';
import { HOME_DRAFT_KEY, HOME_KEY, saveSetting } from '@/lib/settings';
import { IMAGE_URL_PATTERN } from '@/lib/utils';
import { SECTION_LABELS } from './labels';
import type { T } from '@/i18n/admin/translate';
import { getT } from '@/i18n/admin/server';

/** Translations of a text: known languages only, without the empty ones. */
const translated = z.record(z.string(), z.string().max(3000)).transform((raw) => {
  const out: LocalizedText = {};
  for (const locale of contentLocales) {
    const value = raw[locale]?.trim();
    if (value) out[locale] = value;
  }
  return out;
});
const url = z.string().trim().max(2000);
const color = z.union([z.literal(''), z.string().regex(COLOR_PATTERN)]);
const oneOf = (values: readonly number[]) => z.number().refine((n) => values.includes(n));
const productId = z.number().int().positive();
const iconItem = z.object({ icon: z.string().max(20), title: translated, text: translated });
const base = { id: z.string().regex(/^[\w-]{1,40}$/), hidden: z.boolean() };

const sectionSchema = z.discriminatedUnion('type', [
  z.object({
    ...base,
    type: z.literal('hero'),
    badge: translated,
    showBadge: z.boolean(),
    title: translated,
    text: translated,
    button: translated,
    link: url,
    stars: z.boolean(),
    image: url,
    mobileImage: url,
    wide: z.boolean(),
    product: productId.nullable(),
  }),
  z.object({
    ...base,
    type: z.literal('slideshow'),
    slides: z
      .array(z.object({ image: url, mobileImage: url, title: translated, text: translated, button: translated, link: url }))
      .max(HOME_LIMITS.slides),
    size: z.enum(SLIDE_SIZES),
    align: z.enum(TEXT_ALIGNS),
    overlay: oneOf(OVERLAYS),
    autoplay: oneOf(AUTOPLAY_SECONDS),
  }),
  z.object({ ...base, type: z.literal('trust'), items: z.array(iconItem).max(HOME_LIMITS.trust) }),
  z.object({
    ...base,
    type: z.literal('products'),
    title: translated,
    text: translated,
    products: z.array(productId).max(HOME_LIMITS.products),
    limit: oneOf(PRODUCT_COUNTS),
    layout: z.enum(['grid', 'carousel']),
    columns: z.union([z.literal(2), z.literal(3), z.literal(4)]),
  }),
  z.object({
    ...base,
    type: z.literal('imageText'),
    image: url,
    title: translated,
    text: translated,
    button: translated,
    link: url,
    side: z.enum(['start', 'end']),
  }),
  z.object({
    ...base,
    type: z.literal('banners'),
    title: translated,
    items: z.array(z.object({ image: url, title: translated, link: url })).max(HOME_LIMITS.banners),
  }),
  z.object({ ...base, type: z.literal('features'), title: translated, items: z.array(iconItem).max(HOME_LIMITS.features) }),
  z.object({
    ...base,
    type: z.literal('reviews'),
    title: translated,
    items: z
      .array(z.object({ name: z.string().trim().max(60), photo: url, rating: z.number().int().min(1).max(5), text: translated }))
      .max(HOME_LIMITS.reviews),
  }),
  z.object({ ...base, type: z.literal('faq'), title: translated, items: z.array(z.object({ q: translated, a: translated })).max(HOME_LIMITS.faq) }),
  z.object({
    ...base,
    type: z.literal('video'),
    title: translated,
    videos: z.array(url).max(HOME_LIMITS.videos),
    shape: z.enum(['tall', 'wide']),
  }),
  z.object({ ...base, type: z.literal('marquee'), text: translated }),
  z.object({
    ...base,
    type: z.literal('text'),
    title: translated,
    text: translated,
    button: translated,
    link: url,
    style: z.enum(['band', 'plain']),
  }),
  z.object({ ...base, type: z.literal('countdown'), title: translated, ends: z.string().max(40) }),
  z.object({ ...base, type: z.literal('steps'), title: translated }),
]);

const homeSchema = z.object({
  announcement: z.object({
    enabled: z.boolean(),
    messages: z.array(z.object({ text: translated, link: url })).max(HOME_LIMITS.messages),
    mode: z.enum(ANNOUNCEMENT_MODES),
    background: color,
    color,
  }),
  sections: z.array(sectionSchema).max(HOME_LIMITS.sections),
});

/** A problem to fix before publishing, with the id of the part where it is ('announcement' or a section). */
type Failure = { error: string; section?: string };
export type HomeResult = { ok: true } | ({ ok: false } & Failure);
type Result = HomeResult;

const hasText = (...texts: LocalizedText[]) => texts.some((text) => Object.keys(text).length > 0);

/**
 * Checks the links, images and videos, and drops the items left empty. `strict` (publishing): the first problem is
 * returned as an error. Otherwise (the preview while typing) a wrong value is left out, so a link typed halfway does
 * not stop the preview.
 */
function cleanHome(t: T, home: HomeSettings, strict: boolean): { home: HomeSettings } | Failure {
  const problems: Failure[] = [];
  /** Id of the part being checked: 'announcement' or a section's id. */
  let part = 'announcement';
  const problem = (error: string) => problems.push({ error, section: part });
  const check = (value: string, valid: boolean, error: string) => {
    if (!value || valid) return value;
    problem(error);
    return '';
  };
  const link = (value: string, where: string) =>
    check(value, LINK_PATTERN.test(value), t('{where}: الرابط غير صالح. اكتب مثلاً ‎#products أو ‎/p/اسم-المنتج أو رابطاً يبدأ بـ https://', { where }));
  const image = (value: string, where: string) => check(value, IMAGE_URL_PATTERN.test(value), t('{where}: رابط الصورة غير صالح', { where }));

  const { announcement } = home;
  const cleanAnnouncement: Announcement = {
    ...announcement,
    messages: announcement.messages
      .filter((message) => hasText(message.text))
      .map((message, i) => ({ ...message, link: link(message.link, t('الشريط العلوي، الرسالة {value}', { value: i + 1 })) })),
  };

  const ids = new Set<string>();
  const sections: HomeSection[] = [];
  for (const [index, section] of home.sections.entries()) {
    if (ids.has(section.id)) continue;
    ids.add(section.id);
    part = section.id;
    const where = t('{name} (القسم {value})', { name: t(SECTION_LABELS[section.type].name), value: index + 1 });
    switch (section.type) {
      case 'hero':
        sections.push({
          ...section,
          image: image(section.image, where),
          mobileImage: image(section.mobileImage, where),
          link: link(section.link, where),
        });
        break;
      case 'slideshow': {
        const slides = section.slides
          .map((slide, i) => ({
            ...slide,
            image: image(slide.image, t('{where}، الصورة {value}', { where, value: i + 1 })),
            mobileImage: image(slide.mobileImage, t('{where}، صورة الهاتف {value}', { where, value: i + 1 })),
            link: link(slide.link, t('{where}، الصورة {value}', { where, value: i + 1 })),
          }))
          .filter((slide, i) => {
            if (slide.image) return true;
            if (slide.mobileImage || hasText(slide.title, slide.text)) problem(t('{where}: أضف صورة الكمبيوتر للشريحة {value}', { where, value: i + 1 }));
            return false;
          });
        if (slides.length === 0 && !section.hidden) problem(t('{where}: أضف صورة واحدة على الأقل، أو احذف القسم', { where }));
        sections.push({ ...section, slides });
        break;
      }
      case 'trust':
      case 'features':
        sections.push({ ...section, items: section.items.filter((item) => hasText(item.title)) });
        break;
      case 'products':
        sections.push({ ...section, products: [...new Set(section.products)] });
        break;
      case 'imageText':
        if (!section.image && !section.hidden) problem(t('{where}: أضف الصورة', { where }));
        sections.push({ ...section, image: image(section.image, where), link: link(section.link, where) });
        break;
      case 'banners': {
        const items = section.items
          .map((item, i) => ({ ...item, image: image(item.image, t('{where}، الصورة {value}', { where, value: i + 1 })), link: link(item.link, t('{where}، الصورة {value}', { where, value: i + 1 })) }))
          .filter((item, i) => {
            if (item.image) return true;
            if (item.link || hasText(item.title)) problem(t('{where}: أضف الصورة {value}', { where, value: i + 1 }));
            return false;
          });
        if (items.length === 0 && !section.hidden) problem(t('{where}: أضف صورة واحدة على الأقل، أو احذف القسم', { where }));
        sections.push({ ...section, items });
        break;
      }
      case 'reviews':
        sections.push({
          ...section,
          items: section.items
            .filter((item) => item.name)
            .map((item, i) => ({ ...item, photo: image(item.photo, t('{where}، صورة الزبون {value}', { where, value: i + 1 })) })),
        });
        break;
      case 'faq':
        for (const [i, item] of section.items.entries()) {
          if (hasText(item.q) && !hasText(item.a)) problem(t('{where}: اكتب جواب السؤال {value}', { where, value: i + 1 }));
        }
        sections.push({ ...section, items: section.items.filter((item) => hasText(item.q, item.a)) });
        break;
      case 'video': {
        const videos = section.videos.filter((video) => check(video, parseVideo(video) !== null, t('{where}: أحد الفيديوهات له رابط غير صالح', { where })));
        if (videos.length === 0 && !section.hidden) problem(t('{where}: أضف فيديو واحداً على الأقل، أو احذف القسم', { where }));
        sections.push({ ...section, videos });
        break;
      }
      case 'text':
        sections.push({ ...section, link: link(section.link, where) });
        break;
      case 'countdown': {
        const ends = section.ends && !Number.isNaN(Date.parse(section.ends)) ? new Date(section.ends).toISOString() : '';
        if (!ends && !section.hidden) problem(t('{where}: اختر وقت نهاية العرض', { where }));
        sections.push({ ...section, ends });
        break;
      }
      default:
        sections.push(section);
    }
  }
  if (strict && problems.length > 0) return problems[0];
  return { home: { announcement: cleanAnnouncement, sections } };
}

function readHome(t: T, json: string, strict: boolean): { home: HomeSettings } | Failure {
  if (json.length > 400_000) return { error: t('الإعدادات أكبر من المسموح') };
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { error: t('تعذر قراءة الإعدادات. حدّث الصفحة وأعد المحاولة.') };
  }
  const parsed = homeSchema.safeParse(raw);
  if (!parsed.success) return { error: t('بعض الإعدادات غير صالحة. حدّث الصفحة وأعد المحاولة.') };
  return cleanHome(t, parsed.data, strict);
}

/** Saves the editor's changes for its preview only: customers keep seeing the published page. */
export async function saveHomeDraftAction(json: string): Promise<Result> {
  await requireAdmin(MANAGERS);
  const t = await getT();
  const result = readHome(t, json, false);
  if ('error' in result) return { ok: false, ...result };
  await saveSetting(HOME_DRAFT_KEY, result.home);
  return { ok: true };
}

/** Publishes the home page and the announcement bar: customers see them at their next page. */
export async function publishHomeAction(json: string): Promise<Result> {
  await requireAdmin(MANAGERS);
  const t = await getT();
  const result = readHome(t, json, true);
  if ('error' in result) return { ok: false, ...result };
  await saveSetting(HOME_KEY, result.home);
  await saveSetting(HOME_DRAFT_KEY, result.home);
  return { ok: true };
}
