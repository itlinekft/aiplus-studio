/**
 * A MENÜ MENTÉSE — `studio-menu-structure` D4.
 *
 * A menü nyelvenként külön fájl (`nav.hu.json`, `nav.en.json`; a bérlő nyelvei szerint, F29), de a SZERKEZETE közös: a cél, a
 * szülő, a sorrend és a tervezett-jelölés nyelvenként azonos, csak a felirat más (a `menu-ops`
 * ezért mindkettőt írja). A mentés ezért EGY commit mindkét fájlra, a betöltéskori tár-fejre
 * (CAS) — két commit köztes állapotot hagyna, amiben a két nyelv menüje szétcsúszott.
 *
 * ⚠ A SZERKEZETI EGYEZÉS ITT IS MÉRVE, nem csak a felületen: egy közvetlen hívás vagy egy régi
 * kliens eltérő szerkezetet küldhetne, és a két nyelv menüje némán szétválna.
 */
import { ContentStoreConflictError, type ContentStore, type ContentVersion } from '../content-store/contract.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { horgonyBontas, validateNavDocument, type NavDocument, type NavEntry } from '../nav/nav-document.ts';
import { KANONIKUS, LOCALES, navDoc, type NavDocs } from '../nav/menu-ops.ts';
import { navDocumentKey } from '../nav/nav-read.ts';
import { alkalmazvaIrasok } from '../nav/menu-javaslat.ts';
import { PAGES_PREFIX, documentKey, draftDocumentKey, storePathOf } from '../blocks/document-key.ts';
import { siteMap } from '../site-map.ts';
import { PUBLIC_CODE_ROUTES } from '../nav/public-code-routes.ts';
import { assertContentWriteScope } from './content-scope.ts';
import { MissingCapabilityError, UnconfirmedDestructiveError, requireCapability, requireConfirmedDestructive } from './authz.ts';
import { withAudit, type AuditContext } from './audit/index.ts';
import { storeErrorSentence } from './store-error.ts';
import type { Subject } from './types.ts';
import type { MentesValasz } from './lap-mentes.ts';

export type NavMentesFuggosegek = { store: ContentStore; subject: Subject; audit: AuditContext; lang?: CopyLang };

/** Ami nyelvenként AZONOS kell legyen — a felirat nem. */
const szerkezet = (e: NavEntry) => JSON.stringify([e.href ?? null, e.parent ?? null, e.order, e.planned === true]);

/** Az első szerkezeti eltérés a bérlő nyelvei között (mindet az alapnyelvhez mérve), vagy `null`. */
export function navElteres(docs: NavDocs, lang?: CopyLang): string | null {
  const a = navDoc(docs, KANONIKUS).entries;
  for (const l of LOCALES.filter((x) => x !== KANONIKUS)) {
    const b = navDoc(docs, l).entries;
    if (a.length !== b.length) return resolveCopy('studio.navSave.countMismatch', { base: KANONIKUS, baseCount: String(a.length), lang: l, langCount: String(b.length) }, lang);
    const bSz = new Set(b.map(szerkezet));
    const hiany = a.find((e) => !bSz.has(szerkezet(e)));
    if (hiany !== undefined) return resolveCopy('studio.navSave.structureMismatch', { label: hiany.label, href: hiany.href ?? 'csoport', lang: l }, lang);
  }
  return null;
}

const bajtok = (d: NavDocument) => new TextEncoder().encode(`${JSON.stringify(d, null, 2)}\n`);

/** The menu targets that are a page in neither the site map, the public code routes nor the store. */
export async function nemLetezoCelok(store: ContentStore, doc: NavDocument): Promise<string[]> {
  const tar = new Set(
    (await store.list(PAGES_PREFIX))
      .map((k) => /^pages\/(.+)\.[a-z]{2}\.json$/.exec(k)?.[1])
      .filter((b): b is string => b !== undefined)
      .map((b) => `/${b.replaceAll('__', '/')}`),
  );
  const csomopont = new Set(siteMap.map((n) => n.path));
  // design-import-complete 3.1: a section target's PAGE is checked here; its block by `hianyzoHorgonyok`.
  // `site-search` 5.4: a public code route (the search page) is a page for the menu, as in the plan (`menu-ops.ts`).
  const van = (ut: string) => csomopont.has(ut) || PUBLIC_CODE_ROUTES.has(ut) || tar.has(ut) || tar.has(`/${storePathOf(ut)}`);
  return doc.entries
    .map((e) => e.href)
    .filter((h): h is string => h !== undefined && !van(horgonyBontas(h).ut));
}

/** The block ids of one page, draft and published, every locale: a section target may point at any of them. */
async function blokkAzonositok(store: ContentStore, tarUt: string): Promise<Set<string>> {
  const ids = new Set<string>();
  for (const l of LOCALES) {
    for (const kulcs of [documentKey(tarUt, l), draftDocumentKey(tarUt, l)]) {
      const raw = await store.read(kulcs);
      if (raw === null) continue;
      try {
        for (const b of (JSON.parse(new TextDecoder().decode(raw.bytes)) as { blocks?: { id?: unknown }[] }).blocks ?? []) {
          if (typeof b.id === 'string') ids.add(b.id);
        }
      } catch (err) {
        console.warn(`[nav-mentes] WARNING ${kulcs} nem olvasható a szakasz-cél ellenőrzéséhez: ${String(err)}`);
      }
    }
  }
  return ids;
}

