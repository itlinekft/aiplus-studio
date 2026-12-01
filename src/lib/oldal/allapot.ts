/**
 * THE SITE'S STATE — `first-run-in-desktop` D1 (owner decision: a construction page until the person's go-live).
 *
 * One content-store file at the root, `oldal.json`: `{ v: 1, allapot: "epul" | "elo", elesitve?, elsoKapcsolat? }`,
 * closed fields. This module is the type, the key and the validator, with no store access and no React, so the
 * provisioner (`oldal-allapot`) and the gates load the same code from Node.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */

export const OLDAL_KULCS = 'oldal.json';

export const ALLAPOTOK = ['epul', 'elo'] as const;
export type Allapot = (typeof ALLAPOTOK)[number];

export type OldalAllapot = {
  readonly v: 1;
  readonly allapot: Allapot;
  /** When the person switched the site live (ISO time). */
  readonly elesitve?: string;
  /** The first successful authenticated MCP call (ISO time), written once (D6). */
  readonly elsoKapcsolat?: string;
};

const MEZOK = new Set(['v', 'allapot', 'elesitve', 'elsoKapcsolat']);
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export const isAllapot = (v: unknown): v is Allapot => typeof v === 'string' && (ALLAPOTOK as readonly string[]).includes(v);

/** The document's faults; an empty list means valid. A fault names the field, never the value. */
export function oldalHibai(raw: unknown): string[] {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return ['a dokumentum nem objektum'];
  const d = raw as Record<string, unknown>;
  const hibak: string[] = [];
  for (const k of Object.keys(d)) if (!MEZOK.has(k)) hibak.push(`ismeretlen mező: "${k}"`);
  if (d.v !== 1) hibak.push('a "v" 1 kell legyen');
  if (!isAllapot(d.allapot)) hibak.push(`az "allapot" ${ALLAPOTOK.join(' vagy ')} kell legyen`);
  for (const k of ['elesitve', 'elsoKapcsolat'] as const) {
    if (k in d && (typeof d[k] !== 'string' || !ISO.test(d[k] as string) || Number.isNaN(Date.parse(d[k] as string)))) {
      hibak.push(`a "${k}" ISO-időpont kell legyen`);
    }
  }
  return hibak;
}

/** Runtime validation: a valid document, or THROWS naming the faults and the source. */
export function validateOldal(raw: unknown, forras: string): OldalAllapot {
  const hibak = oldalHibai(raw);
  if (hibak.length > 0) throw new Error(`[oldal] érvénytelen ${OLDAL_KULCS} — ${forras}: ${hibak.join('; ')}`);
  return raw as OldalAllapot;
}

/** The file's bytes as written by the provisioner and the Studio (stable key order, trailing newline). */
export function oldalJson(o: OldalAllapot): string {
  const ki: Record<string, unknown> = { v: 1, allapot: o.allapot };
  if (o.elesitve !== undefined) ki.elesitve = o.elesitve;
  if (o.elsoKapcsolat !== undefined) ki.elsoKapcsolat = o.elsoKapcsolat;
  validateOldal(ki, 'írás');
  return `${JSON.stringify(ki)}\n`;
}

/** What a new tenant's content repo starts with (D1). */
export const UJ_OLDAL: OldalAllapot = { v: 1, allapot: 'epul' };

/** The fix a warning names when the file is missing or unreadable (spec: „names the go-live button and the operator command"). */
export const OLDAL_JAVITAS =
  'a Studio „Indulás" fülén az „Élesítem az oldalt" gomb, vagy az operátor parancsa: provision oldal-allapot <id> elo --vegrehajt';
