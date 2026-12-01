import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// SELFTEST — `studio-ui` 3.5, 5.3, 5.4.
//
// ⚠ SZERKEZETI MÉRÉS az előnézet forrásán. A mért állítások olyanok, amiknek a
// megszegése a FEJLESZTŐ gépén NEM látszik: a `window.open` a rendes böngészőben
// működik, és csak a beágyazott sávban (Cowork) viszi el a Studiót.

const forras = (p: string): string =>
  readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), 'utf8');

/**
 * ⚠ A kód MEGJEGYZÉSEK NÉLKÜL. A „nem tartalmazhatja" állítások megbuknak a saját
 * magyarázatukon — a fejléc, ami elmagyarázza, miért nem `window.open`, tartalmazza a
 * `window.open` szót. Mérve háromszor ebben a change-ben.
 */
const kod = (nyers: string): string =>
  nyers.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');

const ELONEZET = kod(forras('components/studio/elonezet.tsx'));

test('⚠⚠ 5.4 — a „Megnyitás új lapon" VALÓDI horgony, nem script', () => {
  assert.match(ELONEZET, /target="_blank"/);
  assert.match(ELONEZET, /rel="noopener noreferrer"/);
  // A beágyazott böngészők a scriptes megnyitást NAVIGÁCIÓKÉNT kezelik: a Studio
  // helyére töltenék a lapot, és a mentetlen munka a semmibe veszne.
  assert.equal(ELONEZET.includes('window.open'), false, 'scriptes megnyitás az előnézeten');
});

test('⚠ 3.5 — a belső keret FIX asztali szélességű, és a hasábhoz kicsinyedik', () => {
  // ⚠ 2026-09-25: a `cqw`-s kicsinyítés helyett MÉRT hasáb-szélesség (`ResizeObserver`), mert
  // a külső magasságot is a skálából kell számolni — a keret a lap valódi magasságára nyúlik.
  assert.match(ELONEZET, /DESKTOP_SZELESSEG = 1280/);
  assert.match(ELONEZET, /width: `\$\{DESKTOP_SZELESSEG\}px`/);
  assert.match(ELONEZET, /hasab \/ DESKTOP_SZELESSEG/);
  assert.match(ELONEZET, /transform: `scale\(\$\{skala\}\)`/);
});

test('⚠ a határ-mondatok KÍVÜLRŐL jönnek — a komponens nem ír be feliratot', () => {
  // Egy beírt, állandó felirat előbb-utóbb hazudik. A mondatok az `elonezet-hatar.ts`
  // MÉRÉSÉBŐL jönnek; ez a komponens csak kiírja őket.
  assert.match(ELONEZET, /uzenetek\.map/);
  for (const beirt of ['mentetlen mező', 'MENTETT lapot mutatja', 'sablon nem rendereli']) {
    assert.equal(ELONEZET.includes(beirt), false, `beírt határ-felirat a komponensben: ${beirt}`);
  }
});

test('az előnézet iframe-je lusta és nevesített', () => {
  assert.match(ELONEZET, /loading="lazy"/);
  assert.match(ELONEZET, /title=\{t\('studio\.preview\.iframeTitle'\)\}/);
});
