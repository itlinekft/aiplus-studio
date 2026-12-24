/**
 * PREPARING A SECOND SITE LANGUAGE — `site-second-language-guided`, design D1–D3 and D7.
 *
 * What a language needs in the content store before it is switched on in code: the request's checks, the documents
 * built from the base language's, what would still show unfinished, and the two-phase door that writes them
 * (`prepareSiteLanguage`, and `publishPrivacyPage` for a notice it wrote hidden).
 *
 *   - the landing is the base's with only its text changed; the menu is the base's with a label for each entry;
 *   - a privacy notice's text comes from the Studio's own generator, never from the request, and is hidden until the person reviews it;
 *   - a refusal's sentence is fixed and carries counts only. What the request or the store supplied travels in a
 *     structured field (C10 rule 1a);
 *   - what is written as published passed the publish door's own gate set (`publishGateRefusal`), with no override.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import { routing } from '../../i18n/routing.ts';
import { berlo } from '../../tenant/index.ts';
import { isPublished, type BlockInstance, type PageDocument } from '../blocks/block-model.ts';
import { LANDING_PATH, documentKey, draftDocumentKey, storePathOf } from '../blocks/document-key.ts';
import { KEP_MEZO } from '../blocks/kep.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';
import { validateStoredDocument } from '../blocks/read.ts';
import type { ResolveEnv } from '../content-store/backend-resolve.ts';
import { ContentStoreConflictError, type ContentStore, type ContentWrite } from '../content-store/contract.ts';
import { legalBlocks, type LegalContext } from '../legal-pages/create.ts';
import { legalPageText, type LegalPageText } from '../legal-pages/generate.ts';
import { linkAudit, linkekLapbol, type LinkOk } from '../link-audit/audit.ts';
import { celUt, linkKornyezetCelokra } from '../link-audit/futtat.ts';
import { keyOf } from '../nav/menu-ops.ts';
import { checkMenuDepth, horgonyBontas, validateNavDocument, type NavDocument, type NavEntry } from '../nav/nav-model.ts';
import { PUBLIC_CODE_ROUTES } from '../nav/public-code-routes.ts';
import { confirm } from '../pages/lifecycle.ts';
import { utNormal } from '../pages/ut-or.ts';
import { SUPPORTED_SITE_LOCALES, localeReadiness, type LocaleReadiness } from '../site-language/readiness.ts';
import { siteMap } from '../site-map.ts';
import { berloIranymutatasTabla } from '../tartalmi-iranymutatas-berlo.ts';
import type { IranymutatasTabla } from '../tartalmi-iranymutatas.ts';
import { utFeloldas } from './ajto.ts';
import { auditNotes, withAudit, type AuditNotes } from './audit/index.ts';
import { can } from './authz.ts';
import type { ApiHibaKod } from './error-codes.ts';
import { newGuidanceFindings } from './guidance-gate.ts';
import { olvasPublikalt, publishGateRefusal, type MentesFuggosegek, type PublishGate } from './lap-mentes.ts';
import { mcpNext } from './mcp-copy.ts';
import { csereljUt } from './mezo-fa.ts';
import { MAX_VALUE_CHARS, collectedKeys, translatableFields, type TranslatableField } from './page-fields.ts';
import { sajatVonalon } from './sajat-vonal.ts';
import { kanonikus, ketFazisu } from './terv.ts';

/* ── REFUSALS ──────────────────────────────────────────────────────────────────────────────── */

export type SiteLanguageCode = Extract<
  ApiHibaKod,
  | 'already-prepared'
  | 'untranslated-fields'
  | 'unknown-fields'
  | 'missing-labels'
  | 'unknown-labels'
  | 'unsupported-language'
  | 'base-language'
  | 'no-permission'
  | 'stale-plan'
  | 'conflict'
  | 'publish-gate'
  | 'privacy-page-not-expected'
  | 'privacy-page-own-wording'
  | 'privacy-page-over-limit'
  | 'privacy-page-fallback'
  | 'language-already-on'
>;

/** A menu entry as a request names it: by address, or, for a planned entry, by its parent and order (design D3). */
export type MenuEntryRef = { readonly href: string } | { readonly parent?: string | null; readonly order: number };
export type MenuLabelItem = { readonly entry: MenuEntryRef; readonly label: string; readonly allLabel?: string };
export type MenuLabel = { readonly label: string; readonly allLabel?: string };

export type FieldRejection = { readonly key: string; readonly reason: 'missing' | 'not-translatable' | 'no-such-field' };
export type GateFinding = { readonly field?: string; readonly rule?: string; readonly excerpt?: string; readonly limit?: number };

export type SiteLanguageRefusal = {
  readonly ok: false;
  readonly error: SiteLanguageCode;
  /** The fixed catalogue sentence: a count at most, never a key, label, path of the request or text. */
  readonly message: string;
  /** The way out, a fixed catalogue sentence too. */
  readonly nextStep: string;
  readonly rejected?: readonly FieldRejection[];
  readonly missingLabels?: readonly string[];
  readonly unknownLabels?: readonly MenuLabelItem[];
  readonly pages?: readonly string[];
  readonly gate?: string;
  readonly gateFindings?: readonly GateFinding[];
  /** `stale-plan` only: the fresh plan and its id. */
  readonly plan?: PreparePlan | PrivacyPublishPlan;
  readonly planId?: string;
};

type Details = Omit<SiteLanguageRefusal, 'ok' | 'error' | 'message' | 'nextStep'>;

/** One sentence of `mcp.next.siteLanguage.*`, in the AI-surface language. */
const sl = (key: string, vars?: Readonly<Record<string, string | number>>): string => mcpNext(`siteLanguage.${key}`, vars);

