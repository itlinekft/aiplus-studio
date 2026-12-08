/**
 * SKILL SUPPLEMENTS — `skill-supplements`.
 *
 * A tenant's short writing guidance per editor skill, held in the site's own content store
 * (`szabalyok/kiegeszitesek/<skill>.md`, one Markdown document per skill, `altalanos` for every skill). `szabalyok`
 * returns them (D2); `studio_set_skill_supplement` writes one in two phases on `ketFazisu` (D3). Hosted and self-hosted sites
 * both serve their own store and MCP, so no plugin rebuild and no folder sync is needed (D7).
 *
 * ⚠ The text is the person's data (`aiplus-foreign-text.md`, D5): it appears only inside a tool result, never in a
 * description, an error message or a log, and nothing on the server acts on it. A refusal never echoes it.
 *
 * The two things the server reads in a supplement, both in the `site-guide` document and both by the one closed line
 * test (`isSwitchLine`): whether a change flips only the next-step switch line (`switchOnlyChange`, `guided-next-step`
 * D6), which picks the required right and the sentences; and whether the stored document switches the next-step
 * offers off (`nextStepOffersOn`, `next-step-server-hint` D4), which decides whether a tool answer mentions them.
 * Each yields a yes or no. Nothing else in a supplement changes what a tool does.
 */
import { z } from 'zod';

import { ContentStoreConflictError, type ContentStore, type ContentWrite } from '../content-store/contract.ts';
import { withAudit } from './audit/index.ts';
import { MissingCapabilityError, requireCapability } from './authz.ts';
import { assertContentWriteScope } from './content-scope.ts';
import type { MentesFuggosegek } from './lap-mentes.ts';
import { mcpNext, mcpParam } from './mcp-copy.ts';
import { NEXT_STEP_OFFERS_SETTING } from './settings-registry.ts';
import { ketFazisu, ujjlenyomat } from './terv.ts';

/** The store prefix of the supplements (D1). */
export const SUPPLEMENT_PREFIX = 'szabalyok/kiegeszitesek/';
/** The reserved name of the general supplement, returned on every `szabalyok` call (D1). */
export const GENERAL_SUPPLEMENT = 'altalanos';
/**
 * A skill name (D1): the provisioner's kebab rule for a tenant's own skills (`plugin-skillek.ts` `KEBAB`), which the
 * editor plugin's skills follow too, at most 64 characters (the limit of a SKILL.md `name`).
 */
export const SKILL_NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SKILL_NAME_MAX = 64;
/** Characters after normalisation (D1): a context limit, the same for every company profile. */
export const SUPPLEMENT_MAX_CHARS = 2000;
/** Supplement documents in the store, `altalanos` included (D1). */
export const SUPPLEMENT_MAX_FILES = 40;

export const supplementPath = (skill: string): string => `${SUPPLEMENT_PREFIX}${skill}.md`;
export const isSkillName = (s: unknown): s is string =>
  typeof s === 'string' && s.length <= SKILL_NAME_MAX && SKILL_NAME_RE.test(s);

/**
 * Characters a person cannot see in the plan they approve (D1): C0 controls other than a tab and a line feed, DEL and
 * the C1 controls, zero-width characters and bidi controls. The same set the article audit refuses as a hidden
 * instruction (`cikk-audit.ts`, `REJTETT`): the editor's yes to the plan only guards what the editor can read.
 */
// eslint-disable-next-line no-control-regex
const HIDDEN_RE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/;

/** Characters, not UTF-16 code units: an emoji counts once (D1). */
export const charCount = (s: string): number => [...s].length;

/** NFC, `\n` line ends, trimmed (D1). */
export function normaliseSupplement(text: string): string {
  return text.normalize('NFC').replace(/\r\n?/g, '\n').trim();
}

// ── The guide's switch (`guided-next-step` D6) ─────────────────────────────────────────────────────────────────────

