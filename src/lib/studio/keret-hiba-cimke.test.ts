import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resolveCopy } from '../copy-resolver.ts';
import { changedFrameFields, keretHibaMezoCimke, keretHibakSzoveg, type KeretFordito } from './keret-hiba-cimke.ts';

const tHu: KeretFordito = (kulcs, valtozok) => resolveCopy(kulcs, valtozok, 'hu');
const tEn: KeretFordito = (kulcs, valtozok) => resolveCopy(kulcs, valtozok, 'en');

test('BH-21: site-frame error paths map to localized labels instead of savbar.link.href / lablec.linkek[0].href', () => {
  assert.equal(keretHibaMezoCimke('savbar.link.href', tHu), 'Sáv az oldal tetején — Link célja (/út vagy https://…)');
  assert.equal(keretHibaMezoCimke('savbar.szoveg', tHu), 'Sáv az oldal tetején — Szöveg');
  assert.equal(keretHibaMezoCimke('lablec.linkek[0].href', tHu), 'Lábléc (#1) — Cél');
  assert.equal(keretHibaMezoCimke('notFound.links[1].cimke', tHu), 'A 404 oldal (#2) — Felirat');
  assert.equal(keretHibaMezoCimke('redirects.list[0].from', tHu), 'Átirányítások (#1)');
  assert.equal(keretHibaMezoCimke('savbar.link.href', tEn), 'Bar at the top of the page — Link target (/path or https://…)');
  assert.equal(keretHibaMezoCimke('ismeretlen', tHu), 'ismeretlen');
});

test('BH-21: keretHibakSzoveg formats the complete Studio validation message without raw JSON paths', () => {
  const msg = keretHibakSzoveg(
    [{ mezo: 'savbar.link.href', uzenet: 'csak https-cím lehet külső cél' }],
    tHu,
  );
  assert.match(msg, /Sáv az oldal tetején/);
  assert.equal(msg.includes('savbar.link.href'), false);
});

test('BH-17: changedFrameFields lists only the paths that differ between published and draft frames', () => {
  const published = {
    v: 1 as const,
    savbar: { szoveg: 'Régi sáv' },
    lablec: { szoveg: 'Marad' },
  };
  const draft = {
    v: 1 as const,
    savbar: { szoveg: 'Új sáv' },
    lablec: { szoveg: 'Marad' },
    fejlec: { gomb: 'Ajánlatkérés' },
  };
  assert.deepEqual(changedFrameFields(published, draft), ['savbar.szoveg', 'fejlec.gomb']);
  assert.deepEqual(changedFrameFields(published, published), []);
});