/** The catalogue key of the way out for every code: a `Record`, so a new code fails the type check here. */
const WAY_OUT: Record<SiteLanguageCode, string> = {
  'already-prepared': 'wayOut.already-prepared',
  'untranslated-fields': 'wayOut.untranslated-fields',
  'unknown-fields': 'wayOut.unknown-fields',
  'missing-labels': 'wayOut.missing-labels',
  'unknown-labels': 'wayOut.unknown-labels',
  'unsupported-language': 'wayOut.unsupported-language',
  'base-language': 'wayOut.base-language',
  'no-permission': 'wayOut.no-permission',
  'stale-plan': 'wayOut.stale-plan',
  conflict: 'wayOut.conflict',
  'publish-gate': 'wayOut.publish-gate',
  'privacy-page-not-expected': 'wayOut.privacy-page-not-expected',
  'privacy-page-own-wording': 'wayOut.privacy-page-own-wording',
  'privacy-page-over-limit': 'wayOut.privacy-page-over-limit',
  'privacy-page-fallback': 'wayOut.privacy-page-fallback',
  'language-already-on': 'wayOut.language-already-on',
};

/** The two gates the publish door lets the person override. Here there is no override: the fix is on the base page. */
const BASE_PAGE_GATES: ReadonlySet<string> = new Set(['privacy', 'placeholder']);

/** The way out of a refusal; for a gate the person could override at the publish door it names the base page. */
export function siteLanguageWayOut(error: SiteLanguageCode, gate?: string): string {
  return sl(error === 'publish-gate' && gate !== undefined && BASE_PAGE_GATES.has(gate) ? 'publishGateBasePage' : WAY_OUT[error]);
}

function refuse(
  error: Exclude<SiteLanguageCode, 'publish-gate'>,
  vars: Readonly<Record<string, string | number>> = {},
  details: Details = {},
): SiteLanguageRefusal {
  return { ok: false, error, message: sl(`refusal.${error}`, vars), nextStep: siteLanguageWayOut(error), ...details };
}

/**
 * A gate's refusal: the gate's own fixed sentence with a count, never the publish door's wording, which may quote the
 * text. What the gate found travels in `gateFindings`.
 */
function gateRefusal(gate: PublishGate, findings: readonly GateFinding[]): SiteLanguageRefusal {
  return {
    ok: false,
    error: 'publish-gate',
    message: sl(`publishGate.${gate}`, { count: findings.length }),
    nextStep: siteLanguageWayOut('publish-gate', gate),
    gate,
    gateFindings: findings,
  };
}

const refusePages = (
  error: 'privacy-page-not-expected' | 'privacy-page-own-wording' | 'privacy-page-over-limit' | 'privacy-page-fallback',
  pages: readonly string[],
): SiteLanguageRefusal => refuse(error, { count: pages.length }, { pages });

/** A value over the protocol bound is over every field's limit: the limit gate's own sentence and findings. */
function overBound(fields: readonly string[]): SiteLanguageRefusal {
  return gateRefusal('field-limits', fields.map((field) => ({ field, limit: MAX_VALUE_CHARS })));
}

/* ── THE REQUEST ───────────────────────────────────────────────────────────────────────────── */

const supported: readonly string[] = SUPPORTED_SITE_LOCALES;

/** The language asked for: one the product supports, and not the base. */
export function checkLocale(locale: string, base: string): SiteLanguageRefusal | null {
  if (locale === base) return refuse('base-language', { base });
  if (!supported.includes(locale)) return refuse('unsupported-language', { allowed: supported.filter((l) => l !== base).join(', ') });
  return null;
}

const blank = (value: unknown): boolean => typeof value !== 'string' || value.trim() === '';

/** The request's landing texts against the base landing: exactly the translatable set, each within the bound. */
export function checkLandingFields(landing: PageDocument, fields: Readonly<Record<string, unknown>>): SiteLanguageRefusal | null {
  const wanted = translatableFields(landing);
  const keys = new Set(wanted.map((f) => f.key));
  const collected = new Set(collectedKeys(landing));
  const unknown: FieldRejection[] = Object.keys(fields)
    .filter((key) => !keys.has(key))
    .map((key) => ({ key, reason: collected.has(key) ? 'not-translatable' : 'no-such-field' }));
  if (unknown.length > 0) return refuse('unknown-fields', { count: unknown.length }, { rejected: unknown });

  // A blank value is no translation of a text the base has.
  const missing: FieldRejection[] = wanted
    .filter((f) => !Object.hasOwn(fields, f.key) || typeof fields[f.key] !== 'string' || (blank(fields[f.key]) && !blank(f.text)))
    .map((f) => ({ key: f.key, reason: 'missing' }));
  if (missing.length > 0) return refuse('untranslated-fields', { count: missing.length }, { rejected: missing });

  const long = wanted.filter((f) => (fields[f.key] as string).length > MAX_VALUE_CHARS).map((f) => f.key);
  return long.length > 0 ? overBound(long) : null;
}

/** The identity of the entry an item names (`keyOf`), or `null` when it names none. */
function refKey(ref: MenuEntryRef): string | null {
  // only a path is an address: the internal identity of a planned entry is never taken from a request
  if ('href' in ref) return ref.href.startsWith('/') ? ref.href : null;
  return keyOf({ parent: ref.parent ?? undefined, order: ref.order, label: '', planned: true });
}

/**
 * One item per base entry. `labels` is in the base menu's entry order; a first-row label is taken only where the base
 * entry has one.
 */
export function matchMenuLabels(
  menu: NavDocument,
  items: readonly MenuLabelItem[],
): { readonly ok: true; readonly labels: readonly MenuLabel[] } | SiteLanguageRefusal {
  const open = new Map<string, number[]>();
  menu.entries.forEach((entry, i) => open.set(keyOf(entry), [...(open.get(keyOf(entry)) ?? []), i]));
  const matched = new Map<number, MenuLabelItem>();
  const unknown: MenuLabelItem[] = [];
  for (const item of items) {
    const key = refKey(item.entry);
    const index = key === null ? undefined : open.get(key)?.shift();
    if (index === undefined) unknown.push(item);
    else matched.set(index, item);
  }
  if (unknown.length > 0) return refuse('unknown-labels', { count: unknown.length }, { unknownLabels: unknown });

  const missing = menu.entries.filter((entry, i) => {
    const item = matched.get(i);
    return item === undefined || blank(item.label) || (entry.allLabel !== undefined && blank(item.allLabel));
  });
  if (missing.length > 0) return refuse('missing-labels', { count: missing.length }, { missingLabels: missing.map((e) => e.label) });

  const labels = menu.entries.map((entry, i): MenuLabel => {
    const item = matched.get(i)!;
    return { label: item.label, ...(entry.allLabel === undefined ? {} : { allLabel: item.allLabel! }) };
  });
  const long = labels.flatMap((l, i) => (Math.max(l.label.length, l.allLabel?.length ?? 0) > MAX_VALUE_CHARS ? [menu.entries[i]!.label] : []));
  return long.length > 0 ? overBound(long) : { ok: true, labels };
}

