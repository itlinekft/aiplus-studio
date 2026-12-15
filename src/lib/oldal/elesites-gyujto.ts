/**
 * Collecting the go-live checks' inputs from a store — `first-run-in-desktop` 4.1. The store is a parameter (the
 * test uses a file store; the tool and the tab the request's store). The rendered values come from the caller: a list,
 * or a function of the store's own `ceg.json` (design D4a), so the check sees the file it is checking.
 *
 * ⚠ Imports are RELATIVE with extensions.
 */
import { isPublished, type PageDocument } from '../blocks/block-model.ts';
import { PAGES_DRAFT_PREFIX, PAGES_PREFIX } from '../blocks/document-key.ts';
import type { ContentStore } from '../content-store/contract.ts';
import { isArticlePublished, type ArticleDocument } from '../cms/article-document.ts';
import type { KodLap, LinkForras, LinkLelet, LinkOk } from '../link-audit/audit.ts';
import { linkAuditFuttat } from '../link-audit/futtat.ts';

import type { CegAdat } from './ceg.ts';
import type { ElesitesBemenet } from './elesites.ts';
import { readCeg } from './read.ts';
import { KAPCSOLAT_TIPUSOK } from '../urlap/mezok.ts';
import { KAPCSOLAT_LAP, kapcsolatCel, kodosKapcsolatLinkek, vanKapcsolatSzakasz, type KapcsolatCel } from './kapcsolat-cel.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';

const KULCS = /^pages(?:-draft)?\/(.+)\.([a-z]{2})\.json$/;

export type Renderelt = ElesitesBemenet['renderelt'] | ((ceg: CegAdat | null) => ElesitesBemenet['renderelt']);

/**
 * What the link audit needs beyond the store (golive-dead-links D1); the route's own `audit_links` passes the same.
 * `headerResolvesContact`: the tenant's own header resolves its contact button (`kapcsolatCel`, D2). Only a header that
 * says so (`RESOLVES_CONTACT_TARGET`, defined in the layout's `Header.tsx`, exported by its `LandingPage.ts` entry) is judged by the resolver; any other
 * one (an older tenant layout, the preset, a theme) hard-codes `/kapcsolat`, so that path is checked (fail closed,
 * principle 2; measured on a test tenant 2026-11-14: the resolver said `/#kapcsolat` while the page linked `/kapcsolat`).
 */
export type LinkKor = {
  readonly sajatHostok: readonly string[];
  readonly cikkNyelv?: string;
  readonly headerResolvesContact?: boolean;
  /** Test seam: the code pages in place of the site map's, so a core test does not depend on the tenant's site map. */
  readonly kodLapok?: ReadonlyMap<string, KodLap>;
};

/**
 * The audit reasons that are a 404 for the visitor, so they block go-live (golive-dead-links D1). Not here:
 * `atiranyitott-ut` (the 308 lands), `sajat-domain-abszolut` (advice), the asset reasons (not a go-live question).
 */
export const BLOKKOLO_LINK_OKOK: ReadonlySet<LinkOk> = new Set([
  'nincs-ilyen-lap',
  'nincs-ilyen-nyelven',
  'rejtett-lap',
  'archivalt-lap',
  'nincs-ilyen-cikk',
  'dupla-nyelvi-elotag',
  'rossz-alak',
]);

