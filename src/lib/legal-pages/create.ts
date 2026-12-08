/**
 * THE CONTENT-LINE ROUTE TO A LEGAL PAGE — `legal-pages-and-registration-number` D4 (`create_legal_page`).
 *
 * The person's Claude creates the Impresszum or the privacy notice as a HIDDEN page, its text from the company details
 * through the shared generator (`generate.ts`). The write is the existing page-set creation (`keszletTerv` /
 * `keszletVegrehajt`, `muvelet: 'letrehozas'`): path guard, `content.publish`, audit `lap.letrehozas`, one commit for
 * every locale of the source page, and it refuses an existing path. One call, like `create_page`: nothing reaches a
 * visitor until the person publishes it (ai-first-studio directive 5).
 *
 * Refused before any write, each with its way out: a page of the kind already exists; a required company field is
 * missing (the content line writes no fill-in mark for it, the person's Claude fills the details first); the site has
 * no page at all to build on; a sentence is over the tenant's field limit.
 *
 * After the page, the footer link: each locale's frame DRAFT gets a link to the page (as the hosted job writes it), so
 * the publish gate's placement check passes (`elerhetoseg.ts`: a frame footer link places a page) and the page is
 * reachable from every page (Ekertv. § 4: easily accessible). On a live site the person publishes the frame too.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import type { BlockInstance, PageDocument } from '../blocks/block-model.ts';
import { documentKey, draftDocumentKey, PAGES_PREFIX } from '../blocks/document-key.ts';
import { mapLegacyTenantName } from '../blocks/tenant-names.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';
import { COPY_LANGS, resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { routing } from '../../i18n/routing.ts';
import { eloBlokkTipusok } from '../studio/elo-tipusok.ts';
import { keszletTerv, keszletVegrehajt } from '../studio/lap-keszlet.ts';
import type { MentesFuggosegek } from '../studio/lap-mentes.ts';
import { lapUrl } from '../studio/lap-olvasas.ts';
import { keretMezoMentes, keretSzerkesztoi } from '../studio/keret-mentes.ts';
import { KERET_KORLAT, linkKulcs } from '../oldal-keret/keret.ts';

import { fitParagraphs, legalPageText, type LegalCompany, type LegalField, type LegalInput, type LegalSection } from './generate.ts';
import { LEGAL_PAGE_PATH, LEGAL_PAGE_PATHS, type LegalPageKind } from './paths.ts';

/** The explainer template every legal page stands on; its kit text block or the core's section carries the text. */
const EXPLAINER = 'l5-explainer';
const CORE_SECTION = 'explainer-section';

/** What the route needs besides the store: the company and the site, resolved by the caller (the MCP edge). */
export type LegalContext = Omit<LegalInput, 'kind' | 'locale' | 'taxNumberPlaceholder'> & {
  /** The field limit of a block type's field on the explainer template (`iranymutatas()`), or `undefined`. */
  readonly limit: (blockType: string, field: 'title' | 'paragraphs/*') => number | undefined;
};

export type LegalPageResult =
  | {
      readonly ok: true;
      readonly path: string;
      readonly url: string;
      readonly locales: readonly string[];
      /** What the person still checks on the page (a conditional field, an own server's hosting line). */
      readonly advice: readonly LegalField[];
      /** The footer link in the frame draft: written now, already there, or not written (the frame refused or is full). */
      readonly footerLink: 'written' | 'present' | 'not_written';
      readonly message: string;
    }
  | {
      readonly ok: false;
      readonly error: 'legal_page_exists' | 'company_details_missing' | 'no_explainer_page' | 'legal_page_too_long' | 'page_set_refused';
      readonly message: string;
      readonly fields?: readonly LegalField[];
    };

const dec = new TextDecoder();
const t = (key: string, vars: Record<string, string | number>, lang?: CopyLang) => resolveCopy(`mcp.legalPage.${key}`, vars, lang);

/** The kit text block's type in an allow list (`tenant-text`, older trees `berlo-text`), or `null`. */
export function kitTextType(allow: readonly string[]): string | null {
  return allow.find((x) => x === 'tenant-text' || x === 'berlo-text') ?? null;
}

/**
 * The block type the page's text stands in. While a design install is pending (`live` is not `null`), a kit text block
 * the live layout lacks would be refused at publish (`elo-tipusok.ts`), so the core's section carries the text.
 */
export function legalBlockType(sourceAllow: readonly string[], live: ReadonlySet<string> | null): string {
  const kit = kitTextType(sourceAllow);
  return kit !== null && (live === null || live.has(mapLegacyTenantName(kit))) ? kit : CORE_SECTION;
}

/**
 * The page's blocks in every locale, in one block type (spine parity), its paragraphs split to the type's field limit.
 * A legal text is as long as the law makes it: where the text block's limits (measured on a design's sample) cannot
 * hold it, the core's section carries it. `over` is the limit even that one cannot hold.
 */