/* ── THE DOCUMENTS ─────────────────────────────────────────────────────────────────────────── */

/** Where a variant's content comes from: a copy of the base page goes in, the new language's page comes out. */
export type VariantSource = (copy: PageDocument) => PageDocument;

/**
 * The variant of a base document. A published one carries no `publishAt` at all, so no clock can put it in the future;
 * a hidden one carries `publishAt: null`.
 */
function variantOf(published: PageDocument, source: VariantSource, hidden: boolean): PageDocument {
  const { publishAt: _dropped, ...doc } = source(structuredClone(published));
  return (hidden ? { ...doc, publishAt: null } : doc) as PageDocument;
}

/** The variant of the base language's published page at `path`; `null` when the base has none. */
export async function buildPageVariant(
  store: ContentStore,
  path: string,
  base: string,
  source: VariantSource,
  opts: { readonly hidden?: boolean } = {},
): Promise<PageDocument | null> {
  const published = await olvasPublikalt(store, path, base);
  return published === null ? null : variantOf(published, source, opts.hidden === true);
}

function putText(doc: PageDocument, field: TranslatableField, text: string): PageDocument {
  if (text === field.text) return doc;
  const { at } = field;
  if (at.part === 'block') {
    const blocks = [...doc.blocks];
    const block = blocks[at.index]!;
    blocks[at.index] = { ...block, props: csereljUt(block.props, utFeloldas(at.path), () => text) as Record<string, unknown> };
    return { ...doc, blocks };
  }
  const part: Record<string, unknown> = { ...(doc[at.part] as Record<string, unknown> | undefined) };
  // the editor's `seoIr` rule: an empty text is the field's absence
  if (text === '' && at.part === 'seo') delete part[at.name];
  else part[at.name] = text;
  return { ...doc, [at.part]: part } as PageDocument;
}

/** The base page with the request's texts in their places; nothing else changes. */
export function translatedSource(fields: Readonly<Record<string, string>>): VariantSource {
  return (copy) => translatableFields(copy).reduce((doc, f) => (Object.hasOwn(fields, f.key) ? putText(doc, f, fields[f.key]!) : doc), copy);
}

/** The base menu's entries, unchanged but for the labels (in entry order, as `matchMenuLabels` returns them). */
export function buildMenu(menu: NavDocument, locale: string, labels: readonly MenuLabel[]): NavDocument {
  const entries = menu.entries.map((entry, i): NavEntry => ({ ...entry, ...labels[i]! }));
  const where = `nav.${locale}.json`;
  const built = validateNavDocument({ entries }, where, { tolerant: true });
  checkMenuDepth(built.entries, where);
  return built;
}

/* ── THE PRIVACY NOTICE ────────────────────────────────────────────────────────────────────── */

const noticeText = (context: LegalContext, locale: string): LegalPageText | null =>
  legalPageText({ ...context, kind: 'privacy', locale, taxNumberPlaceholder: false });

const shape = (blocks: readonly BlockInstance[]) => blocks.map((b) => ({ type: b.type, id: b.id, props: b.props }));

/**
 * Whether the base page is the generator's own text: its blocks equal what `create_legal_page` would write now for the
 * base language (split to the field limits, `legalBlocks`). Anything else is the firm's own wording, and so is a page
 * whose company details are incomplete (the protected reading).
 */
export function isGeneratedNotice(doc: PageDocument, context: LegalContext, base: string): boolean {
  const text = noticeText(context, base);
  const type = doc.blocks[0]?.type;
  if (text === null || text.missing.length > 0 || type === undefined) return false;
  const fit = legalBlocks(type, new Map([[base, text]]), context.limit);
  return !('over' in fit) && isDeepStrictEqual(shape(doc.blocks), shape(fit.blocks.get(base)!));
}

export type PrivacyPagesInput = {
  readonly locale: string;
  readonly base: string;
  /** The request's `privacyPages`: page paths, no text. */
  readonly paths: readonly string[];
  /** `unfinishedFor(...).privacyTargets`. */
  readonly targets: readonly string[];
  readonly context: LegalContext;
};

export type PrivacyPageVariant = { readonly path: string; readonly doc: PageDocument };

/** The hidden variants of the named privacy pages, or the first refusal that applies to any of them. */
export async function buildPrivacyPages(
  store: ContentStore,
  { locale, base, paths, targets, context }: PrivacyPagesInput,
): Promise<{ readonly ok: true; readonly pages: readonly PrivacyPageVariant[] } | SiteLanguageRefusal> {
  const found: { path: string; doc: PageDocument }[] = [];
  const unexpected: string[] = [];
  const own: string[] = [];
  for (const path of [...new Set(paths.map(utNormal))].sort()) {
    const exists =
      !targets.includes(path) ||
      (await store.read(documentKey(path, locale))) !== null ||
      (await store.read(draftDocumentKey(path, locale))) !== null;
    const doc = exists ? null : await olvasPublikalt(store, path, base);
    if (doc === null) unexpected.push(path);
    else if (!isGeneratedNotice(doc, context, base)) own.push(path);
    else found.push({ path, doc });
  }
  if (unexpected.length > 0) return refusePages('privacy-page-not-expected', unexpected);
  if (own.length > 0) return refusePages('privacy-page-own-wording', own);

  const pages: PrivacyPageVariant[] = [];
  const over: string[] = [];
  const fallback: string[] = [];
  const text = found.length > 0 ? noticeText(context, locale) : null;
  for (const { path, doc } of found) {
    if (text === null) throw new Error(`[site-language] no privacy template for ${locale}`);
    const type = doc.blocks[0]!.type;
    const fit = legalBlocks(type, new Map([[locale, text]]), context.limit);
    if ('over' in fit) over.push(path);
    else if (fit.type !== type) fallback.push(path);
    else {
      const source: VariantSource = (copy) =>
        ({ ...copy, header: { ...text.header }, seo: { ...copy.seo, ...text.seo }, blocks: fit.blocks.get(locale)! }) as unknown as PageDocument;
      pages.push({ path, doc: variantOf(doc, source, true) });
    }
  }
  if (over.length > 0) return refusePages('privacy-page-over-limit', over);
  if (fallback.length > 0) return refusePages('privacy-page-fallback', fallback);
  return { ok: true, pages };
}