/** The stored form of `off` of the setting `guide.next_step_offers`. No such line means `on`. */
export const GUIDE_SWITCH_LINE = 'next-step-offers: off';

/** Whether a skill's supplement is the document the settings registry names as the switch's store (`site-guide`). */
export const isGuideDocument = (skill: string): boolean => supplementPath(skill) === NEXT_STEP_OFFERS_SETTING.storagePath;

/** The closed reading: only that exact line switches off, case and surrounding space ignored. */
const isSwitchLine = (line: string): boolean => line.trim().toLowerCase() === GUIDE_SWITCH_LINE;

export type SwitchDirection = 'off' | 'on';

/**
 * Whether a change flips only the guide's switch, and which way (`guided-next-step` D6). Both texts are normalised
 * (`before` is `null` when no document is stored, `after` is `''` when the new text is empty).
 *
 * - `off`: the stored text holds no switch line, and the new text is exactly the stored text followed by the one line
 *   `next-step-offers: off`.
 * - `on`: the stored text holds a switch line, and the new text is exactly the stored text with its switch lines
 *   removed.
 *
 * Nothing else counts: a moved, doubled or padded line, or the line with any other edit, is an ordinary change. So the
 * exception to `content.publish` can add no other text.
 */
export function switchOnlyChange(skill: string, before: string | null, after: string): SwitchDirection | null {
  if (!isGuideDocument(skill)) return null;
  const stored = before ?? '';
  const lines = stored.split('\n');
  if (!lines.some(isSwitchLine)) {
    return after === (stored === '' ? GUIDE_SWITCH_LINE : `${stored}\n${GUIDE_SWITCH_LINE}`) ? 'off' : null;
  }
  return after === normaliseSupplement(lines.filter((l) => !isSwitchLine(l)).join('\n')) ? 'on' : null;
}

const decoder = new TextDecoder();
const encoder = new TextEncoder();

async function readText(store: ContentStore, skill: string): Promise<string | null> {
  const d = await store.read(supplementPath(skill));
  return d === null ? null : decoder.decode(d.bytes);
}

/** The skill names that have a supplement document, sorted, `altalanos` included. */
async function listSkills(store: ContentStore): Promise<string[]> {
  const paths = await store.list(SUPPLEMENT_PREFIX);
  return paths
    .filter((p) => p.startsWith(SUPPLEMENT_PREFIX) && p.endsWith('.md'))
    .map((p) => p.slice(SUPPLEMENT_PREFIX.length, -'.md'.length))
    .filter(isSkillName)
    .sort();
}

/**
 * Whether the site's next-step offers are on (`next-step-server-hint` D4): the server's read of the setting
 * `guide.next_step_offers`, with the same closed line test as `switchOnlyChange`.
 *
 * - no guide document: on (the setting's default);
 * - a switch line anywhere in it, case and surrounding space ignored: off;
 * - a read that throws: off. The person may have switched the offers off, and a missing offer costs less than one
 *   they declined (principle 2). The warning names the error's name only.
 *
 * ⚠ Only this yes or no leaves the function: the document's text is never returned, echoed or logged
 * (`aiplus-foreign-text.md`). It never throws, so it cannot fail the answer it is read for.
 */
export async function nextStepOffersOn(store: ContentStore): Promise<boolean> {
  try {
    const doc = await store.read(NEXT_STEP_OFFERS_SETTING.storagePath);
    if (doc === null) return true;
    return !normaliseSupplement(decoder.decode(doc.bytes)).split('\n').some(isSwitchLine);
  } catch (e) {
    const name = e instanceof Error ? e.name : 'unknown';
    console.warn(`[skill-supplements] the next-step switch is unreadable (${name}): offers are off for this answer`);
    return false;
  }
}

const hiddenFlag = (...texts: (string | null)[]): { hiddenCharacters?: true } =>
  texts.some((t) => t !== null && HIDDEN_RE.test(t)) ? { hiddenCharacters: true } : {};

