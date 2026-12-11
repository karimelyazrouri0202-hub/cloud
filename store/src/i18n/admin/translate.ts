import { createElement, Fragment, type ReactNode } from 'react';
import { adminNumberLocale, type AdminLocale } from './config';

/** Translations of one language: Arabic text → translated text. */
export type Messages = Readonly<Record<string, string>>;

type Primitive = string | number;

/**
 * Translates a text of the panel. The text is the Arabic one, which is also its key:
 *
 *   t('الطلبات')                                   → 'Commandes'
 *   t('صفحة {page}', { page: 2 })                  → 'Page 2'      (numbers get their grouping: 1,234)
 *   t('{n, plural, one {# طلب} other {# طلبات}}', { n })   → '3 commandes'
 *   t('أضف {code} إلى روابطك', { code: <code>utm_source</code> })  → a React node
 *
 * A text without translation stays in Arabic. The plural forms are those of each language (Arabic has zero, one,
 * two, few, many and other; French, English and Spanish have one, many and other), `=0` matches one number.
 */
export interface T {
  (text: string, vars?: Record<string, Primitive>): string;
  (text: string, vars: Record<string, ReactNode>): ReactNode;
  readonly locale: AdminLocale;
}

const numberFormats = new Map<AdminLocale, Intl.NumberFormat>();
const pluralRules = new Map<AdminLocale, Intl.PluralRules>();

function formatNumber(value: number, locale: AdminLocale): string {
  let format = numberFormats.get(locale);
  if (!format) numberFormats.set(locale, (format = new Intl.NumberFormat(adminNumberLocale(locale))));
  return format.format(value);
}

function pluralOf(value: number, locale: AdminLocale): string {
  let rules = pluralRules.get(locale);
  if (!rules) pluralRules.set(locale, (rules = new Intl.PluralRules(locale)));
  return rules.select(value);
}

/** Index of the brace closing the one at `start`, -1 when it is not closed. */
function closing(text: string, start: number): number {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return i;
  }
  return -1;
}

const PLURAL = /^\s*(\w+)\s*,\s*plural\s*,/;
const FORM = /\s*(=\d+|zero|one|two|few|many|other)\s*\{/y;

/** Replaces each `{n, plural, one {…} other {…}}` with the form of its number, `#` being the number. */
function choosePlurals(text: string, vars: Record<string, ReactNode> | undefined, rulesLocale: AdminLocale, locale: AdminLocale) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    const end = open < 0 ? -1 : closing(text, open);
    if (end < 0) {
      out += text.slice(i);
      break;
    }
    const inner = text.slice(open + 1, end);
    const head = PLURAL.exec(inner);
    if (!head) {
      out += text.slice(i, end + 1);
      i = end + 1;
      continue;
    }
    const value = Number(vars?.[head[1]] ?? 0);
    const forms = new Map<string, string>();
    let j = head[0].length;
    for (;;) {
      FORM.lastIndex = j;
      const form = FORM.exec(inner);
      if (!form) break;
      const bodyStart = FORM.lastIndex - 1;
      const bodyEnd = closing(inner, bodyStart);
      if (bodyEnd < 0) break;
      forms.set(form[1], inner.slice(bodyStart + 1, bodyEnd));
      j = bodyEnd + 1;
    }
    const chosen = forms.get(`=${value}`) ?? forms.get(pluralOf(value, rulesLocale)) ?? forms.get('other') ?? '';
    out += text.slice(i, open) + chosen.replace(/#/g, formatNumber(value, locale));
    i = end + 1;
  }
  return out;
}

const PLACEHOLDER = /\{(\w+)\}/g;

function fill(text: string, vars: Record<string, ReactNode> | undefined, locale: AdminLocale): ReactNode {
  if (!vars) return text;
  const parts: ReactNode[] = [];
  let primitive = true;
  let last = 0;
  for (const match of text.matchAll(PLACEHOLDER)) {
    if (!Object.hasOwn(vars, match[1])) continue;
    const value = vars[match[1]];
    parts.push(text.slice(last, match.index));
    if (typeof value === 'number') parts.push(formatNumber(value, locale));
    else {
      if (typeof value !== 'string') primitive = false;
      parts.push(value);
    }
    last = match.index + match[0].length;
  }
  parts.push(text.slice(last));
  return primitive ? parts.join('') : createElement(Fragment, null, ...parts);
}

/**
 * A word with two meanings names the one it has after «::», so each meaning gets its own translation: t('نشر') is
 * the panel's «Publier», t('نشر::deploy') is Google's «Déployer». The Arabic shows only the text before «::».
 */
export function arabicText(text: string): string {
  const mark = text.indexOf('::');
  return mark < 0 ? text : text.slice(0, mark);
}

export function makeT(locale: AdminLocale, messages: Messages | null): T {
  const t = (text: string, vars?: Record<string, ReactNode>) => {
    const translated = messages?.[text];
    // Without a translation the Arabic text is shown, with the Arabic plural forms.
    const source = translated || arabicText(text);
    const chosen = text.includes(', plural,') || translated?.includes(', plural,')
      ? choosePlurals(source, vars, translated ? locale : 'ar', locale)
      : source;
    return fill(chosen, vars, locale);
  };
  Object.defineProperty(t, 'locale', { value: locale, enumerable: true });
  return t as T;
}
