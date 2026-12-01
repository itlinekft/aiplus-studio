import { test } from 'node:test';
import assert from 'node:assert/strict';

import { nemTamogatottMetodus, studioApiKapu } from './api-kapu.ts';
import { ismeretlenUtValasz, uzemeltetesiHibaValasz, type StudioHiba } from './api-valasz.ts';
import { studioEnvGate } from './gate.ts';

// SELFTEST — a 2026-09-24-i ÉLŐ mérés javítása.
//
// A tárgy: egy KIKAPCSOLT Studio API-felülete nem létezhet kívülről. A mérés, amit ez a
// fájl megakadályoz, hogy visszatérjen: a dev-hoszton `STUDIO_ENABLED` nélkül a
// `/api/studio/mcp/` **500**-at, a `/api/studio/oauth/token/` **400**-at, a
// `/api/studio/belepes/valto/` **307**-et adott. Mind a három azt bizonyította, hogy a
// route ott van.

const BE = { STUDIO_ENABLED: 'true', STUDIO_SESSION_SECRET: 'titok' };

async function torzs(r: Response): Promise<StudioHiba> {
  return (await r.json()) as StudioHiba;
}

test('⚠⚠ kikapcsolt Studio ⇒ 404 MINDEN API-úton — a felület létezését sem áruljuk el', () => {
  for (const env of [{}, { STUDIO_ENABLED: 'false' }, { STUDIO_ENABLED: '' }, { STUDIO_ENABLED: 'igen' }]) {
    const r = studioApiKapu(env);
    assert.ok(r !== null, `átengedve: ${JSON.stringify(env)}`);
    assert.equal(r.status, 404, JSON.stringify(env));
  }
});

test('⚠⚠ a kikapcsolt Studio 404-e KARAKTERRE azonos egy nem létező útéval', async () => {
  // Ez az állítás a lényeg, nem a státuszkód. Két 404, amelyek TÖRZSE különbözik,
  // ugyanúgy megmondja, hogy az egyik út más kezelőhöz tartozik — a különbség maga az
  // oracle. Ezért nincs saját „Studio kikapcsolva" szövegű válasz.
  const kapu = studioApiKapu({});
  assert.ok(kapu !== null);
  assert.deepEqual(await torzs(kapu), await torzs(ismeretlenUtValasz()));
});

test('⚠⚠ a kikapcsolt Studio 404-ének törzse SEHOL nem írja le, hogy „studio"', async () => {
  // ⚠ Ez az az állítás, amit a JAVÍTÁS ELŐTTI kód MEGBUKTATOTT volna: az akkori
  // alapértelmezett `nextStep` szövege „A Studio MCP a `/api/studio/mcp/` úton felel" volt,
  // tehát egy kikapcsolt Studio 404-e kimondta, hogy van Studio MCP.
  const kapu = studioApiKapu({});
  assert.ok(kapu !== null);
  const szoveg = JSON.stringify(await torzs(kapu)).toLowerCase();
  for (const tiltott of ['studio', '/api/studio']) {
    assert.ok(!szoveg.includes(tiltott), `a 404 törzse megnevezi: ${tiltott} — ${szoveg}`);
  }
});

test('⚠⚠ bekapcsolt flag + hiányzó session-titok ⇒ 503, NEM 404 és NEM 403', async () => {
  for (const secret of [undefined, '', '   ']) {
    const r = studioApiKapu({ STUDIO_ENABLED: 'true', STUDIO_SESSION_SECRET: secret });
    assert.ok(r !== null, JSON.stringify(secret));
    assert.equal(r.status, 503, JSON.stringify(secret));
    // ⚠ A 404 itt javíthatatlanná rejtené el a hibát; a 403 jogosultságinak mutatná.
    assert.match(JSON.stringify(await torzs(r)), /OPERATIONS fault/);
  }
});

test('⚠ a hiányzó titok 503-a NEM azonos a kikapcsolt flag 404-ével', () => {
  // Az előző két teszt külön-külön zöld maradhatna úgy is, hogy a kettő ugyanaz.
  const ki = studioApiKapu({});
  const rossz = studioApiKapu({ STUDIO_ENABLED: 'true' });
  assert.ok(ki !== null && rossz !== null);
  assert.notEqual(ki.status, rossz.status);
});