export function legalBlocks(
  preferred: string,
  texts: ReadonlyMap<string, { readonly sections: readonly LegalSection[] }>,
  limit: LegalContext['limit'],
): { readonly type: string; readonly blocks: ReadonlyMap<string, BlockInstance[]> } | { readonly over: number } {
  const titleLimit = limit(preferred, 'title');
  const paragraphLimit = limit(preferred, 'paragraphs/*');
  const refused = (over: number) => (preferred === CORE_SECTION ? { over } : legalBlocks(CORE_SECTION, texts, limit));
  const out = new Map<string, BlockInstance[]>();
  for (const [locale, text] of texts) {
    const blocks: BlockInstance[] = [];
    for (const s of text.sections) {
      const paragraphs = fitParagraphs(s.paragraphs, paragraphLimit);
      if (paragraphs === null) return refused(paragraphLimit ?? 0);
      if (titleLimit !== undefined && [...s.title].length > titleLimit) return refused(titleLimit);
      const props: Record<string, unknown> = preferred === CORE_SECTION ? { title: s.title, anchor: s.id, paragraphs } : { title: s.title, paragraphs };
      blocks.push({ type: preferred, id: s.id, props } as BlockInstance);
    }
    out.set(locale, blocks);
  }
  return { type: preferred, blocks: out };
}

/**
 * The default-locale pages to build on: explainer pages first (the ones whose allow list carries the kit text block
 * before the others), then any other page, the home page first. A page of another template only lends its locales:
 * the legal page is written on the explainer template with the core's section.
 */
async function sourcePages(f: MentesFuggosegek): Promise<{ path: string; doc: PageDocument; explainer: boolean }[]> {
  const out: { path: string; doc: PageDocument; explainer: boolean; kit: boolean }[] = [];
  const re = new RegExp(`^${PAGES_PREFIX}(.+)\\.${routing.defaultLocale}\\.json$`);
  for (const key of await f.store.list(PAGES_PREFIX)) {
    const m = re.exec(key);
    if (!m) continue;
    const raw = await f.store.read(key);
    if (raw === null) continue;
    let doc: PageDocument;
    try {
      doc = parsePageDocument(dec.decode(raw.bytes));
    } catch {
      continue;
    }
    const explainer = doc.template === EXPLAINER;
    out.push({ path: m[1].replaceAll('__', '/'), doc, explainer, kit: explainer && kitTextType(doc.allow ?? []) !== null });
  }
  const rank = (x: (typeof out)[number]) => (x.kit ? 0 : x.explainer ? 1 : x.path === 'landing' ? 2 : 3);
  return out.sort((a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path));
}

/** Whether a page exists at a path in any locale, published, hidden or only as a draft. */
async function pageExists(f: MentesFuggosegek, path: string): Promise<boolean> {
  for (const l of routing.locales) {
    if ((await f.store.read(documentKey(path, l))) !== null || (await f.store.read(draftDocumentKey(path, l))) !== null) return true;
  }
  return false;
}

/**
 * The page's link in each locale's frame DRAFT footer, through the frame's own save (`keretMezoMentes`: its checks, its
 * audit). A locale whose footer already links the page is left alone; a full list or a refused save is reported, never
 * forced, and the page stays created.
 */
async function linkFromFooter(f: MentesFuggosegek, kind: LegalPageKind, path: string, locales: readonly string[]): Promise<'written' | 'present' | 'not_written'> {
  const href = `/${path}`;
  let written = false;
  for (const locale of locales) {
    try {
      // the CAS head first, then the frame, so a frame save in between is refused (konfliktus), never overwritten
      const expectedVersion = await f.store.head();
      const frame = await keretSzerkesztoi(f.store, locale);
      const links = (frame?.lablec?.linkek ?? []).map((l) => ({ key: l.key, cimke: l.cimke, href: l.href }));
      if (links.some((l) => typeof l.href === 'string' && l.href.split('#')[0]!.replace(/(.)\/+$/, '$1') === href)) continue;
      if (links.length >= KERET_KORLAT.linkek) return 'not_written';
      const label = resolveCopy(`mcp.legalPage.footerLabel.${kind}`, {}, (COPY_LANGS as readonly string[]).includes(locale) ? (locale as CopyLang) : undefined);
      const key = linkKulcs(path, new Set(links.map((l) => l.key).filter((k): k is string => typeof k === 'string')));
      const e = await keretMezoMentes(
        { store: f.store, subject: f.subject, audit: f.audit, lang: f.lang },
        { locale, ut: 'lablec.linkek', ertek: [...links, { key, cimke: label, href }], expectedVersion },
      );
      if (!e.ok) {
        console.warn(`[legal-pages] the footer link of /${path} (${locale}) was not written: ${e.hiba}`);
        return 'not_written';
      }
      written = true;
    } catch (err) {
      // the page is already written: a store error here is reported as not written, never thrown (the retry would
      // only answer legal_page_exists). The name only, no value.
      console.warn(`[legal-pages] the footer link of /${path} (${locale}) was not written: ${err instanceof Error ? err.name : 'error'}`);
      return 'not_written';
    }
  }
  return written ? 'written' : 'present';
}

