/**
 * Adds or updates products from a folder, with their pictures and videos.
 *
 *   npm run products:import              (the local store, to try the products out)
 *   npm run products:import -- --online  (the real store: it asks for the online database)
 *
 * The folder, `import/` beside this project unless another is given as the last word of the command, holds
 * `products.json` and the picture and video files it names. Every text in the file that names one of those files
 * is replaced by the address of the uploaded file, wherever it sits: the product's pictures, a picture inside a
 * section of its page, an icon of a feature.
 *
 * A product is found again by its `slug`, so running the command twice updates the same products instead of
 * making them again. Nothing is ever deleted: a product the file does not name is left as it is.
 *
 * The folder is yours, not the project's: `import/` is left out of git, so the pictures and words of your
 * products stay on your computer even though this code is public.
 */
import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { createPool } from '../src/db/connection';
import {
  markets,
  media,
  productCosts,
  productMarkets,
  productPrices,
  products,
  type LocalizedText,
  type ProductOffer,
  type ProductOption,
  type ProductPage,
} from '../src/db/schema';
import { storeConfig } from '../src/lib/config';
import { parseMoney } from '../src/lib/money';
import { fullPage } from '../src/lib/product-page';
import { loadEnv } from './env';
import { connectionProblem, onlineAddress, Stop } from './online';

/** Same limit as the upload in the admin panel: Vercel refuses a bigger body, and big files slow the store. */
const MAX_BYTES = 4 * 1024 * 1024;

/** One product as it is written in products.json. Everything but `slug` and `name` may be left out. */
type ProductInput = {
  slug: string;
  name: LocalizedText;
  description?: LocalizedText;
  sku?: string;
  /** Prices and cost in the store's base currency, as you would write them in the admin panel ("249", "19.90"). */
  price?: string | number;
  comparePrice?: string | number;
  cost?: string | number;
  stock?: number;
  trackStock?: boolean;
  freeShipping?: boolean;
  active?: boolean;
  sortOrder?: number;
  /** File names inside the folder, or addresses that are already online. */
  images?: string[];
  /** "2 pieces for X": `price` is the TOTAL of `qty` pieces, in the base currency ("449"). */
  offers?: { qty: number; price: string | number; badge?: ProductOffer['badge']; title?: LocalizedText; note?: LocalizedText }[];
  options?: ProductOption[];
  /** The countries that sell it, as two letters ("MA"). Left out: every country sells it. */
  countries?: string[];
  /** Price and cost in one country's own currency, by its two letters. */
  prices?: Record<string, { price?: string | number; comparePrice?: string | number; cost?: string | number }>;
  /** The product's page, exactly as the admin panel saves it. Parts left out stay empty. */
  page?: Partial<ProductPage>;
};

const text = (value: string | number | undefined): string => (value === undefined ? '' : String(value).trim());

/** Money in the store's base currency, in minor units. */
function money(value: string | number | undefined, currency: string, where: string): number | null {
  const written = text(value);
  if (!written) return null;
  const amount = parseMoney(written, currency);
  if (amount === null || Number.isNaN(amount) || amount < 0) throw new Stop(`${where}: "${written}" is not an amount.`);
  return amount;
}

/* ───────────────────────── The folder's files ───────────────────────── */

const starts = (bytes: Buffer, offset: number, ...signature: number[]) => signature.every((b, i) => bytes[offset + i] === b);
const letters = (bytes: Buffer, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));

