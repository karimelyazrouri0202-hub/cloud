import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { settings } from '@/db/schema';
import { defaultAdminLocale, isAdminLocale, type AdminLocale } from '@/i18n/admin/config';
import { messagesFor } from '@/i18n/admin/messages';
import { msg } from '@/i18n/admin/msg';
import { makeT, type T } from '@/i18n/admin/translate';
import { countryName, flag } from './countries';
import { loadOrder } from './integrations';
import { formatMoney } from './money';
import { formatPhone } from './phone';
import { orderNumber } from './utils';

/*
 * A Telegram message on the team's phones for each new order («إشعارات تيليجرام»). The admin makes their own bot
 * with @BotFather, pastes its token here, and links each phone by opening the bot from the settings page.
 * It is only a notice: the order is already saved and follows its own way (lib/integrations.ts), so a Telegram
 * that does not answer never delays or loses an order.
 */

export const TELEGRAM_KEY = 'telegram';
/** The last message that could not be sent, shown in the settings page until one arrives. */
export const TELEGRAM_ERROR_KEY = 'telegram:error';

export const MAX_CHATS = 10;

export type TelegramChat = { id: string; name: string };
export type TelegramSettings = {
  /** The bot's token. A password: it never goes back to the browser. */
  token: string;
  /** The bot's name, without @. */
  bot: string;
  /** Word sent by the bot's link of the settings page: only who opens that link gets the orders. New after each link. */
  code: string;
  chats: TelegramChat[];
  active: boolean;
  /** Whether messages have the customer's name, phone, address and note. */
  customer: boolean;
  /** Language of the messages. */
  locale: AdminLocale;
};
export type TelegramFailure = { at: string; order: string; error: string };

const NONE: TelegramSettings = { token: '', bot: '', code: '', chats: [], active: true, customer: true, locale: defaultAdminLocale };

const text = (value: unknown) => (typeof value === 'string' ? value : '');

function fullTelegram(value: unknown): TelegramSettings {
  if (typeof value !== 'object' || value === null) return NONE;
  const saved = value as Record<string, unknown>;
  const chats = Array.isArray(saved.chats) ? (saved.chats as Partial<TelegramChat>[]) : [];
  return {
    token: text(saved.token),
    bot: text(saved.bot),
    code: text(saved.code),
    chats: chats.flatMap((chat) => (chat?.id ? [{ id: String(chat.id), name: text(chat.name) }] : [])),
    active: saved.active !== false,
    customer: saved.customer !== false,
    locale: isAdminLocale(saved.locale) ? saved.locale : defaultAdminLocale,
  };
}

/** Read each time: orders are announced after the answer to the customer, where nothing is cached. */
async function read(key: string): Promise<unknown> {
  const db = await getDb();
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).limit(1);
  return row?.value;
}

export const loadTelegram = async (): Promise<TelegramSettings> => fullTelegram(await read(TELEGRAM_KEY));
export const lastTelegramFailure = async () => ((await read(TELEGRAM_ERROR_KEY)) as TelegramFailure | undefined) ?? null;

/** Changes the saved settings, one change at a time: two phones linked together are both kept. */
export async function updateTelegram(change: (saved: TelegramSettings) => TelegramSettings): Promise<TelegramSettings> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    await tx.insert(settings).values({ key: TELEGRAM_KEY, value: NONE }).onConflictDoNothing();
    const [row] = await tx.select({ value: settings.value }).from(settings).where(eq(settings.key, TELEGRAM_KEY)).for('update');
    const value = change(fullTelegram(row?.value));
    await tx.update(settings).set({ value, updatedAt: new Date() }).where(eq(settings.key, TELEGRAM_KEY));
    return value;
  });
}

export async function forgetTelegram(): Promise<void> {
  const db = await getDb();
  await db.delete(settings).where(eq(settings.key, TELEGRAM_KEY));
  await db.delete(settings).where(eq(settings.key, TELEGRAM_ERROR_KEY));
}

export const newLinkCode = () => crypto.randomBytes(12).toString('hex');

/** The token inside what was pasted: the token alone, or the whole message of @BotFather. */
export const findToken = (pasted: string) => /\b\d{6,14}:[\w-]{30,60}/.exec(pasted)?.[0] ?? null;

/* ───────────────────────── Telegram's Bot API ───────────────────────── */

const TIMEOUT = 10_000;

/** On a development machine, messages can go to a local test server instead of Telegram. */
const apiOrigin = () => (process.env.NODE_ENV !== 'production' && process.env.TELEGRAM_TEST_API) || 'https://api.telegram.org';

