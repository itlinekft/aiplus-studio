import { test } from 'node:test';
import assert from 'node:assert/strict';

import { describeStudioAuth, readStudioAuthConfig, studioAuthDeps } from './api-deps.ts';
import { resolveSubject } from './api-auth.ts';
import type { EditorStore } from './editors/store.ts';
import { signSession, sessionCookieHeader, SESSION_COOKIE } from './session.ts';
import type { Editor } from './types.ts';

const TITOK = 'session-titok-legalabb-harminckettes-hosszusagu';

const SZERKESZTO: Editor = {
  id: 'ed-1',
  kind: 'human',
  email: 'a@b.hu',
  displayName: 'A B',
  role: 'szerkeszto',
  status: 'active',
  tokenVersion: 1,
  secrets: [],
};

function tarral(editors: readonly Editor[]): EditorStore {
  return {
    list: async () => editors,
    get: async (id) => editors.find((e) => e.id === id) ?? null,
    mutate: async () => {
      throw new Error('a teszt nem ír');
    },
  };
}

// ── readStudioAuthConfig ────────────────────────────────────────────────────

test('a session-titok hiánya DOB, nem épül fel csendben', () => {
  assert.throws(() => readStudioAuthConfig({}), /STUDIO_SESSION_SECRET/);
  assert.throws(() => readStudioAuthConfig({ STUDIO_SESSION_SECRET: '   ' }), /STUDIO_SESSION_SECRET/);
});

test('⚠⚠ a fél gép-token konfiguráció DOB — ez a MÉRT néma hiba', () => {
  // A resolveSubject gép-ága mindkettőt megköveteli; fél konfigurációval NÉMÁN kimarad,
  // és a hívó „egyetlen belépő sem ismerte fel" hibát kap egy HELYES tokenre.
  assert.throws(
    () => readStudioAuthConfig({ STUDIO_SESSION_SECRET: TITOK, STUDIO_WRITE_TOKEN: 'titok' }),
    /STUDIO_WRITE_EDITOR_ID/,
  );
});

test('a fordított fél konfiguráció is DOB — alany belépő nélkül holt beállítás', () => {
  assert.throws(
    () => readStudioAuthConfig({ STUDIO_SESSION_SECRET: TITOK, STUDIO_WRITE_EDITOR_ID: 'gep' }),
    /STUDIO_WRITE_TOKEN/,
  );
});

test('a teljes gép-token konfiguráció átmegy', () => {
  const c = readStudioAuthConfig({
    STUDIO_SESSION_SECRET: TITOK,
    STUDIO_WRITE_TOKEN: 'titok',
    STUDIO_WRITE_EDITOR_ID: 'gep',
  });
  assert.equal(c.machineToken, 'titok');
  assert.equal(c.machineEditorId, 'gep');
});

test('az üres string ugyanaz, mint a hiányzó — nem „beállított üres"', () => {
  const c = readStudioAuthConfig({ STUDIO_SESSION_SECRET: TITOK, STUDIO_OAUTH_SIGNING_SECRET: '  ' });
  assert.equal(c.oauthSigningSecret, null);
});

// ── studioAuthDeps ──────────────────────────────────────────────────────────

test('⚠ OAuth-titok nélkül a verifyOAuth NINCS a deps-ben — nem egy mindig-null függvény', () => {
  // Az api-auth az undefined-et úgy érti: „nincs OAuth-ág". Egy mindig-null függvény
  // helyette azt jelentené: „volt ág, de a token rossz" — más hibaüzenet, más nyom.
  const deps = studioAuthDeps(readStudioAuthConfig({ STUDIO_SESSION_SECRET: TITOK }), tarral([]));
  assert.equal('verifyOAuth' in deps, false);
  assert.equal('machineToken' in deps, false);
});

test('OAuth-titokkal a verifyOAuth ott van', () => {
  const deps = studioAuthDeps(
    readStudioAuthConfig({ STUDIO_SESSION_SECRET: TITOK, STUDIO_OAUTH_SIGNING_SECRET: 'oauth-titok-elkulonitve' }),
    tarral([]),
  );
  assert.equal(typeof deps.verifyOAuth, 'function');
});