// ── Read (D2) ──────────────────────────────────────────────────────────────────────────────────────────────────────

export type SupplementsField = {
  readonly general: string | null;
  readonly skill: string | null;
  readonly text: string | null;
  readonly skillsWithSupplements: readonly string[];
  readonly error?: 'ervenytelen-skill';
  /** Set when a returned text holds a character the write path refuses (written outside the tool, e.g. a git push). */
  readonly hiddenCharacters?: true;
  readonly nextStep?: string;
  readonly note: string;
};

/** The data note (D5), from the catalogue, in the AI-surface language. Always present. */
export function supplementsNote(): string {
  return mcpNext('skillSupplement.note');
}

/**
 * The `supplements` field of `szabalyok` (D2). A failed list or read costs only this field (`null`, principle 2):
 * the warning names the code, never the text (principle 8).
 */
export async function readSupplements(store: ContentStore, skill?: string): Promise<SupplementsField | null> {
  try {
    const names = await listSkills(store);
    const general = names.includes(GENERAL_SUPPLEMENT) ? await readText(store, GENERAL_SUPPLEMENT) : null;
    const skillsWithSupplements = names.filter((n) => n !== GENERAL_SUPPLEMENT);
    const base = { general, skillsWithSupplements, note: supplementsNote() };
    if (skill === undefined || skill === '') return { ...base, skill: null, text: null, ...hiddenFlag(general) };
    if (!isSkillName(skill)) {
      // The given name is echoed only as far as a valid name could reach.
      const given = [...skill].slice(0, SKILL_NAME_MAX + 1).join('');
      return { ...base, skill: given, text: null, error: 'ervenytelen-skill', nextStep: mcpNext('skillSupplement.badSkillNext') };
    }
    const text = skill === GENERAL_SUPPLEMENT ? general : names.includes(skill) ? await readText(store, skill) : null;
    return { ...base, skill, text, ...hiddenFlag(general, text) };
  } catch (e) {
    console.warn(`[szabalyok] skill supplements unreadable (${(e as Error).name}) — supplements is null`);
    return null;
  }
}

// ── Write (D3, D4) ─────────────────────────────────────────────────────────────────────────────────────────────────

export const SetSkillSupplementSchema = {
  skill: z.string().describe(mcpParam('studio_set_skill_supplement', 'skill')),
  text: z.string().describe(mcpParam('studio_set_skill_supplement', 'text')),
  tervAzonosito: z.string().optional().describe(mcpParam('studio_set_skill_supplement', 'tervAzonosito')),
};

export type SkillSupplementCode =
  | 'nincs-jog'
  | 'ervenytelen-skill'
  | 'tul-hosszu'
  | 'tiltott-karakter'
  | 'nincs-valtozas'
  | 'tul-sok-kiegeszites'
  | 'elavult-terv'
  | 'utkozes';

/** The catalogue key of every code's way out — a `Record`, so a new code fails the build here too. */
const WAY_OUT_KEY: Record<SkillSupplementCode, string> = {
  'nincs-jog': 'noPermissionNext',
  'ervenytelen-skill': 'badSkillNext',
  'tul-hosszu': 'tooLongNext',
  'tiltott-karakter': 'controlCharNext',
  'nincs-valtozas': 'unchangedNext',
  'tul-sok-kiegeszites': 'tooManyNext',
  'elavult-terv': 'staleNext',
  utkozes: 'conflictNext',
};

export type SupplementChange = 'add' | 'change' | 'remove';

export type SupplementPlan = {
  readonly skill: string;
  readonly path: string;
  readonly change: SupplementChange;
  readonly before: string | null;
  readonly after: string | null;
  readonly warning: string;
  readonly note: string;
};

