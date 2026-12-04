/**
 * THE THREE RULES LISTS, READ FROM THE STORE — `shared-studio-plugin` 3.2 (design D3).
 *
 * The provisioner writes `szabalyok/{nevesitett-ugyfelek,jovahagyott-referenciak,tiltott-fordulatok}.json` into the
 * tenant's content store as `{lista, bejegyzesek: [{szoveg, hozzaadta, mikor, indok?}]}` (`hosted-tenants` D27). The
 * store is the one source: the per-tenant plugin's `.txt` files are generated from it, and the shared plugin gets the
 * lists from `szabalyok` at the start of each task.
 *
 * This is the Studio's own closed reader. It does not import the provisioner's `listaHibak`: `services/` never ships
 * in the core, and those messages echo entries.
 *
 * - A missing or malformed document makes the whole result `null`, never a partial list: "missing" must not read as
 *   "empty" (`hosted-tenants` D27). A deliberately empty list is `[]`.
 * - Duplicates are merged on `ruleEntryKey` (NFC, whitespace collapsed, lower case), first spelling kept, with a count warning. The list
 *   writer (design D9) uses the same key.
 * - A warning carries a code, the list kind and a count, never an entry (principle 8). The entries are foreign text:
 *   they leave only as data in the tool result (`aiplus-foreign-text.md` rule 6).
 *
 * ⚠ Imports are RELATIVE with extensions; nothing here reads `src/tenant/*`.
 */
import type { ContentStore } from '../content-store/contract.ts';

export const RULE_LIST_KINDS = ['nevesitett-ugyfelek', 'jovahagyott-referenciak', 'tiltott-fordulatok'] as const;
export type RuleListKind = (typeof RULE_LIST_KINDS)[number];

/** The tenant's direction document beside the lists (`szabalyok-mcp.ts` reads it). */
export const DIRECTION_KEY = 'szabalyok/irany.json';

/** The store key of one list document. */
export function ruleListKey(kind: RuleListKind): string {
  return `szabalyok/${kind}.json`;
}

/** The answer's closed `lists` field. */
export type RuleLists = {
  readonly nevesitettUgyfelek: readonly string[];
  readonly jovahagyottReferenciak: readonly string[];
  readonly tiltottFordulatok: readonly string[];
};

const FIELD: Readonly<Record<RuleListKind, keyof RuleLists>> = {
  'nevesitett-ugyfelek': 'nevesitettUgyfelek',
  'jovahagyott-referenciak': 'jovahagyottReferenciak',
  'tiltott-fordulatok': 'tiltottFordulatok',
};

export type RuleListWarningCode = 'list_missing' | 'list_malformed' | 'list_unreadable' | 'list_duplicates';
/** A warning: code, list kind and count. Never an entry. */
export type RuleListWarning = { readonly code: RuleListWarningCode; readonly list: RuleListKind; readonly count: number };

export type RuleListsRead = {
  readonly lists: RuleLists | null;
  readonly warnings: readonly RuleListWarning[];
  /** The raw bytes of each document read, in `RULE_LIST_KINDS` order, for the kit version; empty when `lists` is null. */
  readonly bytes: readonly Uint8Array[];
};

/**
 * The duplicate and approval key, shared with the list writer and the article gate: NFC, trimmed, every whitespace run
 * collapsed to one space, lower case. The gate's match patterns accept any whitespace run between an entry's words, so
 * the approval comparison must too (merge review 4.6): an approved „Acme  Kft” exempts a watched „Acme Kft”. The
 * provisioner's `listaHibak` uses the same key (4.7), so the two writers agree on one entry.
 */
export function ruleEntryKey(text: string): string {
  return text.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

const nonEmpty = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '';

/**
 * One parsed document → its entries' texts, or `null` when it is not the written shape: an object whose `lista` is
 * `kind`, whose `bejegyzesek` is an array of objects with non-empty `szoveg`, `hozzaadta` and `mikor`, and an optional
 * string `indok`. Only `szoveg` leaves this function.
 */
export function parseRuleList(doc: unknown, kind: RuleListKind): { readonly entries: readonly string[]; readonly duplicates: number } | null {
  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) return null;
  const o = doc as Record<string, unknown>;
  if (o.lista !== kind || !Array.isArray(o.bejegyzesek)) return null;
  const seen = new Set<string>();
  const entries: string[] = [];
  let duplicates = 0;
  for (const b of o.bejegyzesek as unknown[]) {
    if (b === null || typeof b !== 'object' || Array.isArray(b)) return null;
    const e = b as Record<string, unknown>;
    if (!nonEmpty(e.szoveg) || !nonEmpty(e.hozzaadta) || !nonEmpty(e.mikor)) return null;
    if (e.indok !== undefined && typeof e.indok !== 'string') return null;
    const key = ruleEntryKey(e.szoveg);
    if (seen.has(key)) {
      duplicates += 1;
      continue;
    }
    seen.add(key);
    entries.push(e.szoveg);
  }
  return { entries, duplicates };
}

/** The three documents from the store. A read error is `list_unreadable` for that list (an outage is not corruption); it never throws. */
export async function readRuleLists(store: Pick<ContentStore, 'read'>): Promise<RuleListsRead> {
  const warnings: RuleListWarning[] = [];
  const bytes: Uint8Array[] = [];
  const out: Partial<Record<keyof RuleLists, readonly string[]>> = {};
  let ok = true;
  for (const kind of RULE_LIST_KINDS) {
    let raw: Uint8Array | null;
    try {
      raw = (await store.read(ruleListKey(kind)))?.bytes ?? null;
    } catch {
      warnings.push({ code: 'list_unreadable', list: kind, count: 1 });
      ok = false;
      continue;
    }
    if (raw === null) {
      warnings.push({ code: 'list_missing', list: kind, count: 1 });
      ok = false;
      continue;
    }
    let parsed: ReturnType<typeof parseRuleList> = null;
    try {
      parsed = parseRuleList(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)), kind);
    } catch {
      parsed = null;
    }
    if (parsed === null) {
      warnings.push({ code: 'list_malformed', list: kind, count: 1 });
      ok = false;
      continue;
    }
    if (parsed.duplicates > 0) warnings.push({ code: 'list_duplicates', list: kind, count: parsed.duplicates });
    out[FIELD[kind]] = parsed.entries;
    bytes.push(raw);
  }
  if (!ok) {
    // Codes and counts only (principle 8): the kinds are ours, the entries never appear here.
    console.warn(`[szabalyok] rules lists unavailable: ${warnings.filter((w) => w.code !== 'list_duplicates').map((w) => `${w.list}=${w.code}`).join(', ')}`);
    return { lists: null, warnings, bytes: [] };
  }
  return { lists: out as RuleLists, warnings, bytes };
}