export async function createLegalPage(f: MentesFuggosegek, kind: LegalPageKind, ctx: LegalContext): Promise<LegalPageResult> {
  const lang = f.lang;
  for (const path of LEGAL_PAGE_PATHS[kind]) {
    if (await pageExists(f, path)) return { ok: false, error: 'legal_page_exists', message: t('exists', { path }, lang) };
  }
  const path = LEGAL_PAGE_PATH[kind];
  const gen = (locale: string) => legalPageText({ ...ctx, kind, locale, taxNumberPlaceholder: false });
  const base = gen(routing.defaultLocale);
  if (base === null) return { ok: false, error: 'page_set_refused', message: t('noTemplate', { locale: routing.defaultLocale }, lang) };
  if (base.missing.length > 0) {
    const names = base.missing.map((m) => t(`field.${m}`, {}, lang)).join(', ');
    return { ok: false, error: 'company_details_missing', message: t('companyMissing', { fields: names }, lang), fields: base.missing };
  }
  const source = (await sourcePages(f))[0];
  if (!source) return { ok: false, error: 'no_explainer_page', message: t('noExplainer', {}, lang) };
  // one block type for the whole page set (spine parity across locales): the source's default-locale allow list; a
  // source that is not an explainer page, or whose explainer allows neither text block, gets the core's section
  const sourceAllow = source.explainer ? [...(source.doc.allow ?? [])] : [];
  const preferred = legalBlockType(sourceAllow, await eloBlokkTipusok(f.store));

  // every locale's text is built and checked BEFORE the write, so a refusal writes nothing
  const texts = new Map(routing.locales.map((locale) => [locale as string, gen(locale) ?? base]));
  const fit = legalBlocks(preferred, texts, ctx.limit);
  if ('over' in fit) return { ok: false, error: 'legal_page_too_long', message: t('tooLong', { path, limit: fit.over }, lang) };
  if (fit.type !== preferred) console.info(`[legal-pages] /${path}: over the ${preferred} field limit, written on ${fit.type}`);
  const docs = new Map<string, Pick<PageDocument, 'header' | 'seo' | 'blocks'>>();
  for (const [locale, text] of texts) {
    // A page file holds ONE locale, so its `seo` values are plain strings (as every seed page and `seoRendereleshez`
    // read them); the `PageSeo` type still says `Localized`, hence the cast.
    docs.set(locale, { header: { ...text.header }, seo: { ...text.seo }, blocks: fit.blocks.get(locale)! } as unknown as Pick<PageDocument, 'header' | 'seo' | 'blocks'>);
  }
  const allow = sourceAllow.includes(fit.type) ? sourceAllow : [CORE_SECTION];

  const alakit = (d: PageDocument, locale: string): PageDocument => {
    const g = docs.get(locale) ?? docs.get(routing.defaultLocale)!;
    // the source's own placement exception (a campaign page) is not the legal page's: the footer link places it
    // nor its corner card or template label (a fallback source may be an unrelated page)
    const { menuKivetel: _exception, sarokkartya: _card, templateLabel: _label, ...rest } = d as PageDocument & { sarokkartya?: unknown };
    void [_exception, _card, _label];
    return { ...rest, template: EXPLAINER, allow, header: g.header, seo: g.seo, blocks: g.blocks } as PageDocument;
  };
  const input = { muvelet: 'letrehozas' as const, forras: source.path, ut: path, alakit, szovegUritve: false };
  const plan = await keszletTerv(f, input);
  if (!plan.ok) return { ok: false, error: 'page_set_refused', message: plan.uzenet };
  const done = await keszletVegrehajt(f, input, plan.terv);
  if (!done.ok) return { ok: false, error: 'page_set_refused', message: done.uzenet };
  const locales = done.nyelvek ?? plan.terv.nyelvek;
  const footerLink = await linkFromFooter(f, kind, path, locales);
  const advice = base.advice;
  const adviceText = advice.length ? ' ' + t('adviceIntro', { items: advice.map((a) => t(`advice.${a}`, {}, lang)).join('; ') }, lang) : '';
  return {
    ok: true,
    path,
    url: lapUrl(path, routing.defaultLocale),
    locales,
    advice,
    footerLink,
    message: t('created', { path, locales: locales.join(', ') }, lang) + ' ' + t(`footer.${footerLink}`, { path }, lang) + adviceText,
  };
}
