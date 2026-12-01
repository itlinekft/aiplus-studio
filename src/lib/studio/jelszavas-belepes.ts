/**
 * A JELSZAVAS BELÉPÉS DÖNTÉSE — `studio-password-login` 3.1, 3.5, 4.1, D4.
 *
 * A `studio/belepes/actions.ts` server action hívja. Azért külön, tiszta modul, mert a két
 * állítás, amin a biztonsága áll — egy kód a négy elutasítási okra, és az ál-ellenőrzés
 * minden ágon — így a keretrendszer NÉLKÜL mérhető.
 *
 * ⚠ A tár EGYSZER olvasódik, és a `loginWithPassword` UGYANAZT a pillanatképet látja: a
 * `storedHashOf` (0.4 — a szignatúra illik, nem változott) és a belső keresés így nem
 * láthat két különböző fejet.
 */
import type { BelepesHiba } from './belepes-hiba.ts';
import type { EditorStore } from './editors/store.ts';
import { loginWithPassword, type LoginDeps } from './login.ts';
import type { SessionClaims } from './session.ts';

export type JelszavasBelepesEredmeny =
  | { readonly ok: true; readonly claims: SessionClaims }
  /**
   * ⚠ A `hiba` megy a felhasználónak, az `ok` KIZÁRÓLAG a szerver-naplóba. A kettő
   * szétválasztása maga a védelem: az ok a védőnek hasznos, a támadónak címlista.
   */
  | { readonly ok: false; readonly hiba: BelepesHiba; readonly naplo: string };

export async function jelszavasBelepes(
  input: { readonly email: string; readonly jelszo: string },
  deps: LoginDeps,
): Promise<JelszavasBelepesEredmeny> {
  if (input.email.trim() === '' || input.jelszo === '') {
    // The `naplo` is the server log's line (`studio-i18n-en` 2.2): logs are English.
    return { ok: false, hiba: 'hianyzo-mezo', naplo: 'missing field' };
  }

  const lista = await deps.editors.list();
  const pillanatkep: EditorStore = { ...deps.editors, list: async () => lista };
  const hashek = new Map(lista.map((e) => [e.id, e.passwordHash ?? undefined]));

  // ⚠ A hiányzó hash `undefined` — a `loginWithPassword` erre ÁL-ellenőrzést futtat
  // (`DUMMY_HASH`), tehát a jelszó nélküli szerkesztő válaszideje sem különbözik (4.1).
  const claims = await loginWithPassword(input.email, input.jelszo, (id) => hashek.get(id), {
    ...deps,
    editors: pillanatkep,
  });
  if (claims !== null) return { ok: true, claims };

  const cim = input.email.trim().toLowerCase();
  const e = lista.find((x) => x.email.trim().toLowerCase() === cim);
  // ⚠ A napló sora ANGOL (`studio-i18n-en` 2.2: a kód és a napló angol) — a felhasználó
  // továbbra is csak a zárt `hiba` kódot kapja.
  const naplo =
    e === undefined
      ? 'unknown address'
      : e.status !== 'active'
        ? `${e.id}: status ${e.status}`
        : e.passwordHash == null
          ? `${e.id}: no password`
          : // ⚠ A fék és a rossz jelszó innen NEM választható szét — a `loginWithPassword`
            // mindkettőre `null`-t ad. A napló ezt kimondja, nem tippel.
            `${e.id}: wrong password, or throttled`;

  return { ok: false, hiba: 'nincs-belepes', naplo };
}
