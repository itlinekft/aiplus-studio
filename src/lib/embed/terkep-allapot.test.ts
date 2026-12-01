// `map-embed` D3/D5: what a stored `embed` renders as. Invented addresses only.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { terkepAllapot } from './terkep-allapot.ts';

test('a valid address renders the loader with the canonical src', () => {
  assert.deepEqual(terkepAllapot('https://www.openstreetmap.org/export/embed.html?bbox=19.0,47.4,19.1,47.5'), {
    fajta: 'terkep',
    provider: 'openstreetmap',
    src: 'https://www.openstreetmap.org/export/embed.html?bbox=19.0%2C47.4%2C19.1%2C47.5',
  });
});

test('no value, an empty value or a non-string: no map, the picture stays', () => {
  for (const x of [undefined, null, '', '  ', 42, {}]) assert.deepEqual(terkepAllapot(x), { fajta: 'nincs' });
});

test('an unchecked value is never framed', () => {
  assert.deepEqual(terkepAllapot('https://evil.example/x'), { fajta: 'hibas', reason: 'nem_engedett_szolgaltato' });
});
