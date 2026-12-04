/**
 * A PLACEHOLDER NEVER SHOWS ON A REAL TENANT — `first-tenant-fixes` 2.3, design D6, spec `site-contact`.
 *
 * `tenant:init` writes sample values (`MINTA: telefonszám`) so a demo and the first-run construction page have
 * something to show. On a tenant that is not a demo, such a value renders as nothing: the header, the contact
 * card and the footer call this before they print a phone, an email or a tax number.
 */
const MINTA = /^\s*(MINTA|SAMPLE)\s*:/i;

export function mintaErtek(s: string | null | undefined): boolean {
  return typeof s === 'string' && MINTA.test(s);
}

/** The value to print, or `''` when there is none or it is a placeholder on a non-demo tenant. */
export function valodiErtek(s: string | null | undefined, demo: boolean): string {
  if (typeof s !== 'string' || s.trim() === '') return '';
  return !demo && mintaErtek(s) ? '' : s;
}

/** A phone number as a `tel:` target: digits and a leading `+` only. */
export function telHivatkozas(telefon: string): string {
  return `tel:${telefon.replace(/[^0-9+]/g, '')}`;
}

/**
 * A catalogue list as the public surfaces may show it (`kereshetoseg-skill` D3): an entry whose texts hold a template
 * sample (`tenant:init`'s „MINTA: szolgáltatás") is left out on a non-demo tenant. Every string value of the entry,
 * one level of `{hu, en}` objects included, is checked; ids and paths are not text and never match.
 */
export function mintaNelkul<T extends object>(lista: readonly T[], demo: boolean): T[] {
  if (demo) return [...lista];
  const szovegek = (x: unknown): string[] =>
    typeof x === 'string' ? [x] : x && typeof x === 'object' && !Array.isArray(x) ? Object.values(x).flatMap(szovegek) : [];
  return lista.filter((e) => !szovegek(e).some(mintaErtek));
}