/* ── WHAT WOULD STILL SHOW UNFINISHED ──────────────────────────────────────────────────────── */

export type Unfinished = {
  /** Menu entries that will show without a link. */
  readonly menuEntries: readonly { readonly label: string; readonly href: string }[];
  /** Links of the landing that will find no page. */
  readonly links: readonly { readonly href: string; readonly path: string }[];
  readonly privacyLinkWithoutVariant: boolean;
  /** The store paths of the pages those privacy links lead to. */
  readonly privacyTargets: readonly string[];
};

/** The link audit's verdicts that mean: no published page in this language. */
const NO_PAGE: ReadonlySet<LinkOk> = new Set(['nincs-ilyen-lap', 'nincs-ilyen-nyelven', 'rejtett-lap', 'archivalt-lap']);
const PRIVACY_FIELDS: ReadonlySet<string> = new Set(['urlap/adatkezeles/href', 'newsletter/privacy/href']);

const localePrefix = new RegExp(`^/(?:${supported.join('|')})(?=/|$)`);
/** A link's page path, without a language segment it may be written with. */
const pagePath = (href: string): string => storePathOf(celUt(href).replace(localePrefix, '') || '/');

/** The published document of a page in a language; an unreadable one counts as none (the protected reading). */
async function publishedDoc(store: ContentStore, path: string, locale: string): Promise<PageDocument | null> {
  const found = await store.read(documentKey(path, locale));
  if (found === null) return null;
  try {
    const doc = parsePageDocument(found.bytes);
    return isPublished(doc) ? doc : null;
  } catch {
    return null;
  }
}

/** The entries the live menu would show without a link, by the menu's own rule (`menuFor`, `menuEloSzuro`). */
async function unlinkedEntries(
  store: ContentStore,
  locale: string,
  base: string,
  landing: PageDocument,
  menu: NavDocument,
): Promise<Unfinished['menuEntries']> {
  const out: { label: string; href: string }[] = [];
  for (const { href, label } of menu.entries) {
    if (href === undefined) continue;
    const { ut, blokk } = horgonyBontas(href);
    if (blokk === null && PUBLIC_CODE_ROUTES.has(ut)) continue;
    const path = storePathOf(ut);
    // the landing is the one being prepared: it need not be in the store yet
    const doc = path === LANDING_PATH ? landing : await publishedDoc(store, path, locale);
    if (blokk !== null) {
      if (!doc?.blocks.some((b) => b.id === blokk)) out.push({ label, href });
      continue;
    }
    if (doc !== null) continue;
    // a page that lives in code alone needs no document
    const codePage = siteMap.some((n) => n.path === href && !n.huOnly) && (await store.read(documentKey(path, base))) === null;
    if (!codePage) out.push({ label, href });
  }
  return out;
}

/**
 * What the new language would show unfinished once switched on (design D7). `landing` and `menu` are the new language's
 * documents, built or stored; the landing's links are judged by the link audit's own page rule, run for that language.
 */
export async function unfinishedFor(
  store: ContentStore,
  locale: string,
  landing: PageDocument,
  menu: NavDocument,
  base: string = routing.defaultLocale,
): Promise<Unfinished> {
  const sources = linkekLapbol(landing, '/', locale, 'publikalt');
  const targets = sources.filter((s) => /^\/(?!\/)/.test(s.ertek)).map((s) => celUt(s.ertek).replace(localePrefix, '') || '/');
  const env = await linkKornyezetCelokra(
    { store, assets: null },
    targets,
    { nyelvek: [...new Set([base, locale])], alapNyelv: base, sajatHostok: [] },
  );
  const own = new Map(env.lapok[locale]).set('/', 'lathato');
  const found = linkAudit(sources, { ...env, lapok: { ...env.lapok, [locale]: own } }).leletek.filter((l) => NO_PAGE.has(l.kod));

  const links = [...new Set(found.map((l) => l.ertek))].map((href) => ({ href, path: pagePath(href) }));
  const privacyTargets = [...new Set(found.filter((l) => PRIVACY_FIELDS.has(l.hely.mezo ?? '')).map((l) => pagePath(l.ertek)))].sort();
  return {
    menuEntries: await unlinkedEntries(store, locale, base, landing, menu),
    links,
    privacyLinkWithoutVariant: privacyTargets.length > 0,
    privacyTargets,
  };
}

/** Whether the language may go to a stage visitors reach: no form or signup of its landing lacks its privacy notice. */
export const liveReady = (unfinished: Unfinished): boolean => !unfinished.privacyLinkWithoutVariant;

/* ── THE DOOR ──────────────────────────────────────────────────────────────────────────────── */

export type SiteLanguageDeps = MentesFuggosegek & {
  /** The company context of the legal pages, resolved by the caller; needed when the request names `privacyPages`. */
  readonly legalContext?: LegalContext;
  /** The languages the site routes; absent, the tenant's. */
  readonly routedLocales?: readonly string[];
  /** The field-limit table of the gates; absent, the tenant's. */
  readonly fieldLimits?: IranymutatasTabla;
  /** What decides the hosting line (`sajatVonalon`); absent, the process environment. */
  readonly env?: ResolveEnv;
};

export type PrepareRequest = {
  readonly locale: string;
  /** Needed while the landing is not prepared. */
  readonly landingFields?: Readonly<Record<string, unknown>>;
  /** Needed while the menu is not prepared. */
  readonly menuLabels?: readonly MenuLabelItem[];
  readonly privacyPages?: readonly string[];
  readonly planId?: string;
};

