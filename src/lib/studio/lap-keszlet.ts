/**
 * A LAP-KÉSZLET MŰVELETEI — létrehozás klónból, törlés, nyelvi változat (`studio-page-create`).
 *
 * A logika a `pages/lifecycle.ts`-é (kétfázisú terv + `confirm`, CAS-horgonnyal); ez a modul
 * a Studio szerver-oldali szolgáltatása köré: képesség, út-őr, audit, nevesített válasz.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ A KÉPESSÉG: `content.publish` (D1)
 * ══════════════════════════════════════════════════════════════════════════
 * Mindhárom a lap-KÉSZLETET változtatja, nem egy lap szövegét. A `content.publish` a gép-alanynak
 * gép-eredetnél MEGERŐSÍTÉST kíván (`authz.ts` `requireConfirmedDestructive`; korábban a
 * `MACHINE_DENIED` tiltotta szerkezetileg), a `szerkeszto` szerepnek nincs — tehát a
 * „publikáló vagy admin ember" szabály a meglévő táblából következik, külön ellenőrzés nélkül.
 * Tulajdonosi döntés 2026-09-25.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ A KÉT FÁZIS A KÉRÉSEK KÖZÖTT
 * ══════════════════════════════════════════════════════════════════════════
 * A terv és a végrehajtás két külön szerver-kérés. A kliens a tervből CSAK a horgonyt és a
 * dokumentum-listát kapja vissza — a terv írásait soha nem küldi vissza, mert egy kliens által
 * összeállított írás-köteg bármit írhatna. A végrehajtás a szerveren ÚJRATERVEZ, és ha a terv
 * nem ugyanazokat a dokumentumokat érinti, amit a szerkesztő látott, elutasít. Az írás a
 * SZERKESZTŐ horgonyával megy: ha közben más írt ugyanoda, a tár konfliktussal bukik (D4).
 */
import type { ContentStore, ContentVersion } from '../content-store/contract.ts';
import { ContentStoreConflictError } from '../content-store/contract.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { PAGES_PREFIX } from '../blocks/document-key.ts';
import { routing, type Locale } from '../../i18n/routing.ts';
import { siteMap } from '../site-map.ts';
import {
  PageOpError,
  confirm,
  existingLocales,
  isLivePage,
  planAddLocale,
  planCreateFrom,
  planDelete,
  planRestore,
  type PagePlan,
} from '../pages/lifecycle.ts';
import { utNormal, utOr, type UtOrKornyezet } from '../pages/ut-or.ts';
import kodbeliUtak from '../pages/statikus-utak.generated.json' with { type: 'json' };
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { initialActorTrace } from './actor-trace.ts';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import {
  MissingCapabilityError,
  UnconfirmedDestructiveError,
  requireCapability,
  requireConfirmedDestructive,
} from './authz.ts';
import { withAudit } from './audit/index.ts';
import { storeErrorSentence } from './store-error.ts';
import type { AjtoValasz } from './ajto.ts';
import type { MentesFuggosegek, MentesValasz } from './lap-mentes.ts';

export type KeszletMuvelet = 'letrehozas' | 'torles' | 'nyelvi-valtozat' | 'visszaallitas';

/** Amit a szerkesztő a megerősítés előtt lát. JSON-ra sorosítható. */
export type KeszletTerv = {
  muvelet: KeszletMuvelet;
  lap: string;
  nyelvek: string[];
  /** A tárban írt vagy törölt dokumentumok. */
  dokumentumok: string[];
  /** A lapra mutató menüpontok — INFORMÁCIÓ, a művelet nem nyúl hozzájuk (D3). */
  menupontok: string[];
  figyelmeztetesek: string[];
  /** A tár-fej, amire a terv épült — a végrehajtás ezzel ír. */
  horgony: string;
};

export type KeszletTervValasz = AjtoValasz<{ terv: KeszletTerv }>;

/** A végrehajtás: amit a szerkesztő látott. */
export type Jovahagyas = {
  horgony: string;
  dokumentumok: readonly string[];
  /**
   * ⚠ A KÉTFÁZISÚ AJTÓ terv-azonosítója — gép-eredetű alanytól a DESTRUKTÍV ágon kötelező.
   * NEM helyettesíti a `horgony`-t: az a tár elmozdulása ellen véd, ez a megerősítetlen hívás
   * ellen. A felület (ember) nem küldi, és nem is kell neki.
   */
  tervAzonosito?: string;
};

