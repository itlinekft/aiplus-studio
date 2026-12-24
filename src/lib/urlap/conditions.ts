/**
 * WHEN IS A QUESTION SHOWN — `form-steps-and-conditions` D2. One rule for the server's check and the page, so the two
 * cannot disagree. A condition names an earlier field; it holds when that field's answer is one of the listed options.
 *
 * ⚠ PURE MODULE: the client form imports it.
 */
export type Answers = Readonly<Record<string, string | readonly string[] | undefined>>;
export type Condition = { readonly field: string; readonly anyOf: readonly string[] };

export function holds(c: Condition, answers: Answers): boolean {
  const a = answers[c.field];
  if (a === undefined) return false;
  return (typeof a === 'string' ? [a] : a).some((v) => c.anyOf.includes(v));
}

/** The options offered: those named by any rule whose condition holds, else all. The field's own order. */
export function offeredOptions(options: readonly string[], rules: readonly { readonly showWhen: Condition; readonly opciok: readonly string[] }[] | undefined, answers: Answers): readonly string[] {
  const matched = rules?.filter((r) => holds(r.showWhen, answers)) ?? [];
  return matched.length ? options.filter((o) => matched.some((r) => r.opciok.includes(o))) : options;
}

/** The keys of the fields shown, in declared order: a hidden field's answer shows nothing after it. */
export function shownKeys(fields: readonly { readonly key: string; readonly showWhen?: Condition }[], answers: Answers): Set<string> {
  const shown = new Set<string>();
  const counted: Record<string, string | readonly string[] | undefined> = {};
  for (const f of fields) {
    if (f.showWhen && !holds(f.showWhen, counted)) continue;
    shown.add(f.key);
    counted[f.key] = answers[f.key];
  }
  return shown;
}
