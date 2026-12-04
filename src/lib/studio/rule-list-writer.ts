/**
 * THE RULES-LIST WRITER — `studio_add_rule_entry`, `shared-studio-plugin` 5.1 (design D9).
 *
 * Appends one entry to one of the tenant's three rules lists (`szabalyok/<list>.json`, read by `rule-lists.ts`), in two
 * phases on `ketFazisu`, the pattern of `studio_set_skill_supplement`. Phase one returns the plan; phase two, with the
 * plan's id and only after the person's yes, appends `{szoveg, hozzaadta, mikor, indok}` in one commit.
 *
 * - **Permission:** `content.publish`. `content.write` alone would let the agent that the named-client gate just
 *   refused approve the name itself in two calls (D9).
 * - **Never creates a list:** a missing or malformed document is refused (`lista-olvashatatlan`): "missing" must not
 *   read as "empty" (`hosted-tenants` D27), and the provisioner owns the document's creation.
 * - **Duplicates** use `ruleEntryKey`, the reader's own key (NFC, whitespace collapsed, lower case).
 * - The entry is the person's data (`aiplus-foreign-text.md`): it appears only inside the tool result, and no refusal,
 *   audit record or log line echoes it.
 */
import { z } from 'zod';

import { ContentStoreConflictError, type ContentWrite } from '../content-store/contract.ts';
import { HIDDEN_CHARACTER } from './article-gate.ts';
import { withAudit } from './audit/index.ts';
import { MissingCapabilityError, requireCapability } from './authz.ts';
import { assertContentWriteScope } from './content-scope.ts';
import type { MentesFuggosegek } from './lap-mentes.ts';
import { mcpNext, mcpParam } from './mcp-copy.ts';
import { RULE_LIST_KINDS, parseRuleList, ruleEntryKey, ruleListKey, type RuleListKind } from './rule-lists.ts';
import { charCount, normaliseSupplement } from './skill-supplements.ts';
import { ketFazisu } from './terv.ts';

/** Characters of an entry's text and of its reason (design D9). */
export const RULE_ENTRY_MAX_CHARS = 200;

/**
 * The article gate's hidden-character class (`HIDDEN_CHARACTER`: C0/C1 controls, the soft hyphen, zero-width, invisible
 * operators and bidi controls), plus the line break: a list entry is one line, so `ruleEntryKey` can match its single-line
 * spelling (merge review 5.3). One class, so the writer never stores an entry the gate would refuse.
 */
const hasForbiddenCharacter = (s: string): boolean => HIDDEN_CHARACTER.test(s) || /[\n\r]/.test(s);

export const AddRuleEntrySchema = {
  list: z.enum(RULE_LIST_KINDS).describe(mcpParam('studio_add_rule_entry', 'list')),
  text: z.string().describe(mcpParam('studio_add_rule_entry', 'text')),
  reason: z.string().optional().describe(mcpParam('studio_add_rule_entry', 'reason')),
  tervAzonosito: z.string().optional().describe(mcpParam('studio_add_rule_entry', 'tervAzonosito')),
};

export type RuleEntryCode =
  | 'nincs-jog'
  | 'ervenytelen-lista'
  | 'ures-szoveg'
  | 'tul-hosszu'
  | 'tiltott-karakter'
  | 'lista-olvashatatlan'
  | 'duplikalt-bejegyzes'
  | 'elavult-terv'
  | 'utkozes';

/** The catalogue key of every code's way out — a `Record`, so a new code fails the build here too. */
const WAY_OUT_KEY: Record<RuleEntryCode, string> = {
  'nincs-jog': 'noPermissionNext',
  'ervenytelen-lista': 'badListNext',
  'ures-szoveg': 'emptyNext',
  'tul-hosszu': 'tooLongNext',
  'tiltott-karakter': 'controlCharNext',
  'lista-olvashatatlan': 'unreadableNext',
  'duplikalt-bejegyzes': 'duplicateNext',
  'elavult-terv': 'staleNext',
  utkozes: 'conflictNext',
};

export type RuleEntryPlan = {
  readonly list: RuleListKind;
  readonly path: string;
  readonly entry: { readonly szoveg: string; readonly indok?: string };
  readonly warning: string;
  readonly note: string;
};

export type RuleEntryResult =
  | { ok: true; fazis: 'terv'; terv: RuleEntryPlan; tervAzonosito: string; nextStep: string }
  | { ok: true; fazis: 'alkalmazva'; terv: RuleEntryPlan; tervAzonosito: string; verzio: string; nextStep: string }
  | { ok: false; kod: RuleEntryCode; nextStep: string; terv?: RuleEntryPlan; tervAzonosito?: string };

export type RuleEntryRequest = {
  readonly list: string;
  readonly text: string;
  readonly reason?: string;
  readonly tervAzonosito?: string;
};

const isKind = (s: unknown): s is RuleListKind => (RULE_LIST_KINDS as readonly string[]).includes(s as string);

const refuse = (
  kod: RuleEntryCode,
  extra: { terv?: RuleEntryPlan; tervAzonosito?: string; vars?: Record<string, string | number> } = {},
): RuleEntryResult => ({
  ok: false,
  kod,
  // ⚠ The way out never carries the entry text (principle 6).
  nextStep: mcpNext(`ruleEntry.${WAY_OUT_KEY[kod]}`, extra.vars ?? null),
  ...(extra.terv ? { terv: extra.terv } : {}),
  ...(extra.tervAzonosito ? { tervAzonosito: extra.tervAzonosito } : {}),
});

