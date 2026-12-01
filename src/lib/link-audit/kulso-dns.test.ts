import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { LookupAddress } from 'node:dns';

import { BLOCKED_ADDRESS_CODE, BlockedAddressError, blockedAddress, guardedFetch, guardedLookup } from './kulso-dns.ts';
import { ellenorizKulsoUrl, tiltottHost } from './kulso.ts';

// SELFTEST — the external link check refuses a name that RESOLVES to a non-public address. Offline: the
// resolver is a stub, and the only server is on loopback, reached through the `blocked` seam.

const resolver = (table: Record<string, string[]>) => (host: string, cb: (err: NodeJS.ErrnoException | null, a: LookupAddress[]) => void) => {
  const ips = table[host];
  if (!ips) return cb(Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }), []);
  cb(null, ips.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })));
};

test('DNS-01 blockedAddress: private, loopback, link-local, CGNAT, multicast, mapped and NAT64 forms are blocked; public unicast passes', () => {
  for (const ip of [
    '10.0.0.5', '127.0.0.1', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.1.1', '100.64.0.1', '0.0.0.0',
    '224.0.0.1', '255.255.255.255', '198.18.0.1', '::1', '::', 'fd00::1', 'fc00::1', 'fe80::1', 'ff02::1',
    '::ffff:10.0.0.5', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a9fe:a9fe', '64:ff9b::a00:5', 'not-an-ip',
  ]) assert.equal(blockedAddress(ip), true, ip);
  for (const ip of ['93.184.216.34', '1.1.1.1', '172.32.0.1', '100.128.0.1', '2606:4700:4700::1111', '::ffff:93.184.216.34']) {
    assert.equal(blockedAddress(ip), false, ip);
  }
});

test('DNS-02 guardedLookup refuses when ANY resolved address is blocked, and answers in the shape asked for', async () => {
  const look = guardedLookup(resolver({ 'mixed.example': ['93.184.216.34', '10.0.0.5'], 'pub.example': ['93.184.216.34', '2606:4700:4700::1111'] }));
  const ask = (host: string, opts: object) =>
    new Promise<{ err: NodeJS.ErrnoException | null; address: unknown; family?: number }>((ok) =>
      look(host, opts, (err, address, family) => ok({ err, address, family })),
    );
  const mixed = await ask('mixed.example', {});
  assert.ok(mixed.err instanceof BlockedAddressError);
  assert.equal(mixed.err.code, BLOCKED_ADDRESS_CODE);
  assert.doesNotMatch(mixed.err.message, /10\.0\.0\.5/, 'the resolved address is not echoed');
  assert.deepEqual(await ask('pub.example', {}), { err: null, address: '93.184.216.34', family: 4 });
  assert.deepEqual(await ask('pub.example', { family: 6 }), { err: null, address: '2606:4700:4700::1111', family: 6 });
  const all = await ask('pub.example', { all: true });
  assert.equal(all.err, null);
  assert.equal((all.address as LookupAddress[]).length, 2);
  assert.equal((await ask('missing.example', {})).err?.code, 'ENOTFOUND');
});

test('DNS-03 guardedFetch connects to the address the guard checked: status and location only, no body', async () => {
  const server = createServer((req, res) => {
    if (req.url === '/move') {
      res.writeHead(301, { location: 'https://elsewhere.example/' });
      return res.end('moved');
    }
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('secret body');
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const { port } = server.address() as AddressInfo;
  try {
    // the name resolves to loopback; the `blocked` seam lets loopback through so the connection can be observed
    const f = guardedFetch(resolver({ 'site.example': ['127.0.0.1'] }), () => false);
    const r = await f(`http://site.example:${port}/`, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
    assert.equal(r.status, 200);
    assert.equal(r.body, null, 'the body is never handed back');
    const m = await f(`http://site.example:${port}/move`, { method: 'GET', headers: { range: 'bytes=0-0' } });
    assert.equal(m.status, 301);
    assert.equal(m.headers.get('location'), 'https://elsewhere.example/');
    // with the production guard, the same name is refused before any connection
    await assert.rejects(guardedFetch(resolver({ 'site.example': ['127.0.0.1'] }))(`http://site.example:${port}/`), (e: unknown) => (e as { code?: string }).code === BLOCKED_ADDRESS_CODE);
  } finally {
    await new Promise<void>((ok) => server.close(() => ok()));
  }
});

test('DNS-04 the external check reports a public name that resolves privately as blokkolt-host, and on a redirect hop too', async () => {
  const f = guardedFetch(resolver({ 'intranet.example': ['10.0.0.5'], 'metadata.example': ['169.254.169.254'] }));
  const r = await ellenorizKulsoUrl('https://intranet.example/', { fetchImpl: f, gyorsitotar: false });
  assert.equal(r.allapot, 'blokkolt-host');
  assert.equal(r.status, null);

  // a public first hop whose Location names a privately resolving host: the hop is refused the same way
  const hops = (async (u: URL | string, init?: RequestInit) => {
    if (String(u) === 'https://public.example/') return new Response(null, { status: 302, headers: { location: 'https://metadata.example/' } });
    return f(u, init);
  }) as typeof fetch;
  const r2 = await ellenorizKulsoUrl('https://public.example/', { fetchImpl: hops, gyorsitotar: false });
  assert.equal(r2.allapot, 'blokkolt-host');
  assert.deepEqual(r2.atiranyitasok.map((a) => a.hova), ['https://metadata.example/']);
});

test('DNS-05 IP literals (no lookup happens for them) are refused by guardedFetch and by tiltottHost alike; 6to4 and Teredo too', async () => {
  let resolved = 0;
  const f = guardedFetch((h, cb) => {
    resolved++;
    cb(null, [{ address: '93.184.216.34', family: 4 }]);
  });
  for (const u of ['http://[::7f00:1]/', 'http://[64:ff9b::a9fe:a9fe]/', 'http://[fec0::1]/', 'http://192.0.0.170/', 'http://[2002:a9fe:a9fe::1]/', 'http://127.0.0.1:1/']) {
    await assert.rejects(f(u), (e: unknown) => (e as { code?: string }).code === BLOCKED_ADDRESS_CODE, u);
    const r = await ellenorizKulsoUrl(u, { fetchImpl: f, gyorsitotar: false });
    assert.equal(r.allapot, 'blokkolt-host', u);
  }
  assert.equal(resolved, 0, 'no resolver call for a literal');
  for (const h of ['[::7f00:1]', '[64:ff9b::a9fe:a9fe]', '[fec0::1]', '[ff02::1]', '192.0.0.170', '198.18.0.1', '255.255.255.255', '2002:a9fe:a9fe::1', '2001::1']) {
    assert.equal(tiltottHost(h), true, h);
  }
  assert.equal(tiltottHost('[2606:4700:4700::1111]'), false);
});

test('DNS-06 a network failure is reported as a closed code, never the socket message', async () => {
  const f = (async () => {
    throw Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('connect ECONNREFUSED 93.184.216.34:443 - Local (0.0.0.0:51234)'), { code: 'ECONNREFUSED' }) });
  }) as typeof fetch;
  const r = await ellenorizKulsoUrl('https://down.example/', { fetchImpl: f, gyorsitotar: false });
  assert.equal(r.allapot, 'halozati-hiba');
  assert.equal(r.hiba, 'ECONNREFUSED');
  const g = (async () => {
    throw new Error('something with 10.1.2.3 inside');
  }) as typeof fetch;
  assert.equal((await ellenorizKulsoUrl('https://odd.example/', { fetchImpl: g, gyorsitotar: false })).hiba, 'network error');
});
