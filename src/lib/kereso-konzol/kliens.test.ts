import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { test } from 'node:test';

import { KOVETKEZO_LEPES, keresoAllapot, keresoBeallitasEnv, keresoKanonikus, keresoTeljesitmeny, tulajdonsagUrl } from './kliens.ts';
import { searchConsoleStatusValasz, searchPerformanceValasz } from './mcp.ts';

// SELFTEST — `kereso-konzol` D2, D7: the Studio's signed request, the projected answer, the state. `KK-2x`.

const B = { url: 'https://token.pelda.example', secret: 'iro-titok', repo: 'minta-szervezet/a-ceg', site: 'https://www.a-ceg.hu' };
const FIOK = 'studio-olvaso@pelda-projekt.iam.gserviceaccount.com';

/** A stubbed reader: checks the signature like the token service, then answers `valasz`. */
function olvaso(valasz: unknown, status = 200) {
  const kapott: Record<string, unknown>[] = [];
  const fetchFn = (async (url: string | URL, init?: RequestInit) => {
    assert.equal(String(url), 'https://token.pelda.example/v1/search-console');
    const torzs = String(init?.body);
    const k = JSON.parse(torzs);
    kapott.push(k);
    const varas = createHmac('sha256', B.secret).update(keresoKanonikus(k, createHash('sha256').update(torzs).digest('hex'))).digest('hex');
    assert.equal((init?.headers as Record<string, string>)['x-aiplus-signature'], varas);
    return new Response(JSON.stringify(valasz), { status });
  }) as typeof fetch;
  return { fetchFn, kapott };
}

const csendben = async <T>(f: () => Promise<T>) => {
  const [i, w] = [console.info, console.warn];
  console.info = () => {};
  console.warn = () => {};
  try {
    return await f();
  } finally {
    console.info = i;
    console.warn = w;
  }
};

test('KK-20 the settings come from the content store variables; the properties from the canonical host', () => {
  const b = keresoBeallitasEnv({ STUDIO_CONTENT_TOKEN_SERVICE_URL: ' https://t.example ', STUDIO_CONTENT_TOKEN_SECRET: 's', STUDIO_CONTENT_REPO: 'o/r' }, 'https://www.a-ceg.hu');
  assert.deepEqual(b, { url: 'https://t.example', secret: 's', repo: 'o/r', site: 'https://www.a-ceg.hu' });
  assert.deepEqual(tulajdonsagUrl('https://www.a-ceg.hu'), { urlElotag: 'https://www.a-ceg.hu/', domain: 'sc-domain:a-ceg.hu' });
  assert.deepEqual(tulajdonsagUrl('https://a-ceg.hu'), { urlElotag: 'https://a-ceg.hu/', domain: 'sc-domain:a-ceg.hu' });
});