export type SkillSupplementResult =
  | { ok: true; fazis: 'terv'; terv: SupplementPlan; tervAzonosito: string; nextStep: string }
  | { ok: true; fazis: 'alkalmazva'; terv: SupplementPlan; tervAzonosito: string; verzio: string; nextStep: string }
  | { ok: false; kod: SkillSupplementCode; nextStep: string; terv?: SupplementPlan; tervAzonosito?: string };

export type SkillSupplementRequest = { readonly skill: string; readonly text: string; readonly tervAzonosito?: string };

const refuse = (
  kod: SkillSupplementCode,
  extra: { terv?: SupplementPlan; tervAzonosito?: string; vars?: Record<string, string | number> } = {},
): SkillSupplementResult => ({
  ok: false,
  kod,
  // ⚠ The way out never carries the supplement text (D3, principle 6).
  nextStep: mcpNext(`skillSupplement.${WAY_OUT_KEY[kod]}`, extra.vars ?? null),
  ...(extra.terv ? { terv: extra.terv } : {}),
  ...(extra.tervAzonosito ? { tervAzonosito: extra.tervAzonosito } : {}),
});

const lacks = (f: MentesFuggosegek, capability: 'content.write' | 'content.publish'): boolean => {
  try {
    requireCapability(f.subject, capability);
    return false;
  } catch (e) {
    if (e instanceof MissingCapabilityError) return true;
    throw e;
  }
};

/**
 * `studio_set_skill_supplement` (D3): plan without a plan id, the exact plan in one commit with it.
 *
 * Who may write (`skill-supplements` D4, `guided-next-step` D6): `content.write` is required first, before any store
 * read. Every change then needs `content.publish`, except a switch-only change of the guide's document, which every
 * connected editor may make. Only the guide's document is read before the publish check: no other skill has a
 * switch-only change.
 */
