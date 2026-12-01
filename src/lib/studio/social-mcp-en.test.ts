import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emlekeztetoIdo, kepValasztas, masolasValaszKi } from './social-mcp.ts';

const HU_ACCENT = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;

test('SOCIAL-MCP-EN: the image-choice refusals, the reminder time and the dropped-image warning follow lang, Hungarian pinned', () => {
  const ketto = kepValasztas({ kep: 'a', kepek: ['b'] }, 'hu') as { message: string };
  assert.equal(ketto.message, 'A kep és a kepek mező közül csak az egyiket lehet megadni. Semmi nem íródott.');
  const egyik = kepValasztas({}, 'hu') as { message: string };
  assert.equal(egyik.message, 'Nincs megadva kép. Semmi nem íródott.');
  assert.equal((kepValasztas({ kep: 'a', kepek: ['b'] }, 'en') as { message: string }).message, 'Only one of kep and kepek may be given. Nothing was written.');
  assert.equal((kepValasztas({}, 'en') as { message: string }).message, 'No image given. Nothing was written.');

  const ido = { utc: '2026-11-13T17:00:00.000Z', helyi: '2026. november 13. 18:00' };
  assert.equal(emlekeztetoIdo(ido, 'hu'), '2026. november 13., péntek 18:00, budapesti idő');
  assert.equal(emlekeztetoIdo({ utc: '2026-11-13T17:00:00.000Z', helyi: '2026-11-13 18:00' }, 'en'), '2026-11-13, Friday 18:00, Budapest time');

  const v = { ok: true, forras: 'x', kimaradt: [1, 2], poszt: { id: 'p' }, elonezet: {}, findings: [], blokkolo: [], tervAzonosito: 't', lejart: false } as never;
  const hu = masolasValaszKi(v, '', 'hu') as { figyelmeztetesek?: { message: string }[]; warnings?: { message: string }[] };
  const huMsgs = JSON.stringify(hu);
  assert.match(huMsgs, /Az 1\. kép már nincs a Studio tárában, ezért kimaradt a másolatból\./);
  assert.match(huMsgs, /A 2\. kép már nincs a Studio tárában, ezért kimaradt a másolatból\./);
  const enMsgs = JSON.stringify(masolasValaszKi(v, '', 'en'));
  assert.match(enMsgs, /Image 1 is no longer in the Studio store and was omitted from the copy\./);
  assert.doesNotMatch(enMsgs.replace(/"nextStep":"[^"]*"/g, ''), HU_ACCENT);
});
