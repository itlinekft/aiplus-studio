import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import {
  torolDraftotHaMentett,
  draftKulcs,
  irjDraftot,
  mentetlenUzenet,
  olvasDraftot,
  tarolasElerheto,
  torolDraftot,
  type DraftTarolo,
} from './draft.ts';

// SELFTEST — `studio-ui` 4.3, 4.4, 4.5.
//
// A tárgy: a draft túléli az újratöltést, a tárolás hiánya NEM töri el a felületet, és
// a felület meg tudja mondani, MELYIK helyzetben van. A harmadik a lényeg: egy csendben
// elnyelt tárolási hiba a szerkesztőt abban a hiszemben hagyná, hogy a munkája megvan.

const LAP = (path = 'megoldasok/proba'): PageDocument => ({
  path,
  template: 'l2-solution',
  allow: [],
  blocks: [{ id: 'faq', type: 'solution-faq', props: { items: [{ q: 'K?', a: 'V.' }] } }],
});

function tarolo(kezdeti: Record<string, string> = {}): DraftTarolo & { adat: Record<string, string> } {
  const adat = { ...kezdeti };
  return {
    adat,
    getItem: (k) => (k in adat ? adat[k] : null),
    setItem: (k, v) => {
      adat[k] = v;
    },
    removeItem: (k) => {
      delete adat[k];
    },
  };
}

/** Privát ablak: az ÍRÁS dob, az olvasás megy. Ez a valódi alakzat. */
const privatAblak: DraftTarolo = {
  getItem: () => null,
  setItem() {
    throw new DOMException('QuotaExceededError', 'QuotaExceededError');
  },
  removeItem() {
    throw new DOMException('QuotaExceededError', 'QuotaExceededError');
  },
};

/** A teljesen tiltott tároló: még az olvasás is dob. */
const tiltott: DraftTarolo = {
  getItem() {
    throw new DOMException('The operation is insecure.', 'SecurityError');
  },
  setItem() {
    throw new DOMException('The operation is insecure.', 'SecurityError');
  },
  removeItem() {
    throw new DOMException('The operation is insecure.', 'SecurityError');
  },
};

test('a draft oda-vissza megy, és a lap túléli az „újratöltést”', () => {
  const t = tarolo();
  assert.equal(irjDraftot(t, LAP(), 'hu'), true);

  const vissza = olvasDraftot(t, 'megoldasok/proba', 'hu');
  assert.notEqual(vissza, null);
  assert.deepEqual(vissza!.dokumentum.blocks, LAP().blocks);
  assert.match(vissza!.mentve, /^\d{4}-\d{2}-\d{2}T/);
});

test('a törlés eldobja — a kimondott mentés után nincs mit visszatölteni', () => {
  const t = tarolo();
  irjDraftot(t, LAP(), 'hu');
  torolDraftot(t, 'megoldasok/proba', 'hu');
  assert.equal(olvasDraftot(t, 'megoldasok/proba', 'hu'), null);
});

// ── 4.4 — a hibatűrés ───────────────────────────────────────────────────────

test('⚠ a PRIVÁT ABLAK (az írás dob) nem töri el a felületet', () => {
  assert.equal(irjDraftot(privatAblak, LAP(), 'hu'), false, 'az írás felszálló hibát adott');
  assert.doesNotThrow(() => olvasDraftot(privatAblak, 'megoldasok/proba', 'hu'));
  assert.doesNotThrow(() => torolDraftot(privatAblak, 'megoldasok/proba', 'hu'));
});

test('⚠ a TELJESEN TILTOTT tároló sem töri el — az olvasás is dobhat', () => {
  assert.equal(olvasDraftot(tiltott, 'megoldasok/proba', 'hu'), null);
  assert.equal(irjDraftot(tiltott, LAP(), 'hu'), false);
  assert.doesNotThrow(() => torolDraftot(tiltott, 'megoldasok/proba', 'hu'));
});

test('a hiányzó tároló (szerver-oldali render) minden műveleten átmegy', () => {
  assert.equal(tarolasElerheto(null), false);
  assert.equal(irjDraftot(undefined, LAP(), 'hu'), false);
  assert.equal(olvasDraftot(null, 'megoldasok/proba', 'hu'), null);
  assert.doesNotThrow(() => torolDraftot(undefined, 'megoldasok/proba', 'hu'));
});

