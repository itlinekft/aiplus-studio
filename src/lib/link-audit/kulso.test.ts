import assert from 'node:assert/strict';
import { test } from 'node:test';

import { _uritsdKulsoCache, ellenorizKulsoUrl, ellenorizKulsoUrlokat, tiltottHost } from './kulso.ts';

// SELFTEST — `port-audits` 1.3: a külső ellenőrző egy csonk-fetch ellen, internet NÉLKÜL.

type Valasz = { status: number; location?: string };
/** Csonk-fetch: URL+módszer → válasz; minden kérést naplóz. */
function csonk(tabla: Record<string, Valasz | ((m: string) => Valasz) | 'idotullepes'>) {
  const kerdesek: string[] = [];
  const f = (async (u: URL | string, init?: RequestInit) => {
    const url = String(u);
    const m = init?.method ?? 'GET';
    kerdesek.push(`${m} ${url}`);
    const sor = tabla[url];
    if (sor === undefined) throw new TypeError('fetch failed');
    if (sor === 'idotullepes') throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
    const v = typeof sor === 'function' ? sor(m) : sor;
    return new Response(null, { status: v.status, headers: v.location ? { location: v.location } : {} });
  }) as typeof fetch;
  return { f, kerdesek };
}

const opt = (f: typeof fetch) => ({ fetchImpl: f, gyorsitotar: false as const });

test('KULSO HEAD 200 → ok, egyetlen kérés', async () => {
  const s = csonk({ 'https://a.example/': { status: 200 } });
  const r = await ellenorizKulsoUrl('https://a.example/', opt(s.f));
  assert.equal(r.allapot, 'ok');
  assert.equal(r.modszer, 'HEAD');
  assert.deepEqual(s.kerdesek, ['HEAD https://a.example/']);
});

test('KULSO a letiltott HEAD (405) után 1 bájtos GET', async () => {
  const s = csonk({ 'https://a.example/': (m) => ({ status: m === 'HEAD' ? 405 : 206 }) });
  const r = await ellenorizKulsoUrl('https://a.example/', opt(s.f));
  assert.equal(r.allapot, 'ok');
  assert.equal(r.modszer, 'GET-range');
  assert.equal(r.status, 206);
});

test('⚠⚠ KULSO a belső hosztra mutató átirányítás blokkolt-host, és a belső cím NEM kérődik le', async () => {
  const s = csonk({ 'https://a.example/': { status: 302, location: 'http://169.254.169.254/latest/meta-data/' } });
  const r = await ellenorizKulsoUrl('https://a.example/', opt(s.f));
  assert.equal(r.allapot, 'blokkolt-host');
  assert.deepEqual(s.kerdesek, ['HEAD https://a.example/']);
  assert.equal(r.atiranyitasok.length, 1);
});

test('KULSO > 5 ugrás: tul-sok-atiranyitas; 404 → hiba; időtúllépés; hálózati hiba; nem http', async () => {
  const lanc: Record<string, Valasz> = {};
  for (let i = 0; i < 7; i++) lanc[`https://l.example/${i}`] = { status: 301, location: `https://l.example/${i + 1}` };
  assert.equal((await ellenorizKulsoUrl('https://l.example/0', opt(csonk(lanc).f))).allapot, 'tul-sok-atiranyitas');
  assert.equal((await ellenorizKulsoUrl('https://h.example/', opt(csonk({ 'https://h.example/': { status: 404 } }).f))).allapot, 'hiba');
  assert.equal((await ellenorizKulsoUrl('https://t.example/', opt(csonk({ 'https://t.example/': 'idotullepes' }).f))).allapot, 'idotullepes');
  assert.equal((await ellenorizKulsoUrl('https://n.example/', opt(csonk({}).f))).allapot, 'halozati-hiba');
  assert.equal((await ellenorizKulsoUrl('ftp://x.example/', opt(csonk({}).f))).allapot, 'rossz-url');
});

test('KULSO a 24 órás gyorsítótár: a második kör nem kérdez', async () => {
  _uritsdKulsoCache();
  const s = csonk({ 'https://c.example/': { status: 200 } });
  const most = () => new Date('2026-10-17T12:00:00Z');
  await ellenorizKulsoUrlokat(['https://c.example/', 'https://c.example/'], { fetchImpl: s.f, most });
  const masodik = await ellenorizKulsoUrlokat(['https://c.example/'], { fetchImpl: s.f, most });
  assert.equal(s.kerdesek.length, 1, 'a duplikált vagy gyorsítótárazott URL újra kérődött');
  assert.equal(masodik[0].gyorsitotarbol, true);
  _uritsdKulsoCache();
});

test('tiltottHost: loopback, privát, link-local, CGNAT, ULA tiltott; nyilvános cím nem', () => {
  for (const h of ['localhost', 'a.localhost', 'x.internal', '127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '[::1]', 'fd00::1', 'fe80::1', '0.0.0.0']) {
    assert.equal(tiltottHost(h), true, h);
  }
  for (const h of ['example.com', '8.8.8.8', '172.32.0.1', 'fdroid.example']) assert.equal(tiltottHost(h), false, h);
});