export type PrivacyPublishRequest = { readonly locale: string; readonly privacyPages: readonly string[]; readonly planId?: string };

export type PlanDocument = { readonly key: string; readonly change: 'written' | 'written-hidden' | 'kept' | 'deleted' };

export type PreparePlan = {
  readonly locale: string;
  /** Every document of the plan by its store key: written as published, written hidden, already there, or deleted. */
  readonly documents: readonly PlanDocument[];
  /** The landing texts the apply writes. */
  readonly textCount: number;
  /** The menu's labels as they will read. */
  readonly menuLabels: readonly MenuLabelItem[];
  readonly unfinished: Unfinished;
  /** The image alt texts of the landing that stay in the base language. */
  readonly imageAltCount: number;
  readonly warning: string;
};

export type NoticeBlockText = {
  /** `header`, `seo`, or the block's id. */
  readonly block: string;
  readonly texts: readonly { readonly key: string; readonly text: string }[];
};

export type PrivacyPublishPlan = {
  readonly locale: string;
  /** Each notice with its whole text as it will read, block by block, uncut. */
  readonly pages: readonly { readonly path: string; readonly key: string; readonly text: readonly NoticeBlockText[] }[];
};

export type SiteLanguageResult<P> =
  | { readonly ok: true; readonly phase: 'plan'; readonly plan: P; readonly planId: string; readonly nextStep: string }
  | {
      readonly ok: true;
      readonly phase: 'applied';
      readonly plan: P;
      readonly planId: string;
      readonly version: string;
      readonly message: string;
      readonly nextStep: string;
    }
  | SiteLanguageRefusal;

const menuKey = (locale: string): string => `nav.${locale}.json`;
const jsonBytes = (value: unknown): Uint8Array => new TextEncoder().encode(`${JSON.stringify(value, null, 2)}\n`);
const sha256 = (text: string): string => `sha256:${createHash('sha256').update(text).digest('hex')}`;
const isRefusal = (value: object): value is SiteLanguageRefusal => 'ok' in value && value.ok === false;

async function readMenu(store: ContentStore, locale: string): Promise<NavDocument | null> {
  const found = await store.read(menuKey(locale));
  if (found === null) return null;
  return validateNavDocument(JSON.parse(new TextDecoder().decode(found.bytes)), menuKey(locale), { tolerant: true });
}

/** An entry as a request addresses it: by its address, or by its parent and order when it has none. */
const entryRef = (entry: NavEntry): MenuEntryRef =>
  entry.href === undefined ? { parent: entry.parent ?? null, order: entry.order } : { href: entry.href };

/** How many images of the document carry an alt text. */
function imageAltCount(value: unknown): number {
  if (Array.isArray(value)) return value.reduce<number>((n, item) => n + imageAltCount(item), 0);
  if (typeof value !== 'object' || value === null) return 0;
  return Object.entries(value).reduce((n, [name, item]) => {
    const alt = name === KEP_MEZO && typeof item === 'object' && item !== null ? (item as { alt?: unknown }).alt : undefined;
    return n + (typeof alt === 'string' && alt.trim() !== '' ? 1 : imageAltCount(item));
  }, 0);
}

/**
 * The publish door's gate set on a document that would be written as published, with no override. The validator's
 * throw is answered as its own gate, by code only: its message may quote the document.
 */
async function gateCheck(f: SiteLanguageDeps, doc: PageDocument, path: string, locale: string): Promise<SiteLanguageRefusal | null> {
  try {
    validateStoredDocument(doc, path, locale);
  } catch {
    return gateRefusal('stored-document', []);
  }
  const refused = await publishGateRefusal(f.store, doc, null, path, locale, { liveProbe: f.liveProbe, fieldLimits: f.fieldLimits });
  return refused === null ? null : gateRefusal(refused.gate, refused.findings);
}

/**
 * A notice written hidden meets the stored-document validation and the field limits now; the whole gate set runs when
 * it is published (`publishPrivacyPage`).
 */
function hiddenPageRefusal(f: SiteLanguageDeps, { path, doc }: PrivacyPageVariant, locale: string): SiteLanguageRefusal | null {
  try {
    validateStoredDocument(doc, path, locale);
  } catch {
    return gateRefusal('stored-document', []);
  }
  const over = newGuidanceFindings(f.fieldLimits ?? berloIranymutatasTabla(), doc, null);
  return over.length === 0 ? null : gateRefusal('field-limits', over.map((l) => ({ field: `${l.blokkId}/${l.mezo}`, rule: l.szabaly, limit: l.hatar })));
}

/** The pages the new language still has no variant of, as addresses: the unlinked menu entries' and the landing links'. */
function pagesWithoutVariant(unfinished: Unfinished): string[] {
  const paths = [...unfinished.menuEntries.map((e) => storePathOf(horgonyBontas(e.href).ut)), ...unfinished.links.map((l) => l.path)];
  return [...new Set(paths)].filter((path) => path !== LANDING_PATH).map((path) => `/${path}`);
}

/** The step after the store holds the content: the switch in code, said for the site's hosting line. */
function codeStep(f: SiteLanguageDeps, locale: string, unfinished: Unfinished): string {
  const pages = pagesWithoutVariant(unfinished);
  const vars = { pageCount: pages.length, pages: pages.join(', ') };
  const hold = liveReady(unfinished) ? '' : `${sl('planWarningPrivacyHold', { count: unfinished.privacyTargets.length })} `;
  const next = sajatVonalon(f.env)
    ? sl('appliedNextOwn', vars)
    : sl('appliedNextOperator', { ...vars, language: locale, site: berlo.azonossag.displayName });
  return hold + next;
}

/** A refusal met at the apply goes into the audit record by its code, and the gate's name with it. */
function noteRefusal(notes: AuditNotes, refusal: SiteLanguageRefusal): SiteLanguageRefusal {
  notes.refused = true;
  notes.codes.push(refusal.error, ...(refusal.gate === undefined ? [] : [`gate=${refusal.gate}`]));
  return refusal;
}