test('⚠⚠ a tárolás-próba ÍRÁSSAL mér, nem olvasással', () => {
  // A privát ablakban a `localStorage` LÉTEZIK és olvasható — csak az írás dob. Egy
  // olvasás-alapú próba működőnek mondaná, és a szerkesztő emiatt veszítene munkát.
  assert.equal(tarolasElerheto(privatAblak), false, 'az írás-próba nem futott le');
  assert.equal(tarolasElerheto(tarolo()), true);
});

test('a próba nem hagy szemetet a tárolóban', () => {
  const t = tarolo();
  tarolasElerheto(t);
  assert.deepEqual(Object.keys(t.adat), []);
});

// ── a draft azonossága ──────────────────────────────────────────────────────

test('⚠ MÁS lap draftja nem töltődik be, akkor sem, ha a kulcs stimmel', () => {
  const t = tarolo();
  irjDraftot(t, LAP('megoldasok/masik'), 'hu');
  // A tartalom a másik lapé — kézzel áttéve a mi kulcsunkra.
  t.adat[draftKulcs('megoldasok/proba', 'hu')] = t.adat[draftKulcs('megoldasok/masik', 'hu')];
  assert.equal(olvasDraftot(t, 'megoldasok/proba', 'hu'), null, 'idegen dokumentum töltődött be');
});

test('⚠ MÁS nyelv draftja sem töltődik be', () => {
  const t = tarolo();
  irjDraftot(t, LAP(), 'en');
  t.adat[draftKulcs('megoldasok/proba', 'hu')] = t.adat[draftKulcs('megoldasok/proba', 'en')];
  assert.equal(olvasDraftot(t, 'megoldasok/proba', 'hu'), null);
});

test('a sérült vagy ismeretlen alakú draft NULL, nem kivétel', () => {
  const kulcs = draftKulcs('megoldasok/proba', 'hu');
  for (const romlott of [
    'nem json',
    '{}',
    '[]',
    'null',
    JSON.stringify({ alak: 2, lap: 'megoldasok/proba', nyelv: 'hu', dokumentum: LAP() }),
    JSON.stringify({ alak: 1, lap: 'megoldasok/proba', nyelv: 'hu' }),
    JSON.stringify({ alak: 1, lap: 'megoldasok/proba', nyelv: 'hu', dokumentum: { path: 'megoldasok/proba' } }),
  ]) {
    const t = tarolo({ [kulcs]: romlott });
    assert.equal(olvasDraftot(t, 'megoldasok/proba', 'hu'), null, `átcsúszott: ${romlott.slice(0, 40)}`);
  }
});

// ── 4.5 — a kimondás ────────────────────────────────────────────────────────

test('⚠ a két helyzetnek KÉT külön mondata van', () => {
  const mukodik = mentetlenUzenet(true);
  const nem = mentetlenUzenet(false);
  assert.notEqual(mukodik, nem);
  assert.match(mukodik, /csak ezen a gépen/i);
  // ⚠ A tárolás nélküli eset SÚLYOSABB: ott az újratöltés is elviszi a munkát, és ezt
  // ki kell mondani — nem elég a „csak ezen a gépen".
  assert.match(nem, /újratöltés/i);
});

test('DRAFT-MENTETT sikeres mentés után a VELE EGYEZŐ helyi draft eltűnik', () => {
  const t = tarolo();
  const lap = LAP();
  irjDraftot(t, lap, 'hu');
  assert.equal(torolDraftotHaMentett(t, lap, 'hu'), true);
  assert.equal(olvasDraftot(t, lap.path, 'hu'), null);
});

test('DRAFT-MENTETT a mentés alatt továbbírt (ÚJABB) helyi draft MARAD', () => {
  const t = tarolo();
  const mentett = LAP();
  irjDraftot(t, { ...mentett, header: { title: 'Mentés közben írva' } } as PageDocument, 'hu');
  assert.equal(torolDraftotHaMentett(t, mentett, 'hu'), false);
  assert.notEqual(olvasDraftot(t, mentett.path, 'hu'), null);
});
