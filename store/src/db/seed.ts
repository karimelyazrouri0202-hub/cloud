import { count, eq } from 'drizzle-orm';
import { storeConfig } from '../lib/config';
import { hashPassword } from '../lib/password';
import type { DB } from './index';
import * as s from './schema';
import type { Dialect, Locale, LocalizedText, ProductOffer, ProductOption, Rounding } from './schema';

type CityRow = [ar: string, en: string, fr?: string];

type MarketSeed = {
  country: string;
  currency: string;
  rate: number;
  rounding: Rounding;
  /** Storefront language for this country, and its Arabic dialect. */
  language: Locale;
  dialect?: Dialect;
  isDefault?: boolean;
  active?: boolean;
  /** Courier cost per parcel, in major units of the market currency. */
  shippingCost: number;
  cities: CityRow[];
};

/** Demo markets. Rates are approximate (1 MAD ≈ …) and editable in the admin panel. */
const MARKETS: MarketSeed[] = [
  {
    country: 'MA',
    currency: 'MAD',
    language: 'ar',
    dialect: 'ar-MA',
    rate: 1,
    rounding: 'exact',
    isDefault: true,
    shippingCost: 35,
    cities: [
      ['الدار البيضاء', 'Casablanca'],
      ['الرباط', 'Rabat'],
      ['مراكش', 'Marrakesh', 'Marrakech'],
      ['فاس', 'Fez', 'Fès'],
      ['طنجة', 'Tangier', 'Tanger'],
      ['أكادير', 'Agadir'],
      ['مكناس', 'Meknes', 'Meknès'],
      ['وجدة', 'Oujda'],
      ['القنيطرة', 'Kenitra', 'Kénitra'],
      ['تطوان', 'Tetouan', 'Tétouan'],
      ['سلا', 'Salé'],
      ['تمارة', 'Temara', 'Témara'],
      ['المحمدية', 'Mohammedia', 'Mohammédia'],
      ['الجديدة', 'El Jadida'],
      ['آسفي', 'Safi'],
      ['بني ملال', 'Beni Mellal', 'Béni Mellal'],
      ['خريبكة', 'Khouribga'],
      ['سطات', 'Settat'],
      ['برشيد', 'Berrechid'],
      ['الناظور', 'Nador'],
      ['الحسيمة', 'Al Hoceima', 'Al Hoceïma'],
      ['العرائش', 'Larache'],
      ['القصر الكبير', 'Ksar El Kebir', 'Ksar El Kébir'],
      ['تازة', 'Taza'],
      ['الصويرة', 'Essaouira'],
      ['ورزازات', 'Ouarzazate'],
      ['الراشيدية', 'Errachidia'],
      ['إنزكان', 'Inezgane'],
      ['تيزنيت', 'Tiznit'],
      ['تارودانت', 'Taroudant'],
      ['كلميم', 'Guelmim'],
      ['العيون', 'Laayoune', 'Laâyoune'],
      ['الداخلة', 'Dakhla'],
      ['خنيفرة', 'Khenifra', 'Khénifra'],
      ['الخميسات', 'Khemisset', 'Khémisset'],
      ['سيدي قاسم', 'Sidi Kacem'],
      ['سيدي سليمان', 'Sidi Slimane'],
      ['الفقيه بن صالح', 'Fquih Ben Salah'],
      ['بركان', 'Berkane'],
      ['إفران', 'Ifrane'],
    ],
  },
  {
    country: 'SA',
    currency: 'SAR',
    language: 'ar',
    dialect: 'ar-SA',
    rate: 0.41,
    rounding: 'end9',
    shippingCost: 25,
    cities: [
      ['الرياض', 'Riyadh', 'Riyad'],
      ['جدة', 'Jeddah', 'Djeddah'],
      ['مكة المكرمة', 'Mecca', 'La Mecque'],
      ['المدينة المنورة', 'Medina', 'Médine'],
      ['الدمام', 'Dammam'],
      ['الخبر', 'Khobar'],
      ['الطائف', 'Taif', 'Taïf'],
      ['تبوك', 'Tabuk', 'Tabouk'],
      ['بريدة', 'Buraydah'],
      ['أبها', 'Abha'],
      ['خميس مشيط', 'Khamis Mushait'],
      ['حائل', 'Hail', 'Haïl'],
      ['جازان', 'Jazan', 'Jizan'],
      ['نجران', 'Najran'],
      ['الأحساء', 'Al-Ahsa', 'Al-Hassa'],
      ['الجبيل', 'Jubail'],
      ['ينبع', 'Yanbu'],
    ],
  },
  {
    country: 'AE',
    currency: 'AED',
    language: 'ar',
    dialect: 'ar-SA',
    rate: 0.4,
    rounding: 'end9',
    shippingCost: 20,
    cities: [
      ['دبي', 'Dubai', 'Dubaï'],
      ['أبوظبي', 'Abu Dhabi', 'Abou Dabi'],
      ['الشارقة', 'Sharjah', 'Charjah'],
      ['عجمان', 'Ajman'],
      ['رأس الخيمة', 'Ras Al Khaimah', 'Ras el Khaïmah'],
      ['الفجيرة', 'Fujairah', 'Fujaïrah'],
      ['أم القيوين', 'Umm Al Quwain', 'Oumm al Qaïwaïn'],
      ['العين', 'Al Ain', 'Al Aïn'],
    ],
  },
  {
    country: 'FR',
    currency: 'EUR',
    language: 'fr',
    rate: 0.094,
    rounding: 'end90',
    shippingCost: 6,
    cities: [
      ['باريس', 'Paris'],
      ['مرسيليا', 'Marseille'],
      ['ليون', 'Lyon'],
      ['تولوز', 'Toulouse'],
      ['نيس', 'Nice'],
      ['نانت', 'Nantes'],
      ['ستراسبورغ', 'Strasbourg'],
      ['مونبلييه', 'Montpellier'],
      ['بوردو', 'Bordeaux'],
      ['ليل', 'Lille'],
      ['رين', 'Rennes'],
      ['ريمس', 'Reims'],
      ['سانت إتيان', 'Saint-Étienne'],
      ['تولون', 'Toulon'],
      ['غرونوبل', 'Grenoble'],
    ],
  },
  {
    country: 'EC',
    currency: 'USD',
    language: 'es',
    rate: 0.11,
    rounding: 'end90',
    active: false,
    shippingCost: 3.5,
    cities: [
      ['كيتو', 'Quito'],
      ['غواياكيل', 'Guayaquil'],
      ['كوينكا', 'Cuenca'],
      ['سانتو دومينغو', 'Santo Domingo'],
      ['ماتشالا', 'Machala'],
      ['دوران', 'Durán'],
      ['مانتا', 'Manta'],
      ['بورتوفييخو', 'Portoviejo'],
      ['لوخا', 'Loja'],
      ['أمباتو', 'Ambato'],
      ['إزميرالداس', 'Esmeraldas'],
      ['كيفيدو', 'Quevedo'],
      ['ريوبامبا', 'Riobamba'],
      ['ميلاغرو', 'Milagro'],
      ['إيبارا', 'Ibarra'],
    ],
  },
];

