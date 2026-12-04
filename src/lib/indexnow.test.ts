import assert from 'node:assert/strict';
import { test } from 'node:test';

import { INDEXNOW_VEGPONT, indexNowKihagyas, indexNowKulcs, indexNowPing, kulcsFajl, type IndexNowBemenet } from './indexnow.ts';

// SELFTEST — `kereshetoseg-mag` D3–D5: the IndexNow key, the skip rules and the ping that never fails a publish.

const SITE = 'https://pelda.hu';
const ENV = { STUDIO_TAR_WEBHOOK_SECRET: 'teszt-titok-0123456789', VERCEL_ENV: 'preview' };

/** A fetch that records its calls and answers with `valasz` (or throws it). */
function stub(valasz: number | Error = 200) {
  const hivasok: { url: string; body: Record<string, unknown> }[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    hivasok.push({ url: String(url), body: JSON.parse(String(init?.body)) as Record<string, unknown> });
    if (valasz instanceof Error) throw valasz;
    return new Response(null, { status: valasz });
  }) as typeof fetch;
  return { f, hivasok };
}

const csendben = async <T>(f: () => Promise<T>) => {
  const [i, w] = [console.info, console.warn];
  const sorok: string[] = [];
  console.info = (s: string) => sorok.push(s);
  console.warn = (s: string) => sorok.push(s);
  try {
    return { e: await f(), sorok };
  } finally {
    console.info = i;
    console.warn = w;
  }
};

const be = (o: Partial<IndexNowBemenet> = {}): IndexNowBemenet => ({
  urlok: [`${SITE}/szolgaltatasok/`, `${SITE}/en/szolgaltatasok/`],
  siteUrl: SITE,
  env: ENV,
  demo: false,
  allapot: 'elo',
  ...o,
});

test('KM-20 the key: 32 hex, stable for one host and secret, different for another host or secret, none without a secret', () => {
  const k = indexNowKulcs(ENV.STUDIO_TAR_WEBHOOK_SECRET, SITE)!;
  assert.match(k, /^[0-9a-f]{32}$/);
  assert.equal(indexNowKulcs(ENV.STUDIO_TAR_WEBHOOK_SECRET, `${SITE}/`), k);
  assert.notEqual(indexNowKulcs(ENV.STUDIO_TAR_WEBHOOK_SECRET, 'https://www.pelda.hu'), k);
  assert.notEqual(indexNowKulcs('masik-titok', SITE), k);
  assert.equal(indexNowKulcs(undefined, SITE), null);
  assert.equal(indexNowKulcs('  ', SITE), null);
  assert.doesNotMatch(k, new RegExp(ENV.STUDIO_TAR_WEBHOOK_SECRET));
});

test('KM-21 the key route: its own name → the key; another 32-hex name, a non-hex name or no secret → null (404)', () => {
  const k = indexNowKulcs(ENV.STUDIO_TAR_WEBHOOK_SECRET, SITE)!;
  assert.equal(kulcsFajl(k, ENV.STUDIO_TAR_WEBHOOK_SECRET, SITE), k);
  assert.equal(kulcsFajl('0123456789abcdef0123456789abcdef', ENV.STUDIO_TAR_WEBHOOK_SECRET, SITE), null);
  assert.equal(kulcsFajl('../secret', ENV.STUDIO_TAR_WEBHOOK_SECRET, SITE), null);
  assert.equal(kulcsFajl(k, undefined, SITE), null);
});

test('KM-22 a live, deployed site: one POST with the canonical host, the key, its location and every URL once', async () => {
  const s = stub(200);
  const { e, sorok } = await csendben(() => indexNowPing(be({ fetch: s.f, urlok: [`${SITE}/a/`, `${SITE}/a/`, `${SITE}/en/a/`] })));
  assert.deepEqual(e, { kuldve: true, status: 200, elfogadva: true, urlSzam: 2 });
  assert.equal(s.hivasok.length, 1);
  assert.equal(s.hivasok[0]!.url, INDEXNOW_VEGPONT);
  const k = indexNowKulcs(ENV.STUDIO_TAR_WEBHOOK_SECRET, SITE)!;
  assert.deepEqual(s.hivasok[0]!.body, { host: 'pelda.hu', key: k, keyLocation: `${SITE}/${k}.txt`, urlList: [`${SITE}/a/`, `${SITE}/en/a/`] });
  // the log line names the status and the count, never a URL or the key
  assert.ok(sorok.every((l) => !l.includes('/a/') && !l.includes(k)));
});