/* ── PREPARE ───────────────────────────────────────────────────────────────────────────────── */

type Prepared = {
  readonly readiness: LocaleReadiness;
  /** The new language's landing and menu: built from the request, or the stored one where it is kept. */
  readonly landing: PageDocument;
  readonly menu: NavDocument;
  readonly landingKept: boolean;
  readonly menuKept: boolean;
  readonly draftDeleted: boolean;
  readonly pages: readonly PrivacyPageVariant[];
  readonly unfinished: Unfinished;
  readonly writes: readonly ContentWrite[];
  readonly textsHash: string;
};

/** Reads the state, checks the request, builds the documents and runs the gates. Writes nothing. */
async function prepared(f: SiteLanguageDeps, request: PrepareRequest, base: string): Promise<Prepared | SiteLanguageRefusal> {
  const { store } = f;
  const { locale } = request;
  const readiness = await localeReadiness(async (key) => (await store.read(key))?.bytes ?? null, locale, base);
  const baseLanding = await olvasPublikalt(store, LANDING_PATH, base);
  const baseMenu = await readMenu(store, base);
  if (baseLanding === null || baseMenu === null) throw new Error(`[site-language] the base language (${base}) has no landing or no menu in the store`);

  // A landing whose blocks are no longer the base's counts as not prepared, and so does a menu that is out of step.
  const landingKept = readiness.landing === 'published' && readiness.landingStructure === 'same';
  const menuKept = readiness.nav === 'ok';
  const paths = [...new Set((request.privacyPages ?? []).map(utNormal))].sort();
  if (landingKept && menuKept && paths.length === 0) return refuse('already-prepared');

  let landing = landingKept ? await olvasPublikalt(store, LANDING_PATH, locale) : null;
  if (landing === null) {
    const fields = request.landingFields ?? {};
    const refused = checkLandingFields(baseLanding, fields);
    if (refused !== null) return refused;
    landing = variantOf(baseLanding, translatedSource(fields as Readonly<Record<string, string>>), false);
  }

  let menu = menuKept ? await readMenu(store, locale) : null;
  let labels: readonly MenuLabel[] | null = null;
  if (menu === null) {
    const matched = matchMenuLabels(baseMenu, request.menuLabels ?? []);
    if (!matched.ok) return matched;
    labels = matched.labels;
    try {
      menu = buildMenu(baseMenu, locale, labels);
    } catch {
      // the menu validator's message names a label of the request: a code only
      return gateRefusal('stored-document', []);
    }
  }

  if (!landingKept) {
    const refused = await gateCheck(f, landing, LANDING_PATH, locale);
    if (refused !== null) return refused;
  }

  const unfinished = await unfinishedFor(store, locale, landing, menu, base);
  let pages: readonly PrivacyPageVariant[] = [];
  if (paths.length > 0) {
    if (f.legalContext === undefined) throw new Error('[site-language] privacyPages needs the legal context from the caller');
    const built = await buildPrivacyPages(store, { locale, base, paths, targets: unfinished.privacyTargets, context: f.legalContext });
    if (!built.ok) return built;
    for (const page of built.pages) {
      const refused = hiddenPageRefusal(f, page, locale);
      if (refused !== null) return refused;
    }
    pages = built.pages;
  }

  // The editor reads draft-first: an old draft would hide the landing this plan writes.
  const draftKey = draftDocumentKey(LANDING_PATH, locale);
  const draftDeleted = !landingKept && (await store.read(draftKey)) !== null;
  const writes: ContentWrite[] = [
    ...(landingKept ? [] : [{ op: 'put' as const, path: documentKey(LANDING_PATH, locale), bytes: jsonBytes(landing) }]),
    ...(draftDeleted ? [{ op: 'delete' as const, path: draftKey }] : []),
    ...(menuKept ? [] : [{ op: 'put' as const, path: menuKey(locale), bytes: jsonBytes(menu) }]),
    ...pages.map((page) => ({ op: 'put' as const, path: documentKey(page.path, locale), bytes: jsonBytes(page.doc) })),
  ];
  // What the apply writes, in a canonical order: the landing's texts by key, the labels in the base menu's entry
  // order, and each notice with its path and its generated document.
  const textsHash = sha256(
    kanonikus({
      landing: landingKept ? null : Object.fromEntries(translatableFields(landing).map((field) => [field.key, field.text])),
      menu: labels === null ? null : labels.map((l) => ({ label: l.label, allLabel: l.allLabel ?? null })),
      privacy: pages.map((page) => ({ path: page.path, document: JSON.stringify(page.doc) })),
    }),
  );
  return { readiness, landing, menu, landingKept, menuKept, draftDeleted, pages, unfinished, writes, textsHash };
}

function preparePlan(locale: string, p: Prepared): PreparePlan {
  const textCount = p.landingKept ? 0 : translatableFields(p.landing).length;
  const images = imageAltCount(p.landing.blocks);
  const warning = [
    ...(p.landingKept && p.menuKept
      ? []
      : [sl('planWarning', { count: textCount, unlinked: p.unfinished.menuEntries.length, links: p.unfinished.links.length, images })]),
    ...(p.landingKept ? [sl('planWarningLandingKept')] : p.readiness.landing === 'missing' ? [] : [sl('planWarningLandingReplaced')]),
    ...(p.menuKept ? [sl('planWarningMenuKept')] : p.readiness.nav === 'missing' ? [] : [sl('planWarningMenuReplaced')]),
    ...(p.draftDeleted ? [sl('planWarningDraftDeleted')] : []),
    ...(p.pages.length > 0 ? [sl('planWarningPrivacyPages', { count: p.pages.length })] : []),
    ...(liveReady(p.unfinished) ? [] : [sl('planWarningPrivacyHold', { count: p.unfinished.privacyTargets.length })]),
  ].join(' ');
  return {
    locale,
    documents: [
      { key: documentKey(LANDING_PATH, locale), change: p.landingKept ? 'kept' : 'written' },
      ...(p.draftDeleted ? [{ key: draftDocumentKey(LANDING_PATH, locale), change: 'deleted' as const }] : []),
      { key: menuKey(locale), change: p.menuKept ? 'kept' : 'written' },
      ...p.pages.map((page) => ({ key: documentKey(page.path, locale), change: 'written-hidden' as const })),
    ],
    textCount,
    menuLabels: p.menu.entries.map((entry) => ({
      entry: entryRef(entry),
      label: entry.label,
      ...(entry.allLabel === undefined ? {} : { allLabel: entry.allLabel }),
    })),
    unfinished: p.unfinished,
    imageAltCount: images,
    warning,
  };
}

