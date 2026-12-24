/**
 * WHETHER A LANGUAGE'S CONTENT IS READY TO BE SWITCHED ON — `site-second-language-guided`, design D3 and D5.
 *
 * The Studio operation, the status line and the `check:locale-content` gate all ask this module, so they cannot
 * disagree. It is pure: no store and no `node:fs`. The caller passes a reader, and `src/lib/blocks/read.ts` is not
 * imported because it binds the store singleton.
 *
 * A locale here is any string, not the routed tuple: the point is to judge a language that is not routed yet.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import { isPublished, type PageDocument } from '../blocks/block-model.ts';
import { LANDING_PATH, documentKey } from '../blocks/document-key.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';
import { keyOf } from '../nav/menu-ops.ts';
import { validateNavDocument, type NavDocument } from '../nav/nav-model.ts';
import { keretKulcs } from '../oldal-keret/keret.ts';

/** The languages a site may route: the descriptor's enum (`scripts/berlo/leiro.mjs`), compared by a test. */
export const SUPPORTED_SITE_LOCALES = ['hu', 'en'] as const;
export type SiteLocale = (typeof SUPPORTED_SITE_LOCALES)[number];

const LANDING_TEMPLATE = 'l1-landing';

/**
 * Reads one document of the content store by its key, relative to the content root; `null` = it is not there.
 * A failed read rejects, and the rejection passes through: it is never turned into a state.
 */
export type ContentRead = (key: string) => Promise<Uint8Array | string | null>;

export type LandingState = 'published' | 'missing' | 'unpublished' | 'wrong-template' | 'unreadable';

export type LocaleReadiness = {
  readonly landing: LandingState;
  /** The ordered block ids of the locale's landing against the base's published landing. */
  readonly landingStructure: 'same' | 'differs' | 'unknown';
  readonly nav: 'ok' | 'missing' | 'invalid' | 'out-of-step';
  /** `inherited`: the locale has no published frame document, so the site shows the base language's. */
  readonly frame: 'own' | 'inherited';
};

type Landing = { readonly state: LandingState; readonly blockIds: readonly string[] | null };

async function readLanding(read: ContentRead, locale: string): Promise<Landing> {
  const source = await read(documentKey(LANDING_PATH, locale));
  if (source === null) return { state: 'missing', blockIds: null };
  try {
    const doc: PageDocument = parsePageDocument(source);
    const blockIds = doc.blocks.map((block) => block.id);
    if (!blockIds.every((id) => typeof id === 'string')) return { state: 'unreadable', blockIds: null };
    if (doc.template !== LANDING_TEMPLATE) return { state: 'wrong-template', blockIds };
    return { state: isPublished(doc) ? 'published' : 'unpublished', blockIds };
  } catch {
    // Broken JSON, no block list, or a `publishAt` that cannot be parsed: never published, never a crash.
    return { state: 'unreadable', blockIds: null };
  }
}

async function readMenu(read: ContentRead, locale: string): Promise<NavDocument | 'missing' | 'invalid'> {
  const key = `nav.${locale}.json`;
  const source = await read(key);
  if (source === null) return 'missing';
  try {
    const text = typeof source === 'string' ? source : new TextDecoder().decode(source);
    return validateNavDocument(JSON.parse(text), key, { tolerant: true });
  } catch {
    return 'invalid';
  }
}

const sameList = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

const entryKeys = (menu: NavDocument): string[] => menu.entries.map(keyOf).sort();

export async function localeReadiness(read: ContentRead, locale: string, base: string): Promise<LocaleReadiness> {
  const [landing, baseLanding, menu, baseMenu, frame] = await Promise.all([
    readLanding(read, locale),
    readLanding(read, base),
    readMenu(read, locale),
    readMenu(read, base),
    read(keretKulcs(locale, 'publikalt')),
  ]);

  let landingStructure: LocaleReadiness['landingStructure'] = 'unknown';
  if (landing.blockIds !== null && baseLanding.state === 'published' && baseLanding.blockIds !== null) {
    landingStructure = sameList(landing.blockIds, baseLanding.blockIds) ? 'same' : 'differs';
  }

  let nav: LocaleReadiness['nav'];
  if (typeof menu === 'string') nav = menu;
  // Without a readable base menu nothing shows the locale's menu is in step, so it does not count as `ok`.
  else if (typeof baseMenu === 'string') nav = 'out-of-step';
  else nav = sameList(entryKeys(menu), entryKeys(baseMenu)) ? 'ok' : 'out-of-step';

  return { landing: landing.state, landingStructure, nav, frame: frame === null ? 'inherited' : 'own' };
}

export type LocalesToProve =
  | { readonly kind: 'prove'; readonly locales: readonly string[] }
  | { readonly kind: 'lists-differ'; readonly descriptor: readonly string[]; readonly generated: readonly string[] };

/**
 * The languages whose content has to be proven: everything but the base (the first one). The descriptor's list and
 * the generated locale file's must be the same, in the same order; a hand edit of either one is `lists-differ`.
 */
export function localesToProve(descriptorLocales: readonly string[], generatedLocales: readonly string[]): LocalesToProve {
  if (!sameList(descriptorLocales, generatedLocales)) {
    return { kind: 'lists-differ', descriptor: descriptorLocales, generated: generatedLocales };
  }
  return { kind: 'prove', locales: descriptorLocales.slice(1) };
}

/* ── WHAT THE PERSON IS TOLD ───────────────────────────────────────────────── */

export type SiteLanguageNotice = 'prepared' | 'incomplete' | 'unreadable';

/**
 * The state the overview and the next step name for a language that is off (design D8): `prepared`, `incomplete` (part
 * of it is there, the menu is out of step, or the landing's blocks are no longer the base's), `unreadable` (the read
 * failed, said rather than left out), or `null`: nothing there, or no supported language is off.
 */
export function siteLanguageNotice(readiness: LocaleReadiness | 'unreadable', locales: readonly string[]): SiteLanguageNotice | null {
  if (SUPPORTED_SITE_LOCALES.every((locale) => locales.includes(locale))) return null;
  if (readiness === 'unreadable') return 'unreadable';
  if (readiness.landing === 'missing' && readiness.nav === 'missing') return null;
  return readiness.landing === 'published' && readiness.landingStructure === 'same' && readiness.nav === 'ok' ? 'prepared' : 'incomplete';
}

export type SiteLanguageState = { readonly locale: SiteLocale; readonly notice: SiteLanguageNotice };

/** The state of every supported language that is off. A failed read is its own state and a log line with a code. */
export async function siteLanguageNotices(read: ContentRead, locales: readonly string[], base: string): Promise<SiteLanguageState[]> {
  const off = SUPPORTED_SITE_LOCALES.filter((locale) => !locales.includes(locale));
  const states = await Promise.all(
    off.map(async (locale) => {
      let readiness: LocaleReadiness | 'unreadable';
      try {
        readiness = await localeReadiness(read, locale, base);
      } catch (e) {
        console.warn(`[site-language] readiness-read-failed locale=${locale} error=${e instanceof Error ? e.name : 'unknown'}`);
        readiness = 'unreadable';
      }
      const notice = siteLanguageNotice(readiness, locales);
      return notice === null ? null : { locale, notice };
    }),
  );
  return states.filter((state) => state !== null);
}
