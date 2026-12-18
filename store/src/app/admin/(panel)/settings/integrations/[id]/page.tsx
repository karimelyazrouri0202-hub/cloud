import { asc, count, desc, eq, max } from 'drizzle-orm';
import { ArrowRight, ExternalLink } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/admin/action-form';
import { ConfirmSubmit, CopyBlock, CopyField } from '@/components/admin/buttons';
import { ChoiceList } from '@/components/admin/choice-list';
import { PageHeader, Panel } from '@/components/admin/ui';
import { SubmitButton } from '@/components/submit-button';
import { Alert, Badge, buttonClass, Field, Input, Select } from '@/components/ui';
import { getDb } from '@/db';
import { integrations, markets, orderDeliveries, orders, products, SEND_TRIGGERS, type Integration } from '@/db/schema';
import { defaultLocale, tr } from '@/i18n';
import { requireAdmin } from '@/lib/auth';
import { KINDS, TRIGGER_LABELS } from '@/lib/integration-kinds';
import { failedDeliveries, sheetSamples, webhookSample } from '@/lib/integrations';
import { MANAGERS } from '@/lib/roles';
import { columnsOf, defaultColumns } from '@/lib/sheet-columns';
import { sheetScript } from '@/lib/sheet-script';
import { formatDateTime, orderNumber } from '@/lib/utils';
import { countryChoices } from '../../../choices';
import {
  connectIntegrationAction,
  deleteIntegrationAction,
  pullStatusesAction,
  resendFailedAction,
  saveStatusUrlAction,
  testIntegrationAction,
  updateIntegrationAction,
} from '../actions';
import { ColumnsEditor } from '../columns-editor';
import { DeliveryBadge, EnFr, integrationName, IntegrationStatus, KindBadge, Step, Steps, Ui } from '../integration-ui';
import { getT } from '@/i18n/admin/server';
import { storedText } from '@/i18n/admin/stored';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('إعدادات الربط') };
}

const COD_SERVICES_PAGE = 'https://codservices.com/admin/sources/create/googlesheet';