const minor = (major: number) => Math.round(major * 100);

type ProductSeed = {
  slug: string;
  name: LocalizedText;
  description: LocalizedText;
  price: number;
  comparePrice: number;
  cost: number;
  stock: number;
  images: string[];
  offers: ProductOffer[];
  options: ProductOption[];
  sortOrder: number;
};

const PRODUCTS: ProductSeed[] = [
  {
    slug: 'smartwatch-pro-x',
    name: { ar: 'ساعة ذكية Pro X', en: 'Smartwatch Pro X', fr: 'Montre connectée Pro X' },
    description: {
      ar: 'ساعة ذكية أنيقة تتابع صحتك ونشاطك طوال اليوم، بتصميم عصري يناسب كل المناسبات.\n✓ قياس نبضات القلب ونسبة الأكسجين في الدم\n✓ عدّاد الخطوات والسعرات الحرارية ومراقبة النوم\n✓ إشعارات المكالمات والرسائل وواتساب\n✓ بطارية تدوم حتى 7 أيام\n✓ مقاومة للماء والعرق (IP67)\n✓ متوافقة مع أندرويد وآيفون',
      en: 'An elegant smartwatch that tracks your health and activity all day, with a modern design for every occasion.\n✓ Heart rate and blood oxygen monitoring\n✓ Step counter, calories and sleep tracking\n✓ Call, SMS and WhatsApp notifications\n✓ Up to 7 days of battery life\n✓ Water and sweat resistant (IP67)\n✓ Works with Android and iPhone',
      fr: 'Une montre connectée élégante qui suit votre santé et votre activité toute la journée, au design moderne.\n✓ Fréquence cardiaque et oxygène dans le sang\n✓ Podomètre, calories et suivi du sommeil\n✓ Notifications d’appels, SMS et WhatsApp\n✓ Jusqu’à 7 jours d’autonomie\n✓ Résistante à l’eau et à la transpiration (IP67)\n✓ Compatible Android et iPhone',
    },
    price: 299,
    comparePrice: 499,
    cost: 90,
    stock: 120,
    images: ['/demo/watch.svg', '/demo/watch-2.svg'],
    offers: [
      { qty: 1, price: minor(299) },
      { qty: 2, price: minor(499), badge: 'popular' },
      { qty: 3, price: minor(699), badge: 'best' },
    ],
    options: [
      {
        name: { ar: 'اللون', en: 'Color', fr: 'Couleur' },
        values: [
          { ar: 'أسود', en: 'Black', fr: 'Noir' },
          { ar: 'فضي', en: 'Silver', fr: 'Argent' },
          { ar: 'وردي', en: 'Pink', fr: 'Rose' },
        ],
      },
    ],
    sortOrder: 1,
  },
  {
    slug: 'air-buds',
    name: { ar: 'سماعات لاسلكية Air Buds', en: 'Air Buds Wireless Earbuds', fr: 'Écouteurs sans fil Air Buds' },
    description: {
      ar: 'صوت نقي وجهير قوي بدون أسلاك، مع علبة شحن صغيرة تحملها في جيبك.\n✓ بلوتوث 5.3 باتصال سريع وثابت\n✓ عزل الضوضاء أثناء المكالمات\n✓ حتى 30 ساعة تشغيل مع علبة الشحن\n✓ تحكم باللمس ومقاومة للعرق',
      en: 'Crystal-clear sound and deep bass with no wires, plus a pocket-size charging case.\n✓ Bluetooth 5.3 with fast, stable pairing\n✓ Noise reduction on calls\n✓ Up to 30 hours of playback with the case\n✓ Touch controls, sweat resistant',
      fr: 'Un son clair et des basses profondes sans fil, avec un boîtier de charge qui tient dans la poche.\n✓ Bluetooth 5.3, connexion rapide et stable\n✓ Réduction du bruit pendant les appels\n✓ Jusqu’à 30 heures d’écoute avec le boîtier\n✓ Commandes tactiles, résistants à la transpiration',
    },
    price: 199,
    comparePrice: 349,
    cost: 55,
    stock: 8,
    images: ['/demo/earbuds.svg'],
    offers: [
      { qty: 1, price: minor(199) },
      { qty: 2, price: minor(349), badge: 'popular' },
    ],
    options: [],
    sortOrder: 2,
  },
  {
    slug: 'freshmix-blender',
    name: { ar: 'خلاط محمول FreshMix', en: 'FreshMix Portable Blender', fr: 'Blender portable FreshMix' },
    description: {
      ar: 'حضّر عصيرك الطبيعي في 30 ثانية أينما كنت: في البيت، في العمل أو في النادي.\n✓ شحن عبر USB-C يكفي لـ 15 خلطة\n✓ 6 شفرات من الفولاذ المقاوم للصدأ\n✓ سعة 400 مل وخالٍ من مادة BPA\n✓ سهل التنظيف بالماء فقط',
      en: 'Make a fresh smoothie in 30 seconds wherever you are: at home, at work or at the gym.\n✓ USB-C charging, enough for 15 blends\n✓ 6 stainless-steel blades\n✓ 400 ml, BPA-free\n✓ Rinse with water to clean',
      fr: 'Préparez un smoothie frais en 30 secondes, où que vous soyez : maison, bureau ou salle de sport.\n✓ Recharge USB-C, 15 mixages par charge\n✓ 6 lames en acier inoxydable\n✓ 400 ml, sans BPA\n✓ Se nettoie à l’eau',
    },
    price: 249,
    comparePrice: 399,
    cost: 70,
    stock: 60,
    images: ['/demo/blender.svg'],
    offers: [
      { qty: 1, price: minor(249) },
      { qty: 2, price: minor(429), badge: 'popular' },
    ],
    options: [
      {
        name: { ar: 'اللون', en: 'Color', fr: 'Couleur' },
        values: [
          { ar: 'أبيض', en: 'White', fr: 'Blanc' },
          { ar: 'أخضر', en: 'Green', fr: 'Vert' },
        ],
      },
    ],
    sortOrder: 3,
  },
];