/** The plan's step: the one yes-question, and the offer of the generated notice where a privacy page is still unnamed. */
function preparePlanNext(locale: string, p: Prepared): string {
  const question =
    p.pages.length === 0
      ? sl('confirmPrepare', { language: locale, path: LANDING_PATH })
      : sl('confirmPrepareWithPrivacy', { language: locale, path: LANDING_PATH, privacyPath: p.pages.map((page) => page.path).join(', /') });
  const named = new Set(p.pages.map((page) => page.path));
  const offer = p.unfinished.privacyTargets.some((path) => !named.has(path)) ? ` ${sl('planNextPrivacy')}` : '';
  return sl('planNext', { question }) + offer;
}

/**
 * PREPARES A LANGUAGE THAT IS NOT SWITCHED ON YET: its published landing and its menu, in one commit, and on request a
 * hidden privacy notice from the generator's text. Without `planId` the plan, nothing written; with it, exactly what
 * the plan described. Nothing it writes reaches a visitor before the switch in code.
 */
export async function prepareSiteLanguage(f: SiteLanguageDeps, request: PrepareRequest): Promise<SiteLanguageResult<PreparePlan>> {
  if (!can(f.subject, 'content.publish')) return refuse('no-permission');
  const base = routing.defaultLocale;
  const { locale } = request;
  const badLocale = checkLocale(locale, base);
  if (badLocale !== null) return badLocale;
  if ((f.routedLocales ?? routing.locales).includes(locale)) return refuse('language-already-on');

  const first = await prepared(f, request, base);
  if (isRefusal(first)) return first;
  const plan = preparePlan(locale, first);

  const outcome = await ketFazisu(
    f.store,
    {
      muvelet: { kind: 'prepareSiteLanguage', locale, textsHash: first.textsHash },
      // The new keys and their sources: a change of either after the plan makes the plan stale.
      erintettUtak: [
        documentKey(LANDING_PATH, locale),
        draftDocumentKey(LANDING_PATH, locale),
        menuKey(locale),
        documentKey(LANDING_PATH, base),
        menuKey(base),
        ...(request.privacyPages ?? []).map(utNormal).flatMap((path) => [documentKey(path, locale), documentKey(path, base)]),
      ],
      tervAzonosito: request.planId,
    },
    async (confirmed) => {
      const notes = auditNotes();
      return withAudit(f.subject, { action: 'site.language-prepare', resource: locale, tervAzonosito: confirmed.id, notes }, f.audit, async () => {
        // Built again, from reads made after the plan's anchor: the gates run on what is written, and a write that
        // landed in between is a conflict at the commit, never a document from older bytes.
        const again = await prepared(f, request, base);
        if (isRefusal(again)) return noteRefusal(notes, again);
        if (again.textsHash !== first.textsHash) return noteRefusal(notes, refuse('conflict'));
        try {
          const version = await confirm(f.store, {
            writes: [...again.writes],
            message: `studio: site language prepared: ${locale} (${again.writes.length} documents)`,
            expectedVersion: confirmed.horgony,
            dependentPaths: [],
          });
          // counts only: no text, key or label of the request
          notes.codes.push(
            `documents=${again.writes.length}`,
            `texts=${again.landingKept ? 0 : translatableFields(again.landing).length}`,
            `labels=${again.menuKept ? 0 : again.menu.entries.length}`,
            `hidden-pages=${again.pages.length}`,
          );
          return { ok: true as const, version: version.oid, written: again };
        } catch (err) {
          if (err instanceof ContentStoreConflictError) return noteRefusal(notes, refuse('conflict'));
          throw err;
        }
      });
    },
  );

  if (outcome.fazis === 'terv') return { ok: true, phase: 'plan', plan, planId: outcome.terv.id, nextStep: preparePlanNext(locale, first) };
  if (outcome.fazis === 'elavult') return refuse('stale-plan', {}, { plan, planId: outcome.ujTerv.id });
  const done = outcome.eredmeny;
  if (!done.ok) return done;
  return {
    ok: true,
    phase: 'applied',
    plan: preparePlan(locale, done.written),
    planId: outcome.terv.id,
    version: done.version,
    message: sl('applied'),
    nextStep: codeStep(f, locale, done.written.unfinished),
  };
}

/* ── PUBLISHING A HIDDEN NOTICE ────────────────────────────────────────────────────────────── */

type Notices = {
  /** Each named notice as it will be written: the hidden variant with its `publishAt` dropped. */
  readonly pages: readonly PrivacyPageVariant[];
  readonly textHash: string;
};

/** The whole text of a page as it will read: the header's, the SEO's, then each block's, by key. */
function wholeText(doc: PageDocument): NoticeBlockText[] {
  const groups = new Map<string, { key: string; text: string }[]>();
  for (const field of translatableFields(doc)) {
    const block = field.at.part === 'block' ? doc.blocks[field.at.index]!.id : field.at.part;
    groups.set(block, [...(groups.get(block) ?? []), { key: field.key, text: field.text }]);
  }
  return [...groups].map(([block, texts]) => ({ block, texts }));
}

/** The store paths the new language's stored landing links to as privacy notices that have no published page yet. */
async function privacyTargetsOf(f: SiteLanguageDeps, locale: string, base: string): Promise<readonly string[]> {
  const landing = await olvasPublikalt(f.store, LANDING_PATH, locale);
  const menu = await readMenu(f.store, locale);
  if (landing === null || menu === null) return [];
  return (await unfinishedFor(f.store, locale, landing, menu, base)).privacyTargets;
}

