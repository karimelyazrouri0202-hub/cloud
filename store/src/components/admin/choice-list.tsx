export type Choice = { value: string; label: string };

/** Checkboxes; none ticked = all (or what `emptyHint` says). */
export function ChoiceList({
  legend,
  emptyHint,
  name,
  choices,
  selected,
}: {
  legend: string;
  emptyHint: string;
  name: string;
  choices: Choice[];
  selected: string[];
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-zinc-700">{legend}</legend>
      <div className="max-h-44 divide-y divide-zinc-100 overflow-y-auto rounded-xl border border-zinc-200">
        {choices.map((c) => (
          <label key={c.value} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-zinc-50">
            <input
              type="checkbox"
              name={name}
              value={c.value}
              defaultChecked={selected.includes(c.value)}
              className="size-4 shrink-0 accent-brand-600"
            />
            <span className="min-w-0 flex-1 truncate">{c.label}</span>
          </label>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-zinc-500">{emptyHint}</p>
    </fieldset>
  );
}

/** Country codes ticked in a ChoiceList. */
export function pickedCountries(formData: FormData, name = 'country'): string[] {
  const codes = formData.getAll(name).map((v) => String(v).toUpperCase());
  return [...new Set(codes.filter((v) => /^[A-Z]{2}$/.test(v)))];
}
