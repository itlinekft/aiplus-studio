/**
 * A CIKK-SZERKEZETI SZERZŐDÉS — EGYETLEN forrás — `studio-native-articles` 4.4.
 *
 * ## ⚠⚠ MIÉRT A TOOL-LEÍRÁSBAN, ÉS NEM EGY DOKUMENTUMBAN
 *
 * A tool leírása a hívó RENDSZER-PROMPTJÁBA kerül, és a MŰVELET ELŐTT olvasódik. Egy
 * külön dokumentum csak akkor, ha a hívó rákeres — azaz miután már megírta a cikket.
 * Egy szerződés, amit a másik fél a teljesítés UTÁN olvas el, nem szerződés.
 *
 * Ebből következik, hogy ez a modul nem „dokumentáció": a szövege FUT. A
 * `tool-katalogus.ts` `sor(..., szerzodes)` ágán interpolálódik a leírásba, tehát ha itt
 * változik egy elem, a protokollra menő leírás VELE változik, külön szerkesztés nélkül.
 *
 * ## ⚠ A SZERZŐDÉS ÉS A MÉRÉS ÖSSZE VAN KÖTVE
 *
 * Minden elem megnevezi azt az audit-kódot, ami MÉRI. Ez nem díszítés: egy szerződés-elem,
 * amit semmi nem mér, kívánság; egy mérés, ami nem áll a szerződésben, meglepetés. A
 * `cikk-szerzodes.test.ts` mindkét irányt méri.
 *
 * ⚠ Amit ez NEM bizonyít: hogy a mérés JÓL méri az elemet. A „válasz-első nyitás"
 * mérése PROXY (l. `cikk-audit.ts`) — a kötés a jelenlétet garantálja, nem a minőséget.
 */


import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { SZOVEG } from '../tenant-nevek.ts';
import { descriptionLangs, type AiSurfaceLanguage } from './ai-surface-language.ts';

export type SzerzodesElem = {
  /** Rövid, felszólító alak — ez megy a leírásba. */
  readonly szabaly: string;
  /** Miért. ⚠ Indok nélkül egy szabályt a hívó találgatásnak néz, és felülbírálja. */
  readonly indok: string;
  /** Az audit-kód, ami ezt méri. `null`, ha az elemet szándékosan nem mérjük. */
  readonly auditKod: string | null;
};

/**
 * The contract's elements, in order, by the audit code that measures each. The text lives in
 * `messages/mag/{hu,en}.json` `mcp.articleContract.items.<auditKod>` (`studio-i18n-en` D6).
 */
const ELEM_KODOK = ['preamble_opening', 'h1_in_body', 'section_without_answer', 'no_quotable_figure'] as const;

/** The tenant's name form the contract's text interpolates: `a Példán` in Hungarian, the plain name in English. */
const nevVars = (lang: CopyLang) => ({ siteAt: lang === 'hu' ? SZOVEG.azNevOn : SZOVEG.nev });

/** The contract's elements in `lang`. */
export function szerzodesElemek(lang: CopyLang = 'hu'): readonly SzerzodesElem[] {
  return ELEM_KODOK.map((k) => ({
    szabaly: resolveCopy(`mcp.articleContract.items.${k}.rule`, nevVars(lang), lang),
    indok: resolveCopy(`mcp.articleContract.items.${k}.reason`, nevVars(lang), lang),
    auditKod: k,
  }));
}

export const CIKK_SZERZODES: readonly SzerzodesElem[] = szerzodesElemek('hu');

/**
 * A szerződés SZÖVEGE, ahogy a tool-leírásba kerül.
 *
 * ⚠ EXPORTÁLT, és a hívó nem tud belőle „részt" kérni. Egy szerződés,
 * amiből a szerző válogathat, nem szerződés — ugyanaz az indok, ami miatt a leírás négy
 * eleme sem opcionális (`tool-katalogus.ts`). The only parameter is the AI-surface language (`both`: Hungarian, then
 * English).
 */
export function szerzodesSzoveg(lang: AiSurfaceLanguage = 'hu'): string {
  return descriptionLangs(lang)
    .map((x) =>
      [
        resolveCopy('mcp.articleContract.title', null, x),
        ...szerzodesElemek(x).map((e, i) => `${i + 1}. ${e.szabaly} — ${e.indok}.`),
        resolveCopy('mcp.articleContract.footer', null, x),
      ].join('\n'),
    )
    .join('\n\n');
}
