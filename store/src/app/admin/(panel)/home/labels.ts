import type { ContentLocale } from '@/db/schema';
import { dialects, locales } from '@/i18n/config';
import type { SectionType } from '@/lib/home';

/** Order of the language tabs: Arabic, its dialects, then the other languages. */
export const TAB_ORDER: ContentLocale[] = ['ar', ...dialects, ...locales.filter((l) => l !== 'ar')];

/** Name and short description of each kind of home page section in the editor and its error messages. */
export const SECTION_LABELS: Record<SectionType, { name: string; about: string }> = {
  hero: { name: 'البانر الرئيسي', about: 'عنوان كبير ونص وزر، بجانب صورة منتج أو صورتك' },
  slideshow: { name: 'سلايدر صور', about: 'صور عريضة تتبدّل وحدها، لكل صورة عنوان وزر' },
  trust: { name: 'مميزات المتجر', about: 'بطاقات صغيرة: الدفع عند الاستلام، التوصيل السريع…' },
  products: { name: 'منتجات', about: 'كل منتجاتك أو منتجات تختارها، في شبكة أو صف يتحرك' },
  imageText: { name: 'صورة مع نص', about: 'صورة بجانبها عنوان ونص وزر' },
  banners: { name: 'صور إعلانية', about: 'من صورة إلى 4 صور بروابط، للعروض والتخفيضات' },
  features: { name: 'مميزات بالأيقونات', about: 'بطاقات برمز وعنوان ونص قصير' },
  reviews: { name: 'آراء الزبائن', about: 'صورة واسم ونجوم ونص لكل زبون' },
  faq: { name: 'أسئلة شائعة', about: 'أسئلتك، أو أسئلة الدفع والتوصيل الجاهزة' },
  video: { name: 'فيديو', about: 'فيديوهات ترفعها أو روابط يوتيوب' },
  marquee: { name: 'شريط متحرك', about: 'جمل قصيرة تتحرك على شريط ملوّن' },
  text: { name: 'نص مع زر', about: 'عنوان ونص وزر، على شريط ملوّن أو على الأبيض' },
  countdown: { name: 'عدّاد العرض', about: 'الأيام والساعات الباقية على نهاية عرضك' },
  steps: { name: 'كيف تطلب؟', about: '4 خطوات جاهزة، من الطلب إلى الدفع عند الاستلام' },
};
