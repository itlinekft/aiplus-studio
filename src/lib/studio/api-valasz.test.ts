import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  hitelesitetlenValasz,
  ismeretlenUtValasz,
  jogosulatlanValasz,
  kapuHibaValasz,
  PROTECTED_RESOURCE_PATH,
  type StudioHiba,
} from './api-valasz.ts';
import { UnauthenticatedError } from './api-auth.ts';
import { MissingCapabilityError } from './authz.ts';

async function torzs(r: Response): Promise<StudioHiba> {
  return (await r.json()) as StudioHiba;
}

test('⚠⚠ a kapu KÉT hibája KÉT külön státusz — ez az 1.2 lényege', () => {
  const a = kapuHibaValasz(new UnauthenticatedError('nincs belépő'), 'content.write');
  const b = kapuHibaValasz(new MissingCapabilityError('content.write'), 'content.write');
  assert.equal(a.status, 401, 'nincs alany ⇒ 401');
  assert.equal(b.status, 403, 'van alany, nincs joga ⇒ 403');
  assert.notEqual(a.status, b.status, 'a kettő nem mosódhat össze');
});

test('⚠ a WWW-Authenticate CSAK a 401-en van', () => {
  // Ez indítja el a konnektor OAuth-táncát. A 403-on rajta hagyva a kliens
  // újra meg újra bejelentkeztetné a felhasználót, és minden kör ugyanoda érne.
  const a = hitelesitetlenValasz();
  const b = jogosulatlanValasz('content.write');
  assert.ok(a.headers.get('www-authenticate') !== null, 'a 401-en kell');
  assert.equal(b.headers.get('www-authenticate'), null, 'a 403-on TILOS');
});

