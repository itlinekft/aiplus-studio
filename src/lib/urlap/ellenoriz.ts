/**
 * A SUBMISSION, CHECKED AGAINST ITS BLOCK — `first-tenant-fixes` 1.3, design D2, spec `site-contact`
 * („A submission is checked against the published block").
 *
 * The browser's field list is never trusted: the route hands this the fields the PUBLISHED block declares,
 * and every key the request carries must be one of them. A refusal names a code and, where it helps the
 * visitor, the field's key — never the submitted value (principle 6: a refusal does not echo the request).
 */
import { holds, offeredOptions, type Answers } from './conditions.ts';
import { ERTEK_HATAR, JELOLO_ERTEK, mezoKulcsok, submissionCondition, type MezoFajta, type UrlapMezo } from './mezok.ts';

export type ElutasitasKod = 'hibas_mezo' | 'tul_hosszu';

/** One accepted field, ready for the mail: its label comes from the block, its value from the visitor. */
export type ElfogadottMezo = { readonly kulcs: string; readonly fajta: MezoFajta; readonly cimke?: string; readonly ertek: string };

export type Ellenorzes =
  | { readonly ok: true; readonly mezok: readonly ElfogadottMezo[]; readonly answers: Answers }
  | { readonly ok: false; readonly kod: ElutasitasKod; readonly mezo?: string };

const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/;
const TELEFON = /^\+?[0-9 ()/.-]+$/;
const DATUM = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `form-field-types` D1: `YYYY-MM-DD` and a real calendar day (2026-02-30 is not one). */
export function valosNap(s: string): boolean {
  const m = DATUM.exec(s);
  if (!m) return false;
  const [e, h, n] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(e, h - 1, n));
  return e >= 1900 && e <= 2200 && d.getUTCFullYear() === e && d.getUTCMonth() === h - 1 && d.getUTCDate() === n;
}

/** Collapses line breaks in one-line kinds, so a value cannot inject a header-like line into the mail. */
function normalizal(fajta: MezoFajta, v: string): string {
  const t = v.replace(/\r\n?/g, '\n').trim();
  return fajta === 'uzenet' ? t : t.replace(/\s+/g, ' ');
}

export function ellenorizBekuldest(mezok: readonly UrlapMezo[], bemenet: unknown): Ellenorzes {
  if (typeof bemenet !== 'object' || bemenet === null || Array.isArray(bemenet)) return { ok: false, kod: 'hibas_mezo' };
  const kulcsok = mezoKulcsok(mezok);
  const adott = bemenet as Record<string, unknown>;
  // An undeclared key is refused without naming it: it is the request's, not the block's.
  if (Object.keys(adott).some((k) => !kulcsok.includes(k))) return { ok: false, kod: 'hibas_mezo' };

  const elfogadott: ElfogadottMezo[] = [];
  // D2: the accepted answers of the shown fields, what the later conditions and the thank-you rules read
  const answers: Record<string, string | readonly string[]> = {};
  for (const [i, m] of mezok.entries()) {
    const kulcs = kulcsok[i]!;
    if (m.showWhen) {
      const c = submissionCondition(mezok, m.showWhen);
      // a hidden field's answer is dropped, not refused: without JavaScript every question is shown
      if (!c || !holds(c, answers)) continue;
    }
    const rules = (m.optionsWhen ?? []).flatMap((r) => {
      const showWhen = submissionCondition(mezok, r.showWhen);
      return showWhen ? [{ showWhen, opciok: r.opciok }] : [];
    });
    const offered = offeredOptions(m.opciok ?? [], rules, answers);
    if (m.fajta === 'multiselect') {
      const raw = adott[kulcs];
      const list = raw === undefined ? [] : typeof raw === 'string' ? [raw] : raw;
      if (!Array.isArray(list) || list.length > offered.length || list.some((v) => typeof v !== 'string' || !offered.includes(v))) {
        return { ok: false, kod: 'hibas_mezo', mezo: kulcs };
      }
      // the block's order, each once
      const chosen = offered.filter((o) => list.includes(o));
      if (chosen.length === 0) {
        if (m.kotelezo) return { ok: false, kod: 'hibas_mezo', mezo: kulcs };
        continue;
      }
      answers[kulcs] = chosen;
      elfogadott.push({ kulcs, fajta: m.fajta, ...(m.cimke ? { cimke: m.cimke } : {}), ertek: chosen.join(', ') });
      continue;
    }
    const nyers = adott[kulcs];
    if (nyers !== undefined && typeof nyers !== 'string') return { ok: false, kod: 'hibas_mezo', mezo: kulcs };
    const ertek = normalizal(m.fajta, nyers ?? '');
    if (ertek === '') {
      if (m.kotelezo) return { ok: false, kod: 'hibas_mezo', mezo: kulcs };
      continue;
    }
    if (ertek.length > ERTEK_HATAR[m.fajta]) return { ok: false, kod: 'tul_hosszu', mezo: kulcs };
    const jo =
      m.fajta === 'email' ? EMAIL.test(ertek)
      : m.fajta === 'telefon' ? TELEFON.test(ertek) && (ertek.match(/[0-9]/g) ?? []).length >= 6
      : m.fajta === 'valasztas' || m.fajta === 'radio' ? offered.includes(ertek)
      : m.fajta === 'jelolo' ? ertek === JELOLO_ERTEK
      : m.fajta === 'datum' ? valosNap(ertek)
      : true;
    if (!jo) return { ok: false, kod: 'hibas_mezo', mezo: kulcs };
    answers[kulcs] = ertek;
    elfogadott.push({ kulcs, fajta: m.fajta, ...(m.cimke ? { cimke: m.cimke } : {}), ertek });
  }
  return { ok: true, mezok: elfogadott, answers };
}
