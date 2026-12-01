import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { test } from 'node:test';

import {
  boritekAlair,
  indexNowKerdesEllenoriz,
  KerdesElutasitva,
  kerdesEllenoriz,
  konzolKulcsok,
  konzolValasz,
  konzolValaszV2,
  KONZOL_KULCSOK_ENV,
  MAX_INDEXNOW_TETEL,
} from './konzol-kerdes.ts';

// SELFTEST — `first-run-in-desktop` 6.1, design D6a: the console's signed status query, as the Studio verifies it.

const MOST = new Date('2026-10-28T10:00:00.000Z');

function kulcspar() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const nyers = publicKey.export({ format: 'der', type: 'spki' }).subarray(12);
  return { privateKey, pub: Buffer.from(nyers).toString('base64url') };
}
const K = kulcspar();
const MASIK = kulcspar();
const kulcsok = konzolKulcsok({ [KONZOL_KULCSOK_ENV]: JSON.stringify({ 'konzol-2026-10': K.pub }) })!;

const boritek = (payload: object | string, o: { kid?: string; kulcs?: typeof K.privateKey; sig?: string } = {}) => {
  const p = Buffer.from(typeof payload === 'string' ? payload : JSON.stringify(payload));
  const sig = o.sig ?? sign(null, p, o.kulcs ?? K.privateKey).toString('base64url');
  return new TextEncoder().encode(JSON.stringify({ kid: o.kid ?? 'konzol-2026-10', payload: p.toString('base64url'), sig }));
};
const KERDES = { type: 'site-status', v: 1, berloId: 'kavezo', issuedAt: MOST.toISOString() };
const kod = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof KerdesElutasitva ? e.kod : `más hiba: ${(e as Error).message}`;
  }
  return 'átment';
};

test('a valid query from a trusted key passes and names its kid', () => {
  assert.deepEqual(kerdesEllenoriz(boritek(KERDES), kulcsok, 'kavezo', MOST), { kid: 'konzol-2026-10', v: 1 });
  // `kereshetoseg-uzem` D3: v2 asks for the score too
  assert.deepEqual(kerdesEllenoriz(boritek({ ...KERDES, v: 2 }), kulcsok, 'kavezo', MOST), { kid: 'konzol-2026-10', v: 2 });
});

test('an unknown kid and a signature by another key are both refused as unauthorised', () => {
  assert.equal(kod(() => kerdesEllenoriz(boritek(KERDES, { kid: 'idegen' }), kulcsok, 'kavezo', MOST)), 'kulcs');
  assert.equal(kod(() => kerdesEllenoriz(boritek(KERDES, { kulcs: MASIK.privateKey }), kulcsok, 'kavezo', MOST)), 'alairas');
  assert.equal(kod(() => kerdesEllenoriz(boritek(KERDES, { sig: 'AAAA' }), kulcsok, 'kavezo', MOST)), 'alairas');
});

test('the payload is closed, of the one type, for this tenant, within five minutes', () => {
  assert.equal(kod(() => kerdesEllenoriz(boritek({ ...KERDES, extra: 1 }), kulcsok, 'kavezo', MOST)), 'payload');
  assert.equal(kod(() => kerdesEllenoriz(boritek({ ...KERDES, type: 'tenant-status' }), kulcsok, 'kavezo', MOST)), 'payload');
  assert.equal(kod(() => kerdesEllenoriz(boritek({ ...KERDES, v: 3 }), kulcsok, 'kavezo', MOST)), 'payload');
  assert.equal(kod(() => kerdesEllenoriz(boritek({ ...KERDES, v: '2' }), kulcsok, 'kavezo', MOST)), 'payload');
  assert.equal(kod(() => kerdesEllenoriz(boritek('nem json'), kulcsok, 'kavezo', MOST)), 'payload');
  assert.equal(kod(() => kerdesEllenoriz(boritek(KERDES), kulcsok, 'masik-berlo', MOST)), 'berlo');
  assert.equal(kod(() => kerdesEllenoriz(boritek({ ...KERDES, issuedAt: '2026-10-28T09:54:00.000Z' }), kulcsok, 'kavezo', MOST)), 'ido');
  assert.equal(kod(() => kerdesEllenoriz(boritek({ ...KERDES, issuedAt: 'tegnap' }), kulcsok, 'kavezo', MOST)), 'ido');
});

test('a malformed envelope is refused before any key is looked at', () => {
  assert.equal(kod(() => kerdesEllenoriz(new TextEncoder().encode('{"kid":"konzol-2026-10"}'), kulcsok, 'kavezo', MOST)), 'boritek');
  assert.equal(kod(() => kerdesEllenoriz(new TextEncoder().encode('nem json'), kulcsok, 'kavezo', MOST)), 'boritek');
  assert.equal(kod(() => kerdesEllenoriz(new Uint8Array(5000), kulcsok, 'kavezo', MOST)), 'boritek');
});

test('the refusal never echoes the request', () => {
  try {
    kerdesEllenoriz(boritek({ ...KERDES, berloId: 'titkos-berlo' }), kulcsok, 'kavezo', MOST);
    assert.fail('át kellett volna menjen?');
  } catch (e) {
    assert.ok(!(e as Error).message.includes('titkos-berlo'), (e as Error).message);
  }
});

