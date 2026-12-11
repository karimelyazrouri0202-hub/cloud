import type { ContentLocale } from '@/db/schema';
import { dialects, locales } from '@/i18n/config';
import type { SectionType } from '@/lib/home';
import { msg } from '@/i18n/admin/msg';

/** Order of the language tabs: Arabic, its dialects, then the other languages. */
export const TAB_ORDER: ContentLocale[] = ['ar', ...dialects, ...locales.filter((l) => l !== 'ar')];

/** Name and short description of each kind of home page section in the editor and its error messages. */
export const SECTION_LABELS: Record<SectionType, { name: string; about: string }> = {
  hero: { name: msg('البانر الرئيسي'), about: msg('عنوان كبير ونص وزر، بجانب صورة منتج أو صورتك') },
  slideshow: { name: msg('سلايدر صور'), about: msg('صور عريضة تتبدّل وحدها، لكل صورة عنوان وزر') },
  trust: { name: msg('مميزات المتجر'), about: msg('بطاقات صغيرة: الدفع عند الاستلام، التوصيل السريع…') },
  products: { name: msg('منتجات'), about: msg('كل منتجاتك أو منتجات تختارها، في شبكة أو صف يتحرك') },
  imageText: { name: msg('صورة مع نص'), about: msg('صورة بجانبها عنوان ونص وزر') },
  banners: { name: msg('صور إعلانية'), about: msg('من صورة إلى 4 صور بروابط، للعروض والتخفيضات') },
  features: { name: msg('مميزات بالأيقونات'), about: msg('بطاقات برمز وعنوان ونص قصير') },
  reviews: { name: msg('آراء الزبائن'), about: msg('صورة واسم ونجوم ونص لكل زبون') },
  faq: { name: msg('أسئلة شائعة'), about: msg('أسئلتك، أو أسئلة الدفع والتوصيل الجاهزة') },
  video: { name: msg('فيديو'), about: msg('فيديوهات ترفعها أو روابط يوتيوب') },
  marquee: { name: msg('شريط متحرك'), about: msg('جمل قصيرة تتحرك على شريط ملوّن') },
  text: { name: msg('نص مع زر'), about: msg('عنوان ونص وزر، على شريط ملوّن أو على الأبيض') },
  countdown: { name: msg('عدّاد العرض'), about: msg('الأيام والساعات الباقية على نهاية عرضك') },
  steps: { name: msg('كيف تطلب؟'), about: msg('4 خطوات جاهزة، من الطلب إلى الدفع عند الاستلام') },
};