type Bemenet =
  | {
      muvelet: 'letrehozas';
      forras: string;
      ut: string;
      /**
       * A klón utolsó simítása nyelvenként (`page-read-create` D3: ürítés + előtöltés) — a
       * szereplő-nyom UTÁN, a validálás ELŐTT. Determinisztikus kell legyen: a végrehajtás újratervez.
       */
      alakit?: (d: PageDocument, locale: Locale) => PageDocument;
      /** `true`: a szövegek üresek — a figyelmeztetés és a siker-mondat ezt mondja, nem a forrás szövegét. */
      szovegUritve?: boolean;
    }
  | { muvelet: 'torles'; lap: string }
  | { muvelet: 'visszaallitas'; lap: string }
  | { muvelet: 'nyelvi-valtozat'; lap: string; nyelv: Locale; forrasNyelv: Locale };

/** One sentence of the page-set catalogue (`studio.pageSet.*`) in `lang`; the button names come from their own keys. */
const k = (key: string, lang: CopyLang, vars: Record<string, string | number> = {}) =>
  resolveCopy(`studio.pageSet.${key}`, {
    publish: resolveCopy('studio.actionBar.publishEllipsis', null, lang),
    goLive: resolveCopy('studio.actionBar.goLive', null, lang),
    ...vars,
  }, lang);

/** The agent's callers (the door, the MCP, templates) read the AI-surface language; the pane passes the editor's. */
const agentLang = (): CopyLang => resultLang(aiSurfaceLanguage());

const hiba = (
  hiba: 'ervenytelen_ut' | 'konfliktus' | 'nincs_jogosultsag' | 'mentes_sikertelen' | 'nem_tamogatott',
  uzenet: string,
) =>
  ({ ok: false, hiba, uzenet }) as const;

function valaszHibabol(err: unknown, lang: CopyLang) {
  if (err instanceof MissingCapabilityError) return hiba('nincs_jogosultsag', err.message);
  // ⚠ NEM `nincs_jogosultsag`: a hívó következő lépése TERV, nem más alany.
  if (err instanceof UnconfirmedDestructiveError) return hiba('nem_tamogatott', err.message);
  if (err instanceof PageOpError) return hiba('ervenytelen_ut', err.message.replace(/^\[page\] /, ''));
  if (err instanceof ContentStoreConflictError) {
    return hiba('konfliktus', k('storeChanged', lang, { paths: err.contendedPaths.join(', ') }));
  }
  return hiba('mentes_sikertelen', storeErrorSentence(err, lang) ?? (err instanceof Error ? err.message : String(err)));
}

/**
 * Az út-őr környezete: a generált kódbeli route-lista, a nem-alap nyelvkódok, és a lap-tábla
 * azon csomópontjai, amelyeknek NINCS tár-dokumentuma (kódlap, átirányítás, tervezett).
 */
export async function utOrKornyezet(store: ContentStore): Promise<UtOrKornyezet> {
  const tarUtak = new Set(
    (await store.list(PAGES_PREFIX))
      .map((k) => /^pages\/(.+)\.[a-z]{2}\.json$/.exec(k)?.[1])
      .filter((b): b is string => b !== undefined)
      .map((b) => `/${b.replaceAll('__', '/')}`),
  );
  return {
    statikus: kodbeliUtak.statikus,
    dinamikusElotagok: kodbeliUtak.dinamikusElotagok,
    csomopontok: siteMap.map((n) => n.path).filter((p) => p !== '/' && !tarUtak.has(p)),
    nyelviElotagok: routing.locales.filter((l) => l !== routing.defaultLocale),
  };
}

