import assert from 'node:assert/strict';
import { test } from 'node:test';

import { szamlaloAllapot } from './mezo-szamlalo.ts';
import { resolveCopy } from '../copy-resolver.ts';

// A Studio-mező számlálója semleges kereteken (`hosted-tenants` 3.3).

test('SZL-1 keret nélkül nincs számláló', () => {
  assert.equal(szamlaloAllapot('bármi', null), null);
  assert.equal(szamlaloAllapot('bármi', { stilus: 'x' }), null);
});

test('SZL-2 a kereten belül: szám/határ, nem túllépve', () => {
  const a = szamlaloAllapot('Rövid', { maxKarakter: 10 });
  assert.deepEqual([a?.szoveg, a?.tullepve], ['5/10', false]);
});

test('SZL-3 túllépés: figyelmeztető állapot, a kockázat a title-ben', () => {
  const a = szamlaloAllapot('Ez bizony túl hosszú', { maxKarakter: 10, utkozes: 'két sorba törik' });
  assert.equal(a?.tullepve, true);
  assert.equal(a?.szoveg, '20/10');
  assert.match(String(a?.cim), /két sorba törik/);
});

test('SZL-4 tiltott törés: a jelvény mutatja (↵), a karakterszám a törést nem számolja', () => {
  const a = szamlaloAllapot('Ide\nki', { maxKarakter: 8, sortores: 'tilos' });
  assert.deepEqual([a?.szoveg, a?.tullepve], ['5/8 · ↵', true]);
});

test('SZL-5 maxSor: törésnél a sorok száma is látszik', () => {
  const a = szamlaloAllapot('egy\nkettő\nhárom', { maxKarakter: 40, maxSor: 2, sortores: 'megengedett' });
  assert.deepEqual([a?.szoveg, a?.tullepve], ['13/40 · 3/2 sor', true]);
});

test('FIELD-COUNTER-EN: the title is English with a translator, and the Hungarian is pinned byte for byte', () => {
  const keret = { maxKarakter: 10, sortores: 'tilos', maxSor: 2, utkozes: 'levágódik' } as never;
  const hu = szamlaloAllapot('tizenegy karakter\nmásik', keret);
  assert.ok(hu);
  assert.equal(hu.cim, 'Keret: legfeljebb 10 karakter (most 22), sortörés nélkül, legfeljebb 2 sor. Ha túllépi: levágódik. Figyelmeztetés, nem tiltás.');
  const en = szamlaloAllapot('tizenegy karakter\nmásik', keret, (key, vars) => resolveCopy(`studio.fieldCounter.${key}`, vars ?? {}, 'en'));
  assert.ok(en);
  assert.equal(en.cim, 'Limit: at most 10 characters (now 22), no line breaks, at most 2 lines. If exceeded: levágódik. A warning, not a ban.');
  assert.match(en.szoveg, /2\/2 lines$/);
  assert.equal(szamlaloAllapot('x', { sortores: 'tilos' } as never, (key, vars) => resolveCopy(`studio.fieldCounter.${key}`, vars ?? {}, 'en'))!.szoveg, 'one line');
});