/**
 * The section targets (`/<path>#<block>`) whose page has no block with that id, in its draft or published document —
 * `design-import-complete` 3.1, D4. The plan and the save both ask it, so neither writes a menu entry that points nowhere.
 */
export async function hianyzoHorgonyok(store: ContentStore, doc: NavDocument): Promise<string[]> {
  const ki: string[] = [];
  const ismert = new Map<string, Set<string>>();
  for (const e of doc.entries) {
    if (e.href === undefined || !e.href.includes('#')) continue;
    const { ut, blokk } = horgonyBontas(e.href);
    let ids = ismert.get(ut);
    if (ids === undefined) ismert.set(ut, (ids = await blokkAzonositok(store, storePathOf(ut))));
    if (blokk === null || !ids.has(blokk)) ki.push(e.href);
  }
  return ki;
}

export async function mentNavot(
  f: NavMentesFuggosegek,
  /** `javaslatbol`: the menu came from the design's proposal (3.3) — the same commit marks the proposal applied. */
  input: { docs: NavDocs; expectedVersion: ContentVersion; tervAzonosito?: string; javaslatbol?: boolean },
): Promise<MentesValasz> {
  try {
    requireCapability(f.subject, 'content.write');
    // ⚠ `site-structure-and-menu` D5: a gép-alany (ajtó `menuSzerkeszt`, MCP `edit_menu`) CSAK
    // terv-azonosítóval jut át; az ember (a Menü panel) a saját gombjával erősít meg.
    requireConfirmedDestructive(f.subject, 'nav.menuSzerkeszt', input.tervAzonosito);
    return await withAudit(
      f.subject,
      { action: 'nav.mentes', resource: 'nav', ...(input.tervAzonosito ? { tervAzonosito: input.tervAzonosito } : {}) },
      f.audit,
      async () => {
      // A renderelő validátora — ami itt átmegy, azt a fejléc is olvasni tudja.
      // Csak a bérlő nyelvei (F29); egy más nyelvű dokumentum a kérésben nem íródik ki.
      const docs: NavDocs = Object.fromEntries(LOCALES.map((l) => [l, validateNavDocument(navDoc(input.docs, l), `nav.${l}.json`)]));
      const elteres = navElteres(docs, f.lang);
      if (elteres !== null) {
        return { ok: false as const, hiba: 'rossz_argumentum' as const, uzenet: resolveCopy('studio.navSave.menuDiverged', { detail: elteres }, f.lang) };
      }
      // ⚠ A CÉLOK a szerveren is mérve (`studio-page-create` D4): a felület csak létező lapot
      // kínál, de egy közvetlen hívás bármit küldhetne — és a fejléc egy 404-re mutatna.
      const hianyzo = await nemLetezoCelok(f.store, navDoc(docs, KANONIKUS));
      if (hianyzo.length > 0) {
        return {
          ok: false as const,
          hiba: 'rossz_argumentum' as const,
          uzenet: resolveCopy('studio.navSave.missingPage', { pages: hianyzo.join(', ') }, f.lang),
        };
      }
      const nincsBlokk = await hianyzoHorgonyok(f.store, navDoc(docs, KANONIKUS));
      if (nincsBlokk.length > 0) {
        return {
          ok: false as const,
          hiba: 'rossz_argumentum' as const,
          uzenet: resolveCopy('studio.navSave.missingAnchor', { hrefs: nincsBlokk.join(', ') }, f.lang),
        };
      }
      const irasok = [
        ...LOCALES.map((l) => ({ op: 'put' as const, path: navDocumentKey(l), bytes: bajtok(navDoc(docs, l)) })),
        ...(input.javaslatbol ? await alkalmazvaIrasok(f.store, LOCALES, new Date()) : []),
      ];
      assertContentWriteScope(irasok.map((i) => i.path));
      const verzio = await f.store.commit(irasok, {
        message: `studio: menü mentve (${LOCALES.join(', ')})`,
        expectedVersion: input.expectedVersion,
      });
      return { ok: true as const, uzenet: resolveCopy(LOCALES.length > 1 ? 'studio.navSave.savedMultiLang' : 'studio.navSave.savedSingleLang', {}, f.lang), verzio: verzio.oid, nyelvek: [...LOCALES] };
      },
    );
  } catch (err) {
    if (err instanceof MissingCapabilityError) return { ok: false, hiba: 'nincs_jogosultsag', uzenet: err.message };
    // ⚠ NEM `nincs_jogosultsag`: a gép következő lépése a TERV, nem más alany (l. `valaszHibabol`).
    if (err instanceof UnconfirmedDestructiveError) return { ok: false, hiba: 'nem_tamogatott', uzenet: err.message };
    if (err instanceof ContentStoreConflictError) {
      return {
        ok: false,
        hiba: 'konfliktus',
        uzenet: resolveCopy('studio.navSave.conflict', {}, f.lang),
      };
    }
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: storeErrorSentence(err, f.lang) ?? (err instanceof Error ? err.message : String(err)) };
  }
}
