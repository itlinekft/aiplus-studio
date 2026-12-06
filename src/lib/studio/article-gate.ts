/**
 * THE ARTICLE GATE ON THE SERVER — `shared-studio-plugin` group 4 (design D4).
 *
 * The editor plugin's `cikk-gate` hook judged article writes on the person's machine, and it fails open: a missing list
 * file is a silent check, an exception allows the call (`hook-survey.md`). The shared plugin ships no hook, so the Studio
 * makes the checks itself, from the store's rules lists (`rule-lists.ts`), read once per request.
 *
 * - **Hidden and control characters** are refused on every tenant (they read no list).
 * - **A named client** (on `nevesitett-ugyfelek`, not on `jovahagyott-referenciak`) is refused on a `shared` tenant and
 *   is a warning with an audit code on a `per-tenant` one, whose hook still runs (D4, rollout). The match uses
 *   Unicode-aware word boundaries: the hook's `\b` fails next to an accented letter.
 * - **A banned phrase** (`tiltott-fordulatok`) is a warning, never a refusal: the text is stored (`tenant-szerzodes.ts`,
 *   „Puha tiltólista: jelzés, nem elutasítás”).
 * - **Unreadable lists** refuse a `shared` tenant's write (principle 2: an unchecked article could publish a name); a
 *   `per-tenant` tenant skips the list checks with an audit code.
 * - **A placeholder alt text** („Kép.”) is refused (`checkAlt`).
 *
 * No sentence, warning, log line or audit code carries a matched name or phrase: the lists and the text are the
 * person's data (`aiplus-foreign-text.md`). A warning names the list and the field, and counts.
 *
 * ⚠ Imports are RELATIVE with extensions; nothing here reads `src/tenant/*` or `services/`.
 */
import { imageCount } from '../cms/blocks.ts';
import type { ContentStore } from '../content-store/contract.ts';
import type { AuditNotes } from './audit/index.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { mcpNext } from './mcp-copy.ts';
import { ruleEntryKey, type RuleListKind, type RuleLists } from './rule-lists.ts';
import { sajatVonalon } from './sajat-vonal.ts';
import { readTenantKit, type PluginPath } from './tenant-kit.ts';

/** What the gate reads from the store, once per request. */
export type GateLists = { readonly path: PluginPath; readonly lists: RuleLists | null };

/**
 * The lists and the plugin path, through the kit reader (which never throws).
 *
 * The path decides refuse versus warn, so the gate reads it fail closed (principle 2; merge review 4.6): a malformed or
 * unreadable `studio/plugin.json` marker (the kit's `plugin_marker_malformed`) reads as `shared` here. Only a missing
 * marker, or one with no `path` field, keeps the kit's `per-tenant`. The kit's own answer is unchanged (a warning plus
 * `per-tenant`, task 3.3): there the path only informs, here it guards.
 */
export async function readGateLists(store: Pick<ContentStore, 'read'>, selfHosted: boolean = sajatVonalon()): Promise<GateLists> {
  const kit = await readTenantKit(store, selfHosted);
  const markerBroken = kit.warnings.some((w) => w.code === 'plugin_marker_malformed');
  return { path: markerBroken ? 'shared' : kit.path, lists: kit.lists };
}

/** The field a finding is about. Its label comes from the catalogue (`mcp.articleGate.field.<field>`). */
export type GateField =
  | 'title'
  | 'slug'
  | 'summary'
  | 'body'
  | 'block'
  | 'tags'
  | 'alt'
  | 'storedAlt'
  | 'postText'
  | 'imageText'
  | 'imageAlt'
  | 'youtubeTitle'
  | 'youtubeTags'
  // `page-text-fields-tool` D7: a page's block, header or SEO text written from the connector.
  | 'pageField';

/** The refusal codes (`error-codes.ts`, `API_HIBA_KODOK`). */
export type GateRefusalCode =
  | 'named_client'
  | 'rule_lists_unreadable'
  | 'hidden_character'
  | 'kep_alt_ervenytelen'
  // The hook's body checks, with the codes `cms/blocks.ts` already returns for a block.
  | 'empty_text'
  | 'h1_heading'
  | 'image_text';