test('a felfedezési URL bekerül a challenge-be, ha ismert', () => {
  const r = hitelesitetlenValasz('https://x.hu/.well-known/oauth-protected-resource');
  const h = r.headers.get('www-authenticate') ?? '';
  assert.match(h, /^Bearer resource_metadata="https:\/\/x\.hu\//);
});

test('⚠ URL nélkül a challenge CSAK `Bearer` — működik, de rosszabb, és nem hazudik', () => {
  const h = hitelesitetlenValasz().headers.get('www-authenticate');
  assert.equal(h, 'Bearer');
});

test('MINDEN elutasítás hordozza a három mezőt (5.3)', async () => {
  const valaszok = [hitelesitetlenValasz(), jogosulatlanValasz('content.write'), ismeretlenUtValasz()];
  for (const r of valaszok) {
    const b = await torzs(r);
    assert.equal(typeof b.error, 'string', 'error hiányzik');
    assert.ok(b.message.length > 0, 'message üres');
    assert.ok(b.nextStep.length > 0, `nextStep üres a(z) ${b.error} válaszon`);
  }
});

test('a 403 MEGNEVEZI a hiányzó képességet, és kimondja, hogy újra-belépés nem segít', async () => {
  const b = await torzs(jogosulatlanValasz('editors.manage'));
  assert.match(b.message, /editors\.manage/);
  assert.match(b.nextStep, /editors\.manage/);
  assert.match(b.nextStep, /NEM segít/);
});

test('⚠ a 401 nextStepje megmondja, HOL kezdődik a felfedezés', async () => {
  const b = await torzs(hitelesitetlenValasz());
  assert.ok(b.nextStep.includes(PROTECTED_RESOURCE_PATH), 'a felfedezési út nincs benne');
});

test('the 404 nextStep names the slashed address and no longer warns about a 308 (mcp-url-no-redirect)', async () => {
  // Measured at 0.4: `POST /api/mcp` → 308. Since mcp-url-no-redirect the proxy serves both forms, so the hint
  // gives the one advertised address and does not send the person after a redirect that no longer happens.
  const b = await torzs(ismeretlenUtValasz());
  assert.match(b.nextStep, /`\/api\/mcp\/`/);
  assert.doesNotMatch(b.nextStep, /308/);
});

test('⚠⚠ az IDEGEN kivételt TOVÁBBDOBJA, nem nyeli el', () => {
  // Egy tár-hiba nem látszhat jogosultsági hibának: az órákat vinne el a keresésből.
  const idegen = new Error('a tár nem elérhető');
  assert.throws(() => kapuHibaValasz(idegen, 'content.write'), /a tár nem elérhető/);
});

test('a hibatörzs nem szivárogtatja ki a belső okot', async () => {
  // Az UnauthenticatedError `reason`-je a NAPLÓBA való: egy „lejárt titok" vs
  // „ismeretlen alany" különbség megmondaná a támadónak, hogy eltalált-e valamit.
  const r = kapuHibaValasz(new UnauthenticatedError('agent-secret: expired'), 'content.write');
  const nyers = await r.text();
  assert.ok(!nyers.includes('lejárt'), '⚠⚠ a belső ok kiszivárgott a válaszba');
});

test('minden válasz JSON content-type-ot ad', () => {
  for (const r of [hitelesitetlenValasz(), jogosulatlanValasz('x'), ismeretlenUtValasz()]) {
    assert.match(r.headers.get('content-type') ?? '', /application\/json/);
  }
});

test('⚠⚠ az ALAPÉRTELMEZETT 404-es törzs nem nevezi meg a Studiót', async () => {
  // Ez a törzs megy ki a NYILVÁNOS route ismeretlen útjára ÉS a kikapcsolt Studio
  // `api-kapu`-jából. Mérve élőn 2026-09-24: korábban azt mondta, hogy „A Studio MCP a
  // `/api/studio/mcp/` úton felel" — vagyis egy Studio nélküli hoszt 404-e kimondta, hogy
  // van Studio. Az `api-kapu.test.ts` a kapu FELŐL méri ugyanezt; ez itt a másik oldal,
  // mert a nyilvános route közvetlenül ezt a függvényt hívja.
  const t = JSON.stringify(await torzs(ismeretlenUtValasz())).toLowerCase();
  for (const tiltott of ['studio', '/api/studio']) {
    assert.ok(!t.includes(tiltott), `az alapértelmezett törzs megnevezi: ${tiltott}`);
  }
});

test('⚠ a Studio-tippet KIMONDOTTAN át lehet adni — a kapun túli hívónak', async () => {
  // Az előző állítás önmagában úgy is teljesülne, hogy a `hint` ág nem működik.
  const t = await torzs(ismeretlenUtValasz('A Studio MCP a `/api/studio/mcp/` úton felel.'));
  assert.match(t.nextStep, /\/api\/studio\/mcp\//);
  assert.equal(t.error, 'not_found');
});

test('AV-EN api-response messages speak EN when lang is "en" (studio-i18n-en 5.1)', async () => {
  const HU_ACCENT = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;
  const a = await torzs(hitelesitetlenValasz(undefined, 'en'));
  assert.doesNotMatch(a.message, HU_ACCENT, 'unauthenticated not EN');
  const b = await torzs(jogosulatlanValasz('content.write', 'en'));
  assert.doesNotMatch(b.message, HU_ACCENT, 'missingCapability not EN');
  assert.match(b.message, /content\.write/, 'capability name in EN message');
});

test('an expired or missing sign-in says "sign in again" and names the way back in, in both languages', async () => {
  const hu = await torzs(hitelesitetlenValasz('https://x.hu/.well-known/oauth-protected-resource', 'hu'));
  assert.match(String(hu.message), /Studio-belépésed már nem érvényes/);
  assert.match(String(hu.nextStep), /Lépj be újra/);
  assert.match(String(hu.nextStep), /Connect/);
  assert.match(String(hu.nextStep), /\/studio\/belepes\//);
  assert.match(String(hu.nextStep), /Authorization: Bearer <token>/, 'a script caller still gets the Bearer route');
  const en = await torzs(hitelesitetlenValasz(undefined, 'en'));
  assert.match(String(en.message), /no longer valid/);
});

test('a 401 leaves one log line with the closed code, and nothing of the free-text reason', () => {
  const lines: string[] = [];
  const original = console.info;
  console.info = (...args: unknown[]) => void lines.push(args.join(' '));
  try {
    const r = kapuHibaValasz(new UnauthenticatedError('oauth: expired access token for editor e1', 'access_expired'), 'content.write');
    assert.equal(r.status, 401);
    kapuHibaValasz(new UnauthenticatedError('no code given'), 'content.write');
  } finally {
    console.info = original;
  }
  assert.deepEqual(lines, ['[studio/auth] 401 reason=access_expired', '[studio/auth] 401 reason=other']);
});

test('the 401 answer is the same for every cause: status, headers and body carry nothing of the code', async () => {
  const original = console.info;
  const lines: string[] = [];
  console.info = (...args: unknown[]) => void lines.push(args.join(' '));
  try {
    const shape = async (r: Response) => JSON.stringify([r.status, [...r.headers.entries()].sort(), await r.text()]);
    const url = 'https://site.example/.well-known/oauth-protected-resource';
    const expired = await shape(kapuHibaValasz(new UnauthenticatedError('a', 'access_expired'), 'content.write', url, 'en'));
    const revoked = await shape(kapuHibaValasz(new UnauthenticatedError('b', 'revoked'), 'content.write', url, 'en'));
    const nothing = await shape(kapuHibaValasz(new UnauthenticatedError('c', 'no_credentials'), 'content.write', url, 'en'));
    assert.equal(expired, revoked);
    assert.equal(expired, nothing);
    for (const word of ['access_expired', 'revoked', 'no_credentials']) assert.ok(!expired.includes(word));
    // A code that is not on the list (an untyped caller) is logged as `other`, never as the text it carried.
    kapuHibaValasz(new UnauthenticatedError('d', 'free text\ninjected' as never), 'content.write');
    assert.equal(lines.at(-1), '[studio/auth] 401 reason=other');
  } finally {
    console.info = original;
  }
});
