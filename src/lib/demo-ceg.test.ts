import assert from 'node:assert/strict';
import { test } from 'node:test';

import { demoCegAktiv, demoNoindex, demoSav } from './demo-ceg.ts';
import type { DemoCeg } from './tenant-szerzodes.ts';

const ADAT: DemoCeg = {
  szoveg: { hu: 'Demó cég: kitalált.', en: 'Demo company: invented.' } as DemoCeg['szoveg'],
  link: { href: 'https://pelda.test/', cimke: { hu: 'pelda.test', en: 'pelda.test (en)' } as DemoCeg['szoveg'] },
};

test('DC-04 rendes cég: nincs sáv, nincs noindex', () => {
  // ⚠ Kifejezett `null`, nem a fa saját bérlője: ez a teszt minden bérlő fájában fut, és egy demó-bérlőn
  // a fa saját adata épp demó-cég — a régi alak ott pirosat adott (mérve 2026-11-06).
  assert.equal(demoCegAktiv(null), false);
  assert.equal(demoNoindex(null), false);
  assert.equal(demoSav('hu', null), null);
});

test('DC-06: a demó-cég alapból noindex; `indexelheto: true`-val a sáv marad, a noindex nem', () => {
  assert.equal(demoNoindex(ADAT), true);
  assert.equal(demoNoindex({ ...ADAT, indexelheto: false }), true);
  const indexelheto: DemoCeg = { ...ADAT, indexelheto: true };
  assert.equal(demoNoindex(indexelheto), false);
  assert.equal(demoCegAktiv(indexelheto), true);
  assert.equal(demoSav('hu', indexelheto)?.szoveg, 'Demó cég: kitalált.');
});

test('DC-05 demó-cégnél a sáv a kért nyelven, ismeretlen nyelven az első szöveggel', () => {
  assert.equal(demoCegAktiv(ADAT), true);
  assert.deepEqual(demoSav('en', ADAT), { szoveg: 'Demo company: invented.', link: { href: 'https://pelda.test/', cimke: 'pelda.test (en)' } });
  assert.equal(demoSav('de', ADAT)?.szoveg, 'Demó cég: kitalált.');
  assert.equal(demoSav('hu', { ...ADAT, link: null })?.link, null);
});
