import { ExternalLink, Smartphone } from 'lucide-react';
import type { Metadata } from 'next';
import { ActionForm } from '@/components/admin/action-form';
import { ConfirmSubmit } from '@/components/admin/buttons';
import { ToggleCard } from '@/components/admin/toggle-card';
import { PageHeader, Panel } from '@/components/admin/ui';
import { SubmitButton } from '@/components/submit-button';
import { Alert, buttonClass, Field, Input } from '@/components/ui';
import { getT } from '@/i18n/admin/server';
import { requireAdmin } from '@/lib/auth';
import { MANAGERS } from '@/lib/roles';
import { lastTelegramFailure, loadTelegram, MAX_CHATS } from '@/lib/telegram';
import { formatDateTime } from '@/lib/utils';
import { Step, Steps, Ui } from '../integrations/integration-ui';
import { connectBotAction, linkChatsAction, removeBotAction, removeChatAction, saveTelegramAction, testTelegramAction } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('إشعارات تيليجرام') };
}

/** A message on the team's phones for each order: connect a bot, then each phone. The token is never sent to this page. */
export default async function NotificationsPage() {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const [{ token, bot, code, chats, active, customer }, failure] = await Promise.all([loadTelegram(), lastTelegramFailure()]);
  const connected = Boolean(token);

  const linkPhone = (
    <div className="space-y-3">
      <a href={`https://t.me/${bot}?start=${code}`} target="_blank" rel="noreferrer" className={buttonClass('outline', 'sm')}>
        {t('افتح البوت في تيليجرام')}
        <ExternalLink className="size-4" aria-hidden />
      </a>
      <p>{t('اضغط {start} في البوت، ثم ارجع إلى هنا واضغط الزر:', { start: <Ui>Start</Ui> })}</p>
      <ActionForm action={linkChatsAction}>
        <SubmitButton size="sm" pendingText={t('جارٍ التحقق…')}>
          {t('ضغطت Start، اربط الهاتف')}
        </SubmitButton>
      </ActionForm>
    </div>
  );

  return (
    <>
      <PageHeader title={t('إشعارات تيليجرام')} description={t('رسالة في هاتفك مع كل طلب جديد، في نفس اللحظة: المنتج والمبلغ والزبون ومن أي إعلان جاء.')} />
      <div className="max-w-3xl space-y-6">
        {failure && chats.length > 0 ? (
          <Alert tone="warning">
            {t('إشعار الطلب #{order} لم يصل ({at}).', { order: failure.order, at: formatDateTime(new Date(failure.at), t.locale) })} {t(failure.error)}{' '}
            {t('الطلب نفسه محفوظ في صفحة الطلبات.')}
          </Alert>
        ) : null}

        {!connected || chats.length === 0 ? (
          <Panel title={t('خطوات الربط')}>
            <Steps>
              <Step n={1} title={t('أنشئ بوتاً في تيليجرام')}>
                {connected ? (
                  <p>{t('البوت المربوط: {bot}', { bot: <bdi dir="ltr">@{bot}</bdi> })}</p>
                ) : (
                  <div className="space-y-3">
                    <p>
                      {t('افتح {botFather} وأرسل له {command}. يسألك عن اسم للبوت، ثم عن اسم مستخدم بالإنجليزية ينتهي بـ {suffix}.', {
                        botFather: (
                          <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="font-medium text-brand-700 hover:underline">
                            <bdi dir="ltr">@BotFather</bdi>
                          </a>
                        ),
                        command: <Ui>/newbot</Ui>,
                        suffix: <Ui>bot</Ui>,
                      })}
                    </p>
                  </div>
                )}
              </Step>
              {connected ? null : (
                <Step n={2} title={t('الصق الكود الذي أعطاك')}>
                  <ActionForm action={connectBotAction} className="space-y-3">
                    <Field
                      label={t('كود البوت (Token)')}
                      htmlFor="token"
                      hint={t('هذا الكود مثل كلمة المرور: لا ترسله لأي أحد. بعد الحفظ لا يظهر مرة أخرى.')}
                    >
                      <Input id="token" name="token" type="password" dir="ltr" required autoComplete="off" placeholder="123456789:AAE…" />
                    </Field>
                    <SubmitButton size="sm" pendingText={t('جارٍ التحقق…')}>
                      {t('حفظ الكود')}
                    </SubmitButton>
                  </ActionForm>
                </Step>
              )}
              <Step n={connected ? 2 : 3} title={t('اربط هاتفك')}>
                {connected ? linkPhone : <p>{t('تظهر هذه الخطوة بعد حفظ الكود.')}</p>}
              </Step>
            </Steps>
          </Panel>
        ) : (
          <>
            <Panel title={t('الهواتف المربوطة')}>
              <ul className="divide-y divide-zinc-100">
                {chats.map((chat) => (
                  <li key={chat.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                    <Smartphone className="size-5 shrink-0 text-zinc-400" aria-hidden />
                    <span className="min-w-0 flex-1 truncate font-medium text-zinc-900">
                      <bdi>{chat.name || chat.id}</bdi>
                    </span>
                    <form action={removeChatAction}>
                      <input type="hidden" name="chat" value={chat.id} />
                      <ConfirmSubmit
                        message={t('إزالة هذا الهاتف؟ لن تصله إشعارات الطلبات بعد الآن.')}
                        variant="ghost"
                        className="text-zinc-500 hover:text-rose-600"
                      >
                        {t('إزالة')}
                      </ConfirmSubmit>
                    </form>
                  </li>
                ))}
              </ul>
              <ActionForm action={testTelegramAction} className="mt-4 border-t border-zinc-100 pt-4">
                <SubmitButton variant="outline" size="sm" pendingText={t('جاري الإرسال…')}>
                  {t('أرسل رسالة تجريبية')}
                </SubmitButton>
              </ActionForm>
            </Panel>

            <Panel title={t('ماذا يصلك')}>
              <ActionForm action={saveTelegramAction} className="space-y-3">
                <ToggleCard
                  name="active"
                  defaultChecked={active}
                  title={t('أرسل إشعاراً مع كل طلب جديد')}
                  about={t('ويصلك إشعار آخر إذا أضاف الزبون منتجاً من صفحة الشكر. الطلب المكرر لا يرسل إشعاراً.')}
                />
                <ToggleCard
                  name="customer"
                  defaultChecked={customer}
                  title={t('بيانات الزبون')}
                  about={t('الاسم والهاتف والعنوان والملاحظة. بدونها يصلك المنتج والمبلغ والمدينة فقط.')}
                />
                <div className="flex justify-end">
                  <SubmitButton pendingText={t('جاري الحفظ…')}>{t('حفظ')}</SubmitButton>
                </div>
              </ActionForm>
            </Panel>

            {chats.length < MAX_CHATS ? (
              <Panel title={t('اربط هاتفاً آخر')}>
                <div className="space-y-3 text-sm text-zinc-600">
                  <p>{t('لشخص آخر من فريقك: يفتح هو هذا الرابط في هاتفه. الرابط يعمل مرة واحدة.')}</p>
                  {linkPhone}
                </div>
              </Panel>
            ) : null}
          </>
        )}

        {connected ? (
          <form action={removeBotAction} className="flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-500">
            <span>{t('البوت المربوط: {bot}', { bot: <bdi dir="ltr">@{bot}</bdi> })}</span>
            <ConfirmSubmit message={t('حذف البوت وكل الهواتف المربوطة؟ لن تصلك إشعارات الطلبات بعد الآن.')} variant="ghost" className="text-zinc-500 hover:text-rose-600">
              {t('حذف البوت')}
            </ConfirmSubmit>
          </form>
        ) : null}
      </div>
    </>
  );
}
