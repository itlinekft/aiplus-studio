import assert from 'node:assert/strict';
import { test } from 'node:test';

import { azonossag } from '../tenant/identity.ts';
import { tenantNevek, tenantSzoveg } from './tenant-nevek.ts';

// `tenant-seams` 5.2 — a képzés egy KITALÁLT bérlőn mérve: a nevek a saját azonosítójából jönnek,
// és egyik sem nevezi meg a telepített bérlőt. ⚠ A kitalált azonosító NEM lehet a telepítetté:
// a studio-core alap-bérlője maga a `pelda` (mérve 2026-10-04 — az utolsó két állítás ott bukott).
// A telepített bérlő BÁJTRA azonos neveit a bérlő-réteg saját tesztje méri (`src/tenant/*.test.ts`).
const MASIK = (azonossag.id as string) === 'kitalalt' ? 'kitalalt-ketto' : 'kitalalt';

test('egy másik bérlő a saját neveit kapja, a telepítettét nem', () => {
  const n = tenantNevek({ id: MASIK, displayName: 'Kitalált' });
  assert.equal(n.contentTag, `${MASIK}-tar`);
  assert.equal(n.cachePrefix, `${MASIK}-tar:`);
  assert.equal(n.studioMcpNev, `${MASIK}-studio`);
  assert.equal(n.publikusMcpNev, `${MASIK}-public`);
  assert.equal(n.toolUtotag, `_${MASIK}`);
  assert.equal(n.symbolKulcs('x'), `${MASIK}.studio.x`);
  assert.ok(n.cegnevTiltott.includes(MASIK));
  assert.ok(!n.cegnevTiltott.includes(azonossag.id), 'a kitalált bérlő tiltólistája a telepített bérlőt nevezi meg');
  assert.ok(!JSON.stringify({ ...n, symbolKulcs: n.symbolKulcs('x') }).includes(azonossag.id));
});

test('a név-alakok a bérlő névelőjével és ragjaival', () => {
  assert.deepEqual(tenantSzoveg({ displayName: 'Példa', nevelo: 'a', nevRol: 'Példáról', nevOn: 'Példán' }), {
    nev: 'Példa',
    azNev: 'a Példa',
    AzNev: 'A Példa',
    AzNevRol: 'A Példáról',
    azNevOn: 'a Példán',
  });
});