/** The named pages' hidden variants, published form, through the gate set. Writes nothing. */
async function hiddenNotices(f: SiteLanguageDeps, locale: string, paths: readonly string[]): Promise<Notices | SiteLanguageRefusal> {
  if (f.legalContext === undefined) throw new Error('[site-language] publishing a privacy notice needs the legal context from the caller');
  const base = routing.defaultLocale;
  // Only what the plan's own landing links to as a privacy notice, and only where the base page is the generator's
  // own text: a hidden variant of any other page is never this mode's to publish.
  const targets = await privacyTargetsOf(f, locale, base);
  const pages: PrivacyPageVariant[] = [];
  const unexpected: string[] = [];
  for (const path of paths) {
    if (!targets.includes(path)) {
      unexpected.push(path);
      continue;
    }
    const baseDoc = await olvasPublikalt(f.store, path, base);
    if (baseDoc === null || !isGeneratedNotice(baseDoc, f.legalContext, base)) {
      unexpected.push(path);
      continue;
    }
    const found = await f.store.read(documentKey(path, locale));
    let hidden: PageDocument | null = null;
    try {
      const doc = found === null ? null : parsePageDocument(found.bytes);
      // hidden is exactly `publishAt: null`: a published or a scheduled variant is not this mode's
      if (doc !== null && (doc as { publishAt?: unknown }).publishAt === null) hidden = doc;
    } catch {
      hidden = null;
    }
    if (hidden === null) {
      unexpected.push(path);
      continue;
    }
    const { publishAt: _hidden, ...visible } = hidden;
    pages.push({ path, doc: visible as PageDocument });
  }
  if (paths.length === 0 || unexpected.length > 0) return refusePages('privacy-page-not-expected', unexpected);
  for (const { path, doc } of pages) {
    const refused = await gateCheck(f, doc, path, locale);
    if (refused !== null) return refused;
  }
  return { pages, textHash: sha256(kanonikus(pages.map((page) => ({ path: page.path, document: JSON.stringify(page.doc) })))) };
}

/** The step after a notice is published: the switch in code, with what the stored landing and menu still leave open. */
async function afterPublishNext(f: SiteLanguageDeps, locale: string, base: string): Promise<string> {
  const none: Unfinished = { menuEntries: [], links: [], privacyLinkWithoutVariant: false, privacyTargets: [] };
  let unfinished = none;
  try {
    const landing = await olvasPublikalt(f.store, LANDING_PATH, locale);
    const menu = await readMenu(f.store, locale);
    if (landing !== null && menu !== null) unfinished = await unfinishedFor(f.store, locale, landing, menu, base);
  } catch {
    // the page is published already; the step is said without the lists
    unfinished = none;
  }
  return codeStep(f, locale, unfinished);
}

/**
 * PUBLISHES A PRIVACY NOTICE THE PREPARE STEP WROTE HIDDEN, while the language is off. The plan carries the notice's
 * whole text, and its id is bound to that text, so a yes to any other plan publishes nothing. After the switch the
 * notice is an ordinary hidden page and the Studio's publish door publishes it.
 */
export async function publishPrivacyPage(f: SiteLanguageDeps, request: PrivacyPublishRequest): Promise<SiteLanguageResult<PrivacyPublishPlan>> {
  if (!can(f.subject, 'content.publish')) return refuse('no-permission');
  const base = routing.defaultLocale;
  const { locale } = request;
  const badLocale = checkLocale(locale, base);
  if (badLocale !== null) return badLocale;
  if ((f.routedLocales ?? routing.locales).includes(locale)) return refuse('language-already-on');

  const paths = [...new Set(request.privacyPages.map(utNormal))].sort();
  const first = await hiddenNotices(f, locale, paths);
  if (isRefusal(first)) return first;
  const plan: PrivacyPublishPlan = {
    locale,
    pages: first.pages.map(({ path, doc }) => ({ path, key: documentKey(path, locale), text: wholeText(doc) })),
  };

  const outcome = await ketFazisu(
    f.store,
    {
      muvelet: { kind: 'publishSiteLanguagePrivacyPage', locale, textHash: first.textHash },
      erintettUtak: paths.flatMap((path) => [documentKey(path, locale), documentKey(path, base)]),
      tervAzonosito: request.planId,
    },
    async (confirmed) => {
      const notes = auditNotes();
      return withAudit(f.subject, { action: 'site.language-privacy-publish', resource: locale, tervAzonosito: confirmed.id, notes }, f.audit, async () => {
        // read and gated again after the plan's anchor, as the prepare step does
        const again = await hiddenNotices(f, locale, paths);
        if (isRefusal(again)) return noteRefusal(notes, again);
        if (again.textHash !== first.textHash) return noteRefusal(notes, refuse('conflict'));
        try {
          const version = await confirm(f.store, {
            writes: again.pages.map((page) => ({ op: 'put' as const, path: documentKey(page.path, locale), bytes: jsonBytes(page.doc) })),
            message: `studio: site language privacy notice published: ${locale} (${again.pages.length} documents)`,
            expectedVersion: confirmed.horgony,
            dependentPaths: [],
          });
          notes.codes.push(`documents=${again.pages.length}`);
          return { ok: true as const, version: version.oid };
        } catch (err) {
          if (err instanceof ContentStoreConflictError) return noteRefusal(notes, refuse('conflict'));
          throw err;
        }
      });
    },
  );

  if (outcome.fazis === 'terv') {
    const question = sl('confirmPublishPrivacy', { language: locale, path: paths.join(', /') });
    return { ok: true, phase: 'plan', plan, planId: outcome.terv.id, nextStep: sl('privacyPublishPlanNext', { question }) };
  }
  if (outcome.fazis === 'elavult') return refuse('stale-plan', {}, { plan, planId: outcome.ujTerv.id });
  const done = outcome.eredmeny;
  if (!done.ok) return done;
  return {
    ok: true,
    phase: 'applied',
    plan,
    planId: outcome.terv.id,
    version: done.version,
    message: sl('privacyPublished'),
    nextStep: await afterPublishNext(f, locale, base),
  };
}
