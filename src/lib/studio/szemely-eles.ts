import { TAB_KULCS } from './studio-tab.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';

/**
 * ÉLESRE A SZEMÉLY TESZI — az MCP-oldal (`publish-via-studio-link`).
 *
 * A menünek nincs draft-rétege: az `edit_menu` alkalmazó fázisa az élő menüt írná. MCP-n a hívó mindig
 * bearer (gép-alany), ezért az alkalmazó fázis itt SOSEM fut: a terv megy, a mentés a szerkesztő gombja a
 * Studio Menü fülén. Az ajtó ugyanezt a kódot adja (`SZEMELY_TESZI_ELESRE`, `ajto.ts`).
 *
 * ⚠ Amit NEM állít: hogy a szerver tudja, ki nyomta meg a gombot (STB-101, C18).
 */
export const SZEMELY_TESZI_ELESRE_KOD = 'szemely_teszi_elesre' as const;

export type SzemelyTesziElesre = {
  ok: false;
  hiba: typeof SZEMELY_TESZI_ELESRE_KOD;
  uzenet: string;
  studioUrl: string;
};

/** A Studio menü-fülének címe a kérés eredetéből (a Studio-hoszt, amin az agent elért). */
export function studioMenuUrl(eredet: string): string {
  return `${eredet.replace(/\/+$/, '')}/studio?${TAB_KULCS}=menu&mod=agent`;
}

/** Az `edit_menu` alkalmazó fázisának rögzített elutasítása. A kérésből semmit nem visszhangoz. */
export function menuAlkalmazasSzemelye(eredet: string, lang?: CopyLang): SzemelyTesziElesre {
  const studioUrl = studioMenuUrl(eredet);
  return {
    ok: false,
    hiba: SZEMELY_TESZI_ELESRE_KOD,
    uzenet: resolveCopy('mcp.personStep.applyMenu', { url: studioUrl }, lang),
    studioUrl,
  };
}
