/**
 * THE REGISTRATION NUMBER OF A COMPANY OR A SOLE TRADER — `legal-pages-and-registration-number` D1.
 *
 * Ekertv. § 4 (d) asks a business site to show its registration number (corpus `wiki/studio/legal-notice-impresszum-hu.md`).
 * Two shapes, a closed list:
 *
 * - `company`: cégjegyzékszám `cc-ff-nnnnnn`, court 01–20, form 01–23, shape only, no check digit. The rule is the family
 *   kit's `hu-ids` `checkCegjegyzekszam` (aiplus-platform `kit/ts/hu-ids/index.mjs`, source 21/2006. (V. 18.) IM rendelet
 *   9. § (1)), copied because the core is released into a public repo and cannot depend on the private kit. A leading
 *   `Cg.` and the separators (space, dot, dash) are dropped, as the kit does.
 * - `soleTrader`: the egyéni vállalkozó nyilvántartási szám, 8 digits (the Studio's own; the kit has no such rule).
 *
 * The kind is derived from the value, never stored. Pure; never throws, never logs the value.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */

export type RegistrationKind = 'company' | 'soleTrader';

export type RegistrationCheck =
  | { readonly valid: true; readonly kind: RegistrationKind; readonly normalized: string }
  | { readonly valid: false; readonly reason: 'format' | 'court' | 'form' };

/** The value's shape, and its stored form (`01-09-123456`, `12345678`). */
export function checkRegistrationNumber(raw: unknown): RegistrationCheck {
  if (typeof raw !== 'string' || raw.length > 40) return { valid: false, reason: 'format' };
  const digits = raw.replace(/^\s*Cg\.?\s*/i, '').replace(/[\s.-]/g, '');
  if (/^\d{8}$/.test(digits)) return { valid: true, kind: 'soleTrader', normalized: digits };
  if (!/^\d{10}$/.test(digits)) return { valid: false, reason: 'format' };
  const court = Number(digits.slice(0, 2));
  const form = Number(digits.slice(2, 4));
  if (!(court >= 1 && court <= 20)) return { valid: false, reason: 'court' };
  if (!(form >= 1 && form <= 23)) return { valid: false, reason: 'form' };
  return { valid: true, kind: 'company', normalized: `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}` };
}

/** The kind of a stored value, or `null` for a value that is absent or not one of the two shapes. */
export function registrationNumberKind(value: string | null | undefined): RegistrationKind | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const c = checkRegistrationNumber(value);
  return c.valid ? c.kind : null;
}
