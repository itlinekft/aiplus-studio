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
import { desktopUpdateSteps, hostedInstallGuideSteps } from './install-guide.ts';
import { PLUGIN_VERZIO_UT } from './plugin-marker.ts';
import pin from './shared-plugin-pin.json' with { type: 'json' };
import { SHARED_PLUGIN_MIN, parsePluginPath } from './tenant-kit.ts';

export { PLUGIN_VERZIO_UT };

/**
 * `path: 'shared'`: the answer is the generic plugin's (`shared-studio-plugin` 6.3); otherwise the tenant's own.
 * `released` (shared only): the release stamp's `YYYY-MM-DD HH:MM`, Europe/Budapest, the time the pinned version was
 * cut (C5 rule 10, owner 2026-12-04: the version is shown with its date and hour); `null` for a pin from before the stamp.
 */
export type PluginVerzio = { readonly verzio: string; readonly frissitve: string | null; readonly path?: 'shared'; readonly released?: string | null };

const STAMP_TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
const pinReleased = (): string | null => {
  const r = (pin as { released?: unknown }).released;
  return typeof r === 'string' && STAMP_TIME.test(r) ? r : null;
};

const SEMVER = /^\d+\.\d+\.\d+$/;

/** `null`, ha nincs fájl; egy rossz alakú fájl DOB — a „nincs" és a „hibás" nem keveredhet. */
export async function pluginVerzio(store: Pick<ContentStore, 'read'>): Promise<PluginVerzio | null> {
  const doc = await store.read(PLUGIN_VERZIO_UT);
  if (doc === null) return null;
  const j = JSON.parse(new TextDecoder().decode(doc.bytes)) as Record<string, unknown>;
  // `path` is read before the semver check: a shared tenant's `verzio` is a placeholder, never the answer.
  if (parsePluginPath(doc.bytes, false).path === 'shared') {
    return { verzio: pin.version, frissitve: typeof j.frissitve === 'string' ? j.frissitve : null, path: 'shared', released: pinReleased() };
  }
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

/** The move walk for a tenant on the shared plugin: the same three keys the old update skill quotes. */
export function megosztottFrissitesUtja(lang: CopyLang) {
  return {
    claudeCode: resolveCopy('studio.pluginVersion.sharedCodeMode', null, lang),
    // The install steps come from their one source (`install-guide.ts`), the same text the README carries.
    desktop: resolveCopy('studio.pluginVersion.sharedDesktopMode', { steps: hostedInstallGuideSteps(lang) }, lang),
    hibaEseten: resolveCopy('studio.pluginVersion.sharedOnError', null, lang),
  };
}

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
  if (v.path === 'shared') {
    const released = v.released ?? null;
    return {
      ok: true as const,
      verzio: v.verzio,
      released,
      // the stamp the plugin page shows (C5 rule 10): `v1.0.9 · 2026-12-04 14:32`
      stamp: released ? `v${v.verzio} · ${released}` : `v${v.verzio}`,
      frissitve: v.frissitve,
      frissites: megosztottFrissitesUtja(l),
      // the update of the shared plugin already installed (the move walk above is for a tenant still on its own plugin)
      updateSteps: desktopUpdateSteps(l),
      path: 'shared' as const,
      min: SHARED_PLUGIN_MIN,
    };
  }
  return { ok: true as const, verzio: v.verzio, frissitve: v.frissitve, frissites: FRISSITES_UTJA };
}
