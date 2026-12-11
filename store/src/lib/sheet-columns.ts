import type { IntegrationKind } from '@/db/schema';
import { msg } from '@/i18n/admin/msg';

/*
 * The columns a Google Sheet link writes: each one has its name in row 1 of the file and what the store writes under
 * it. Platforms give their own sheet with their own column names; the admin sets the store's columns to match them.
 * No server code: the panel's columns editor uses it too. The values themselves are made in lib/integrations.ts.
 */

/** What the store can write in a column. */
export const SHEET_FIELDS = [
  'number',
  'datetime',
  'date',
  'time',
  'summary',
  'name',
  'phone',
  'phone_digits',
  'phone_local',
  'country',
  'country_code',
  'city',
  'address',
  'address_city',
  'notes',
  'language',
  'products',
  'products_local',
  'product_names',
  'variants',
  'sku',
  'sku_cod',
  'quantity',
  'total',
  'total_currency',
  'subtotal',
  'shipping',
  'currency',
  'source',
  'medium',
  'campaign',
  'content',
  'text',
  'none',
] as const;
export type SheetField = (typeof SHEET_FIELDS)[number];

/** One column: its name in row 1 of the file, and what each order writes under it (`text` for a fixed text). */
export type SheetColumn = { title: string; field: SheetField; text?: string };

/** A tab of the file and the names in its row 1, as the sheet's script reports them. */
export type SheetTab = { name: string; columns: string[] };

export const MAX_COLUMNS = 60;
export const MAX_TITLE = 100;
export const MAX_TEXT = 200;

export function isSheetField(value: unknown): value is SheetField {
  return typeof value === 'string' && (SHEET_FIELDS as readonly string[]).includes(value);
}

/** The choices of the editor, in groups. */
export const FIELD_GROUPS: { label: string; fields: { field: SheetField; label: string }[] }[] = [
  {
    label: msg('الطلب'),
    fields: [
      { field: 'number', label: msg('رقم الطلب') },
      { field: 'datetime', label: msg('التاريخ والوقت') },
      { field: 'date', label: msg('التاريخ فقط') },
      { field: 'time', label: msg('الوقت فقط') },
      { field: 'summary', label: msg('رقم الطلب مع المنتجات') },
    ],
  },
  {
    label: msg('الزبون'),
    fields: [
      { field: 'name', label: msg('اسم الزبون') },
      { field: 'phone', label: msg('الهاتف الدولي مع +') },
      { field: 'phone_digits', label: msg('الهاتف الدولي بدون +') },
      { field: 'phone_local', label: msg('الهاتف المحلي') },
      { field: 'country', label: msg('الدولة') },
      { field: 'country_code', label: msg('رمز الدولة') },
      { field: 'city', label: msg('المدينة') },
      { field: 'address', label: msg('العنوان::address') },
      { field: 'address_city', label: msg('العنوان مع المدينة') },
      { field: 'notes', label: msg('ملاحظات الزبون') },
      { field: 'language', label: msg('لغة صفحة الطلب') },
    ],
  },
  {
    label: msg('المنتجات'),
    fields: [
      { field: 'products', label: msg('المنتجات مع الخيارات والكمية') },
      { field: 'products_local', label: msg('المنتجات بلغة الزبون (بدون الخيارات)') },
      { field: 'product_names', label: msg('أسماء المنتجات فقط') },
      { field: 'variants', label: msg('الخيارات (اللون، المقاس…)') },
      { field: 'sku', label: msg('رمز المنتج (SKU)') },
      { field: 'sku_cod', label: msg('رمز المنتج مع الكمية (2*SKU)') },
      { field: 'quantity', label: msg('عدد القطع') },
    ],
  },
  {
    label: msg('المبلغ'),
    fields: [
      { field: 'total', label: msg('المبلغ عند الاستلام') },
      { field: 'total_currency', label: msg('المبلغ مع العملة') },
      { field: 'subtotal', label: msg('ثمن المنتجات بدون التوصيل') },
      { field: 'shipping', label: msg('رسوم التوصيل') },
      { field: 'currency', label: msg('العملة') },
    ],
  },
  {
    label: msg('الإعلانات'),
    fields: [
      { field: 'source', label: msg('المصدر (utm_source)') },
      { field: 'medium', label: msg('الوسيلة (utm_medium)') },
      { field: 'campaign', label: msg('الحملة (utm_campaign)') },
      { field: 'content', label: msg('الإعلان (utm_content)') },
    ],
  },
  {
    label: msg('أخرى'),
    fields: [
      { field: 'text', label: msg('نص ثابت تكتبه أنت') },
      { field: 'none', label: msg('لا شيء: يبقى فارغاً') },
    ],
  },
];

