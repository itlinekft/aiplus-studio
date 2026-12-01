/**
 * A PLUGIN-REPÓ HOZZÁFÉRÉSE — `tenant-plugin-marketplace` 3.1, design D3.
 *
 * A bérlő privát plugin-repójának read-only deploy tokenjét adja ki, CSAK bejelentkezett, aktív
 * szerkesztőnek (`content.read`: minden szerep megkapja, és olvasás, tehát az előfizetés sem zárja,
 * 7. elv). A telepítő a választ azonnal a gép credential-tárába teszi (`git credential approve`).
 *
 * ⚠ A token SOHA nem kerül naplóba, és a válasz `no-store`. A route vékony burok; a döntések itt
 * vannak, hogy a selftest hálózat nélkül mérhesse őket.
 */
import { ismeretlenUtValasz } from './api-valasz.ts';
import type { Subject } from './types.ts';
import { vonalSzoveg } from './sajat-vonal.ts';

export type PluginGit = { readonly url: string; readonly felhasznalo: string; readonly token: string };

/** A három env együtt, vagy semmi: egy hiányzó darab 404, nem félig kitöltött válasz. */
export function pluginGitEnv(env: Readonly<Record<string, string | undefined>> = process.env): PluginGit | null {
  const url = env.STUDIO_PLUGIN_GIT_URL?.trim();
  const felhasznalo = env.STUDIO_PLUGIN_GIT_USERNAME?.trim();
  const token = env.STUDIO_PLUGIN_GIT_TOKEN?.trim();
  if (!url || !felhasznalo || !token) return null;
  return { url, felhasznalo, token };
}

export type PluginHozzaferesFuggosegek = {
  readonly git: PluginGit | null;
  readonly kapu: (request: Request) => Promise<Subject>;
  /** A kapu dobásának válasza (`kapuHibaValasz`). */
  readonly kapuHiba: (err: unknown) => Response;
};

export async function pluginHozzaferes(request: Request, f: PluginHozzaferesFuggosegek): Promise<Response> {
  // ⚠ A kapu ELŐBB: a be nem jelentkezett hívó ne tudja meg, van-e plugin-repó.
  let s: Subject;
  try {
    s = await f.kapu(request);
  } catch (err) {
    return f.kapuHiba(err);
  }
  if (f.git === null) {
    return ismeretlenUtValasz(
      vonalSzoveg('Ehhez a Studióhoz nincs privát plugin-repó beállítva. A plugint a kiküldött telepítőcsomag hozza; a repót az üzemeltető állítja be.', 'pluginOwn'),
    );
  }
  console.info(`[studio/plugin-hozzaferes] kiadva ${s.origin}:${s.editor.id}`);
  return new Response(JSON.stringify({ url: f.git.url, username: f.git.felhasznalo, token: f.git.token }), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', pragma: 'no-cache' },
  });
}
