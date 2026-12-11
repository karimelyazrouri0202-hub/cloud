import { STORED } from '@/lib/stored-texts';
import { listOf } from './format';
import type { T } from './translate';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Each pattern with a variable part, as a regular expression that finds the variables in a saved text. */
const PATTERNS = Object.values(STORED)
  .filter((text) => /\{\w+\}/.test(text))
  .map((text) => {
    const names: string[] = [];
    const source = text
      .split(/\{(\w+)\}/)
      .map((part, i) => (i % 2 ? (names.push(part), '([\\s\\S]*?)') : escape(part)))
      .join('');
    return { text, names, regex: new RegExp(`^${source}$`) };
  });

/** A change saved as «العنوان» is the customer's address, a word that elsewhere in the panel is a title. */
const MEANING: Readonly<Record<string, string>> = { 'العنوان': 'العنوان::address' };

/**
 * A text the store saved in Arabic (src/lib/stored-texts.ts), in the panel's language: «تعديل: الاسم، العنوان» →
 * "Edited: name, address". A text typed by the team, or unknown, stays as it is.
 */
export function storedText(t: T, text: string): string {
  if (t.locale === 'ar' || !text) return text;
  const exact = t(text);
  if (exact !== text) return exact;
  for (const { text: pattern, names, regex } of PATTERNS) {
    const match = regex.exec(text);
    if (!match) continue;
    const vars = Object.fromEntries(
      names.map((name, i) => {
        const value = match[i + 1];
        // The list of changes of an edit: each one is itself a saved text («الاسم», «الكمية: 1 ← 2»).
        return [name, name === 'changes' ? listOf(t.locale, value.split('، ').map((part) => storedText(t, MEANING[part] ?? part))) : storedText(t, value)];
      }),
    );
    return t(pattern, vars);
  }
  return text;
}
