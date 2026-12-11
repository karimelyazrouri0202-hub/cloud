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
import { failedDeliveries, webhookSample } from '@/lib/integrations';
import { MANAGERS } from '@/lib/roles';
import { sheetScript } from '@/lib/sheet-script';
import { formatDateTime, orderNumber } from '@/lib/utils';
import { countryChoices } from '../../../choices';
import {
  connectIntegrationAction,
  deleteIntegrationAction,
  resendFailedAction,
  testIntegrationAction,
  updateIntegrationAction,
} from '../actions';
import { DeliveryBadge, EnFr, integrationName, IntegrationStatus, KindBadge, Step, Steps, Ui } from '../integration-ui';

export const metadata: Metadata = { title: 'إعدادات الربط' };

const COD_SERVICES_PAGE = 'https://codservices.com/admin/sources/create/googlesheet';

function UrlForm({ integration, placeholder, submitLabel }: { integration: Integration; placeholder: string; submitLabel: string }) {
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
            aria-label="الرابط"
            defaultValue={integration.url ?? ''}
            placeholder={placeholder}
            className="font-mono text-xs"
          />
        </div>
        <SubmitButton pendingText="لحظة…" className="h-11">
          {submitLabel}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

/** From a new Google Sheet to a connected one. Menu names as Google shows them in Arabic, English and French. */
function SheetSteps({ integration }: { integration: Integration }) {
  return (
    <Steps>
      <Step n={1} title="افتح ملف جوجل شيت جديداً">
        <a href="https://sheets.new" target="_blank" rel="noopener noreferrer" className={buttonClass('outline', 'sm')}>
          <ExternalLink className="size-4" />
          ملف جديد
        </a>
        <p>اتركه فارغاً: أسماء الأعمدة تُكتب وحدها عند الربط.</p>
      </Step>
      <Step n={2} title="افتح محرّر الكود">
        <p>
          من قائمة الملف في الأعلى: <Ui>الإضافات ← برمجة التطبيقات</Ui>
          <EnFr>Extensions → Apps Script</EnFr>
        </p>
      </Step>
      <Step n={3} title="احذف الكود الموجود، والصق هذا الكود، ثم احفظ (Ctrl + S)">
        <CopyBlock value={sheetScript(integration.secret)} label="نسخ الكود" />
      </Step>
      <Step n={4} title="انشر الكود كتطبيق ويب">
        <ul className="list-disc space-y-1.5 ps-5">
          <li>
            اضغط <Ui>نشر ← نشر جديد</Ui>
            <EnFr>Deploy → New deployment · Déployer → Nouveau déploiement</EnFr>
          </li>
          <li>
            اضغط الترس ⚙ واختر <Ui>تطبيق الويب</Ui>
            <EnFr>Web app · Application Web</EnFr>
          </li>
          <li>
            في خانة <Ui>التنفيذ من قِبل</Ui> اختر <Ui>أنا</Ui>
            <EnFr>Execute as: Me · Moi</EnFr>
          </li>
          <li>
            في خانة <Ui>المستخدم الذي لديه الإذن بالوصول</Ui> اختر <Ui>أي شخص</Ui>، وليس «أي شخص لديه حساب Google»
            <EnFr>Who has access: Anyone · Tout le monde</EnFr>
          </li>
          <li>
            اضغط <Ui>نشر</Ui>
            <EnFr>Deploy · Déployer</EnFr>
          </li>
        </ul>
      </Step>
      <Step n={5} title="وافق على الصلاحية بحسابك في جوجل">
        <p>
          اضغط <Ui>تفويض الوصول</Ui> واختر حسابك.
          <EnFr>Authorize access · Autoriser l’accès</EnFr>
        </p>
        <p>
          إذا ظهر تحذير أن جوجل لم تتحقق من التطبيق، اضغط الخيار الذي فيه كلمة <Ui>متقدمة</Ui>، ثم الرابط الذي ينتهي بـ{' '}
          <Ui>(غير آمن)</Ui>، ثم <Ui>السماح</Ui>. التحذير عادي: هذا كودك أنت، ويعمل على هذا الملف فقط.
          <EnFr>Advanced → (unsafe) → Allow · Paramètres avancés → (non sécurisé) → Autoriser</EnFr>
        </p>
      </Step>
      <Step n={6} title="انسخ رابط تطبيق الويب (Web app URL) والصقه هنا">
        <UrlForm integration={integration} placeholder="https://script.google.com/macros/s/…/exec" submitLabel="ربط" />
        <p>
          إذا أغلقت نافذة النشر، تجد الرابط في <Ui>نشر ← إدارة عمليات النشر</Ui>
          <EnFr>Deploy → Manage deployments · Déployer → Gérer les déploiements</EnFr>
        </p>
      </Step>
    </Steps>
  );
}

function CodServicesSteps({ sheetUrl }: { sheetUrl: string | null }) {
  return (
    <Steps>
      <Step n={1} title="شارك الملف مع COD Services">
        <p>
          في ملف جوجل شيت اضغط <Ui>مشاركة</Ui> (بالفرنسية <Ui>Partager</Ui>)، وأضف البريد الذي يظهر في{' '}
          <a href={COD_SERVICES_PAGE} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 underline">
            صفحة الربط في COD Services
          </a>
          .
        </p>
      </Step>
      <Step n={2} title="الصق رابط الملف في تلك الصفحة">
        {sheetUrl ? <CopyField value={sheetUrl} /> : <p>انسخ رابط الملف من المتصفح.</p>}
        <p>
          اضغط <Ui>Connect</Ui>، واختر الورقة، وطابق كل عمود مع نفس الاسم، ثم <Ui>Save</Ui>.
        </p>
      </Step>
    </Steps>
  );
}

export default async function IntegrationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin(MANAGERS);
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  const db = await getDb();
  const [integration] = await db.select().from(integrations).where(eq(integrations.id, id)).limit(1);
  if (!integration) notFound();
  const kind = KINDS[integration.kind];
  const codServices = integration.kind === 'codservices';
  const connected = !!integration.url;

  const [countries, deliveries, [stats], failedMap, productRows, [lebanon]] = await Promise.all([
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
  ]);
  const failed = failedMap.get(id) ?? 0;
  // COD Services delivers in Lebanon, in dollars.
  const lebanonProblem = !codServices
    ? null
    : !lebanon
      ? 'لبنان غير مضاف في متجرك، فلا تصل منه طلبات. أضفه بعملة USD وفعّله.'
      : lebanon.currency !== 'USD'
        ? `عملة لبنان في متجرك ${lebanon.currency}، وCOD Services تعمل بالدولار. غيّرها إلى USD.`
        : !lebanon.active
          ? 'لبنان موقوف في متجرك، فلا تصل منه طلبات. فعّله عندما تبدأ البيع.'
          : null;

  return (
    <>
      <Link href="/admin/settings/integrations" className="mb-3 inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900">
        <ArrowRight className="size-4" />
        ربط الطلبات
      </Link>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {integrationName(integration)}
            {integration.name ? <KindBadge kind={integration.kind} /> : null}
          </span>
        }
        description={kind.description}
      />
      {lebanonProblem ? (
        <Alert tone="warning" className="mb-6">
          {lebanonProblem}{' '}
          <Link href={lebanon ? `/admin/settings/markets/${lebanon.id}` : '/admin/settings/markets'} className="font-semibold underline">
            {lebanon ? 'فتح إعدادات لبنان' : 'الأسواق والشحن'}
          </Link>
        </Alert>
      ) : null}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {connected ? (
            <Panel title="الاتصال">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <IntegrationStatus integration={integration} sent={stats.sent} lastSentAt={stats.lastSentAt} failed={failed} />
                {integration.sheetUrl ? (
                  <a href={integration.sheetUrl} target="_blank" rel="noopener noreferrer" className={buttonClass('outline', 'sm')}>
                    <ExternalLink className="size-4" />
                    فتح الملف
                  </a>
                ) : null}
              </div>
              <ActionForm action={testIntegrationAction} className="mt-4">
                <input type="hidden" name="id" value={integration.id} />
                <SubmitButton variant="soft" size="sm" pendingText="جاري الاختبار…">
                  {kind.sheet ? 'اختبار الاتصال' : 'إرسال طلب تجريبي'}
                </SubmitButton>
                <span className="ms-3 text-xs text-zinc-500">
                  {kind.sheet ? 'لا يضيف أي طلب في الملف.' : 'طلب وهمي باسم «طلب تجريبي».'}
                </span>
              </ActionForm>
            </Panel>
          ) : null}

          {connected && codServices ? (
            <Panel title="الخطوة الأخيرة في COD Services (مرة واحدة)">
              <CodServicesSteps sheetUrl={integration.sheetUrl} />
            </Panel>
          ) : null}

          {!kind.sheet ? (
            <Panel title="رابط المنصة (Webhook URL)" bodyClassName="space-y-4">
              <UrlForm integration={integration} placeholder="https://hooks.zapier.com/…" submitLabel="حفظ" />
              <details className="text-sm">
                <summary className="cursor-pointer font-medium text-zinc-700">للمطوّر: شكل البيانات والتوقيع</summary>
                <div className="mt-3 space-y-3 text-zinc-600">
                  <p>
                    يُرسل كل طلب بـ <Ui>POST</Ui> بصيغة <Ui>JSON</Ui>. التوقيع في <Ui>X-Webhook-Signature: sha256=…</Ui> هو{' '}
                    <Ui>HMAC-SHA256</Ui> للمحتوى بهذا المفتاح. نفس الطلب له دائماً نفس <Ui>id</Ui>.
                  </p>
                  <CopyField label="مفتاح التوقيع" value={integration.secret} />
                  <CopyBlock value={webhookSample()} label="نسخ المثال" />
                </div>
              </details>
            </Panel>
          ) : connected ? (
            <details className="rounded-2xl border border-zinc-200 bg-white">
              <summary className="cursor-pointer px-5 py-3.5 font-semibold text-zinc-900">خطوات الربط والكود (لتغيير الملف)</summary>
              <div className="border-t border-zinc-100 p-5">
                <SheetSteps integration={integration} />
              </div>
            </details>
          ) : (
            <Panel title="خطوات الربط">
              <SheetSteps integration={integration} />
            </Panel>
          )}

          {deliveries.length > 0 ? (
            <Panel title="آخر الطلبات" bodyClassName="p-0">
              {failed > 0 ? (
                <ActionForm action={resendFailedAction} className="border-b border-zinc-100 px-5 py-3.5">
                  <input type="hidden" name="id" value={integration.id} />
                  <SubmitButton size="sm" pendingText="جاري الإرسال…">
                    إعادة إرسال الطلبات التي لم تصل ({failed})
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
                    {!d.sentAt && d.error ? <p className="mt-1 text-xs text-rose-700">{d.error}</p> : null}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>

        <div className="space-y-6 lg:self-start">
          {codServices ? (
            <Panel title="رموز المنتجات (SKU)" bodyClassName="p-0">
              <p className="px-5 pt-4 text-xs leading-relaxed text-zinc-500">
                اكتب لكل منتج تبيعه في لبنان نفس الرمز الموجود في COD Services. بدونه لا يُرسل الطلب.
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
                      <Badge className="shrink-0 bg-amber-50 text-amber-900 ring-amber-600/20">بدون رمز</Badge>
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          <Panel title="الإعدادات">
            <ActionForm action={updateIntegrationAction} className="space-y-4">
              <input type="hidden" name="id" value={integration.id} />
              <Field label="اسم للتمييز (اختياري)" htmlFor="name">
                <Input id="name" name="name" maxLength={60} defaultValue={integration.name ?? ''} placeholder="مثلاً: طلبات لبنان" />
              </Field>
              <Field
                label="متى يُرسل الطلب؟"
                htmlFor="sendOn"
                hint={codServices ? 'فريق COD Services يتصل بالزبون ويؤكد الطلب، لذلك الأفضل إرساله فوراً.' : undefined}
              >
                <Select id="sendOn" name="sendOn" defaultValue={integration.sendOn}>
                  {SEND_TRIGGERS.map((t) => (
                    <option key={t} value={t}>
                      {TRIGGER_LABELS[t]}
                    </option>
                  ))}
                </Select>
              </Field>
              <ChoiceList
                legend="طلبات الدول"
                emptyHint={codServices ? 'COD Services تعمل حالياً في لبنان فقط.' : 'بدون تحديد = كل الدول.'}
                name="country"
                choices={countries}
                selected={integration.countries}
              />
              <label className="flex items-center gap-2.5 text-sm font-medium">
                <input type="checkbox" name="active" defaultChecked={integration.active} className="size-4 accent-brand-600" />
                الربط مفعّل
              </label>
              <SubmitButton variant="outline" className="w-full" pendingText="جاري الحفظ…">
                حفظ
              </SubmitButton>
            </ActionForm>
          </Panel>

          <Panel title="حذف الربط">
            <p className="mb-3 text-sm text-zinc-600">
              تتوقف الطلبات عن الوصول. {kind.sheet ? 'ملف جوجل شيت نفسه لا يُحذف. ' : ''}أضيف {formatDateTime(integration.createdAt)}.
            </p>
            <form action={deleteIntegrationAction}>
              <input type="hidden" name="id" value={integration.id} />
              <ConfirmSubmit message="حذف هذا الربط؟" variant="danger" size="md" className="w-full">
                حذف الربط
              </ConfirmSubmit>
            </form>
          </Panel>
        </div>
      </div>
    </>
  );
}