test('⚠ a süti-ág VÉGIG működik — aláírt session a kérésből alannyá oldódik', async () => {
  // Ez a teszt a HUZALOZÁST méri, nem a mezők meglétét: valódi aláírás, valódi
  // cookie-fejléc, valódi resolveSubject.
  const deps = studioAuthDeps(readStudioAuthConfig({ STUDIO_SESSION_SECRET: TITOK }), tarral([SZERKESZTO]));
  const token = await signSession(
    { purpose: 'session', editorId: 'ed-1', tokenVersion: 1, expiresAt: Math.floor(Date.now() / 1000) + 3600 },
    TITOK,
  );
  const request = new Request('https://x.hu/api/studio/mcp/', {
    headers: { cookie: `${SESSION_COOKIE}=${token}` },
  });

  const subject = await resolveSubject(request, deps);
  assert.equal(subject.editor.id, 'ed-1');
  assert.equal(subject.origin, 'human', 'a süti EMBER eredetet ad, nem gépit');
});

test('⚠ MÁS titokkal aláírt session NEM old fel — a titok tényleg számít', async () => {
  const deps = studioAuthDeps(readStudioAuthConfig({ STUDIO_SESSION_SECRET: TITOK }), tarral([SZERKESZTO]));
  const token = await signSession(
    { purpose: 'session', editorId: 'ed-1', tokenVersion: 1, expiresAt: Math.floor(Date.now() / 1000) + 3600 },
    'egy-egeszen-mas-titok-ugyanolyan-hosszu-ok',
  );
  const request = new Request('https://x.hu/api/studio/mcp/', {
    headers: { cookie: `${SESSION_COOKIE}=${token}` },
  });
  await assert.rejects(() => resolveSubject(request, deps));
});

test('a sessionCookieHeader által kiadott sütit vissza tudjuk olvasni', async () => {
  // A kiadó és az olvasó oldal EGY névre hivatkozik — ez a teszt azt rögzíti, hogy nem
  // sodródnak el egymástól.
  const token = await signSession(
    { purpose: 'session', editorId: 'ed-1', tokenVersion: 1, expiresAt: Math.floor(Date.now() / 1000) + 3600 },
    TITOK,
  );
  const header = sessionCookieHeader(token, 3600);
  assert.ok(header.startsWith(`${SESSION_COOKIE}=`), `a Set-Cookie más nevet ad: ${header.slice(0, 40)}`);
});

// ── describeStudioAuth ──────────────────────────────────────────────────────

test('a leírás KIMONDJA a kikapcsolt belépőket', () => {
  const s = describeStudioAuth(readStudioAuthConfig({ STUDIO_SESSION_SECRET: TITOK }));
  assert.match(s, /OAuth: off/);
  assert.match(s, /machine token: off/);
});

test('a leírás bekapcsolt gép-tokennél megnevezi az ALANYT', () => {
  const s = describeStudioAuth(
    readStudioAuthConfig({
      STUDIO_SESSION_SECRET: TITOK,
      // ⚠ MEGKÜLÖNBÖZTETHETŐ érték. Az első változat itt a `'titok'` sztringet használta,
      // és a teszt elbukott — de NEM szivárgásra: a leírás „agent-titok: be" szövege
      // tartalmazza ezt a részsztringet. Egy tagadó állítás akkor ér valamit, ha nem a
      // saját magyarázatára illeszkedik.
      STUDIO_WRITE_TOKEN: 'XYZZY-GEP-TOKEN-ERTEK-42',
      STUDIO_WRITE_EDITOR_ID: 'gep-alany',
    }),
  );
  assert.match(s, /gep-alany/);
  assert.ok(!s.includes('XYZZY-GEP-TOKEN-ERTEK-42'), '⚠⚠ a leírás NEM szivárogtathatja ki magát a tokent');
});