test('KK-21 every state, with its fixed next step; the request is signed and carries only the closed fields', async () => {
  const eset = async (valasz: unknown, kod: boolean, status = 200) => (await csendben(() => keresoAllapot(B, kod, olvaso(valasz, status).fetchFn))).allapot;
  assert.equal((await csendben(() => keresoAllapot({ ...B, url: undefined }, false))).allapot, 'nincs-bekapcsolva');
  assert.equal(await eset({ ok: true, beallitva: false }, true), 'nincs-bekapcsolva');
  assert.equal(await eset({ ok: true, beallitva: true, szolgaltatasFiok: FIOK, kotes: false, tulajdonsag: null }, true), 'kotes-nem-igazolt');
  assert.equal(await eset({ ok: true, beallitva: true, szolgaltatasFiok: FIOK, kotes: true, tulajdonsag: null }, false), 'nincs-ellenorzo-kod');
  assert.equal(await eset({ ok: true, beallitva: true, szolgaltatasFiok: FIOK, kotes: true, tulajdonsag: null }, true), 'nincs-hozzaferes');
  assert.equal(await eset({ error: 'elutasitva' }, true, 401), 'nem-erheto-el');
  assert.equal(await eset('nem objektum', true), 'nem-erheto-el');

  const o = olvaso({ ok: true, beallitva: true, szolgaltatasFiok: FIOK, kotes: true, tulajdonsag: 'https://www.a-ceg.hu/', jogosultsag: 'siteRestrictedUser', ujMezo: 1 });
  const a = await csendben(() => keresoAllapot(B, true, o.fetchFn));
  assert.deepEqual(a, {
    ok: true,
    allapot: 'kapcsolodva',
    beallitva: true,
    ellenorzoKod: true,
    hozzaferes: true,
    szolgaltatasFiok: FIOK,
    tulajdonsagUrl: { urlElotag: 'https://www.a-ceg.hu/', domain: 'sc-domain:a-ceg.hu' },
    tulajdonsag: 'https://www.a-ceg.hu/',
    kovetkezoLepes: KOVETKEZO_LEPES.kapcsolodva,
  });
  assert.deepEqual(Object.keys(o.kapott[0]!).sort(), ['muvelet', 'nonce', 'repo', 'site', 'ts']);
  assert.equal(searchConsoleStatusValasz(a).nextStep, KOVETKEZO_LEPES.kapcsolodva);
  // the next step for a missing tag names the tool that places it and the e-mail to add
  assert.match(KOVETKEZO_LEPES['nincs-ellenorzo-kod'], /set_search_console_verification/);
  assert.match(KOVETKEZO_LEPES['nincs-hozzaferes'], /szolgaltatasFiok.*Korlátozott/);
});

test('KK-22 performance: the numbers projected, the lag stated; a failure carries the state and its next step', async () => {
  const sor = (kulcs: string) => ({ kulcs, kattintas: 3, megjelenes: 90, ctr: 0.0333, helyezes: 7.2 });
  const jo = {
    ok: true,
    tulajdonsag: 'https://www.a-ceg.hu/',
    idoszak: { kezdet: '2026-10-28', veg: '2026-11-03', napok: 7 },
    osszesen: { kattintas: 12, megjelenes: 480, ctr: 0.025, atlagHelyezes: 11.2 },
    lekerdezesek: [sor('villanyszerelő budapest')],
    oldalak: [sor('https://www.a-ceg.hu/')],
  };
  const o = olvaso(jo);
  const t = await csendben(() => keresoTeljesitmeny(B, 7, true, o.fetchFn));
  assert.equal(t.ok, true);
  assert.equal(o.kapott[0]!.napok, 7);
  assert.ok(t.ok && t.lekerdezesek[0]!.kulcs === 'villanyszerelő budapest' && /két-három nap/.test(t.adatFrissesseg));
  assert.match(String(searchPerformanceValasz(t).nextStep), /változatlanul|úgy, ahogy/);

  const hiba = await csendben(() => keresoTeljesitmeny(B, 28, false, olvaso({ ok: false, error: 'nincs_hozzaferes', szolgaltatasFiok: FIOK }).fetchFn));
  assert.deepEqual(hiba, { ok: false, error: 'nincs_ellenorzo_kod', allapot: 'nincs-ellenorzo-kod', szolgaltatasFiok: FIOK, kovetkezoLepes: KOVETKEZO_LEPES['nincs-ellenorzo-kod'] });
  const rosszAlak = await csendben(() => keresoTeljesitmeny(B, 28, true, olvaso({ ...jo, osszesen: { kattintas: '12' } }).fetchFn));
  assert.equal(rosszAlak.ok ? '' : rosszAlak.allapot, 'nem-erheto-el');
  const nincs = await csendben(() => keresoTeljesitmeny(B, 28, true, olvaso({ ok: false, error: 'nincs_beallitva' }).fetchFn));
  assert.equal(nincs.ok ? '' : nincs.error, 'nincs_bekapcsolva');
});