export class TelegramError extends Error {
  constructor(
    message: string,
    /** Worth another try in a moment. */
    readonly temporary = false,
    /** Seconds Telegram asks to wait. */
    readonly wait = 0,
  ) {
    super(message);
  }
}

type Reply = { ok?: boolean; result?: unknown; error_code?: number; parameters?: { retry_after?: number } };

/** One call. Its errors are messages for the admin: they never contain the address, which has the token in it. */
async function call(token: string, method: string, body: Record<string, unknown> = {}): Promise<unknown> {
  let reply: Reply;
  let status: number;
  try {
    const response = await fetch(`${apiOrigin()}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT),
    });
    status = response.status;
    reply = (await response.json()) as Reply;
  } catch {
    throw new TelegramError(msg('تيليجرام لا يجيب الآن. جرّب بعد قليل.'), true);
  }
  if (reply.ok) return reply.result;
  const code = reply.error_code ?? status;
  if (code === 401 || code === 404) throw new TelegramError(msg('تيليجرام لا يعرف هذا الكود. انسخه من جديد من BotFather.'));
  if (code === 403) throw new TelegramError(msg('البوت محظور أو متوقف في هذا الهاتف. افتح البوت في تيليجرام واضغط Start، أو احذف الهاتف واربطه من جديد.'));
  if (code === 409) throw new TelegramError(msg('هذا البوت مربوط ببرنامج آخر. أنشئ بوتاً جديداً خاصاً بالمتجر.'));
  if (code === 429) throw new TelegramError(msg('رسائل كثيرة في وقت قصير. جرّب بعد قليل.'), true, reply.parameters?.retry_after ?? 0);
  if (code >= 500) throw new TelegramError(msg('تيليجرام لا يجيب الآن. جرّب بعد قليل.'), true);
  throw new TelegramError(msg('تيليجرام رفض الرسالة. احذف الهاتف واربطه من جديد.'));
}

/** The name of the token's bot. */
export async function botName(token: string): Promise<string> {
  const bot = (await call(token, 'getMe')) as { username?: string };
  return bot.username ?? '';
}

type Update = { message?: { text?: string; chat?: { id: number; title?: string; first_name?: string; last_name?: string } } };

/** The chats that opened the bot with the link of the settings page and pressed Start. */
export async function chatsWaiting({ token, code }: Pick<TelegramSettings, 'token' | 'code'>): Promise<TelegramChat[]> {
  if (!code) return [];
  const updates = (await call(token, 'getUpdates', { offset: -100, allowed_updates: ['message'] })) as Update[];
  const found = new Map<string, TelegramChat>();
  for (const { message } of updates) {
    if (!message?.chat || !/^\/start(@\w+)? /.test(message.text ?? '') || message.text!.trim().split(' ')[1] !== code) continue;
    const { id, title, first_name, last_name } = message.chat;
    found.set(String(id), { id: String(id), name: (title ?? [first_name, last_name].filter(Boolean).join(' ')).slice(0, 80) });
  }
  return [...found.values()];
}

type Message = { html: string; button?: { text: string; url: string } };

function sendMessage(token: string, chat: string, { html, button }: Message) {
  return call(token, 'sendMessage', {
    chat_id: chat,
    text: html,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    // Telegram refuses the whole message when a button's address is not a public one (a development machine).
    ...(button?.url.startsWith('https://') ? { reply_markup: { inline_keyboard: [[button]] } } : {}),
  });
}

/** Seconds before the 2nd and 3rd tries. */
const RETRIES = [3, 15];
const MAX_WAIT = 40;

async function sendWithRetries(token: string, chat: string, message: Message): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      await sendMessage(token, chat, message);
      return;
    } catch (error) {
      if (!(error instanceof TelegramError && error.temporary) || i >= RETRIES.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, Math.min(MAX_WAIT, Math.max(RETRIES[i], error.wait)) * 1000));
    }
  }
}

/* ───────────────────────── Messages ───────────────────────── */

/** Text typed by customers, on one line and safe inside Telegram's HTML. */
const safe = (value: string | null | undefined, max = 300) =>
  (value ?? '').replace(/\s+/g, ' ').trim().slice(0, max).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

type OrderData = NonNullable<Awaited<ReturnType<typeof loadOrder>>>;

const itemLine = ({ name, variant, quantity }: OrderData['items'][number]) =>
  `• ${safe(name)}${variant ? ` (${safe(variant)})` : ''} ×${quantity}`;

function orderMessage(t: T, { order, items }: OrderData, customer: boolean): string {
  const ad = [order.utmSource, order.utmCampaign, order.utmContent].map((part) => safe(part, 120)).filter(Boolean);
  const place = [countryName(order.country, t.locale), order.cityName, customer ? order.address : null].map((part) => safe(part)).filter(Boolean);
  return [
    `🛒 <b>${t('طلب جديد #{number}', { number: orderNumber(order.id) })}</b>`,
    ...items.map(itemLine),
    `💰 <b>${safe(formatMoney(order.total, order.currency, t.locale))}</b>`,
    '',
    customer ? `👤 ${safe(order.customerName)}` : null,
    customer ? `📞 ${safe(formatPhone(order.phone))}` : null,
    `${flag(order.country)} ${place.join(t.locale === 'ar' ? '، ' : ', ')}`,
    customer && order.notes ? `📝 ${safe(order.notes, 500)}` : null,
    ad.length > 0 ? `📣 ${ad.join(' · ')}` : null,
  ]
    .filter((line) => line !== null)
    .join('\n');
}

/** The product the customer just added to their order in the thank-you page, and the new total. */
function addedMessage(t: T, { order, items }: OrderData): string {
  const added = items.at(-1);
  return [
    `➕ <b>${t('أضاف الزبون منتجاً إلى الطلب #{number}', { number: orderNumber(order.id) })}</b>`,
    ...(added ? [itemLine(added)] : []),
    `💰 <b>${t('المجموع الجديد: {total}', { total: safe(formatMoney(order.total, order.currency, t.locale)) })}</b>`,
  ].join('\n');
}

const translator = (locale: AdminLocale) => makeT(locale, messagesFor(locale));

/** Greets a phone that was just linked. */
export async function welcome(saved: TelegramSettings, chat: TelegramChat): Promise<void> {
  const t = translator(saved.locale);
  await sendMessage(saved.token, chat.id, { html: `✅ <b>${t('تم الربط')}</b>\n${t('من الآن يصلك هنا كل طلب جديد في متجرك.')}` });
}

/** A made-up order to every linked phone: how the messages look. It is not saved anywhere. */
export async function sendTestMessage(saved: TelegramSettings): Promise<void> {
  const t = translator(saved.locale);
  const lines = [
    `🔔 <b>${t('رسالة تجريبية')}</b>`,
    t('هكذا يصلك كل طلب جديد:'),
    '',
    `🛒 <b>${t('طلب جديد #{number}', { number: '0000' })}</b>`,
    `• ${t('اسم المنتج')} ×1`,
    `💰 <b>${safe(formatMoney(2900, 'USD', t.locale))}</b>`,
    '',
    ...(saved.customer ? [`👤 ${t('اسم الزبون')}`, `📞 ${t('رقم الهاتف')}`] : []),
    `${flag('LB')} ${countryName('LB', t.locale)}`,
  ];
  const results = await Promise.allSettled(saved.chats.map((chat) => sendMessage(saved.token, chat.id, { html: lines.join('\n') })));
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
}

/**
 * Announces an order that just arrived, or a product added to it in the thank-you page. Call it in `after()`: it
 * may try again for a while. Never throws. `origin`: the store's address, for the button that opens the order.
 */
export async function announceOrder(orderId: number, what: 'new' | 'added', origin: () => Promise<string>): Promise<void> {
  const number = orderNumber(orderId);
  try {
    const saved = await loadTelegram();
    if (!saved.token || !saved.active || saved.chats.length === 0) return;
    const data = await loadOrder(orderId);
    if (!data) return;
    const t = translator(saved.locale);
    const message: Message = {
      html: what === 'new' ? orderMessage(t, data, saved.customer) : addedMessage(t, data),
      button: { text: t('فتح الطلب'), url: `${await origin()}/admin/orders/${orderId}` },
    };
    const results = await Promise.allSettled(saved.chats.map((chat) => sendWithRetries(saved.token, chat.id, message)));
    const failed = results.find((result) => result.status === 'rejected');
    const db = await getDb();
    if (!failed) {
      await db.delete(settings).where(eq(settings.key, TELEGRAM_ERROR_KEY));
      return;
    }
    const error = failed.reason instanceof TelegramError ? failed.reason.message : msg('حدث خطأ غير متوقع.');
    console.warn(`[telegram] order ${number} not announced: ${error}`);
    const value: TelegramFailure = { at: new Date().toISOString(), order: number, error };
    await db
      .insert(settings)
      .values({ key: TELEGRAM_ERROR_KEY, value })
      .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
  } catch (error) {
    console.error(`[telegram] order ${number} could not be announced`, error);
  }
}