async function tervez(f: MentesFuggosegek, b: Bemenet, lang: CopyLang): Promise<{ terv: PagePlan; figyelmeztetesek: string[] }> {
  if (b.muvelet === 'letrehozas') {
    const ut = utNormal(b.ut);
    const tiltas = utOr(ut, await utOrKornyezet(f.store));
    if (tiltas !== null) throw new PageOpError(`[page] ${tiltas.uzenet}`);
    const terv = await planCreateFrom(f.store, {
      from: utNormal(b.forras),
      to: ut,
      // ÚJ dokumentum: a létrehozó EZ a szerkesztő, nem a forrás szerzője.
      alakit: (d, l) => {
        const nyomos = { ...d, ...initialActorTrace(f.subject) };
        return b.alakit ? b.alakit(nyomos, l) : nyomos;
      },
    });
    return {
      terv,
      figyelmeztetesek: [
        b.szovegUritve ? k('cloneEmpty', lang) : k('cloneCopies', lang),
        k('notPublished', lang),
      ],
    };
  }
  if (b.muvelet === 'torles') {
    const lap = utNormal(b.lap);
    const terv = await planDelete(f.store, lap);
    const figyelmeztetesek: string[] = [];
    for (const l of terv.locales) {
      if (await isLivePage(f.store, lap, l)) {
        figyelmeztetesek.push(k('livePage', lang, { locale: l }));
      }
    }
    if (terv.menuEntries.length > 0) {
      figyelmeztetesek.push(k(terv.menuOnlySub ? 'menuKeptSub' : 'menuKept', lang));
    }
    return { terv, figyelmeztetesek };
  }
  if (b.muvelet === 'visszaallitas') {
    // `studio-door-1-7` D1: a `planRestore` foglalt útra nevesített hibát dob (PageOpError →
    // `ervenytelen_ut`), nem ír felül; az archivált piszkozatot is visszahozza, piszkozatként.
    const terv = await planRestore(f.store, utNormal(b.lap), undefined, lang);
    const figyelmeztetesek = [k('restoredHidden', lang)];
    if (terv.menuEntries.length > 0) {
      figyelmeztetesek.push(k(terv.menuOnlySub ? 'restoredMenuSub' : 'restoredMenu', lang));
    }
    return { terv, figyelmeztetesek };
  }
  const terv = await planAddLocale(f.store, { page: utNormal(b.lap), locale: b.nyelv, from: b.forrasNyelv });
  return {
    terv,
    figyelmeztetesek: [k('variantCopies', lang, { locale: b.nyelv, source: b.forrasNyelv })],
  };
}

const tervNeve: Record<KeszletMuvelet, string> = {
  letrehozas: 'lap.letrehozas',
  torles: 'lap.torles',
  'nyelvi-valtozat': 'lap.nyelvi-valtozat',
  visszaallitas: 'lap.visszaallitas',
};

const lapja = (b: Bemenet) => utNormal(b.muvelet === 'letrehozas' ? b.ut : b.lap);

/**
 * A SZERKESZTŐNEK szóló siker-mondat — NEM a commit-üzenet. Éjszakai E2E, 2026-09-27: a klón és az
 * archiválás a tár commit-üzenetét adta vissza („studio: új lap …", „studio: lap ARCHIVÁLVA — …"),
 * és az agent ezt továbbította a szerkesztőnek. A `terv.message` a tár története marad.
 */
export function sikerUzenet(b: Bemenet, nyelvek: readonly string[], lang: CopyLang = 'hu'): string {
  const lap = lapja(b);
  const ny = nyelvek.join(', ');
  switch (b.muvelet) {
    case 'letrehozas':
      return k(b.szovegUritve ? 'createdEmpty' : 'createdCopy', lang, { page: lap, locales: ny, source: utNormal(b.forras) });
    case 'torles':
      return k('archived', lang, { page: lap, locales: ny });
    case 'visszaallitas':
      return k('restored', lang, { page: lap, locales: ny });
    case 'nyelvi-valtozat':
      return k('variantCreated', lang, { page: lap, locale: b.nyelv, source: b.forrasNyelv });
  }
}

/** 1. FÁZIS — a terv. Semmit nem ír. */
export async function keszletTerv(f: MentesFuggosegek, b: Bemenet, lang: CopyLang = agentLang()): Promise<KeszletTervValasz> {
  try {
    requireCapability(f.subject, 'content.publish');
    const { terv, figyelmeztetesek } = await tervez(f, b, lang);
    return {
      ok: true,
      terv: {
        muvelet: b.muvelet,
        lap: terv.page,
        nyelvek: [...terv.locales],
        dokumentumok: [...terv.paths].sort(),
        menupontok: [...terv.menuEntries],
        figyelmeztetesek,
        horgony: terv.expectedVersion.oid,
      },
    };
  } catch (err) {
    return valaszHibabol(err, lang);
  }
}

