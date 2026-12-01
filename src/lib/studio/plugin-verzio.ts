/**
 * A PLUGIN LEGÚJABB VERZIÓJA — `tenant-plugin-marketplace` 3.2, design D5.
 *
 * A felállító (`aktiv`) a privát plugin-repóba tolás után a bérlő tárába is beírja, melyik verzió a
 * legújabb (`studio/plugin.json`). A plugin indító skillje ezzel veti össze a sajátját, és ha le van
 * maradva, megnevezi a frissítés útját — a Claude Desktop maga erről nem szól (mérve 2026-10-23).
 */
import type { ContentStore } from '../content-store/contract.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { vonalSzoveg } from './sajat-vonal.ts';

export const PLUGIN_VERZIO_UT = 'studio/plugin.json';

export type PluginVerzio = { readonly verzio: string; readonly frissitve: string | null };

const SEMVER = /^\d+\.\d+\.\d+$/;

/** `null`, ha nincs fájl; egy rossz alakú fájl DOB — a „nincs" és a „hibás" nem keveredhet. */
export async function pluginVerzio(store: Pick<ContentStore, 'read'>): Promise<PluginVerzio | null> {
  const doc = await store.read(PLUGIN_VERZIO_UT);
  if (doc === null) return null;
  const j = JSON.parse(new TextDecoder().decode(doc.bytes)) as Record<string, unknown>;
  if (typeof j.verzio !== 'string' || !SEMVER.test(j.verzio)) {
    throw new Error(`[studio/plugin-verzio] ${PLUGIN_VERZIO_UT}: \`verzio\` is not of the X.Y.Z form`);
  }
  return { verzio: j.verzio, frissitve: typeof j.frissitve === 'string' ? j.frissitve : null };
}

/**
 * A frissítés útja, kliensenként — ugyanaz a mondat a skillben és a tool válaszában. A Desktop-út mérve
 * 2026-10-23, Windows, Desktop 3.6556.2.0 (`tenant-plugin-marketplace` 5.3): az Update gomb nem a listában,
 * hanem a plugin saját oldalán van, és a Desktop a saját `.in_use` jelölője miatt „helyi módosítást" jelez.
 * 2026-10-24 (D7): a Chat/Cowork mód csak feltöltött ZIP-et lát; az új ZIP-et a bridge teszi a telepítés
 * `desktop` mappájába, a feltöltés és a Replace a szerkesztőé. A marketplace-es út a Code módé.
 * 2026-10-25 (D9): a gépen háttérben semmi nem fut, ezért az új ZIP-et a telepítő újrafuttatása hozza a bérlő
 * repójából. Az új feltöltés csak a Desktop újraindítása után töltődik be (egy Windows tesztgépen, L16).
 */
export const FRISSITES_UTJA = {
  get claudeCode() {
    return resolveCopy('studio.pluginVersion.updateCodeMode', null, resultLang(aiSurfaceLanguage()));
  },
  get desktop() {
    return resolveCopy('studio.pluginVersion.updateDesktopMode', null, resultLang(aiSurfaceLanguage()));
  },
  get hibaEseten() {
    return resolveCopy('studio.pluginVersion.updateOnError', null, resultLang(aiSurfaceLanguage()));
  },
};

export function pluginVerzioValasz(v: PluginVerzio | null, lang?: CopyLang) {
  const l = lang ?? resultLang(aiSurfaceLanguage());
  if (v === null) {
    return {
      ok: false as const,
      error: 'no_plugin_repo',
      message: resolveCopy('studio.pluginVersion.noRepoMessage', null, l),
      nextStep: vonalSzoveg(resolveCopy('studio.pluginVersion.noRepoNextStep', null, l), 'pluginOwn', undefined, l),
    };
  }
  return { ok: true as const, verzio: v.verzio, frissitve: v.frissitve, frissites: FRISSITES_UTJA };
}