/** Where a dead link sits and where it leads, with no other value (golive-dead-links D6): never a menu label. */
function halottHely(l: Pick<LinkLelet, 'fajta' | 'forras' | 'nyelv' | 'hely' | 'ertek'>, kod: string): string {
  const cel = l.ertek.trim().split(/[?#]/, 1)[0] || '/';
  const forras =
    l.fajta === 'menu'
      ? `nav.${l.nyelv}.json`
      : l.fajta === 'keret'
        ? `oldalkeret (${l.nyelv}) ${l.hely.mezo ?? ''}`
        : l.fajta === 'kod'
          ? `fejléc gomb (${l.nyelv})`
          : l.fajta === 'cikk'
            ? `cikk ${l.forras} ${l.hely.blockId ?? ''}`
            : `${l.forras} (${l.nyelv}) ${[l.hely.blockId, l.hely.mezo].filter(Boolean).join('/')}`;
  return `${forras.trim()} → ${cel} [${kod}]`;
}

export async function elesitesBemenet(
  store: ContentStore,
  o: {
    readonly renderelt: Renderelt;
    readonly nyelvek: readonly string[];
    readonly alapNyelv: string;
    readonly link: LinkKor;
    /** The article frame's rendered values (studio-self-host-setup D5); required, so a caller cannot skip the check. */
    readonly renderedFrame: ElesitesBemenet['renderedFrame'];
    /** The own line: decides the frame finding's way out. */
    readonly ownLine: boolean;
    readonly landing?: string;
    readonly most?: Date;
    /** Asks the public site whether it can mail a form; called only when a published page carries one. */
    readonly formMail?: () => Promise<boolean | null>;
  },
): Promise<ElesitesBemenet> {
  const lapok = new Map<string, { path: string; locale: string; publikalt: string | null; piszkozat: boolean }>();
  const lap = (key: string) => {
    const m = KULCS.exec(key);
    if (!m) return null;
    const id = `${m[1]}.${m[2]}`;
    if (!lapok.has(id)) lapok.set(id, { path: m[1]!.replaceAll('__', '/'), locale: m[2]!, publikalt: null, piszkozat: false });
    return lapok.get(id)!;
  };
  for (const key of await store.list(PAGES_PREFIX)) {
    const l = lap(key);
    const found = l && (await store.read(key));
    if (!l || !found) continue;
    const szoveg = new TextDecoder().decode(found.bytes);
    try {
      if (isPublished(parsePageDocument(szoveg), o.most)) l.publikalt = szoveg;
    } catch {
      console.warn(`[oldal] WARNING nem értelmezhető lap-dokumentum az élesítés-ellenőrzésben: ${key}`);
    }
  }
  for (const key of await store.list(PAGES_DRAFT_PREFIX)) {
    const l = lap(key);
    if (l) l.piszkozat = true;
  }
  const cikkek: { slug: string; publikalt: string }[] = [];
  for (const key of await store.list('articles/')) {
    const slug = /^articles\/([^/]+)\.json$/.exec(key)?.[1];
    const found = slug === undefined ? null : await store.read(key);
    if (slug === undefined || !found) continue;
    const szoveg = new TextDecoder().decode(found.bytes);
    try {
      const doc = JSON.parse(szoveg) as { publishAt?: string | null };
      if (isArticlePublished(doc as ArticleDocument, o.most)) cikkek.push({ slug, publikalt: szoveg });
    } catch {
      console.warn(`[oldal] WARNING nem értelmezhető cikk-dokumentum az élesítés-ellenőrzésben: ${key}`);
    }
  }
  const articlesWithDraft: string[] = [];
  for (const key of await store.list('articles-draft/')) {
    const slug = /^articles-draft\/([^/]+)\.json$/.exec(key)?.[1];
    const found = slug === undefined ? null : await store.read(`articles/${slug}.json`);
    if (slug === undefined || !found) continue;
    try {
      const doc = JSON.parse(new TextDecoder().decode(found.bytes)) as { publishAt?: string | null };
      if (isArticlePublished(doc as ArticleDocument, o.most)) articlesWithDraft.push(`articles/${slug}`);
    } catch {
      // fail closed: an article that cannot be read may be public, so its draft is named
      articlesWithDraft.push(`articles/${slug}`);
    }
  }
  const menu = [];
  for (const locale of o.nyelvek) {
    const found = await store.read(`nav.${locale}.json`);
    if (found) menu.push({ locale, szoveg: new TextDecoder().decode(found.bytes) });
  }
  const ceg = await readCeg(store);
  const landing = o.landing ?? 'landing';

  /* ── Dead internal links (golive-dead-links D1, D3) ─────────────────────────────────────────── */
  const halott: string[] = [];
  const dok = (l: { publikalt: string | null }): PageDocument | null => {
    try {
      return l.publikalt === null ? null : (parsePageDocument(l.publikalt));
    } catch {
      return null;
    }
  };
  const kodForrasok: LinkForras[] = [];
  for (const nyelv of o.nyelvek) {
    const sajat = [...lapok.values()].filter((l) => l.locale === nyelv && l.publikalt !== null);
    const landingDok = dok(sajat.find((l) => l.path === landing) ?? { publikalt: null });
    // The header's button: the same resolver the header runs (D2), when the tenant's header runs it; otherwise the
    // legacy header's fixed `/kapcsolat`. A page target is judged by the audit; the anchor target is chosen only when
    // the section exists.
    const cel = o.link.headerResolvesContact === true ? kapcsolatCel(new Set(sajat.map((l) => `/${l.path}`)), landingDok) : ({ ut: KAPCSOLAT_LAP } satisfies KapcsolatCel);
    if (cel !== null && cel.horgony === undefined) {
      kodForrasok.push({ fajta: 'kod', forras: 'fejlec', nyelv, reteg: 'publikalt', hely: { mezo: 'fejlec/gomb' }, ertek: cel.ut, csatorna: 'i18n' });
    }
    // The renderers' fixed `#kapcsolat` links (D3): the section must be on the same page or on the landing page.
    for (const l of sajat) {
      const d = dok(l);
      if (d === null) continue;
      for (const k of kodosKapcsolatLinkek(d)) {
        const ok = k.cel === 'lap' ? vanKapcsolatSzakasz(d) : vanKapcsolatSzakasz(landingDok);
        if (!ok) halott.push(`${l.path} (${nyelv}) ${k.mezo} → ${k.cel === 'lap' ? '' : '/'}#kapcsolat [nincs-kapcsolat-szakasz]`);
      }
    }
  }
  try {
    const audit = await linkAuditFuttat(
      { store, assets: null },
      { kodForrasok, ...(o.most ? { most: o.most } : {}) },
      { nyelvek: o.nyelvek, alapNyelv: o.alapNyelv, sajatHostok: o.link.sajatHostok, ...(o.link.cikkNyelv ? { cikkNyelv: o.link.cikkNyelv } : {}), ...(o.link.kodLapok ? { kodLapok: o.link.kodLapok } : {}) },
    );
    for (const l of audit.leletek) if (l.reteg === 'publikalt' && BLOKKOLO_LINK_OKOK.has(l.kod)) halott.push(halottHely(l, l.kod));
  } catch (err) {
    // Fail closed (principle 2): a check that could not run must not let the site go live. The name only, no value.
    console.warn(`[oldal] WARNING a link-ellenőrzés nem futott le az élesítés-ellenőrzésben: ${err instanceof Error ? err.name : 'hiba'}`);
    halott.push('a belső linkeket nem sikerült ellenőrizni, mert egy menü- vagy lapdokumentum hibás [nem-ellenorizheto]');
  }

  const formPages = [...lapok.values()]
    .filter((l) => dok(l)?.blocks.some((x) => KAPCSOLAT_TIPUSOK.includes(x.type) && Boolean((x.props as { urlap?: unknown }).urlap)))
    .map((l) => `${l.path} (${l.locale})`)
    .sort();
  const forms = formPages.length && o.formMail ? { pages: formPages, mail: await o.formMail() } : undefined;

  const footer = await store.read(`oldal-keret.${o.alapNyelv}.json`);
  let publishedFooterLinks: string[] = [];
  try {
    const frame = footer === null ? null : (JSON.parse(new TextDecoder().decode(footer.bytes)) as { lablec?: { linkek?: { href?: unknown }[] } });
    publishedFooterLinks = (frame?.lablec?.linkek ?? []).flatMap((x) => (typeof x.href === 'string' && x.href.startsWith('/') ? [x.href.split('#')[0]!.replace(/(.)\/+$/, '$1')] : []));
  } catch {
    // an unreadable frame is the frame check's finding; here it only means no footer link is known
  }

  return {
    ...(forms ? { forms } : {}),
    publishedFooterLinks,
    articlesWithDraft,
    cikkek: cikkek.sort((a, b) => a.slug.localeCompare(b.slug)),
    lapok: [...lapok.values()].sort((a, b) => `${a.path}.${a.locale}`.localeCompare(`${b.path}.${b.locale}`)),
    menu,
    ceg,
    renderelt: typeof o.renderelt === 'function' ? o.renderelt(ceg) : o.renderelt,
    landing,
    alapNyelv: o.alapNyelv,
    halottLinkek: [...new Set(halott)].sort(),
    renderedFrame: o.renderedFrame,
    ownLine: o.ownLine,
  };
}
