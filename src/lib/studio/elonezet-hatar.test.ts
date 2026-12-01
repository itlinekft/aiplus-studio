import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import { elonezetHatar, hatarUzenetek } from './elonezet-hatar.ts';

// SELFTEST — `studio-ui` 5.1, 5.2, 5.3.
//
// A tárgy: a felület a MÉRT eltérésből mondja ki a határt, nem állandó feliratból. Egy
// állandó felirat előbb-utóbb hazudik — és a hamis, megnyugtató feliratot a szerkesztő
// ELHISZI, szemben a hiányzóval, amit észrevesz.

const LAP = (felul: Partial<PageDocument> = {}): PageDocument => ({
  path: 'megoldasok/proba',
  template: 'l2-solution',
  allow: ['solution-faq', 'solution-cta'],
  blocks: [
    { id: 'def', type: 'solution-definition', props: { title: 'Cím', bekezdesek: ['a', 'b'] } },
    { id: 'faq', type: 'solution-faq', props: { items: [{ q: 'K?', a: 'V.' }] } },
  ],
  ...felul,
});

const modosit = (doc: PageDocument, fn: (d: PageDocument) => PageDocument): PageDocument =>
  fn(JSON.parse(JSON.stringify(doc)) as PageDocument);

test('azonos dokumentum ⇒ nincs határ, nincs mondanivaló', () => {
  const h = elonezetHatar(LAP(), LAP());
  assert.equal(h.mentetlen, false);
  assert.deepEqual(h.mezok, []);
  assert.equal(h.szerkezetValtozott, false);
  assert.deepEqual(hatarUzenetek(h), ['Az előnézet a MENTETT lapot mutatja.']);
});

test('átírt mező ⇒ MEZŐ-eltérés, a szerkezet érintetlen', () => {
  const uj = modosit(LAP(), (d) => {
    (d.blocks[0].props as { title: string }).title = 'Más cím';
    return d;
  });
  const h = elonezetHatar(LAP(), uj);
  assert.deepEqual(h.mezok, [{ blokkId: 'def', ut: 'title' }]);
  assert.equal(h.szerkezetValtozott, false);
});

test('tömbön belüli átírás is mező-eltérés, az úttal együtt', () => {
  const uj = modosit(LAP(), (d) => {
    (d.blocks[1].props as { items: { q: string }[] }).items[0].q = 'Új kérdés?';
    return d;
  });
  assert.deepEqual(elonezetHatar(LAP(), uj).mezok, [{ blokkId: 'faq', ut: 'items/0/q' }]);
});

test('⚠ ÚJ blokk ⇒ SZERKEZET, nem mező-eltérés', () => {
  const uj = modosit(LAP(), (d) => {
    d.blocks = [...d.blocks, { id: 'cta', type: 'solution-cta', props: { title: 'Új' } }];
    return d;
  });
  const h = elonezetHatar(LAP(), uj);
  assert.equal(h.szerkezetValtozott, true);
  assert.deepEqual(h.mezok, [], 'az új blokk mezői mező-eltérésként jelentek meg');
});

test('törölt blokk ⇒ szerkezet', () => {
  const uj = modosit(LAP(), (d) => {
    d.blocks = d.blocks.slice(0, 1);
    return d;
  });
  assert.equal(elonezetHatar(LAP(), uj).szerkezetValtozott, true);
});

test('⚠ a SORREND is szerkezet — a lejjebb húzott blokk sem mozdul az előnézetben', () => {
  const uj = modosit(LAP(), (d) => {
    d.blocks = [d.blocks[1], d.blocks[0]];
    return d;
  });
  const h = elonezetHatar(LAP(), uj);
  assert.equal(h.szerkezetValtozott, true, 'a puszta átrendezés nem számított szerkezetnek');
  assert.deepEqual(h.mezok, []);
});

test('a kettő EGYÜTT is mérhető, és külön marad', () => {
  const uj = modosit(LAP(), (d) => {
    (d.blocks[0].props as { title: string }).title = 'Más';
    d.blocks = [...d.blocks, { id: 'cta', type: 'solution-cta', props: { title: 'Új' } }];
    return d;
  });
  const h = elonezetHatar(LAP(), uj);
  assert.equal(h.mezok.length, 1);
  assert.equal(h.szerkezetValtozott, true);
});

// ── a mondatok ──────────────────────────────────────────────────────────────

test('a mondatok MEGNEVEZIK, mit mutat az előnézet', () => {
  assert.match(hatarUzenetek(elonezetHatar(LAP(), LAP()))[0], /MENTETT lapot mutatja/);
});

test('⚠ a mező és a szerkezet KÜLÖN mondatot kap', () => {
  const uj = modosit(LAP(), (d) => {
    (d.blocks[0].props as { title: string }).title = 'Más';
    d.blocks = [...d.blocks, { id: 'cta', type: 'solution-cta', props: { title: 'Új' } }];
    return d;
  });
  const u = hatarUzenetek(elonezetHatar(LAP(), uj));
  assert.ok(u.some((x) => /mentetlen mező-érték/.test(x)));
  assert.ok(u.some((x) => /blokk-szerkezet is változott/.test(x)));
});

test('a mentetlen mezők SZÁMA meg van nevezve, nem csak a ténye', () => {
  // A módosított követelmény szcenáriója: „kimondja, HÁNY mentetlen mező-érték van".
  // A puszta „van mentetlen munkád" nem mondja meg, mekkora, amit nem lát az előnézetben.
  const uj = modosit(LAP(), (d) => {
    (d.blocks[0].props as { title: string }).title = 'Más';
    (d.blocks[1].props as { items: { q: string }[] }).items[0].q = 'Más is';
    return d;
  });
  const h = elonezetHatar(LAP(), uj);
  assert.equal(h.mezok.length, 2);
  assert.ok(hatarUzenetek(h).some((u) => u.includes('2 mentetlen mező-érték')));
});

test('⚠⚠ a felület NEM ígéri, hogy a mentés MINDEN mezőt megjelenít', () => {
  // 5.3: a nem megjelenő mező nem a mentésre terel — a mentés azon nem változtat.
  const uj = modosit(LAP(), (d) => {
    (d.blocks[0].props as { title: string }).title = 'Más';
    return d;
  });
  const u = hatarUzenetek(elonezetHatar(LAP(), uj)).join(' ');
  assert.match(u, /a sablon nem rendereli/);
  assert.match(u, /mező-fában akkor is szerkesztheted/);
});

test('eltérés nélkül NINCS terelő mondat — nincs miről nyugtatni', () => {
  const u = hatarUzenetek(elonezetHatar(LAP(), LAP())).join(' ');
  assert.equal(/sablon nem rendereli/.test(u), false);
});

test('studio-i18n-en: a translator resolves every message by its code', () => {
  const h = elonezetHatar(LAP(), LAP());
  const kodok: string[] = [];
  hatarUzenetek(h, (kod) => {
    kodok.push(kod);
    return `<${kod}>`;
  });
  assert.deepEqual(kodok, ['saved']);
  assert.deepEqual(
    hatarUzenetek({ mezok: ['a'], szerkezetValtozott: true, mentetlen: true } as never, (kod, count) => `${kod}:${count ?? ''}`),
    ['saved:', 'unsavedFields:1', 'structureChanged:', 'notRendered:'],
  );
});
