'use server';

import { revalidatePath } from 'next/cache';
import type { ActionState } from '@/components/admin/action-form';
import { getT } from '@/i18n/admin/server';
import { requireAdmin } from '@/lib/auth';
import { MANAGERS } from '@/lib/roles';
import {
  botName,
  chatsWaiting,
  findToken,
  forgetTelegram,
  loadTelegram,
  MAX_CHATS,
  newLinkCode,
  sendTestMessage,
  TelegramError,
  updateTelegram,
  welcome,
} from '@/lib/telegram';

const PAGE = '/admin/settings/notifications';

/** What went wrong, for the admin. Anything that is not Telegram's own answer is a bug: it goes to the server's log. */
async function problem(error: unknown): Promise<ActionState> {
  const t = await getT();
  if (error instanceof TelegramError) return { error: t(error.message) };
  console.error('[telegram] settings', error);
  return { error: t('حدث خطأ غير متوقع.') };
}

/** Step 1: the token that @BotFather gave. */
export async function connectBotAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const token = findToken(String(formData.get('token') ?? ''));
  if (!token) return { error: t('هذا ليس كود بوت. الكود يبدأ بأرقام ثم نقطتين، مثل 123456789:AAE…') };
  try {
    const bot = await botName(token);
    await updateTelegram((saved) => ({ ...saved, token, bot, code: newLinkCode(), chats: [], active: true, locale: t.locale }));
  } catch (error) {
    return problem(error);
  }
  revalidatePath(PAGE);
  return null;
}

/** Step 2: the phones that opened the bot with the page's link since the last check. */
export async function linkChatsAction(): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  try {
    const saved = await loadTelegram();
    const waiting = await chatsWaiting(saved);
    if (waiting.length === 0) return { error: t('لم يصل أي شيء من تيليجرام بعد. افتح البوت من الزر أعلاه، واضغط Start، ثم اضغط هنا من جديد.') };
    const fresh = waiting.filter((chat) => !saved.chats.some((known) => known.id === chat.id));
    if (saved.chats.length + fresh.length > MAX_CHATS) return { error: t('يمكنك ربط {MAX_CHATS} هواتف كحد أقصى.', { MAX_CHATS }) };
    const now = await updateTelegram((s) => ({
      ...s,
      // Another code for the next phone: this link cannot be used again.
      code: newLinkCode(),
      chats: [...s.chats.filter((known) => !waiting.some((chat) => chat.id === known.id)), ...waiting],
      locale: t.locale,
    }));
    await Promise.all(waiting.map((chat) => welcome(now, chat)));
  } catch (error) {
    return problem(error);
  }
  revalidatePath(PAGE);
  return { success: t('تم الربط. وصلتك رسالة في تيليجرام.') };
}

export async function testTelegramAction(): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  try {
    await sendTestMessage(await loadTelegram());
  } catch (error) {
    return problem(error);
  }
  return { success: t('أُرسلت. افتح تيليجرام في هاتفك.') };
}

export async function saveTelegramAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const t = await getT();
  await requireAdmin(MANAGERS);
  await updateTelegram((saved) => ({
    ...saved,
    active: formData.get('active') === 'on',
    customer: formData.get('customer') === 'on',
    locale: t.locale,
  }));
  revalidatePath(PAGE);
  return { success: t('تم الحفظ') };
}

export async function removeChatAction(formData: FormData): Promise<void> {
  await requireAdmin(MANAGERS);
  const id = String(formData.get('chat') ?? '');
  await updateTelegram((saved) => ({ ...saved, chats: saved.chats.filter((chat) => chat.id !== id) }));
  revalidatePath(PAGE);
}

export async function removeBotAction(): Promise<void> {
  await requireAdmin(MANAGERS);
  await forgetTelegram();
  revalidatePath(PAGE);
}
