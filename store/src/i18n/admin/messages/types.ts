/** Translations of one Arabic text of the panel: French, English, Spanish. */
export type Entry = readonly [fr: string, en: string, es: string];

/** A part of the panel's texts: Arabic text (the key) → its translations. */
export type Entries = Record<string, Entry>;