const encoder = new TextEncoder();

/**
 * The name written into `hozzaadta`: the editor's display name, else the editor id. Never the sign-in address: the list
 * document stays in the store's history (principle 4).
 */
const authorOf = (f: MentesFuggosegek): string => {
  const e = f.subject.editor;
  return (e.displayName?.trim() || e.id).normalize('NFC');
};

/** Thrown inside the audited apply so `withAudit` records a failed outcome; caught right outside and returned as a refusal. */
class RefusedInApply extends Error {
  readonly kod: RuleEntryCode;
  constructor(kod: RuleEntryCode) {
    super(kod);
    this.kod = kod;
  }
}

/** `studio_add_rule_entry` (D9): plan without a plan id, the exact append in one commit with it. */
export async function addRuleEntry(f: MentesFuggosegek, req: RuleEntryRequest): Promise<RuleEntryResult> {
  try {
    requireCapability(f.subject, 'content.publish');
  } catch (e) {
    if (e instanceof MissingCapabilityError) return refuse('nincs-jog');
    throw e;
  }
  if (!isKind(req.list)) return refuse('ervenytelen-lista');
  const kind = req.list;
  const text = normaliseSupplement(req.text);
  const reason = req.reason === undefined ? '' : normaliseSupplement(req.reason);
  if (text === '') return refuse('ures-szoveg');
  if (charCount(text) > RULE_ENTRY_MAX_CHARS || charCount(reason) > RULE_ENTRY_MAX_CHARS) {
    return refuse('tul-hosszu', { vars: { max: RULE_ENTRY_MAX_CHARS } });
  }
  if (hasForbiddenCharacter(text) || hasForbiddenCharacter(reason)) return refuse('tiltott-karakter');

  const { store } = f;
  const path = ruleListKey(kind);
  // The document is read, checked and rebuilt from this one read; the plan id binds to its fingerprint.
  const loadDoc = async (): Promise<{ doc: { bejegyzesek: unknown[] } & Record<string, unknown>; keys: Set<string> } | null> => {
    // A store outage is not a bad document: the read error rethrows (`toolFutas` reports it), and `lista-olvashatatlan`
    // means only a missing or malformed list.
    const raw = await store.read(path);
    if (raw === null) return null;
    try {
      const doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw.bytes)) as unknown;
      const parsed = parseRuleList(doc, kind);
      if (parsed === null) return null;
      return { doc: doc as { bejegyzesek: unknown[] } & Record<string, unknown>, keys: new Set(parsed.entries.map(ruleEntryKey)) };
    } catch {
      return null;
    }
  };

  const loaded = await loadDoc();
  if (loaded === null) return refuse('lista-olvashatatlan');
  if (loaded.keys.has(ruleEntryKey(text))) return refuse('duplikalt-bejegyzes');

  const terv: RuleEntryPlan = {
    list: kind,
    path,
    entry: { szoveg: text, ...(reason !== '' ? { indok: reason } : {}) },
    warning: mcpNext(`ruleEntry.warning.${kind}`, null),
    note: mcpNext('ruleEntry.note', null),
  };

  let result;
  try {
    result = await ketFazisu(
    store,
    { muvelet: { fajta: 'ruleEntry', list: kind, text, reason }, erintettUtak: [path], tervAzonosito: req.tervAzonosito },
    async (kesz) =>
      withAudit(f.subject, { action: 'rules.entry.add', resource: kind, tervAzonosito: kesz.id }, f.audit, async () => {
        // Re-read inside the apply: the head CAS turns a concurrent write into `utkozes`, and a duplicate that landed
        // in between is still caught here.
        const again = await loadDoc();
        if (again === null) throw new RefusedInApply('lista-olvashatatlan');
        if (again.keys.has(ruleEntryKey(text))) throw new RefusedInApply('duplikalt-bejegyzes');
        const next = {
          ...again.doc,
          bejegyzesek: [
            ...again.doc.bejegyzesek,
            { szoveg: text, hozzaadta: authorOf(f), mikor: new Date().toISOString(), ...(reason !== '' ? { indok: reason } : {}) },
          ],
        };
        const write: ContentWrite = { op: 'put', path, bytes: encoder.encode(`${JSON.stringify(next, null, 2)}\n`) };
        assertContentWriteScope([write.path]);
        try {
          const v = await store.commit([write], { message: `studio: rules list ${kind} (add entry)`, expectedVersion: kesz.horgony });
          return { ok: true as const, verzio: v.oid };
        } catch (err) {
          if (err instanceof ContentStoreConflictError) throw new RefusedInApply('utkozes');
          throw err;
        }
      }),
    );
  } catch (err) {
    // A refusal inside the apply is a failed audit outcome (withAudit saw the throw), answered as a refusal here.
    if (err instanceof RefusedInApply) return refuse(err.kod);
    throw err;
  }

  if (result.fazis === 'terv') {
    return { ok: true, fazis: 'terv', terv, tervAzonosito: result.terv.id, nextStep: mcpNext('ruleEntry.planNext', { list: kind }) };
  }
  if (result.fazis === 'elavult') return refuse('elavult-terv', { terv, tervAzonosito: result.ujTerv.id });
  return {
    ok: true,
    fazis: 'alkalmazva',
    terv,
    tervAzonosito: result.terv.id,
    verzio: result.eredmeny.verzio,
    nextStep: mcpNext('ruleEntry.done', { list: kind }),
  };
}
