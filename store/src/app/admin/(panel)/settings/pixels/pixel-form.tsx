'use client';

import { useT } from '@/i18n/admin/client';
import { useState } from 'react';
import { ActionForm, type FormAction } from '@/components/admin/action-form';
import { ChoiceList, type Choice } from '@/components/admin/choice-list';
import { SubmitButton } from '@/components/submit-button';
import { Field, Input, Textarea } from '@/components/ui';
import type { PixelPlatform } from '@/db/schema';
import { PLATFORMS } from '@/lib/pixel-platforms';
import { cn } from '@/lib/utils';
import { PlatformBadge } from './pixel-ui';

export type PixelFormValues = {
  id?: number;
  platform: PixelPlatform;
  pixelId: string;
  name: string;
  conversionLabel: string;
  testEventCode: string;
  countries: string[];
  productIds: number[];
  active: boolean;
  /** "…a1b2" when an access token is saved (the token itself never reaches the browser). */
  tokenEnd: string | null;
};

const PLATFORM_ORDER: PixelPlatform[] = ['meta', 'tiktok', 'google'];

/** Add or edit a pixel. The fields follow the platform: conversion label for Google, server events for Meta and TikTok. */
export function PixelForm({
  action,
  values,
  countries,
  products,
  submitLabel,
}: {
  action: FormAction;
  values: PixelFormValues;
  countries: Choice[];
  products: Choice[];
  submitLabel: string;
}) {
  const t = useT();
  const editing = values.id !== undefined;
  const [platform, setPlatform] = useState<PixelPlatform>(values.platform);
  const meta = PLATFORMS[platform];
  const id = (name: string) => `pixel-${values.id ?? 'new'}-${name}`;
  const own = platform === values.platform;

  return (
    <ActionForm action={action} className="space-y-4" resetOnSuccess={!editing}>
      {editing ? (
        <>
          <input type="hidden" name="id" value={values.id} />
          <input type="hidden" name="platform" value={platform} />
        </>
      ) : (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-zinc-700">{t('المنصة')}</legend>
          <div className="grid gap-2">
            {PLATFORM_ORDER.map((p) => (
              <label
                key={p}
                className={cn(
                  'flex cursor-pointer items-center gap-2.5 rounded-xl border-2 px-3 py-2.5 text-sm font-medium transition',
                  platform === p ? 'border-brand-600 bg-brand-50/60' : 'border-zinc-200 hover:border-zinc-300',
                )}
              >
                <input
                  type="radio"
                  name="platform"
                  value={p}
                  checked={platform === p}
                  onChange={() => setPlatform(p)}
                  className="size-4 accent-brand-600"
                />
                <PlatformBadge platform={p} />
                <span className="min-w-0 flex-1">{t(PLATFORMS[p].label)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <Field label={t(meta.idLabel)} htmlFor={id('pixelId')} hint={t(meta.idHint)}>
        <Input
          key={platform}
          id={id('pixelId')}
          name="pixelId"
          dir="ltr"
          required
          autoComplete="off"
          spellCheck={false}
          defaultValue={own ? values.pixelId : ''}
          placeholder={meta.idPlaceholder}
          className="font-mono"
        />
      </Field>

      {platform === 'google' ? (
        <Field
          label={t('تسمية تحويل الشراء (Conversion label)')}
          htmlFor={id('label')}
          hint={t('في إعداد علامة التحويل: send_to: \'AW-123456789/AbC-D_efG\'. التسمية هي ما بعد / ، أو الصق القيمة كاملة في خانة المعرّف. بدونها لا تحسب جوجل أدس الطلبات.')}
        >
          <Input
            id={id('label')}
            name="conversionLabel"
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            defaultValue={own ? values.conversionLabel : ''}
            placeholder="AbC-D_efG-h12_34-567"
            className="font-mono"
          />
        </Field>
      ) : (
        <details open={own && (!!values.tokenEnd || !!values.testEventCode)} className="group rounded-xl border border-zinc-200 p-3.5">
          <summary className="cursor-pointer text-sm font-medium text-zinc-800">{t('إرسال الطلبات من السيرفر (اختياري، موصى به)')}</summary>
          <div className="mt-3 space-y-4">
            <p className="text-xs leading-relaxed text-zinc-500">
              {t('يصل كل طلب إلى {short} من السيرفر أيضاً، فلا يضيع إذا حجب المتصفح البكسل (مانع الإعلانات، أجهزة آيفون). الطلب لا يُحسب مرتين.', { short: meta.short })}
            </p>
            <Field
              label={t('رمز الوصول (Access token)')}
              htmlFor={id('token')}
              hint={own && values.tokenEnd ? t('محفوظ ({tokenEnd}). اتركه فارغاً للإبقاء عليه.', { tokenEnd: values.tokenEnd }) : meta.tokenHint && t(meta.tokenHint)}
            >
              <Textarea
                id={id('token')}
                name="accessToken"
                rows={2}
                dir="ltr"
                autoComplete="off"
                spellCheck={false}
                placeholder={own && values.tokenEnd ? t('رمز جديد بدل المحفوظ') : t('الصق الرمز هنا')}
                className="min-h-0 font-mono text-xs"
              />
            </Field>
            {own && values.tokenEnd ? (
              <label className="flex items-center gap-2 text-sm text-zinc-700">
                <input type="checkbox" name="removeToken" className="size-4 accent-brand-600" />
                {t('حذف رمز الوصول المحفوظ')}
              </label>
            ) : null}
            <Field
              label={t('رمز اختبار الأحداث (Test event code)')}
              htmlFor={id('test')}
              hint={t('اختياري، للتجربة فقط: تظهر الطلبات في أداة اختبار الأحداث. احذفه بعد التجربة.')}
            >
              <Input
                id={id('test')}
                name="testEventCode"
                dir="ltr"
                autoComplete="off"
                spellCheck={false}
                defaultValue={own ? values.testEventCode : ''}
                placeholder="TEST12345"
                className="font-mono"
              />
            </Field>
          </div>
        </details>
      )}

      <Field label={t('اسم للتمييز (اختياري)')} htmlFor={id('name')}>
        <Input id={id('name')} name="name" maxLength={60} defaultValue={values.name} placeholder={t('مثلاً: حساب إعلانات المغرب')} />
      </Field>

      <ChoiceList
        legend={t('يعمل في الدول')}
        emptyHint={t('بدون تحديد = كل الدول.')}
        name="country"
        choices={countries}
        selected={values.countries}
      />
      {products.length > 0 ? (
        <ChoiceList
          legend={t('يعمل مع المنتجات')}
          emptyHint={t('بدون تحديد = كل المنتجات.')}
          name="product"
          choices={products}
          selected={values.productIds.map(String)}
        />
      ) : null}

      {editing ? (
        <label className="flex items-center gap-2.5 text-sm font-medium">
          <input type="checkbox" name="active" defaultChecked={values.active} className="size-4 accent-brand-600" />
          {t('البكسل مفعّل')}
        </label>
      ) : null}

      <SubmitButton className="w-full" pendingText={t('جاري الحفظ…')}>
        {submitLabel}
      </SubmitButton>
    </ActionForm>
  );
}