export async function seedDatabase(db: DB, { log = () => {} }: { log?: (message: string) => void } = {}) {
  const [{ n: marketCount }] = await db.select({ n: count() }).from(s.markets);

  if (marketCount === 0) {
    const withDemo = process.env.SEED_DEMO !== 'false';
    let seeds: MarketSeed[] = withDemo
      ? MARKETS
      : MARKETS.filter((m) => m.country === storeConfig.defaultCountry).map((m) => ({ ...m, isDefault: true }));
    if (seeds.length === 0) {
      // A country without demo data: start with an empty market in the base currency (cities are added in the admin).
      seeds = [
        {
          country: storeConfig.defaultCountry,
          currency: storeConfig.baseCurrency,
          rate: 1,
          rounding: 'exact',
          language: 'ar',
          isDefault: true,
          shippingCost: 0,
          cities: [],
        },
      ];
    }

    for (const [index, m] of seeds.entries()) {
      const [market] = await db
        .insert(s.markets)
        .values({
          country: m.country,
          currency: m.currency,
          rate: m.rate,
          rounding: m.rounding,
          language: m.language,
          dialect: m.dialect ?? null,
          isDefault: m.isDefault ?? false,
          active: m.active ?? true,
          sortOrder: index,
        })
        .returning({ id: s.markets.id });
      if (m.cities.length === 0) continue;
      await db.insert(s.cities).values(
        m.cities.map(([ar, en, fr], i) => ({
          marketId: market.id,
          name: { ar, en, fr: fr ?? en },
          shippingFee: 0,
          shippingCost: minor(i === 0 && m.country === 'MA' ? 25 : m.shippingCost),
          sortOrder: i,
        })),
      );
    }
    log(`created ${seeds.length} market(s) with their cities`);

    if (withDemo) {
      for (const p of PRODUCTS) {
        await db.insert(s.products).values({
          ...p,
          price: minor(p.price),
          comparePrice: minor(p.comparePrice),
          cost: minor(p.cost),
        });
      }
      // Example of a fixed price for one market (France): the others are converted automatically.
      const [watch] = await db.select({ id: s.products.id }).from(s.products).where(eq(s.products.slug, 'smartwatch-pro-x'));
      const [france] = await db.select({ id: s.markets.id }).from(s.markets).where(eq(s.markets.country, 'FR'));
      if (watch && france) {
        await db.insert(s.productPrices).values({ productId: watch.id, marketId: france.id, price: 2990, comparePrice: 4990 });
      }
      log(`created ${PRODUCTS.length} demo products`);
    }
  }

  const [{ n: adminCount }] = await db.select({ n: count() }).from(s.admins);
  if (adminCount === 0) {
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD ?? '';
    if (email && password.length >= 8) {
      await db.insert(s.admins).values({
        name: process.env.ADMIN_NAME?.trim() || 'Admin',
        email,
        passwordHash: await hashPassword(password),
        role: 'owner',
      });
      log(`created owner account ${email}`);
    } else {
      log('no admin account: set ADMIN_EMAIL and ADMIN_PASSWORD (8+ characters) then restart');
    }
  }
}
