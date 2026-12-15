import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resolveCopy } from '../copy-resolver.ts';
import type { Nyitvatartas } from '../oldal/ceg.ts';
import { cegHibaMezoCimke, cegHibakSzoveg, type CegFordito } from './ceg-hiba-cimke.ts';

const tHu: CegFordito = (kulcs, valtozok) => resolveCopy(kulcs, valtozok, 'hu');
const tEn: CegFordito = (kulcs, valtozok) => resolveCopy(kulcs, valtozok, 'en');

const NYITVA: readonly Nyitvatartas[] = [
  { napok: ['hetfo'], nyit: '25:99', zar: '' },
  { napok: ['kedd', 'szerda'], nyit: '17:00', zar: '08:00' },
];

test('BH-19: opening-hours error paths map to localized day open/close labels instead of nyitvatartas[0].nyit', () => {
  assert.equal(cegHibaMezoCimke('nyitvatartas[0].nyit', NYITVA, tHu), 'Hétfő nyitás');
  assert.equal(cegHibaMezoCimke('nyitvatartas[0].zar', NYITVA, tHu), 'Hétfő zárás');
  assert.equal(cegHibaMezoCimke('nyitvatartas[1]', NYITVA, tHu), 'nyitvatartás (Kedd, Szerda)');
  assert.equal(cegHibaMezoCimke('nyitvatartas[0].nyit', NYITVA, tEn), 'Monday opening time');
  assert.equal(cegHibaMezoCimke('nyitvatartas[0].zar', NYITVA, tEn), 'Monday closing time');
});

test('BH-19: subfields, indexed lists, and top-level fields map to readable labels without raw JSON paths', () => {
  assert.equal(cegHibaMezoCimke('email', NYITVA, tHu), 'e-mail');
  assert.equal(cegHibaMezoCimke('szekhely.iranyitoszam', NYITVA, tHu), 'Irányítószám');
  assert.equal(cegHibaMezoCimke('szekhely.telepules', NYITVA, tHu), 'Település');
  assert.equal(cegHibaMezoCimke('szekhely.utca', NYITVA, tHu), 'Utca, házszám');
  assert.equal(cegHibaMezoCimke('profilok[0]', NYITVA, tHu), 'profilok (#1)');
  assert.equal(cegHibaMezoCimke('terulet[2]', NYITVA, tHu), 'terület (#3)');
  assert.equal(cegHibaMezoCimke('szolgaltatasok[0].hu', NYITVA, tHu), 'Szolgáltatások (#1)');
  assert.equal(cegHibaMezoCimke('ismeretlen', NYITVA, tHu), 'ismeretlen');
});

test('BH-19: cegHibakSzoveg formats the complete Studio validation message without array indices', () => {
  const msg = cegHibakSzoveg(
    [
      { mezo: 'nyitvatartas[0].nyit', uzenet: 'ÓÓ:PP alakú időpont kell (pl. 08:00)' },
      { mezo: 'nyitvatartas[0].zar', uzenet: 'ÓÓ:PP alakú időpont kell (pl. 17:00; éjfélkor 24:00)' },
    ],
    NYITVA,
    tHu,
  );
  assert.match(msg, /Hétfő nyitás/);
  assert.match(msg, /Hétfő zárás/);
  assert.equal(msg.includes('nyitvatartas[0]'), false);
});
