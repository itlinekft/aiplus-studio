/**
 * A STUDIO PRODUKCIÓS ÖSSZESZERELÉSE — `studio-ui` 1.1, 1.2.
 *
 * ## ⚠⚠ SZERVER-OLDALI. Kliens-komponensbe NEM kerülhet
 *
 * Titkokat olvas `process.env`-ből, és a `node:crypto`-ra épülő `api-auth.ts`-t hívja.
 * A `src/proxy.ts` (EDGE) ezt a modult NEM importálhatja — ott a `gate.ts` fut, ami
 * szándékosan csak olcsó ellenőrzést végez.
 *
 * ## ⚠⚠ ITT DŐL EL A 7.5, ÉS EZÉRT ÁLL ITT EZ A MEGJEGYZÉS
 *
 * A `studio-editor-identity` 7.5 azt kívánja, hogy a JOGOSULTSÁG-OLVASÁS ne szolgáljon ki
 * TTL-es cache-ből: egy visszavont szerkesztő rekordjának cache-ből kiszolgálása pontosan
 * az a lyuk, amit a visszavonás bezárni hivatott.
 *
 * ⚠ 2026-10-23 (`public-read-cache`): a `contentStore()` a NYILVÁNOS deployon (Studio nélkül) cache-elt
 * tárat ad. Ezért a szerkesztő-tár a `contentStoreSource()`-ot olvassa, ami SOHA nem cache-elt — a lenti
 * döntési pont így eldőlt: a szerkesztő-tár olvasása megkerüli a cache-t.
 *
 * ⚠⚠ **AMIKOR A CACHE-T BEKÖTIK, EZ A HÍVÁS A DÖNTÉSI PONT.** A `contentStore()` akkor
 * cache-elt tárat fog adni, és a szerkesztő-tár attól kezdve elavult rekordot olvashatna.
 * Aki a cache-t bekötni jön: vagy a szerkesztő-tár olvasása kerüli meg a cache-t, vagy a
 * visszavonás SZINKRON ejti a bejegyzést, MIELŐTT sikeresnek jelentődik. A harmadik
 * lehetőség — „majd lejár a TTL" — NEM elfogadható: az a visszavonás csendes késleltetése.
 */
import { cookies } from 'next/headers';

import { contentStoreSource } from '../content-store/server.ts';
import { createEditorStore, type EditorStore } from './editors/store.ts';
import { SESSION_COOKIE, verifySession } from './session.ts';
import type { Subject } from './types.ts';

/** A szerkesztő-tár a produkciós tár-backendre kötve. */
export function studioEditorStore(): EditorStore {
  // ⚠ 7.5: a szerkesztő-tár MINDIG a forrásig olvas (`contentStoreSource()`, `public-read-cache` D1) —
  // a nyilvános deploy cache-e ide nem ér el, akkor sem, ha a `STUDIO_ENABLED` rosszul állna.
  const { store } = contentStoreSource();
  return createEditorStore(store);
}

/**
 * A BELÉPETT szerkesztő, a session cookie-ból.
 *
 * `null`, ha nincs érvényes session, vagy ha a szerkesztő azóta megváltozott
 * (`tokenVersion`) — a visszavonás így a KÖVETKEZŐ kéréstől hat, deploy nélkül (7.6).
 *
 * ⚠ Dob, ha a session-titok hiányzik: az ÜZEMELTETÉSI hiba, és a `gate.ts` már 503-at
 * adott volna rá a proxyban. Ha mégis ideér, a dobás a helyes — nem `null`, ami
 * „nincs belépve"-ként jelenne meg.
 */
export async function currentSubject(): Promise<Subject | null> {
  const secret = process.env.STUDIO_SESSION_SECRET ?? '';
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token === undefined || token === '') return null;

  // ⚠ A `verifySession` dob üres titokra — szándékosan, l. fent.
  const claims = await verifySession(token, secret);
  if (claims === null) return null;

  const editor = await studioEditorStore().get(claims.editorId);
  if (editor === null) return null;
  if (editor.status !== 'active') return null;
  // ⚠ A visszavonás mechanizmusa: a kiadáskori verzió már nem egyezik.
  if (editor.tokenVersion !== claims.tokenVersion) return null;

  // A session cookie ⇒ `human` eredet. A származtatás itt is a BELÉPÉSI PONTBÓL jön.
  return { editor, origin: 'human' };
}
