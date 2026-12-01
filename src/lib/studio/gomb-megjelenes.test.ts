import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ALAP_GOMB_MEGJELENES,
  gombMegjelenesKulcs,
  irGombMegjelenes,
  olvasGombMegjelenes,
} from './gomb-megjelenes.ts';

// SELFTEST — a műveletsáv gomb-megjelenése (tulajdonosi kérés, 2026-09-26).

function tarolo() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

const dobo = {
  getItem: (): string | null => {
    throw new Error('SecurityError');
  },
  setItem: (): void => {
    throw new Error('QuotaExceededError');
  },
};

test('GM beállítás nélkül az alap: ikon és szöveg', () => {
  assert.equal(ALAP_GOMB_MEGJELENES, 'ikon-szoveg');
  assert.equal(olvasGombMegjelenes(tarolo(), 'agent'), 'ikon-szoveg');
  assert.equal(olvasGombMegjelenes(null, 'szerkeszto'), 'ikon-szoveg');
});

test('GM a választás visszaolvasható, és NÉZETENKÉNT külön él', () => {
  const t = tarolo();
  assert.equal(irGombMegjelenes(t, 'agent', 'ikon'), true);
  assert.equal(olvasGombMegjelenes(t, 'agent'), 'ikon');
  assert.equal(olvasGombMegjelenes(t, 'szerkeszto'), 'ikon-szoveg', 'az agent-nézet választása átszivárgott');
  assert.equal(t.m.get(gombMegjelenesKulcs('agent')), 'ikon');
});

test('GM érvénytelen tárolt érték és érvénytelen írás → alap, nem hamis mód', () => {
  const t = tarolo();
  t.m.set(gombMegjelenesKulcs('agent'), 'nagy-ikon');
  assert.equal(olvasGombMegjelenes(t, 'agent'), 'ikon-szoveg');
  assert.equal(irGombMegjelenes(t, 'agent', 'nagy-ikon' as never), false);
  assert.equal(t.m.get(gombMegjelenesKulcs('agent')), 'nagy-ikon', 'az érvénytelen írás felülírta a tárat');
});

test('GM dobó tárolás (privát ablak): olvasás alapot ad, írás false-t — egyik sem dob', () => {
  assert.equal(olvasGombMegjelenes(dobo, 'agent'), 'ikon-szoveg');
  assert.equal(irGombMegjelenes(dobo, 'agent', 'ikon'), false);
});
