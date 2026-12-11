/** A whole number typed in a form field, else null. */
export function wholeNumber(value: FormDataEntryValue | null): number | null {
  const n = typeof value === 'string' && value.trim() ? Number(value) : Number.NaN;
  return Number.isInteger(n) ? n : null;
}
