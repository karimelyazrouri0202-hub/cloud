import { CircleAlert, CircleCheck, Clock, ExternalLink, Globe, Star } from 'lucide-react';
import type { Metadata } from 'next';
import { ActionForm } from '@/components/admin/action-form';
import { ConfirmSubmit, CopyField } from '@/components/admin/buttons';
import { PageHeader, Panel } from '@/components/admin/ui';
import { SubmitButton } from '@/components/submit-button';
import { Field, Input } from '@/components/ui';
import { getT } from '@/i18n/admin/server';
import { listOf } from '@/i18n/admin/format';
import { requireAdmin } from '@/lib/auth';
import { apexOf, loadDomains, recordsFor, showDomain, type Domain, type DomainProblem } from '@/lib/domains';
import { getSiteOrigin } from '@/lib/request';
import { cn, formatDateTime } from '@/lib/utils';
import { Step, Steps } from '../integrations/integration-ui';
import { addDomainAction, checkDomainAction, makePrimaryAction, removeDomainAction } from './actions';
import { msg } from '@/i18n/admin/msg';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('الدومين') };
}

/** What to do for each reason a domain does not reach the store yet. */
const PROBLEMS: Record<DomainProblem, string> = {
  dns: msg('لم نجد سجلات هذا الدومين بعد. أضف السجلات أسفله في شركة الدومين: قد تحتاج من بضع دقائق إلى 48 ساعة لتعمل.'),
  elsewhere: msg('الدومين يفتح موقعاً آخر. احذف السجلات القديمة وأضف السجلات أسفله، وتأكد أنك أضفت الدومين في استضافة متجرك.'),
  redirect: msg('استضافتك تحوّل هذا الدومين إلى عنوان آخر (مثلاً من mystore.com إلى www.mystore.com). اربط ذلك العنوان هنا بدلاً منه، أو ألغِ التحويل في استضافتك.'),
  ssl: msg('الدومين يصل إلى متجرك، لكن شهادة الأمان (https) لم تجهز بعد. تجهز عادةً خلال دقائق من إضافة السجلات: تحقق مرة أخرى بعد قليل.'),
  unreachable: msg('الدومين لا يجيب. تأكد من السجلات أسفله ومن أنك أضفت الدومين في استضافة متجرك.'),
};

function StatusTag({ domain, labels }: { domain: Domain; labels: Record<Domain['status'], string> }) {
  const tone = {
    connected: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
    pending: 'bg-amber-50 text-amber-800 ring-amber-600/20',
    failed: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  }[domain.status];
  const Icon = domain.status === 'connected' ? CircleCheck : domain.status === 'pending' ? Clock : CircleAlert;
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', tone)}>
      <Icon className="size-3.5" aria-hidden />
      {labels[domain.status]}
    </span>
  );
}