async function UrlForm({ integration, placeholder, submitLabel }: { integration: Integration; placeholder: string; submitLabel: string }) {
  const t = await getT();
  return (
    <ActionForm action={connectIntegrationAction}>
      <input type="hidden" name="id" value={integration.id} />
      <div className="flex flex-wrap gap-2">
        <div className="min-w-0 flex-1 basis-64">
          <Input
            name="url"
            type="url"
            dir="ltr"
            required
            autoComplete="off"
            spellCheck={false}
            aria-label={t('الرابط')}
            defaultValue={integration.url ?? ''}
            placeholder={placeholder}
            className="font-mono text-xs"
          />
        </div>
        <SubmitButton pendingText={t('لحظة…')} className="h-11">
          {submitLabel}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

/** From a new Google Sheet to a connected one. Menu names as Google shows them in Arabic, English and French. */
async function SheetSteps({ integration }: { integration: Integration }) {
  const t = await getT();
  return (
    <Steps>
      <Step n={1} title={t('افتح ملف جوجل شيت جديداً')}>
        <a href="https://sheets.new" target="_blank" rel="noopener noreferrer" className={buttonClass('outline', 'sm')}>
          <ExternalLink className="size-4" />
          {t('ملف جديد')}
        </a>
        <p>{t('اتركه فارغاً: أسماء الأعمدة تُكتب وحدها عند الربط.')}</p>
        <p>{t('إذا أعطتك منصة توصيل ملفاً بأعمدتها، افتح نسختك منه بدلاً من ملف جديد: بعد الربط تختار ما يكتبه المتجر في كل عمود.')}</p>
      </Step>
      <Step n={2} title={t('افتح محرّر الكود')}>
        <p>
          {t('من قائمة الملف في الأعلى:')}{' '}<Ui>{t('الإضافات ← برمجة التطبيقات')}</Ui>
          <EnFr>Extensions → Apps Script</EnFr>
        </p>
      </Step>
      <Step n={3} title={t('احذف الكود الموجود، والصق هذا الكود، ثم احفظ (Ctrl + S)')}>
        <CopyBlock
          value={sheetScript(integration.secret, {
            about: t('ربط المتجر مع جوجل شيت: كل طلب يُضاف كسطر جديد في هذا الملف.'),
            paste: t('الصق الكود كما هو، بدون تعديل.'),
            works: t('الربط يعمل. انسخ رابط هذه الصفحة والصقه في لوحة تحكم متجرك.'),
          })}
          label={t('نسخ الكود')}
        />
      </Step>
      <Step n={4} title={t('انشر الكود كتطبيق ويب')}>
        <ul className="list-disc space-y-1.5 ps-5">
          <li>
            {t('اضغط')}{' '}<Ui>{t('نشر ← نشر جديد')}</Ui>
            <EnFr>Deploy → New deployment · Déployer → Nouveau déploiement</EnFr>
          </li>
          <li>
            {t('اضغط الترس ⚙ واختر')}{' '}<Ui>{t('تطبيق الويب')}</Ui>
            <EnFr>Web app · Application Web</EnFr>
          </li>
          <li>
            {t('في خانة')}{' '}<Ui>{t('التنفيذ من قِبل')}</Ui>{' '}{t('اختر')}{' '}<Ui>{t('أنا')}</Ui>
            <EnFr>Execute as: Me · Moi</EnFr>
          </li>
          <li>
            {t('في خانة')}{' '}<Ui>{t('المستخدم الذي لديه الإذن بالوصول')}</Ui>{' '}{t('اختر')}{' '}<Ui>{t('أي شخص')}</Ui>{t('، وليس «أي شخص لديه حساب Google»')}
            <EnFr>Who has access: Anyone · Tout le monde</EnFr>
          </li>
          <li>
            {t('اضغط')}{' '}<Ui>{t('نشر::deploy')}</Ui>
            <EnFr>Deploy · Déployer</EnFr>
          </li>
        </ul>
      </Step>
      <Step n={5} title={t('وافق على الصلاحية بحسابك في جوجل')}>
        <p>
          {t('اضغط')}{' '}<Ui>{t('تفويض الوصول')}</Ui>{' '}{t('واختر حسابك.')}
          <EnFr>Authorize access · Autoriser l’accès</EnFr>
        </p>
        <p>
          {t('إذا ظهر تحذير أن جوجل لم تتحقق من التطبيق، اضغط الخيار الذي فيه كلمة')}{' '}<Ui>{t('متقدمة')}</Ui>{t('، ثم الرابط الذي ينتهي بـ')}{' '}
          <Ui>{t('(غير آمن)')}</Ui>{t('، ثم')}{' '}<Ui>{t('السماح')}</Ui>{t('. التحذير عادي: هذا كودك أنت، ويعمل على هذا الملف فقط.')}
          <EnFr>Advanced → (unsafe) → Allow · Paramètres avancés → (non sécurisé) → Autoriser</EnFr>
        </p>
      </Step>
      <Step n={6} title={t('انسخ رابط تطبيق الويب (Web app URL) والصقه هنا')}>
        <UrlForm integration={integration} placeholder="https://script.google.com/macros/s/…/exec" submitLabel={t('ربط')} />
        <p>
          {t('إذا أغلقت نافذة النشر، تجد الرابط في')}{' '}<Ui>{t('نشر ← إدارة عمليات النشر')}</Ui>
          <EnFr>Deploy → Manage deployments · Déployer → Gérer les déploiements</EnFr>
        </p>
      </Step>
    </Steps>
  );
}

async function CodServicesSteps({ sheetUrl }: { sheetUrl: string | null }) {
  const t = await getT();
  return (
    <Steps>
      <Step n={1} title={t('شارك الملف مع COD Services')}>
        <p>
          {t('في ملف جوجل شيت اضغط')}{' '}<Ui>{t('مشاركة')}</Ui>
          {/* Many sellers in Lebanon use Google in French: its word, unless the panel is already in French. */}
          {t.locale !== 'fr' && <>{' '}{t('(بالفرنسية')}{' '}<Ui>Partager</Ui>{')'}</>}
          {t('، وأضف البريد الذي يظهر في')}{' '}
          <a href={COD_SERVICES_PAGE} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 underline">
            {t('صفحة الربط في COD Services')}
          </a>
          .
        </p>
      </Step>
      <Step n={2} title={t('الصق رابط الملف في تلك الصفحة')}>
        {sheetUrl ? <CopyField value={sheetUrl} /> : <p>{t('انسخ رابط الملف من المتصفح.')}</p>}
        <p>
          {t('اضغط')}{' '}<Ui>Connect</Ui>{t('، واختر الورقة، وطابق كل عمود مع نفس الاسم، ثم')}{' '}<Ui>Save</Ui>.
        </p>
      </Step>
    </Steps>
  );
}

export default async function IntegrationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ columns?: string }>;
}) {
  const t = await getT();
  await requireAdmin(MANAGERS);
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  const db = await getDb();
  const [integration] = await db.select().from(integrations).where(eq(integrations.id, id)).limit(1);
  if (!integration) notFound();
  const kind = KINDS[integration.kind];
  const codServices = integration.kind === 'codservices';
  const connected = !!integration.url;

  const [countries, deliveries, [stats], failedMap, productRows, [lebanon], samples, { columns: show }] = await Promise.all([
    countryChoices(),
    db
      .select({
        id: orderDeliveries.id,
        orderId: orderDeliveries.orderId,
        sentAt: orderDeliveries.sentAt,
        error: orderDeliveries.error,
        customerName: orders.customerName,
      })
      .from(orderDeliveries)
      .innerJoin(orders, eq(orders.id, orderDeliveries.orderId))
      .where(eq(orderDeliveries.integrationId, id))
      .orderBy(desc(orderDeliveries.id))
      .limit(15),
    db
      .select({ sent: count(orderDeliveries.sentAt), lastSentAt: max(orderDeliveries.sentAt) })
      .from(orderDeliveries)
      .where(eq(orderDeliveries.integrationId, id)),
    failedDeliveries(),
    codServices
      ? db
          .select({ id: products.id, name: products.name, sku: products.sku })
          .from(products)
          .where(eq(products.active, true))
          .orderBy(asc(products.sortOrder), asc(products.id))
      : [],
    db.select({ id: markets.id, currency: markets.currency, active: markets.active }).from(markets).where(eq(markets.country, 'LB')).limit(1),
    kind.sheet
      ? sheetSamples(integration, { name: t('اسم الزبون'), city: t('المدينة'), address: t('العنوان::address'), product: t('منتج تجريبي') })
      : null,
    searchParams,
  ]);
  const failed = failedMap.get(id) ?? 0;
  // COD Services delivers in Lebanon, in dollars.
  const lebanonProblem = !codServices
    ? null
    : !lebanon
      ? t('لبنان غير مضاف في متجرك، فلا تصل منه طلبات. أضفه بعملة USD وفعّله.')
      : lebanon.currency !== 'USD'
        ? t('عملة لبنان في متجرك {currency}، وCOD Services تعمل بالدولار. غيّرها إلى USD.', { currency: lebanon.currency })
        : !lebanon.active
          ? t('لبنان موقوف في متجرك، فلا تصل منه طلبات. فعّله عندما تبدأ البيع.')
          : null;

  const columnsPanel = samples ? (
    <Panel title={t('أعمدة الملف')}>
      <div className="mb-4 space-y-2 text-sm leading-relaxed text-zinc-600">
        <p>
          {t('كل طلب يُكتب في سطر جديد تحت هذه الأعمدة. المتجر يجد كل عمود باسمه في السطر الأول من الملف، فترتيبها هناك لا يهم، والأعمدة الأخرى في الملف تبقى كما هي.')}
        </p>
        <p>
          {t('إذا أعطتك منصة توصيل ملفاً بأعمدتها، اضغط «قراءة الأعمدة من الملف»، واختر ما يكتبه المتجر في كل عمود، ثم احفظ. إذا كان اسم عمود غير موجود في الملف، لا تُحفظ الأعمدة ويظهر لك اسمه، فلا يضيع أي طلب.')}
        </p>
      </div>
      <ColumnsEditor
        integrationId={integration.id}
        connected={connected}
        saved={columnsOf(integration)}
        defaults={defaultColumns(integration.kind)}
        samples={samples}
        autoRead={show === 'read'}
      />
    </Panel>
  ) : null;

  return (
    <>
      <Link href="/admin/settings/integrations" className="mb-3 inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900">
        <ArrowRight className="size-4 ltr:rotate-180" />
        {t('ربط الطلبات')}
      </Link>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {integrationName(t, integration)}
            {integration.name ? <KindBadge kind={integration.kind} /> : null}
          </span>
        }
        description={t(kind.description)}
      />
      {lebanonProblem ? (
        <Alert tone="warning" className="mb-6">
          {lebanonProblem}{' '}
          <Link href={lebanon ? `/admin/settings/markets/${lebanon.id}` : '/admin/settings/markets'} className="font-semibold underline">
            {lebanon ? t('فتح إعدادات لبنان') : t('الأسواق والشحن')}
          </Link>
        </Alert>
      ) : null}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {connected ? (
            <Panel title={t('الاتصال')}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <IntegrationStatus integration={integration} sent={stats.sent} lastSentAt={stats.lastSentAt} failed={failed} />
                {integration.sheetUrl ? (
                  <a href={integration.sheetUrl} target="_blank" rel="noopener noreferrer" className={buttonClass('outline', 'sm')}>
                    <ExternalLink className="size-4" />
                    {t('فتح الملف')}
                  </a>
                ) : null}
              </div>
              <ActionForm action={testIntegrationAction} className="mt-4">
                <input type="hidden" name="id" value={integration.id} />
                <SubmitButton variant="soft" size="sm" pendingText={t('جاري الاختبار…')}>
                  {kind.sheet ? t('اختبار الاتصال') : t('إرسال طلب تجريبي')}
                </SubmitButton>
                <span className="ms-3 text-xs text-zinc-500">
                  {kind.sheet ? t('لا يضيف أي طلب في الملف.') : t('طلب وهمي باسم «طلب تجريبي».')}
                </span>
              </ActionForm>
            </Panel>
          ) : null}

          {connected && codServices ? (
            <Panel title={t('الخطوة الأخيرة في COD Services (مرة واحدة)')}>
              <CodServicesSteps sheetUrl={integration.sheetUrl} />
            </Panel>
          ) : null}

          {connected ? columnsPanel : null}

          {!kind.sheet ? (
            <Panel title={t('رابط المنصة (Webhook URL)')} bodyClassName="space-y-4">
              <UrlForm integration={integration} placeholder="https://hooks.zapier.com/…" submitLabel={t('حفظ')} />
              <details className="text-sm">
                <summary className="cursor-pointer font-medium text-zinc-700">{t('للمطوّر: شكل البيانات والتوقيع')}</summary>
                <div className="mt-3 space-y-3 text-zinc-600">
                  <p>
                    {t('يُرسل كل طلب بـ')}{' '}<Ui>POST</Ui>{' '}{t('بصيغة')}{' '}<Ui>JSON</Ui>{t('. التوقيع في')}{' '}<Ui>X-Webhook-Signature: sha256=…</Ui>{' '}{t('هو')}{' '}
                    <Ui>HMAC-SHA256</Ui>{' '}{t('للمحتوى بهذا المفتاح. نفس الطلب له دائماً نفس')}{' '}<Ui>id</Ui>.
                  </p>
                  <CopyField label={t('مفتاح التوقيع')} value={integration.secret} />
                  <CopyBlock value={webhookSample()} label={t('نسخ المثال')} />
                </div>
              </details>
            </Panel>
          ) : connected ? (
            <details className="rounded-2xl border border-zinc-200 bg-white">
              <summary className="cursor-pointer px-5 py-3.5 font-semibold text-zinc-900">{t('خطوات الربط والكود (لتغيير الملف)')}</summary>
              <div className="border-t border-zinc-100 p-5">
                <SheetSteps integration={integration} />
              </div>
            </details>
          ) : (
            <Panel title={t('خطوات الربط')}>
              <SheetSteps integration={integration} />
            </Panel>
          )}

          {!connected ? columnsPanel : null}

          <Panel title={t('حالة الطلب من شركة التوصيل')} bodyClassName="space-y-4">
            <div className="space-y-2 text-sm leading-relaxed text-zinc-600">
              <p>
                {t('المتجر يرسل الطلب إلى المنصة، لكن المنصة هي التي تؤكد وتشحن وتسلّم. بهذا الرابط يسأل المتجر كل دقيقة عمّا حدث، ويحدّث حالة كل طلب وحده.')}
              </p>
              <p>{t('الطلب يُعرف برقمه، فتأكّد أن عمود «رقم الطلب» موجود في ملف المنصة. الطلبات التي لا تذكرها المنصة تبقى كما هي.')}</p>
              <p>{t('الحالة تتقدّم فقط: طلب «تم التسليم» لا يعود «جديد»، وطلب ألغيته بيدك يبقى ملغى.')}</p>
            </div>
            <ActionForm action={saveStatusUrlAction}>
              <input type="hidden" name="id" value={integration.id} />
              <div className="flex flex-wrap gap-2">
                <div className="min-w-0 flex-1 basis-64">
                  <Input
                    name="statusUrl"
                    type="url"
                    dir="ltr"
                    autoComplete="off"
                    spellCheck={false}
                    aria-label={t('رابط الحالات')}
                    defaultValue={integration.statusUrl ?? ''}
                    placeholder="https://…/functions/v1/store-status?c=…"
                    className="font-mono text-xs"
                  />
                </div>
                <SubmitButton variant="outline" pendingText={t('لحظة…')} className="h-11">
                  {t('حفظ')}
                </SubmitButton>
              </div>
              <p className="mt-2 text-xs text-zinc-500">{t('اتركه فارغاً لإيقاف جلب الحالات.')}</p>
            </ActionForm>
            {integration.statusUrl ? (
              <div className="flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-4">
                <ActionForm action={pullStatusesAction}>
                  <input type="hidden" name="id" value={integration.id} />
                  <SubmitButton variant="soft" size="sm" pendingText={t('جاري السؤال…')}>
                    {t('اسأل الآن')}
                  </SubmitButton>
                </ActionForm>
                {integration.statusLast ? (
                  <span className="text-xs text-zinc-500">
                    {integration.statusLast.error
                      ? t('آخر محاولة {at}: {error}', { at: formatDateTime(new Date(integration.statusLast.at), t.locale), error: integration.statusLast.error })
                      : t('آخر سؤال {at}: وصلت {read} حالة، تغيّر {changed} طلب.', {
                          at: formatDateTime(new Date(integration.statusLast.at), t.locale),
                          read: integration.statusLast.read,
                          changed: integration.statusLast.changed,
                        })}
                  </span>
                ) : null}
              </div>
            ) : null}
          </Panel>

          {deliveries.length > 0 ? (
            <Panel title={t('آخر الطلبات')} bodyClassName="p-0">
              {failed > 0 ? (
                <ActionForm action={resendFailedAction} className="border-b border-zinc-100 px-5 py-3.5">
                  <input type="hidden" name="id" value={integration.id} />
                  <SubmitButton size="sm" pendingText={t('جاري الإرسال…')}>
                    {t('إعادة إرسال الطلبات التي لم تصل ({failed})', { failed })}
                  </SubmitButton>
                </ActionForm>
              ) : null}
              <ul className="divide-y divide-zinc-100 text-sm">
                {deliveries.map((d) => (
                  <li key={d.id} className="px-5 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <Link href={`/admin/orders/${d.orderId}`} className="min-w-0 truncate hover:underline">
                        <span dir="ltr" className="font-semibold text-zinc-900">
                          #{orderNumber(d.orderId)}
                        </span>{' '}
                        <span className="text-zinc-600">{d.customerName}</span>
                      </Link>
                      <DeliveryBadge delivery={d} />
                    </div>
                    {!d.sentAt && d.error ? <p className="mt-1 text-xs text-rose-700">{storedText(t, d.error)}</p> : null}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>

        <div className="space-y-6 lg:self-start">
          {codServices ? (
            <Panel title={t('رموز المنتجات (SKU)')} bodyClassName="p-0">
              <p className="px-5 pt-4 text-xs leading-relaxed text-zinc-500">
                {t('اكتب لكل منتج تبيعه في لبنان نفس الرمز الموجود في COD Services. بدونه لا يُرسل الطلب.')}
              </p>
              <ul className="mt-3 divide-y divide-zinc-100 border-t border-zinc-100 text-sm">
                {productRows.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                    <Link href={`/admin/products/${p.id}`} className="min-w-0 truncate hover:underline">
                      {tr(p.name, defaultLocale)}
                    </Link>
                    {p.sku ? (
                      <code dir="ltr" className="shrink-0 text-xs text-zinc-700">
                        {p.sku}
                      </code>
                    ) : (
                      <Badge className="shrink-0 bg-amber-50 text-amber-900 ring-amber-600/20">{t('بدون رمز')}</Badge>
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          <Panel title={t('الإعدادات')}>
            <ActionForm action={updateIntegrationAction} className="space-y-4">
              <input type="hidden" name="id" value={integration.id} />
              <Field label={t('اسم للتمييز (اختياري)')} htmlFor="name">
                <Input id="name" name="name" maxLength={60} defaultValue={integration.name ?? ''} placeholder={t('مثلاً: طلبات لبنان')} />
              </Field>
              <Field
                label={t('متى يُرسل الطلب؟')}
                htmlFor="sendOn"
                hint={codServices ? t('فريق COD Services يتصل بالزبون ويؤكد الطلب، لذلك الأفضل إرساله فوراً.') : undefined}
              >
                <Select id="sendOn" name="sendOn" defaultValue={integration.sendOn}>
                  {SEND_TRIGGERS.map((trigger) => (
                    <option key={trigger} value={trigger}>
                      {t(TRIGGER_LABELS[trigger])}
                    </option>
                  ))}
                </Select>
              </Field>
              <ChoiceList
                legend={t('طلبات الدول')}
                emptyHint={codServices ? t('COD Services تعمل حالياً في لبنان فقط.') : t('بدون تحديد = كل الدول.')}
                name="country"
                choices={countries}
                selected={integration.countries}
              />
              <label className="flex items-center gap-2.5 text-sm font-medium">
                <input type="checkbox" name="active" defaultChecked={integration.active} className="size-4 accent-brand-600" />
                {t('الربط مفعّل')}
              </label>
              <SubmitButton variant="outline" className="w-full" pendingText={t('جاري الحفظ…')}>
                {t('حفظ')}
              </SubmitButton>
            </ActionForm>
          </Panel>

          <Panel title={t('حذف الربط')}>
            <p className="mb-3 text-sm text-zinc-600">
              {t('تتوقف الطلبات عن الوصول.')}{' '}{kind.sheet ? t('ملف جوجل شيت نفسه لا يُحذف. ') : ''}{t('أضيف {createdAt}.', { createdAt: formatDateTime(integration.createdAt, t.locale) })}
            </p>
            <form action={deleteIntegrationAction}>
              <input type="hidden" name="id" value={integration.id} />
              <ConfirmSubmit message={t('حذف هذا الربط؟')} variant="danger" size="md" className="w-full">
                {t('حذف الربط')}
              </ConfirmSubmit>
            </form>
          </Panel>
        </div>
      </div>
    </>
  );
}