test('bekapcsolt és beállított Studio ⇒ null — a route megy tovább', () => {
  // ⚠ A `null` a „menj tovább" jel. Ha ez Response-t adna, a Studio SAJÁT MAGÁT zárná ki,
  // és az egész felület elérhetetlen volna — a teszt iránya ezért mindkét oldalra mér.
  assert.equal(studioApiKapu(BE), null);
});

test('⚠ a flag CSAK a pontos "true" értékre nyit — fail-closed', () => {
  for (const value of ['TRUE', 'True', '1', 'yes', 'on', ' true ']) {
    const r = studioApiKapu({ ...BE, STUDIO_ENABLED: value });
    // A ' true ' trimmelve érvényes; a többi NEM.
    if (value.trim() === 'true') assert.equal(r, null, value);
    else {
      assert.ok(r !== null, value);
      assert.equal(r.status, 404, value);
    }
  }
});

test('⚠⚠ a kapu a `studioEnvGate` HÁZIRENDJÉT követi — nem egy másolt döntést', () => {
  // ⚠ Ez az állítás akkor bukik, ha valaki a két helyen KÜLÖN dönt a státuszról. A
  // házirend egy helyen él (`gate.ts`), és a proxy ugyanazt használja a felület-fára.
  const esetek: ReadonlyArray<Record<string, string | undefined>> = [
    {},
    { STUDIO_ENABLED: 'true' },
    { STUDIO_ENABLED: 'true', STUDIO_SESSION_SECRET: 'titok' },
  ];
  for (const env of esetek) {
    const verdict = studioEnvGate(env);
    const r = studioApiKapu(env);
    if (verdict.kind === 'pass') assert.equal(r, null, JSON.stringify(env));
    else assert.equal(r?.status, verdict.status, JSON.stringify(env));
  }
});

test('⚠ a 503 törzse NEM javasol újbóli bejelentkezést', async () => {
  // Az 5.3 elve: minden elutasítás megnevezi a KILÁBALÁST. Egy üzemeltetési hibára a
  // „jelentkezz be újra" a rossz kilábalás — a hívó a végtelenségig próbálkozna.
  const r = uzemeltetesiHibaValasz('a titok hiányzik');
  const t = await torzs(r);
  assert.equal(r.status, 503);
  assert.match(t.nextStep, /NEM segít/);
  assert.equal(t.error, 'service_unavailable');
});

test('⚠⚠ a nem támogatott metódus is a KAPUN megy át — kikapcsolt Studión 404, nem 405', async () => {
  // Mérve 2026-09-24: ha egy route csak `GET`-et exportál, a `POST`-ra a KERETRENDSZER ad
  // 405-öt, a route kódja le sem fut. Kikapcsolt Studión ez ugyanúgy elárulja, hogy az út
  // létezik — a nem létező utak nem adnak 405-öt arra a metódusra, amire a létezők.
  const eredeti = process.env.STUDIO_ENABLED;
  try {
    delete process.env.STUDIO_ENABLED;
    const r = await nemTamogatottMetodus('POST')();
    assert.equal(r.status, 404, 'kikapcsolt Studión 405 szivárogtat');
    assert.equal(r.headers.get('allow'), null, 'az Allow fejléc is elárulná az utat');
    assert.deepEqual(await torzs(r), await torzs(ismeretlenUtValasz()));
  } finally {
    if (eredeti === undefined) delete process.env.STUDIO_ENABLED;
    else process.env.STUDIO_ENABLED = eredeti;
  }
});

test('⚠ BEKAPCSOLT Studión ugyanaz a kezelő a helyes 405-öt adja, Allow fejléccel', async () => {
  // ⚠ Az előző állítás önmagában úgy is teljesülne, hogy ez a kezelő MINDIG 404-et ad —
  // és akkor a bekapcsolt Studio elveszítené a metódus-hibák értelmes jelzését.
  const e = process.env.STUDIO_ENABLED;
  const t = process.env.STUDIO_SESSION_SECRET;
  try {
    process.env.STUDIO_ENABLED = 'true';
    process.env.STUDIO_SESSION_SECRET = 'titok';
    const r = await nemTamogatottMetodus('POST', 'PATCH')();
    assert.equal(r.status, 405);
    assert.equal(r.headers.get('allow'), 'POST, PATCH');
    assert.match((await torzs(r)).nextStep, /POST vagy PATCH/);
  } finally {
    if (e === undefined) delete process.env.STUDIO_ENABLED; else process.env.STUDIO_ENABLED = e;
    if (t === undefined) delete process.env.STUDIO_SESSION_SECRET; else process.env.STUDIO_SESSION_SECRET = t;
  }
});