/** The store's own columns, written in row 1 of an empty file. COD Services: the columns of its import template. */
export const DEFAULT_COLUMNS: Record<Exclude<IntegrationKind, 'webhook'>, SheetColumn[]> = {
  sheet: [
    { title: 'رقم الطلب', field: 'number' },
    { title: 'التاريخ', field: 'datetime' },
    { title: 'الاسم', field: 'name' },
    { title: 'الهاتف', field: 'phone' },
    { title: 'الدولة', field: 'country' },
    { title: 'المدينة', field: 'city' },
    { title: 'العنوان', field: 'address' },
    { title: 'المنتجات', field: 'products' },
    { title: 'رمز المنتج', field: 'sku' },
    { title: 'الكمية', field: 'quantity' },
    { title: 'المبلغ عند الاستلام', field: 'total' },
    { title: 'العملة', field: 'currency' },
    { title: 'ملاحظات', field: 'notes' },
    { title: 'المصدر', field: 'source' },
    { title: 'الحملة', field: 'campaign' },
  ],
  codservices: [
    { title: 'date_order', field: 'datetime' },
    { title: 'full_name', field: 'name' },
    { title: 'phone', field: 'phone_digits' },
    { title: 'address', field: 'address' },
    { title: 'city', field: 'city' },
    { title: 'sku', field: 'sku_cod' },
    { title: 'qte', field: 'quantity' },
    { title: 'price', field: 'total' },
    { title: 'note', field: 'summary' },
    { title: 'delivery_note', field: 'notes' },
  ],
};

export function defaultColumns(kind: IntegrationKind): SheetColumn[] {
  return kind === 'webhook' ? [] : DEFAULT_COLUMNS[kind];
}

/** A link's columns: its own, or the kind's. */
export function columnsOf(integration: { kind: IntegrationKind; columns: SheetColumn[] | null }): SheetColumn[] {
  return integration.columns?.length ? integration.columns : defaultColumns(integration.kind);
}

/** How the sheet's script compares column names: without spaces around, and in lower case. */
export const columnKey = (title: string) => title.trim().toLowerCase();

/** Fields every order fills. */
const ALWAYS_FILLED = new Set<SheetField>([
  'number', 'datetime', 'date', 'time', 'summary', 'name', 'phone', 'phone_digits', 'phone_local', 'country',
  'country_code', 'city', 'address', 'address_city', 'language', 'products', 'products_local', 'product_names', 'quantity', 'total',
  'total_currency', 'subtotal', 'currency',
]);

/**
 * A column that is never empty: the script looks for the last order in the first one, so that the team can add
 * checkboxes or formulas in other columns down the whole sheet.
 */
export function isAnchor(column: SheetColumn): boolean {
  return ALWAYS_FILLED.has(column.field) || (column.field === 'text' && !!column.text?.trim());
}

export function sameColumns(a: SheetColumn[], b: SheetColumn[]): boolean {
  return (
    a.length === b.length &&
    a.every((c, i) => c.title === b[i].title && c.field === b[i].field && (c.text ?? '') === (b[i].text ?? ''))
  );
}

/* ───────────────────────── Reading a platform's sheet ───────────────────────── */

