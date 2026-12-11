/**
 * Marks a text of the panel kept in a list or a constant, such as the name of an order status: the value stays the
 * Arabic text, and is translated where it is shown, with t(). `npm run i18n:check` finds the texts marked this way.
 */
export const msg = <S extends string>(text: S): S => text;
