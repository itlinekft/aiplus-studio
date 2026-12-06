/**
 * The services list as the Cégadatok tab edits it: one service per line, and on a site with an English
 * version a second box whose line N is the English of line N. Without a field here a sample service blocked the go-live
 * with no way out in the Studio.
 *
 * ⚠ PURE MODULE: the client panel imports it.
 */
import type { CegAdat } from './ceg.ts';

type Services = NonNullable<CegAdat['szolgaltatasok']>;

export function servicesToText(list: CegAdat['szolgaltatasok']): { hu: string; en: string } {
  return { hu: (list ?? []).map((s) => s.hu).join('\n'), en: (list ?? []).map((s) => s.en ?? '').join('\n') };
}

/** Lines are paired by their place; a line without Hungarian text is dropped with its pair. Nothing left: `null`. */
export function servicesFromText(hu: string, en: string): Services | null {
  const english = en.split('\n').map((x) => x.trim());
  const list = hu
    .split('\n')
    .map((x, i) => ({ hu: x.trim(), en: english[i] ?? '' }))
    .filter((s) => s.hu !== '')
    .map((s) => (s.en === '' ? { hu: s.hu } : s));
  return list.length ? list : null;
}

/**
 * A one-language site shows no English box, so a stored English name follows its Hungarian line by TEXT, never by
 * place: deleting a line must not hand its English to the next one.
 */
export function servicesKeepingEnglish(hu: string, previous: CegAdat['szolgaltatasok']): Services | null {
  const list = servicesFromText(hu, '');
  return (
    list?.map((s) => {
      const en = previous?.find((x) => x.hu === s.hu)?.en;
      return en ? { hu: s.hu, en } : s;
    }) ?? null
  );
}