export async function setSkillSupplement(f: MentesFuggosegek, req: SkillSupplementRequest): Promise<SkillSupplementResult> {
  if (lacks(f, 'content.write')) return refuse('nincs-jog');
  const guide = isGuideDocument(req.skill);
  const mayPublish = !lacks(f, 'content.publish');
  if (!guide && !mayPublish) return refuse('nincs-jog');
  if (!isSkillName(req.skill)) return refuse('ervenytelen-skill');
  const after = normaliseSupplement(req.text);
  const afterOrNull = after === '' ? null : after;

  const { store } = f;
  const skill = req.skill;
  const path = supplementPath(skill);
  // Shown and compared normalised: the stored text carries the trailing line feed the write adds.
  // The bytes `before` was read from: the apply refuses when the plan was fingerprinted from other bytes, so the right
  // decided on one text can never overwrite a newer one that landed between the two reads.
  let beforeBytes: Uint8Array | null = null;
  const readBefore = async (): Promise<string | null> => {
    const doc = await store.read(path);
    beforeBytes = doc === null ? null : doc.bytes;
    return doc === null ? null : normaliseSupplement(decoder.decode(doc.bytes));
  };

  let before: string | null = null;
  let switchOnly: SwitchDirection | null = null;
  if (guide) {
    // The guide's document is read before the publish check and the limits: the one place the server reads a
    // supplement to decide anything. A refusal after it still never echoes either text.
    before = await readBefore();
    // The same text again (a repeated apply of the switch) writes nothing, whoever asks: it is not a missing right.
    if (before === afterOrNull) return refuse('nincs-valtozas');
    switchOnly = switchOnlyChange(skill, before, after);
    if (switchOnly === null && !mayPublish) {
      // With a plan id this is a switch whose document changed since the plan: stale, not a missing right. No plan is
      // returned, because the text sent is no longer a change this editor may make.
      return req.tervAzonosito ? { ok: false, kod: 'elavult-terv', nextStep: mcpNext('skillSupplement.guide.staleNext') } : refuse('nincs-jog');
    }
  }
  // A switch-only change passes the length limit: the stored text may already be at the cap.
  if (switchOnly === null && charCount(after) > SUPPLEMENT_MAX_CHARS) return refuse('tul-hosszu', { vars: { max: SUPPLEMENT_MAX_CHARS } });
  if (HIDDEN_RE.test(after)) return refuse('tiltott-karakter');

  if (!guide) {
    before = await readBefore();
    if (before === afterOrNull) return refuse('nincs-valtozas');
  }
  // A switch-only change passes the document cap too: switching off may add the guide's document.
  const capped = before === null && switchOnly === null;
  if (capped) {
    const count = (await listSkills(store)).length;
    if (count >= SUPPLEMENT_MAX_FILES) return refuse('tul-sok-kiegeszites', { vars: { max: SUPPLEMENT_MAX_FILES } });
  }

  const change: SupplementChange = before === null ? 'add' : afterOrNull === null ? 'remove' : 'change';
  const terv: SupplementPlan = {
    skill,
    path,
    change,
    before,
    after: afterOrNull,
    warning: switchOnly ? mcpNext(`skillSupplement.guide.warning.${switchOnly}`) : mcpNext(`skillSupplement.warning.${change}`, { skill }),
    note: supplementsNote(),
  };

  const result = await ketFazisu(
    store,
    // `before` is in the hashed operation: the plan id then binds to the text the plan shows, even if a write landed
    // between this read and the plan's own fingerprint read (merge review round 2).
    { muvelet: { fajta: 'skillSupplement', skill, text: after, before }, erintettUtak: [path], tervAzonosito: req.tervAzonosito },
    async (kesz) =>
      withAudit(f.subject, { action: 'skill.supplement', resource: skill, tervAzonosito: kesz.id }, f.audit, async () => {
        if (kesz.erintett[0].ujjlenyomat !== ujjlenyomat(beforeBytes)) return { ok: false as const };
        const write: ContentWrite =
          afterOrNull === null ? { op: 'delete', path } : { op: 'put', path, bytes: encoder.encode(`${afterOrNull}\n`) };
        // The name pattern already keeps the path under the prefix; the scope check is the one every content writer runs.
        assertContentWriteScope([write.path]);
        // The count cap again, inside the apply. The head CAS already turns a concurrent add into `utkozes`; this
        // re-check keeps the cap exact without leaning on that.
        if (capped && (await listSkills(store)).length >= SUPPLEMENT_MAX_FILES) return { ok: false as const, full: true as const };
        try {
          const v = await store.commit([write], {
            message: `studio: skill supplement ${skill} (${change})`,
            expectedVersion: kesz.horgony,
          });
          return { ok: true as const, verzio: v.oid };
        } catch (err) {
          if (err instanceof ContentStoreConflictError) return { ok: false as const };
          throw err;
        }
      }),
  );

  if (result.fazis === 'terv') {
    const nextStep = switchOnly ? mcpNext(`skillSupplement.guide.planNext.${switchOnly}`) : mcpNext('skillSupplement.planNext', { skill });
    return { ok: true, fazis: 'terv', terv, tervAzonosito: result.terv.id, nextStep };
  }
  if (result.fazis === 'elavult') {
    const stale = refuse('elavult-terv', { terv, tervAzonosito: result.ujTerv.id });
    // A switch keeps its own question on the new plan.
    return switchOnly ? { ...stale, nextStep: mcpNext(`skillSupplement.guide.planNext.${switchOnly}`) } : stale;
  }
  if (!result.eredmeny.ok) {
    return 'full' in result.eredmeny ? refuse('tul-sok-kiegeszites', { vars: { max: SUPPLEMENT_MAX_FILES } }) : refuse('utkozes');
  }
  return {
    ok: true,
    fazis: 'alkalmazva',
    terv,
    tervAzonosito: result.terv.id,
    verzio: result.eredmeny.verzio,
    nextStep: switchOnly ? mcpNext(`skillSupplement.guide.done.${switchOnly}`) : mcpNext(`skillSupplement.done.${change}`, { skill }),
  };
}