/** The codes the gate writes to the audit log (never a value). */
export type GateAuditCode =
  | 'named_client'
  | 'named_client_warning'
  | 'banned_phrase'
  | 'rule_lists_unreadable'
  | 'rule_lists_skipped'
  | 'hidden_character'
  | 'body_fault'
  | 'placeholder_alt';

export type GateWarning = {
  readonly code: 'named_client' | 'banned_phrase';
  readonly list: RuleListKind;
  readonly field: GateField;
  /** How many distinct entries of the list matched. Never the entries. */
  readonly count: number;
  readonly message: string;
};

export type GateRefusal = {
  readonly error: GateRefusalCode;
  readonly message: string;
  readonly nextStep: string;
  readonly field: GateField;
  readonly list?: RuleListKind;
};

export type GateResult = {
  readonly refusal: GateRefusal | null;
  readonly warnings: readonly GateWarning[];
  readonly auditCodes: readonly GateAuditCode[];
};

/** One text the gate judges, and the field it came from. */
export type GateText = { readonly field: GateField; readonly text: string };

/**
 * Hidden and control characters: the hook's class (`cikk-gate.mjs`), which is the article audit's. Tab, line feed and
 * carriage return are text; every other C0/C1 control, the soft hyphen, zero-width and bidi controls are refused.
 */
// eslint-disable-next-line no-control-regex
export const HIDDEN_CHARACTER = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u0080-\u009F­​-‏‪-‮⁠-⁤⁦-⁩﻿]/u;

export function hasHiddenCharacter(text: string): boolean {
  return HIDDEN_CHARACTER.test(text);
}

/** A placeholder alt text, the hook's set: one word that only says "image". */
const PLACEHOLDER_ALT = /^(kép|kep|image|photo|fotó|foto|picture|img|ábra|abra)\.?$/iu;