test('the keys: absent or unusable env → null; a bad entry is skipped, a good one kept', () => {
  const csendben = <T>(f: () => T) => {
    const w = console.warn;
    console.warn = () => {};
    try {
      return f();
    } finally {
      console.warn = w;
    }
  };
  assert.equal(konzolKulcsok({}), null);
  assert.equal(csendben(() => konzolKulcsok({ [KONZOL_KULCSOK_ENV]: 'nem json' })), null);
  assert.equal(csendben(() => konzolKulcsok({ [KONZOL_KULCSOK_ENV]: JSON.stringify({ rossz: 'AAAA' }) })), null);
  const k = csendben(() => konzolKulcsok({ [KONZOL_KULCSOK_ENV]: JSON.stringify({ rossz: 'AAAA', 'konzol-2026-10': K.pub }) }))!;
  assert.deepEqual(Object.keys(k), ['konzol-2026-10']);
});

test('the answer holds exactly the three values', () => {
  assert.deepEqual(konzolValasz({ v: 1, allapot: 'epul' }), { allapot: 'epul', elesitve: null, elsoKapcsolat: null });
  assert.deepEqual(Object.keys(konzolValasz({ v: 1, allapot: 'elo', elesitve: '2026-10-28T09:00:00.000Z', elsoKapcsolat: '2026-10-27T20:00:00.000Z' })).sort(), ['allapot', 'elesitve', 'elsoKapcsolat']);
});

test('the v2 answer: the three values, the version and the score, exactly these keys', () => {
  const v = konzolValaszV2({ v: 1, allapot: 'elo', elesitve: '2026-10-28T09:00:00.000Z' }, { pont: 91, merve: MOST.toISOString(), hibas: ['jsonld-sameas'] });
  assert.deepEqual(Object.keys(v).sort(), ['allapot', 'elesitve', 'elsoKapcsolat', 'kereshetoseg', 'v']);
  assert.equal(v.v, 2);
  assert.deepEqual(v.kereshetoseg, { pont: 91, merve: MOST.toISOString(), hibas: ['jsonld-sameas'] });
});

/* ── `kereshetoseg-uzem` D1: the operator's `indexnow` request ──────────────────────────────────────────────── */

const INDEXNOW = { type: 'indexnow', v: 1, berloId: 'kavezo', issuedAt: MOST.toISOString(), lapok: ['landing', 'szolgaltatasok/kert'], cikkek: ['nyitas-2026'] };

test('KU-01 an indexnow request from a trusted key passes, with its slugs deduplicated', () => {
  assert.deepEqual(indexNowKerdesEllenoriz(boritek({ ...INDEXNOW, lapok: ['landing', 'landing'] }), kulcsok, 'kavezo', MOST), {
    kid: 'konzol-2026-10',
    lapok: ['landing'],
    cikkek: ['nyitas-2026'],
  });
  // the signer the operator step uses produces an envelope this verifier accepts
  const b = new TextEncoder().encode(boritekAlair(INDEXNOW, 'konzol-2026-10', K.privateKey));
  assert.deepEqual(indexNowKerdesEllenoriz(b, kulcsok, 'kavezo', MOST).lapok, ['landing', 'szolgaltatasok/kert']);
});

test('KU-02 the two payloads never cross: a status query is not an indexnow request, and the reverse', () => {
  assert.equal(kod(() => indexNowKerdesEllenoriz(boritek(KERDES), kulcsok, 'kavezo', MOST)), 'payload');
  assert.equal(kod(() => kerdesEllenoriz(boritek(INDEXNOW), kulcsok, 'kavezo', MOST)), 'payload');
  assert.equal(kod(() => indexNowKerdesEllenoriz(boritek({ ...INDEXNOW, type: 'site-status' }), kulcsok, 'kavezo', MOST)), 'payload');
});

test('KU-03 the indexnow payload is closed: slugs only, at most 50 each, at least one, no extra key', () => {
  const tul = Array.from({ length: MAX_INDEXNOW_TETEL + 1 }, (_, i) => `lap-${i}`);
  for (const rossz of [
    { ...INDEXNOW, lapok: ['https://www.pelda.hu/rolunk/'] },
    { ...INDEXNOW, lapok: ['/rolunk'] },
    { ...INDEXNOW, lapok: ['Rolunk'] },
    { ...INDEXNOW, cikkek: ['a/b'] },
    { ...INDEXNOW, lapok: tul },
    { ...INDEXNOW, lapok: [], cikkek: [] },
    { ...INDEXNOW, lapok: 'landing' },
    { ...INDEXNOW, extra: true },
    { ...INDEXNOW, v: 2 },
  ]) {
    assert.equal(kod(() => indexNowKerdesEllenoriz(boritek(rossz), kulcsok, 'kavezo', MOST)), 'payload', JSON.stringify(rossz).slice(0, 80));
  }
  assert.equal(kod(() => indexNowKerdesEllenoriz(boritek(INDEXNOW, { kid: 'idegen' }), kulcsok, 'kavezo', MOST)), 'kulcs');
  assert.equal(kod(() => indexNowKerdesEllenoriz(boritek(INDEXNOW), kulcsok, 'masik', MOST)), 'berlo');
  assert.equal(kod(() => indexNowKerdesEllenoriz(boritek({ ...INDEXNOW, issuedAt: '2026-10-28T09:50:00.000Z' }), kulcsok, 'kavezo', MOST)), 'ido');
});

test('KU-04 fifty pages of each kind fit in the indexnow envelope, which the status route would refuse as too big', () => {
  const lapok = Array.from({ length: MAX_INDEXNOW_TETEL }, (_, i) => `szolgaltatasok/egy-hosszabb-lapnev-${i}`);
  const cikkek = Array.from({ length: MAX_INDEXNOW_TETEL }, (_, i) => `egy-hosszabb-cikk-szlug-${i}`);
  const b = boritek({ ...INDEXNOW, lapok, cikkek });
  assert.ok(b.length > 4096, `${b.length} bájt`);
  assert.equal(indexNowKerdesEllenoriz(b, kulcsok, 'kavezo', MOST).lapok.length, MAX_INDEXNOW_TETEL);
});