/**
 * 2. FÁZIS — a végrehajtás, a szerkesztő horgonyával. Újratervez, és ha a dokumentum-lista
 * eltér attól, amit a szerkesztő jóváhagyott, NEM ír.
 */
export async function keszletVegrehajt(
  f: MentesFuggosegek,
  b: Bemenet,
  jovahagyas: Jovahagyas,
  lang: CopyLang = agentLang(),
): Promise<MentesValasz> {
  try {
    requireCapability(f.subject, 'content.publish');
    // ⚠ A DESTRUKTÍV ÁG KAPUJA (`studio-destructive-ops` D1). A `jovahagyas.horgony` MAGA a
    // megerősítés-bizonyíték: egy korábbi, írás nélküli `keszletTerv()` adta. Ez az ág tehát
    // már kétfázisú volt — a hívás itt azért áll, hogy a szabály EGY helyen legyen kimondva és
    // a kapu (`check:authz`) megtalálja, ne pedig azért, mert a védelem hiányzott.
    if (b.muvelet === 'torles' || b.muvelet === 'visszaallitas') {
      // ⚠ Gép-eredetnél a TERV-AZONOSÍTÓ a bizonyíték, nem a horgony: a horgonyt a felület is
      // hozza, tehát önmagában nem mondja meg, hogy volt-e megerősítés.
      requireConfirmedDestructive(f.subject, tervNeve[b.muvelet], jovahagyas.tervAzonosito);
    }
    return await withAudit(
      f.subject,
      { action: tervNeve[b.muvelet], resource: lapja(b), tervAzonosito: jovahagyas.tervAzonosito },
      f.audit,
      async () => {
        const { terv } = await tervez(f, b, lang);
        const latott = [...jovahagyas.dokumentumok].sort().join('\n');
        if ([...terv.paths].sort().join('\n') !== latott) {
          return hiba('konfliktus', k('planChanged', lang));
        }
        const horgony: ContentVersion = { oid: jovahagyas.horgony };
        const verzio = await confirm(f.store, { ...terv, expectedVersion: horgony });
        return { ok: true as const, uzenet: sikerUzenet(b, terv.locales, lang), verzio: verzio.oid, nyelvek: [...terv.locales] };
      },
    );
  } catch (err) {
    return valaszHibabol(err, lang);
  }
}

/**
 * AZ AJTÓ klónozása — EGY lépésben (tulajdonosi döntés 2026-09-25: az agent létrehozhat
 * NEM PUBLIKÁLT klónt). A két fázis itt azért nem kell, mert a művelet nem rombol: új utat
 * hoz létre, felülírást a terv maga tilt, és a klón `publishAt: null`. A képesség ugyanaz
 * (`content.publish` — a belépett emberé). ⚠ A publikálás, a láthatóvá tétel és az archiválás
 * 2026-09-26 ÓTA ELÉRHETŐ az ajtóról (`studio-destructive-ops`), de KIZÁRÓLAG kétfázisú
 * megerősítéssel — l. `ajto-terv.ts`. A klón azért marad egyfázisú, mert nem rombol.
 */
export async function klonozAjton(
  f: MentesFuggosegek,
  b: { forras: string; ut: string },
): Promise<MentesValasz> {
  const terv = await keszletTerv(f, { muvelet: 'letrehozas', ...b });
  if (!terv.ok) return terv;
  return keszletVegrehajt(f, { muvelet: 'letrehozas', ...b }, terv.terv);
}

/** A nyelvek, amelyeken a lap még NEM létezik — a „Nyelvi változat…" kínálata. */
export async function hianyzoNyelvek(store: ContentStore, lap: string): Promise<Locale[]> {
  const van = await existingLocales(store, utNormal(lap));
  return van.length === 0 ? [] : routing.locales.filter((l) => !van.includes(l));
}