export function isPlaceholderAlt(alt: string): boolean {
  return PLACEHOLDER_ALT.test(alt.normalize('NFC').trim());
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Letters, combining marks, digits and `_` are word characters; anything else is a boundary. */
const WORD = '[\\p{L}\\p{M}\\p{N}_]';

/**
 * A list entry as a pattern: NFKC, regex-escaped, any whitespace run between its words. NFKC, not NFC, on both the entry
 * and the text, so a compatibility form (fullwidth „Ａｃｍｅ”, a ligature) is matched as the plain spelling it displays as.
 * Homoglyphs from other scripts (a Cyrillic „а”) are not folded and stay out of scope.
 */
function entrySource(entry: string): string {
  return entry
    .normalize('NFKC')
    .trim()
    .split(/\s+/u)
    .map(escapeRe)
    .join('\\s+');
}

/** A whole name: a boundary on both sides (`Acme` matches „Acme-nak”, not „Acmeból”, as the hook's `\b…\b`). */
export function matchesName(text: string, name: string): boolean {
  const src = entrySource(name);
  if (src === '') return false;
  return new RegExp(`(?<!${WORD})${src}(?!${WORD})`, 'iu').test(text.normalize('NFKC'));
}

/** A phrase: a boundary before it only, so an inflected form still matches (the hook's `\b${term}`). */
export function matchesPhrase(text: string, phrase: string): boolean {
  const src = entrySource(phrase);
  if (src === '') return false;
  return new RegExp(`(?<!${WORD})${src}`, 'iu').test(text.normalize('NFKC'));
}

/**
 * A text in its slug form, as words: the article save's slug rule (`slugFrom` in `blocks/item-key.ts`: NFD, marks off, lower
 * case, every run of other characters one separator) with the separator as a space, and without that function's 48-character
 * cut (a list entry may be 200). An article slug is ASCII, so an accented name („Árvíztűrő Kft.”) is caught in its slug form
 * („arvizturo-kft-…”) only when the name is folded the same way (4.7). Applied to the slug field only: a body keeps its accents.
 */
export function slugWords(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * How many watched names in `text` are not approved. An empty approved list questions every watched hit (the hook's
 * „ÜRES LISTA = mindenre rákérdezünk”); an empty watched list checks nothing.
 */
export function unapprovedNameCount(text: string, lists: RuleLists, opts: { slugFold?: boolean } = {}): number {
  const fold = opts.slugFold ? slugWords : (s: string) => s;
  const key = (s: string) => ruleEntryKey(fold(s));
  const approved = new Set(lists.jovahagyottReferenciak.map(key));
  let n = 0;
  for (const name of lists.nevesitettUgyfelek) {
    if (approved.has(key(name))) continue;
    if (matchesName(text, fold(name))) n += 1;
  }
  return n;
}

export function bannedPhraseCount(text: string, lists: RuleLists): number {
  let n = 0;
  for (const phrase of lists.tiltottFordulatok) if (matchesPhrase(text, phrase)) n += 1;
  return n;
}

const fieldLabel = (field: GateField, lang?: CopyLang): string => resolveCopy(`mcp.articleGate.field.${field}`, {}, lang);

type TextRefusalCode = Exclude<GateRefusalCode, 'kep_alt_ervenytelen'>;

/** Each code's catalogue key, under `mcp.articleGate` and `mcp.next.articleGate`. A `Record`, so a new code fails the build here. */
const COPY_KEY: Record<TextRefusalCode, string> = {
  named_client: 'namedClient',
  rule_lists_unreadable: 'listsUnreadable',
  hidden_character: 'hiddenCharacter',
  empty_text: 'emptyText',
  h1_heading: 'h1Heading',
  image_text: 'imageUrl',
};

function refusal(error: TextRefusalCode, field: GateField, lang?: CopyLang, list?: RuleListKind): GateRefusal {
  return {
    error,
    message: resolveCopy(`mcp.articleGate.${COPY_KEY[error]}`, { field: fieldLabel(field, lang) }, lang),
    nextStep: mcpNext(`articleGate.${COPY_KEY[error]}`),
    field,
    ...(list ? { list } : {}),
  };
}

/** A hidden or control character in any of the texts, as a refusal; the first field that carries one is named. */
export function hiddenCharacterRefusal(texts: readonly GateText[], lang?: CopyLang): GateRefusal | null {
  const hit = texts.find((t) => hasHiddenCharacter(t.text));
  return hit ? refusal('hidden_character', hit.field, lang) : null;
}

/** A markdown image with a web address: the hook's `IMAGE_LINE`. An image arrives by upload, never as a typed URL. */
const IMAGE_URL = /!\[[^\]]*\]\(\s*https?:\/\//iu;
/** A `# ` line: the page renders the title as the H1. */
const H1_LINE = /^[ \t]*#[ \t]/mu;

/**
 * An image line: a markdown image, a raw `<img>` or a HERO / FIGURE marker that the article shows as an image
 * (`cms/blocks.ts` `imageCount`). Only `add_article_image` puts an image into an article (2026-12-05): a typed
 * line would carry an unchecked address, an outside one included, which the visitor's browser would then request on
 * every page view (principle 2, the protected reading).
 */
export function hasImageLine(text: string): boolean {
  return imageCount(text) > 0;
}

/**
 * The hook's body checks (`hardBodyFaults`) on an article body or a block: a whitespace-only body, an H1 line, a
 * markdown image with a URL, and an image line. Article creation and the block writer refuse the same lines here; a
 * block's empty text and blank line, and the result check of a block write, stay `writeBlock`'s (`cms/blocks.ts`).
 */
export function bodyFaultRefusal(texts: readonly GateText[], lang?: CopyLang): GateRefusal | null {
  for (const { field, text } of texts) {
    if (field !== 'body' && field !== 'block') continue;
    if (field === 'body' && text.trim() === '') return refusal('empty_text', field, lang);
    if (H1_LINE.test(text)) return refusal('h1_heading', field, lang);
    if (IMAGE_URL.test(text) || hasImageLine(text)) return refusal('image_text', field, lang);
  }
  return null;
}

/**
 * The article gate over the texts of one write. The hard checks come first (a hidden character, a body fault, then unreadable
 * lists on a `shared` tenant, then a named client on a `shared` tenant); the warnings are collected only when nothing
 * refuses. Pure: the lists come from `readGateLists`.
 */
export function checkArticleTexts(gate: GateLists, texts: readonly GateText[], lang?: CopyLang): GateResult {
  const hidden = hiddenCharacterRefusal(texts, lang);
  if (hidden) return { refusal: hidden, warnings: [], auditCodes: ['hidden_character'] };
  const body = bodyFaultRefusal(texts, lang);
  if (body) return { refusal: body, warnings: [], auditCodes: ['body_fault'] };

  const shared = gate.path === 'shared';
  if (gate.lists === null) {
    if (shared) {
      return { refusal: refusal('rule_lists_unreadable', texts[0]?.field ?? 'body', lang), warnings: [], auditCodes: ['rule_lists_unreadable'] };
    }
    // The tenant's own hook still judges the write (D4, rollout); the skip is recorded.
    return { refusal: null, warnings: [], auditCodes: ['rule_lists_skipped'] };
  }

  const lists = gate.lists;
  const warnings: GateWarning[] = [];
  const auditCodes: GateAuditCode[] = [];
  for (const { field, text } of texts) {
    const names = unapprovedNameCount(text, lists, { slugFold: field === 'slug' });
    if (names === 0) continue;
    if (shared) return { refusal: refusal('named_client', field, lang, 'nevesitett-ugyfelek'), warnings: [], auditCodes: ['named_client'] };
    warnings.push({
      code: 'named_client',
      list: 'nevesitett-ugyfelek',
      field,
      count: names,
      message: resolveCopy('mcp.articleGate.namedClientWarning', { field: fieldLabel(field, lang), count: names }, lang),
    });
    if (!auditCodes.includes('named_client_warning')) auditCodes.push('named_client_warning');
  }
  for (const { field, text } of texts) {
    const phrases = bannedPhraseCount(text, lists);
    if (phrases === 0) continue;
    warnings.push({
      code: 'banned_phrase',
      list: 'tiltott-fordulatok',
      field,
      count: phrases,
      message: resolveCopy('mcp.articleGate.bannedPhrase', { field: fieldLabel(field, lang), count: phrases }, lang),
    });
    if (!auditCodes.includes('banned_phrase')) auditCodes.push('banned_phrase');
  }
  return { refusal: null, warnings, auditCodes };
}

/**
 * An alt text: a hidden character or a placeholder is refused. `field` is `alt` for a given alt and `storedAlt` for the
 * image's own stored alt that `set_block_image` falls back to, so the sentence says which one to fix.
 */
export function checkAlt(alt: string, field: 'alt' | 'storedAlt', lang?: CopyLang): { readonly refusal: GateRefusal; readonly auditCode: GateAuditCode } | null {
  if (hasHiddenCharacter(alt)) return { refusal: refusal('hidden_character', field, lang), auditCode: 'hidden_character' };
  if (isPlaceholderAlt(alt)) {
    return {
      refusal: {
        error: 'kep_alt_ervenytelen',
        message: resolveCopy(field === 'alt' ? 'mcp.articleGate.altPlaceholder' : 'mcp.articleGate.storedAltPlaceholder', {}, lang),
        nextStep: mcpNext(field === 'alt' ? 'articleGate.altPlaceholder' : 'articleGate.storedAltPlaceholder'),
        field,
      },
      auditCode: 'placeholder_alt',
    };
  }
  return null;
}

/**
 * An image alt's named-client check. An alt is public text, so the image tools judge it as an article
 * text: `checkArticleTexts` on the one alt, refuse on a `shared` tenant and warn on a `per-tenant` one, unreadable lists
 * refusing a `shared` write. Only the named-client part: an alt carries no banned-phrase warning. Run after `checkAlt`, so a
 * hidden character or a placeholder keeps its own refusal.
 */
export function checkAltNames(gate: GateLists, alt: string, field: 'alt' | 'storedAlt', lang?: CopyLang): GateResult {
  const r = checkArticleTexts(gate, [{ field, text: alt }], lang);
  return {
    refusal: r.refusal,
    warnings: r.warnings.filter((w) => w.code === 'named_client'),
    auditCodes: r.auditCodes.filter((c) => c !== 'banned_phrase'),
  };
}

export { auditNotes, type AuditNotes } from './audit/index.ts';

/** Records a gate result on the call's audit notes, if the caller has any. */
export function noteGate(notes: AuditNotes | undefined, codes: readonly string[], refused: boolean): void {
  if (!notes) return;
  for (const c of codes) if (!notes.codes.includes(c)) notes.codes.push(c);
  if (refused) notes.refused = true;
}
