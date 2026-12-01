import assert from 'node:assert/strict';
import { test } from 'node:test';

import { defaultMetadata } from './default-metadata.ts';

test('DM-01 a sample title becomes the site name, a sample description empty; real values stay', () => {
  assert.deepEqual(defaultMetadata({ title: 'MINTA: Mintakert kezdőlap | Mintakert', description: 'MINTA: egy-két mondat a cégről a keresőknek.', siteName: 'Mintakert' }), { title: 'Mintakert', description: '' });
  assert.deepEqual(defaultMetadata({ title: 'Kertépítés Budán | Mintakert', description: 'Kertépítés és kertfenntartás.', siteName: 'Mintakert' }), { title: 'Kertépítés Budán | Mintakert', description: 'Kertépítés és kertfenntartás.' });
});
