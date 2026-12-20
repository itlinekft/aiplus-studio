/**
 * NYELVI VÁLTOZAT AZ AGENT-ÚTON — `page-read-create` D5, a referencia `create_language_variant` /
 * `nyelviValtozat` alakjában, a helyi `ketFazisu` keretén és `planAddLocale` magján.
 *
 * ⚠ SZABÁLY 2026-09-29 (a referenciát követjük): a régi korlát (a nyelvi változat nem érhető el az ajtón
 * vagy MCP-n) felülírva. A művelet KÉTFÁZISÚ: terv-azonosító nélkül terv,
 * írás nélkül; vele a kért lapok kért változatai EGY commitban.
 *
 * ⚠ A SZÖVEG MARAD (a referencia indoklása: az ürítés a paritás-kaput buktatná) — a változat az
 * alapnyelv szövegével, REJTETTEN születik, fordításra várva.
 *
 * ⚠ KIMONDVA: ma mind a 25 tár-lap hu+en, tehát ez addig üres halmazon fut, amíg nincs egynyelvű lap
 * vagy harmadik nyelv. A `foglalt-valtozat` ezért a leggyakoribb válasz — és a válasz megmondja,
 * melyik változat létezik már.
 */
import { ContentStoreConflictError } from '../content-store/contract.ts';
import { documentKey, draftDocumentKey } from '../blocks/document-key.ts';
import { routing, type Locale } from '../../i18n/routing.ts';
import { PageOpError, confirm, planAddLocale } from '../pages/lifecycle.ts';
import { utNormal } from '../pages/ut-or.ts';
import { withAudit } from './audit/index.ts';
import { can } from './authz.ts';
import type { MentesFuggosegek } from './lap-mentes.ts';
import { ketFazisu } from './terv.ts';
import type { CopyLang } from '../copy-resolver.ts';
import type { ResolveEnv } from '../content-store/backend-resolve.ts';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { mcpNext } from './mcp-copy.ts';
import { vonalSzoveg } from './sajat-vonal.ts';

export type NyelviValtozatKod =
  | 'nincs-jog'
  | 'ervenytelen-keres'
  | 'nincs-lap'
  | 'foglalt-valtozat'
  | 'elavult-terv'
  | 'utkozes';

export type NyelviValtozatSor = { ut: string; nyelv: string; forrasNyelv: string; most: 'nincs'; utana: 'letrejon-rejtetten' };
export type NyelviValtozatTerv = { sorok: NyelviValtozatSor[]; figyelmeztetes: string };

export type NyelviValtozatEredmeny =
  | { ok: true; fazis: 'terv'; terv: NyelviValtozatTerv; tervAzonosito: string }
  | { ok: true; fazis: 'alkalmazva'; terv: NyelviValtozatTerv; tervAzonosito: string; verzio: string; uzenet: string }
  | { ok: false; kod: NyelviValtozatKod; hiba: string; terv?: NyelviValtozatTerv; tervAzonosito?: string };

export type NyelviValtozatKeres = { utak: readonly string[]; nyelvek: readonly string[]; tervAzonosito?: string };

/** A kiút minden kódra — `Record`, tehát egy új kód felvétele ezt is bukja a buildon. */
/** The catalogue key of the way out for every code — `Record`, so a new code fails the build here too. */
const KIUT_KULCS: Record<NyelviValtozatKod, string> = {
  'nincs-jog': 'noPermissionNext',
  'ervenytelen-keres': 'badRequestNext',
  'nincs-lap': 'noPageNext',
  'foglalt-valtozat': 'existsNext',
  'elavult-terv': 'staleNext',
  utkozes: 'conflictNext',
};

/** One sentence of `mcp.next.languageVersion.*`, in the AI-surface language. */
const lv = (key: string, vars?: Record<string, string | number>) => mcpNext(`languageVersion.${key}`, vars);

/** The way out for every code, in the AI-surface language (the Hungarian text is the one this table held). */
export function nyelviValtozatKiut(kod: NyelviValtozatKod): string {
  return lv(KIUT_KULCS[kod]);
}

/**
 * The refusal on a one-language site (`site-second-language` D1): the own-line sentence where the deployment is on the
 * own line, the operator's otherwise. Both take the site's own base language and nothing from the request. Pure: the
 * environment and the language are arguments, so a test reaches both lines in a tree with any number of languages.
 */
export function singleLocaleRefusal(base: string, env?: ResolveEnv, lang: CopyLang = resultLang(aiSurfaceLanguage())): string {
  return vonalSzoveg(mcpNext('languageVersion.singleLocaleOperator', { base }, lang), 'singleLocaleOwn', env, lang, { base });
}

const elut = (kod: NyelviValtozatKod, hiba: string, extra: { terv?: NyelviValtozatTerv; tervAzonosito?: string } = {}): NyelviValtozatEredmeny => ({
  ok: false,
  kod,
  hiba: `[nyelvi-valtozat] ${hiba}`,
  ...extra,
});