/** "Téléphone", "N° commande", "رقم الهاتف" → "telephone", "ncommande", "رقمهاتف". */
function plainName(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/(^|[\s_\-./])ال/g, '$1')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/** Usual column names of platforms, in Arabic, French and English, as plainName() writes them. */
const USUAL_NAMES: [SheetField, string[]][] = [
  ['number', ['رقمطلب', 'طلب', 'orderid', 'ordernumber', 'orderno', 'order', 'id', 'numero', 'numerocommande', 'ncommande', 'nocommande', 'commande', 'idcommande', 'ref', 'reference', 'referencecommande']],
  ['datetime', ['تاريخ', 'تاريخطلب', 'date', 'dateorder', 'orderdate', 'datecommande', 'datetime', 'createdat', 'dateetheure']],
  ['time', ['وقت', 'ساعه', 'time', 'heure']],
  ['name', ['اسم', 'اسمكامل', 'اسمزبون', 'زبون', 'اسمعميل', 'عميل', 'name', 'fullname', 'customername', 'customer', 'client', 'clientname', 'nom', 'nomcomplet', 'nomclient', 'nometprenom', 'nomprenom', 'prenomnom', 'destinataire', 'recipient']],
  ['phone_local', ['هاتف', 'رقمهاتف', 'جوال', 'رقمجوال', 'موبايل', 'phone', 'phonenumber', 'tel', 'telephone', 'mobile', 'gsm', 'numerotelephone', 'numerodetelephone', 'numtel', 'contact', 'whatsapp', 'telclient', 'telephoneclient']],
  ['country', ['دوله', 'بلد', 'country', 'pays']],
  ['country_code', ['countrycode', 'codepays']],
  ['city', ['مدينه', 'city', 'ville', 'town', 'commune', 'localite']],
  ['address', ['عنوان', 'address', 'adresse', 'adress', 'shippingaddress', 'adresselivraison', 'adressecomplete', 'fulladdress', 'street', 'rue', 'quartier']],
  ['notes', ['ملاحظات', 'ملاحظه', 'notes', 'note', 'remarque', 'remarques', 'comment', 'comments', 'commentaire', 'commentaires', 'deliverynote', 'instructions']],
  ['language', ['لغه', 'language', 'langue', 'lang']],
  ['products', ['منتجات', 'منتج', 'سلعه', 'products', 'product', 'produit', 'produits', 'article', 'articles', 'item', 'items', 'productname', 'nomproduit', 'nomduproduit', 'designation', 'libelle']],
  ['variants', ['خيار', 'خيارات', 'variant', 'variants', 'variante', 'option', 'options', 'taille', 'couleur', 'size', 'color', 'colour']],
  ['sku', ['رمزمنتج', 'رمز', 'sku', 'skus', 'codeproduit', 'productcode', 'code', 'refproduit', 'referenceproduit']],
  ['quantity', ['كميه', 'عدد', 'عددقطع', 'qty', 'qte', 'quantity', 'quantite', 'nombre', 'nbr', 'pieces', 'nombrepieces']],
  ['total', ['مبلغ', 'مبلغعنداستلام', 'سعر', 'ثمن', 'مجموع', 'price', 'total', 'amount', 'prix', 'montant', 'cod', 'codamount', 'totalprice', 'prixtotal', 'montanttotal', 'crbt', 'prixdevente', 'totalamount', 'grandtotal']],
  ['currency', ['عمله', 'currency', 'devise', 'monnaie']],
  ['shipping', ['توصيل', 'رسومتوصيل', 'shipping', 'shippingfee', 'deliveryfee', 'livraison', 'fraisdelivraison', 'fraislivraison']],
  ['subtotal', ['subtotal', 'soustotal']],
  ['source', ['مصدر', 'source', 'utmsource']],
  ['medium', ['utmmedium', 'medium']],
  ['campaign', ['حمله', 'campaign', 'utmcampaign', 'campagne']],
  ['content', ['اعلان', 'utmcontent', 'ad', 'adname', 'annonce', 'publicite', 'creative']],
];
const GUESSES = new Map(USUAL_NAMES.flatMap(([field, names]) => names.map((name) => [name, field] as const)));

/**
 * What a column of a platform's sheet probably wants, from its name. Null: unknown (the admin chooses).
 * The products of a sheet in French or English: in the customer's language, not in the store's Arabic.
 */
export function guessField(title: string): SheetField | null {
  const field = GUESSES.get(plainName(title)) ?? null;
  return field === 'products' && !/[\u0600-\u06ff]/.test(title) ? 'products_local' : field;
}

/**
 * The columns of row 1 of a platform's sheet, each with what the store will write: the same as before for a column
 * the link already had, else a guess, else nothing (the admin chooses). Empty and repeated names are left out.
 */
export function columnsFromSheet(current: SheetColumn[], titles: string[]): { columns: SheetColumn[]; unknown: number } {
  const known = new Map(current.map((c) => [columnKey(c.title), c]));
  const seen = new Set<string>();
  const columns: SheetColumn[] = [];
  let unknown = 0;
  for (const raw of titles) {
    const title = raw.trim().slice(0, MAX_TITLE);
    const key = columnKey(title);
    if (!key || seen.has(key) || columns.length >= MAX_COLUMNS) continue;
    seen.add(key);
    const before = known.get(key);
    const field = before?.field ?? guessField(title);
    if (!field) unknown++;
    columns.push(before ? { ...before, title } : { title, field: field ?? 'none' });
  }
  return { columns, unknown };
}