/** The real type of a file, read from its first bytes, as the admin panel's upload does. */
function typeOf(bytes: Buffer): string | null {
  if (starts(bytes, 0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(bytes, 0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (starts(bytes, 0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (starts(bytes, 0, 0x52, 0x49, 0x46, 0x46) && letters(bytes, 8, 12) === 'WEBP') return 'image/webp';
  if (/^ftypavi[fs]$/.test(letters(bytes, 4, 12))) return 'image/avif';
  if (letters(bytes, 4, 8) === 'ftyp' && !/^(avi[fs]|hei|hev|mif|msf|crx)/.test(letters(bytes, 8, 12))) return 'video/mp4';
  if (starts(bytes, 0, 0x1a, 0x45, 0xdf, 0xa3) && letters(bytes, 0, 64).includes('webm')) return 'video/webm';
  return null;
}

/** Every picture and video of the folder, by the name you write in products.json (its path inside the folder). */
function filesOf(folder: string): Map<string, string> {
  const found = new Map<string, string>();
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name !== 'products.json') {
        found.set(path.relative(folder, full).split(path.sep).join('/'), full);
      }
    }
  };
  walk(folder);
  return found;
}

/* ───────────────────────── Writing the products ───────────────────────── */

type DB = Awaited<ReturnType<typeof open>>['db'];

async function open(online: boolean) {
  const { drizzle } = await import('drizzle-orm/node-postgres');
  if (online) {
    const pool = await createPool(await onlineAddress(), { max: 1 });
    console.log('Connecting to the online store...');
    await pool.query('select 1').catch((error: unknown) => {
      throw new Stop(connectionProblem(error));
    });
    return { db: drizzle(pool), close: () => pool.end() };
  }
  const { getDb } = await import('../src/db');
  return { db: await getDb(), close: async () => {} };
}

async function main() {
  loadEnv();
  const args = process.argv.slice(2);
  const online = args.includes('--online');
  const folder = path.resolve(args.find((a) => !a.startsWith('--')) ?? 'import');
  const base = storeConfig.baseCurrency;

  if (!fs.existsSync(folder)) {
    throw new Stop(`There is no folder "${folder}". Make it, and put products.json and your pictures inside.`);
  }
  const listFile = path.join(folder, 'products.json');
  if (!fs.existsSync(listFile)) throw new Stop(`There is no products.json in "${folder}".`);

  let written: unknown;
  try {
    written = JSON.parse(fs.readFileSync(listFile, 'utf8'));
  } catch (error) {
    throw new Stop(`products.json cannot be read: ${error instanceof Error ? error.message : String(error)}`);
  }
  const list: ProductInput[] = Array.isArray(written)
    ? (written as ProductInput[])
    : ((written as { products?: ProductInput[] })?.products ?? []);
  if (list.length === 0) throw new Stop('products.json names no product.');

  const files = filesOf(folder);
  console.log(`${list.length} product(s), ${files.size} file(s) in ${folder}`);
  if (online) console.log('They are going to the REAL store, the one your customers see.');

  const { db, close } = await open(online);
  try {
    const marketRows = await db.select({ id: markets.id, country: markets.country, currency: markets.currency }).from(markets);
    const marketOf = new Map(marketRows.map((m) => [m.country.toUpperCase(), m]));

    // A file named twice is uploaded once.
    const uploaded = new Map<string, string>();
    async function addressOf(name: string): Promise<string> {
      const kept = uploaded.get(name);
      if (kept) return kept;
      const file = files.get(name)!;
      const bytes = fs.readFileSync(file);
      if (bytes.byteLength > MAX_BYTES) throw new Stop(`"${name}" is bigger than 4 MB. Make it smaller first.`);
      const mime = typeOf(bytes);
      if (!mime) throw new Stop(`"${name}" is not a picture (JPG, PNG, WebP, GIF, AVIF) nor a video (MP4, WebM).`);
      const [row] = await db.insert(media).values({ mime, size: bytes.byteLength, data: bytes }).returning({ id: media.id });
      const address = `/media/${row.id}`;
      uploaded.set(name, address);
      console.log(`  uploaded ${name} → ${address}`);
      return address;
    }

    /** Replaces every file name of the folder, wherever it sits, by the address of the uploaded file. */
    async function withAddresses<T>(value: T): Promise<T> {
      if (typeof value === 'string') return (files.has(value) ? await addressOf(value) : value) as T;
      if (Array.isArray(value)) {
        const out = [];
        for (const item of value) out.push(await withAddresses(item));
        return out as T;
      }
      if (value && typeof value === 'object') {
        const out: Record<string, unknown> = {};
        for (const [key, item] of Object.entries(value)) out[key] = await withAddresses(item);
        return out as T;
      }
      return value;
    }

    for (const raw of list) {
      const slug = text(raw.slug);
      if (!slug) throw new Stop('A product has no slug (the last part of its address).');
      if (!raw.name || Object.keys(raw.name).length === 0) throw new Stop(`"${slug}" has no name.`);

      const input = await withAddresses(raw);
      const price = money(input.price, base, slug);
      const [existing] = await db.select({ id: products.id, price: products.price }).from(products).where(eq(products.slug, slug)).limit(1);
      if (price === null && !existing) throw new Stop(`"${slug}" is new, so it needs a price.`);

      const values = {
        slug,
        sku: text(input.sku) || null,
        name: input.name,
        description: input.description ?? {},
        price: price ?? existing!.price,
        comparePrice: money(input.comparePrice, base, slug),
        cost: money(input.cost, base, slug) ?? 0,
        stock: Math.max(0, Math.trunc(input.stock ?? 0)),
        trackStock: input.trackStock ?? true,
        images: input.images ?? [],
        offers: (input.offers ?? []).map((offer): ProductOffer => {
          const total = money(offer.price, base, `${slug} (${offer.qty} pieces)`);
          if (total === null) throw new Stop(`"${slug}": the offer of ${offer.qty} pieces has no price.`);
          return { qty: Math.max(1, Math.trunc(offer.qty)), price: total, badge: offer.badge ?? null, title: offer.title, note: offer.note };
        }),
        options: input.options ?? [],
        page: fullPage(input.page ?? {}),
        freeShipping: input.freeShipping ?? false,
        active: input.active ?? true,
        sortOrder: Math.trunc(input.sortOrder ?? 0),
        updatedAt: new Date(),
      };

      // The countries that sell it: every other one gets a row that hides it.
      const sold = input.countries?.map((c) => c.trim().toUpperCase());
      for (const country of sold ?? []) {
        if (!marketOf.has(country)) throw new Stop(`"${slug}": the store has no country "${country}". Add it in the admin panel first.`);
      }
      const hidden = sold ? marketRows.filter((m) => !sold.includes(m.country.toUpperCase())).map((m) => m.id) : [];

      const ownPrices: { marketId: number; price: number; comparePrice: number | null }[] = [];
      const ownCosts: { marketId: number; cost: number }[] = [];
      for (const [country, row] of Object.entries(input.prices ?? {})) {
        const market = marketOf.get(country.trim().toUpperCase());
        if (!market) throw new Stop(`"${slug}": the store has no country "${country}".`);
        // Each country's own amounts are written in its own currency, as in the admin panel.
        const where = `${slug} (${country})`;
        const own = money(row.price, market.currency, where);
        if (own !== null) ownPrices.push({ marketId: market.id, price: own, comparePrice: money(row.comparePrice, market.currency, where) });
        const ownCost = money(row.cost, market.currency, where);
        if (ownCost !== null) ownCosts.push({ marketId: market.id, cost: ownCost });
      }

      await db.transaction(async (tx) => {
        let id = existing?.id;
        if (id) {
          await tx.update(products).set(values).where(eq(products.id, id));
        } else {
          const [row] = await tx.insert(products).values(values).returning({ id: products.id });
          id = row.id;
        }
        await tx.delete(productPrices).where(eq(productPrices.productId, id));
        if (ownPrices.length) await tx.insert(productPrices).values(ownPrices.map((p) => ({ ...p, productId: id! })));
        await tx.delete(productCosts).where(eq(productCosts.productId, id));
        if (ownCosts.length) await tx.insert(productCosts).values(ownCosts.map((c) => ({ ...c, productId: id! })));
        await tx.delete(productMarkets).where(eq(productMarkets.productId, id));
        if (hidden.length) await tx.insert(productMarkets).values(hidden.map((marketId) => ({ productId: id!, marketId, hidden: true })));
      });
      const where = sold ? sold.join(', ') : 'every country';
      console.log(`${existing ? 'updated' : 'added'} ${slug} — sold in ${where}`);
    }

    console.log(`\nDone. ${online ? 'Open your store' : 'Open http://localhost:3100'} to look at them.`);
  } finally {
    await close();
  }
}

main()
  // The local database keeps the program running after its work: close it by hand.
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    if (error instanceof Stop) console.error(error.message);
    else console.error(error);
    process.exit(1);
  });