/** The store's domains, like Shopify's Settings → Domains: connect one, follow its steps, check it, choose the primary. */
export default async function DomainsPage() {
  const t = await getT();
  await requireAdmin(['owner']);
  const [{ domains }, origin] = await Promise.all([loadDomains(), getSiteOrigin()]);
  const primary = domains.find((d) => d.primary && d.status === 'connected');
  const onVercel = Boolean(process.env.VERCEL);
  const statusLabels = { connected: t('متصل'), pending: t('في انتظار الربط'), failed: t('توقف عن العمل') };

  return (
    <>
      <PageHeader
        title={t('الدومين')}
        description={t('اربط دومين متجرك (مثلاً mystore.com) ليفتح الزبائن متجرك عليه، ويظهر في الروابط ومعاينات فيسبوك وواتساب.')}
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Panel title={t('عنوان متجرك الآن')}>
            <a
              href={origin}
              target="_blank"
              rel="noreferrer"
              dir="ltr"
              className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 hover:underline"
            >
              {origin.replace(/^https?:\/\//, '')}
              <ExternalLink className="size-4 text-zinc-400" aria-hidden />
            </a>
            <p className="mt-2 text-sm leading-relaxed text-zinc-500">
              {primary
                ? t('هذا دومينك الرئيسي: كل من يفتح متجرك من عنوان آخر يُرسَل إليه، ولوحة التحكم تعمل على كل العناوين.')
                : t('عندما يتصل دومينك يصبح هو عنوان متجرك: يُرسَل إليه كل الزوار، ويظهر في الروابط ومعاينات فيسبوك وواتساب.')}
            </p>
          </Panel>

          {domains.length === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500">
              {t('لم تربط أي دومين بعد. اكتب دومينك في خانة «ربط دومين».')}
            </p>
          ) : (
            domains.map((domain) => {
              const name = showDomain(domain.host);
              const apex = apexOf(domain.host);
              const other = domain.host === apex ? `www.${apex}` : domain.host === `www.${apex}` ? apex : null;
              const records = recordsFor(domain.host);
              return (
                <section key={domain.host} className="rounded-2xl border border-zinc-200 bg-white">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-zinc-100 px-5 py-3.5">
                    <Globe className="size-5 text-zinc-400" aria-hidden />
                    <h2 dir="ltr" className="font-semibold text-zinc-900">
                      {name}
                    </h2>
                    <StatusTag domain={domain} labels={statusLabels} />
                    {domain.primary ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-zinc-900 px-2 py-0.5 text-xs font-medium text-white">
                        <Star className="size-3" aria-hidden />
                        {t('الرئيسي')}
                      </span>
                    ) : null}
                    <div className="ms-auto flex flex-wrap items-center gap-2">
                      <form action={checkDomainAction}>
                        <input type="hidden" name="domain" value={domain.host} />
                        <SubmitButton variant="outline" size="sm" pendingText={t('جارٍ التحقق…')}>
                          {t('تحقق الآن')}
                        </SubmitButton>
                      </form>
                      {domain.status === 'connected' && !domain.primary ? (
                        <form action={makePrimaryAction}>
                          <input type="hidden" name="domain" value={domain.host} />
                          <SubmitButton variant="outline" size="sm">
                            {t('اجعله الرئيسي')}
                          </SubmitButton>
                        </form>
                      ) : null}
                      <form action={removeDomainAction}>
                        <input type="hidden" name="domain" value={domain.host} />
                        <ConfirmSubmit
                          message={t('إزالة {domain} من متجرك؟ لن يُرسَل إليه الزوار بعد الآن.', { domain: name })}
                          variant="ghost"
                          className="text-zinc-500 hover:text-rose-600"
                        >
                          {t('إزالة')}
                        </ConfirmSubmit>
                      </form>
                    </div>
                  </div>

                  <div className="space-y-4 p-5">
                    <p className="text-xs text-zinc-500">
                      {domain.checkedAt
                        ? t('آخر تحقق: {time}', { time: formatDateTime(new Date(domain.checkedAt), t.locale) })
                        : t('لم يُتحقق منه بعد.')}
                    </p>
                    {domain.status === 'connected' ? (
                      <p className="flex items-start gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                        <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
                        {domain.primary
                          ? t('متجرك يفتح على {domain}، وهو عنوان متجرك الرئيسي.', { domain: name })
                          : t('متجرك يفتح على {domain}. زواره يُرسَلون إلى الدومين الرئيسي.', { domain: name })}
                      </p>
                    ) : null}
                    {domain.problem ? (
                      <div role="note" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900">
                        <p>{t(PROBLEMS[domain.problem])}</p>
                        {domain.seen.length > 0 && (domain.problem === 'elsewhere' || domain.problem === 'unreachable') ? (
                          <p className="mt-1 text-xs">
                            {t('يشير الآن إلى:')} <span dir="ltr">{listOf(t.locale, domain.seen)}</span>
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    <details open={domain.status !== 'connected'} className="group rounded-xl border border-zinc-200">
                      <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-zinc-800 [&::-webkit-details-marker]:hidden">
                        {t('خطوات الربط')}
                      </summary>
                      <div className="border-t border-zinc-100 px-4 py-4">
                        <Steps>
                          <Step n={1} title={t('أضف الدومين في استضافة متجرك')}>
                            <p>
                              {onVercel
                                ? t('في Vercel: افتح مشروع متجرك ← Settings ← Domains، وأضف {domain}.', { domain: name })
                                : t('في استضافة متجرك (مثلاً Vercel ← Settings ← Domains) أضف {domain}، إذا كانت تطلب ذلك.', { domain: name })}
                              {other ? ` ${t('وأضف {other} أيضاً ليفتح متجرك من العنوانين.', { other: showDomain(other) })}` : ''}
                            </p>
                          </Step>
                          <Step n={2} title={t('أضف هذه السجلات في شركة الدومين')}>
                            <p>{t('في الشركة التي اشتريت منها الدومين (GoDaddy أو Namecheap أو Hostinger…) افتح إعدادات DNS، وأضف:')}</p>
                            <div className="overflow-x-auto rounded-xl border border-zinc-200">
                              <table className="w-full min-w-[440px] text-sm">
                                <thead className="bg-zinc-50 text-xs text-zinc-500">
                                  <tr>
                                    <th scope="col" className="px-3 py-2 text-start font-medium">
                                      {t('النوع')}
                                    </th>
                                    <th scope="col" className="px-3 py-2 text-start font-medium">
                                      {t('الاسم (Host)')}
                                    </th>
                                    <th scope="col" className="px-3 py-2 text-start font-medium">
                                      {t('القيمة (Value)')}
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-zinc-100">
                                  {records.map((record) => (
                                    <tr key={`${record.type}-${record.name}`} className="align-top">
                                      <td className="px-3 py-2.5 font-mono text-xs font-semibold text-zinc-800" dir="ltr">
                                        {record.type}
                                      </td>
                                      <td className="px-3 py-2.5">
                                        <code dir="ltr" className="text-xs text-zinc-800">
                                          {record.name}
                                        </code>
                                        {record.extra ? (
                                          <span className="mt-1 block text-[11px] leading-4 text-zinc-500">
                                            {t('اختياري: ليفتح {host} متجرك أيضاً', {
                                              host: showDomain(record.name === '@' ? apex : `www.${apex}`),
                                            })}
                                          </span>
                                        ) : null}
                                      </td>
                                      <td className="px-3 py-2.5">
                                        {record.value ? (
                                          <CopyField value={record.value} />
                                        ) : (
                                          <span className="text-xs text-zinc-500">
                                            {record.type === 'A'
                                              ? t('عنوان IP الذي تعطيه استضافتك')
                                              : t('العنوان الذي تعطيه استضافتك')}
                                          </span>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                            <p className="text-xs">
                              {t('احذف أي سجل قديم بنفس النوع ونفس الاسم: السجلات القديمة ترسل الزوار إلى موقع آخر. إذا عرضت استضافتك قيمة مختلفة، استعمل قيمتها.')}
                            </p>
                          </Step>
                          <Step n={3} title={t('تحقق من الربط')}>
                            <p>{t('بعد إضافة السجلات اضغط «تحقق الآن». قد تحتاج السجلات من بضع دقائق إلى 48 ساعة لتعمل.')}</p>
                          </Step>
                        </Steps>
                      </div>
                    </details>
                  </div>
                </section>
              );
            })
          )}
        </div>

        <div className="space-y-6 lg:self-start">
          <Panel title={t('ربط دومين')}>
            <ActionForm action={addDomainAction} className="space-y-4" resetOnSuccess>
              <Field
                label={t('دومينك')}
                htmlFor="domain"
                hint={t('اكتب الدومين الذي اشتريته، مثلاً mystore.com أو www.mystore.com.')}
              >
                <Input id="domain" name="domain" dir="ltr" placeholder="mystore.com" autoComplete="off" required maxLength={260} />
              </Field>
              <SubmitButton className="w-full" pendingText={t('جارٍ التحقق…')}>
                {t('ربط الدومين')}
              </SubmitButton>
            </ActionForm>
          </Panel>
          <Panel title={t('لا تملك دوميناً؟')}>
            <p className="text-sm leading-relaxed text-zinc-600">
              {t('اشترِه من شركة دومينات مثل Namecheap أو GoDaddy أو Hostinger (حوالي 10 دولارات في السنة)، ثم اربطه هنا.')}
            </p>
          </Panel>
        </div>
      </div>
    </>
  );
}