test('KM-23 canonical host only: a URL on another host sends nothing', async () => {
  const s = stub(200);
  const { e } = await csendben(() => indexNowPing(be({ fetch: s.f, urlok: [`${SITE}/a/`, 'https://pelda-studio.example.com/a/'] })));
  assert.deepEqual(e, { kuldve: false, kod: 'idegen-hoszt' });
  assert.equal(s.hivasok.length, 0);
});

test('KM-24 under construction, demo company, a local run, no secret or no URL: no request, a code', async () => {
  const esetek: [Partial<IndexNowBemenet>, string][] = [
    [{ allapot: 'epul' }, 'epul'],
    [{ demo: true }, 'demo'],
    [{ env: { STUDIO_TAR_WEBHOOK_SECRET: 'x' } }, 'helyi'],
    [{ env: { STUDIO_TAR_WEBHOOK_SECRET: 'x', VERCEL_ENV: 'development' } }, 'helyi'],
    [{ env: { VERCEL_ENV: 'production' } }, 'nincs-kulcs'],
    [{ urlok: [] }, 'nincs-url'],
  ];
  for (const [o, kod] of esetek) {
    const s = stub(200);
    const { e, sorok } = await csendben(() => indexNowPing(be({ ...o, fetch: s.f })));
    assert.deepEqual(e, { kuldve: false, kod }, kod);
    assert.equal(s.hivasok.length, 0, kod);
    assert.deepEqual(sorok, [`[indexnow] kihagyva: ${kod}`]);
  }
  assert.equal(indexNowKihagyas(be()), null);
});

test('KM-25 a failure never throws: a thrown fetch, a timeout and a 500 each become a result with a code', async () => {
  const dob = await csendben(() => indexNowPing(be({ fetch: stub(new TypeError('fetch failed')).f })));
  assert.deepEqual(dob.e, { kuldve: true, hiba: 'TypeError', urlSzam: 2 });
  const lassu = (async (_u: string | URL | Request, init?: RequestInit) =>
    new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)))) as typeof fetch;
  const ido = await csendben(() => indexNowPing(be({ fetch: lassu, idokorlatMs: 20 })));
  assert.deepEqual(ido.e, { kuldve: true, hiba: 'TimeoutError', urlSzam: 2 });
  const otszaz = await csendben(() => indexNowPing(be({ fetch: stub(500).f })));
  assert.deepEqual(otszaz.e, { kuldve: true, status: 500, elfogadva: false, urlSzam: 2 });
  assert.match(otszaz.sorok[0]!, /WARNING ping: HTTP 500, 2 URL/);
  const elfogad = await csendben(() => indexNowPing(be({ fetch: stub(202).f })));
  assert.equal(elfogad.e.kuldve && 'elfogadva' in elfogad.e && elfogad.e.elfogadva, true);
});

test('VPS-IN-01 a VPS deploy (SITE_ENV, no VERCEL_ENV) is not a local run; without either it is', () => {
  const alap = { urlok: ['https://pelda.hu/'], siteUrl: 'https://pelda.hu', demo: false, allapot: 'elo' as const };
  assert.equal(indexNowKihagyas({ ...alap, env: { STUDIO_TAR_WEBHOOK_SECRET: 'teszt-titok-0123456789', SITE_ENV: 'production' } }), null);
  assert.equal(indexNowKihagyas({ ...alap, env: { STUDIO_TAR_WEBHOOK_SECRET: 'teszt-titok-0123456789' } }), 'helyi');
});
