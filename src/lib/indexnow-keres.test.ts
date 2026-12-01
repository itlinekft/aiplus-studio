import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { test } from 'node:test';

import { indexNowPing } from './indexnow.ts';
import { indexNowKeres, type IndexNowKeresFuggosegek } from './indexnow-keres.ts';
import { boritekAlair, konzolKulcsok, KONZOL_KULCSOK_ENV } from './oldal/konzol-kerdes.ts';

// SELFTEST — `kereshetoseg-uzem` D1: the operator's signed `indexnow` request, decided by the Studio with its own
// ping rules. The ping is the REAL `indexNowPing` behind a stubbed fetch; no tenant content is read.

const MOST = new Date('2026-11-06T10:00:00.000Z');
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const PUB = Buffer.from(publicKey.export({ format: 'der', type: 'spki' }).subarray(12)).toString('base64url');
const KULCSOK = konzolKulcsok({ [KONZOL_KULCSOK_ENV]: JSON.stringify({ 'konzol-2026-10': PUB }) });
const SITE = 'https://www.pelda.hu';
const ENV = { STUDIO_TAR_WEBHOOK_SECRET: 'teszt-titok', VERCEL_ENV: 'preview' };

const keres = (over: Record<string, unknown> = {}, kid = 'konzol-2026-10') =>
  new TextEncoder().encode(
    boritekAlair({ type: 'indexnow', v: 1, berloId: 'kavezo', issuedAt: MOST.toISOString(), lapok: ['landing', 'rolunk'], cikkek: [], ...over }, kid, privateKey),
  );

/** The Studio's URL rule for a two-locale tenant (`lapUrlok`: the default locale unprefixed, trailing slash). */
const urlok: IndexNowKeresFuggosegek['urlok'] = (k) => [
  ...k.lapok.flatMap((l) => {
    const ut = l === 'landing' ? '/' : `/${l}/`;
    return [`${SITE}${ut}`, `${SITE}/en${ut}`];
  }),
  ...k.cikkek.map((c) => `${SITE}/articles/${c}.html`),
];

function fuggosegek(o: { demo?: boolean; allapot?: 'epul' | 'elo'; status?: number } = {}) {
  const kuldott: { url: string; body: { host: string; key: string; urlList: string[] } }[] = [];
  const fetch = (async (url: string, init: { body: string }) => {
    kuldott.push({ url, body: JSON.parse(init.body) });
    return new Response(null, { status: o.status ?? 202 });
  }) as unknown as typeof globalThis.fetch;
  const f: IndexNowKeresFuggosegek = {
    kulcsok: KULCSOK,
    berloId: 'kavezo',
    most: MOST,
    urlok,
    futtat: (u) => indexNowPing({ urlok: u, siteUrl: SITE, env: ENV, demo: o.demo ?? false, allapot: o.allapot ?? 'elo', fetch }),
  };
  return { f, kuldott };
}

const csendben = async <T>(fn: () => Promise<T>): Promise<T> => {
  const [i, w] = [console.info, console.warn];
  console.info = () => {};
  console.warn = () => {};
  try {
    return await fn();
  } finally {
    console.info = i;
    console.warn = w;
  }
};

test('KU-20 a pushed operator publish on a live site: one POST with every locale URL, the result as codes', async () => {
  const { f, kuldott } = fuggosegek();
  const v = await csendben(() => indexNowKeres(keres({ cikkek: ['nyitas'] }), f));
  assert.deepEqual(v, { status: 200, body: { kuldve: true, status: 202, elfogadva: true, urlSzam: 5 } });
  assert.equal(kuldott.length, 1);
  assert.equal(kuldott[0]!.body.host, 'www.pelda.hu');
  assert.deepEqual(kuldott[0]!.body.urlList, [`${SITE}/`, `${SITE}/en/`, `${SITE}/rolunk/`, `${SITE}/en/rolunk/`, `${SITE}/articles/nyitas.html`]);
});

test('KU-21 the Studio’s own rules hold: a noindexed demo and a site under construction send nothing', async () => {
  for (const [o, kod] of [
    [{ demo: true }, 'demo'],
    [{ allapot: 'epul' as const }, 'epul'],
  ] as const) {
    const { f, kuldott } = fuggosegek(o);
    const v = await csendben(() => indexNowKeres(keres(), f));
    assert.deepEqual(v, { status: 200, body: { kuldve: false, kod } });
    assert.equal(kuldott.length, 0);
  }
});

test('KU-22 a refusal by IndexNow is a code in a 200 answer: the request itself was fine', async () => {
  const { f } = fuggosegek({ status: 403 });
  assert.deepEqual(await csendben(() => indexNowKeres(keres(), f)), { status: 200, body: { kuldve: true, status: 403, elfogadva: false, urlSzam: 4 } });
});

test('KU-23 refusals send nothing: no console key 503, an unknown key 401, a URL instead of a slug 400', async () => {
  const { f, kuldott } = fuggosegek();
  assert.deepEqual(await csendben(() => indexNowKeres(keres(), { ...f, kulcsok: null })), { status: 503, body: { hiba: 'nincs_kulcs' } });
  assert.deepEqual(await csendben(() => indexNowKeres(keres({}, 'idegen'), f)), { status: 401, body: { hiba: 'kulcs' } });
  assert.deepEqual(await csendben(() => indexNowKeres(keres({ lapok: ['https://masik.hu/'] }), f)), { status: 400, body: { hiba: 'payload' } });
  assert.deepEqual(await csendben(() => indexNowKeres(new Uint8Array(20_000), f)), { status: 400, body: { hiba: 'boritek' } });
  assert.equal(kuldott.length, 0);
});