export async function nyelviValtozat(f: MentesFuggosegek, keres: NyelviValtozatKeres): Promise<NyelviValtozatEredmeny> {
  if (!can(f.subject, 'content.publish')) return elut('nincs-jog', lv('noPermission'));
  const alap = routing.defaultLocale;
  if (routing.locales.length <= 1) {
    return elut('ervenytelen-keres', singleLocaleRefusal(alap));
  }
  if (!Array.isArray(keres.utak) || keres.utak.length === 0 || keres.utak.some((u) => typeof u !== 'string' || utNormal(u) === '')) {
    return elut('ervenytelen-keres', lv('badPaths'));
  }
  if (!Array.isArray(keres.nyelvek) || keres.nyelvek.length === 0) {
    return elut('ervenytelen-keres', lv('badLanguages', { allowed: routing.locales.filter((l) => l !== alap).join(', ') }));
  }
  for (const ny of keres.nyelvek) {
    if (ny === alap) return elut('ervenytelen-keres', lv('baseLanguage', { base: alap }));
    if (!(routing.locales as readonly string[]).includes(ny)) return elut('ervenytelen-keres', lv('unknownLanguage'));
  }

  const { store } = f;
  const utak = [...new Set(keres.utak.map(utNormal))].sort();
  const nyelvek = [...new Set(keres.nyelvek)].sort() as Locale[];

  for (const ut of utak) {
    if ((await store.read(documentKey(ut, alap))) === null) return elut('nincs-lap', lv('noBasePage', { base: alap, path: ut }));
  }
  const foglalt: string[] = [];
  for (const ut of utak) {
    for (const ny of nyelvek) {
      if ((await store.read(documentKey(ut, ny))) !== null || (await store.read(draftDocumentKey(ut, ny))) !== null) {
        foglalt.push(`/${ut} (${ny})`);
      }
    }
  }
  if (foglalt.length > 0) return elut('foglalt-valtozat', lv('exists', { versions: foglalt.join(', ') }));

  const sorok: NyelviValtozatSor[] = utak.flatMap((ut) =>
    nyelvek.map((nyelv) => ({ ut, nyelv, forrasNyelv: alap, most: 'nincs' as const, utana: 'letrejon-rejtetten' as const })),
  );
  const terv: NyelviValtozatTerv = {
    sorok,
    figyelmeztetes: lv('planWarning', {
      count: sorok.length,
      base: alap,
      versions: sorok.map((s) => `/${s.ut} (${s.nyelv})`).join(', '),
    }),
  };

  const eredmeny = await ketFazisu(
    store,
    {
      muvelet: { fajta: 'nyelviValtozat', utak, nyelvek },
      // A cél-dokumentumok ÉS a forrás: ha a forrás közben változik, a terv (amit a szerkesztő látott) elavul.
      erintettUtak: [...sorok.map((s) => documentKey(s.ut, s.nyelv)), ...utak.map((ut) => documentKey(ut, alap))],
      tervAzonosito: keres.tervAzonosito,
    },
    async (kesz) =>
      withAudit(f.subject, { action: 'lap.nyelvi-valtozat', resource: utak.join(','), tervAzonosito: kesz.id }, f.audit, async () => {
        try {
          const irasok = [];
          for (const s of sorok) {
            const p = await planAddLocale(store, { page: s.ut, locale: s.nyelv as Locale, from: alap });
            irasok.push(...p.writes);
          }
          const v = await confirm(store, {
            writes: irasok,
            message: `studio: nyelvi változat ${sorok.map((s) => `${s.ut} (${s.nyelv})`).join(', ')}`,
            expectedVersion: kesz.horgony,
            dependentPaths: [],
          });
          return { ok: true as const, verzio: v.oid };
        } catch (err) {
          if (err instanceof ContentStoreConflictError) return { ok: false as const, kod: 'utkozes' as const, hiba: err.message };
          if (err instanceof PageOpError) return { ok: false as const, kod: 'foglalt-valtozat' as const, hiba: err.message };
          throw err;
        }
      }),
  );

  if (eredmeny.fazis === 'terv') return { ok: true, fazis: 'terv', terv, tervAzonosito: eredmeny.terv.id };
  if (eredmeny.fazis === 'elavult') {
    return elut('elavult-terv', lv('stale'), {
      terv,
      tervAzonosito: eredmeny.ujTerv.id,
    });
  }
  const v = eredmeny.eredmeny;
  if (!v.ok) return elut(v.kod, v.hiba);
  return {
    ok: true,
    fazis: 'alkalmazva',
    terv,
    tervAzonosito: eredmeny.terv.id,
    verzio: v.verzio,
    uzenet: lv('created', { count: sorok.length, base: alap }),
  };
}

/** A következő lépés minden kimenetre. */
export function nyelviValtozatKovetkezoLepes(e: NyelviValtozatEredmeny): string {
  if (!e.ok) return nyelviValtozatKiut(e.kod);
  if (e.fazis === 'terv') {
    return lv('planNext');
  }
  return lv('createdNext');
}
