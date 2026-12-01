/**
 * `studio-form-panel` — the contact form's store operation (D1–D3) and the field tree's hand-over (D4).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import { letrehozSzerkesztoTar } from './ajto-allapot.ts';
import { mezoFa } from './mezo-fa.ts';
import { ALAP_MEZOK, type Urlap } from '../urlap/mezok.ts';

const LAP = (): PageDocument =>
  ({
    path: 'landing',
    template: 'l1-landing',
    allow: ['landing-contact', 'landing-hero'],
    blocks: [
      { id: 'hero', type: 'landing-hero', props: { title: 'Cím' } },
      {
        id: 'kapcsolat',
        type: 'landing-contact',
        props: { heading: 'Kivel beszéljen?', kapcsolattartok: [{ key: 'anna', nev: 'Minta Anna', telefon: '+36 1 000 0000' }] },
      },
    ],
  }) as unknown as PageDocument;

const tar = (szerkezetZar?: string) =>
  letrehozSzerkesztoTar({ lap: LAP(), mintaPropsok: {}, ment: async () => ({ ok: true }), ...(szerkezetZar ? { szerkezetZar } : {}) });
const urlapja = (t: ReturnType<typeof tar>) => (t.lapMost().blocks[1]!.props as { urlap?: Urlap }).urlap;

const VISSZAHIVAS: Urlap = {
  mezok: [
    { fajta: 'nev', cimke: 'Név', kotelezo: true },
    { fajta: 'telefon', cimke: 'Telefonszám', kotelezo: true },
    { fajta: 'valasztas', cimke: 'Hol valósul meg?', opciok: ['Budapest', 'Pest megye', 'Más megye'] },
    { fajta: 'uzenet', cimke: 'Miben segíthetünk?' },
  ],
  gomb: 'Visszahívást kérek',
};

test('UP-01 add the default form, build a callback form, remove it; the other props stay', () => {
  const t = tar();
  assert.deepEqual(t.urlapBeallit('kapcsolat', { mezok: ALAP_MEZOK }), { ok: true });
  assert.deepEqual(urlapja(t)!.mezok!.map((m) => [m.fajta, m.kotelezo]), [['nev', true], ['email', true], ['uzenet', true]]);
  assert.deepEqual(t.urlapBeallit('kapcsolat', VISSZAHIVAS), { ok: true });
  assert.deepEqual(urlapja(t)!.mezok!.map((m) => m.fajta), ['nev', 'telefon', 'valasztas', 'uzenet']);
  assert.deepEqual(t.urlapBeallit('kapcsolat', null), { ok: true });
  assert.equal(urlapja(t), undefined);
  const props = t.lapMost().blocks[1]!.props as Record<string, unknown>;
  assert.equal(props.heading, 'Kivel beszéljen?');
  assert.equal((props.kapcsolattartok as unknown[]).length, 1);
});

test('UP-02 named refusals, the draft unchanged: unknown block, not a contact block, a value the schema refuses', () => {
  const t = tar();
  const elotte = JSON.stringify(t.lapMost());
  const r1 = t.urlapBeallit('nincs', VISSZAHIVAS);
  assert.equal(r1.ok ? null : r1.hiba, 'ismeretlen_blokk');
  const r2 = t.urlapBeallit('hero', VISSZAHIVAS);
  assert.equal(r2.ok ? null : r2.hiba, 'nem_tamogatott');
  const r3 = t.urlapBeallit('kapcsolat', { mezok: [{ fajta: 'valasztas', cimke: 'Hol?', opciok: [] }] });
  assert.equal(r3.ok ? null : r3.hiba, 'rossz_argumentum');
  assert.match(r3.ok ? '' : r3.uzenet, /opció/);
  assert.equal(JSON.stringify(t.lapMost()), elotte);
});

test('UP-03 stable keys: new fields get one from the label (else the kind), unique; kept through a reorder and a relabel', () => {
  const t = tar();
  t.urlapBeallit('kapcsolat', { mezok: [{ fajta: 'nev', cimke: 'Név' }, { fajta: 'nev', cimke: 'Név' }, { fajta: 'email' }] });
  const kulcsok = urlapja(t)!.mezok!.map((m) => m.key);
  assert.deepEqual(kulcsok, ['nev', 'nev-2', 'email']);
  const [a, b, c] = urlapja(t)!.mezok!;
  t.urlapBeallit('kapcsolat', { mezok: [c!, { ...a!, cimke: 'Teljes név' }, b!] });
  assert.deepEqual(urlapja(t)!.mezok!.map((m) => m.key), ['email', 'nev', 'nev-2']);
});

test('UP-04 a translated page: structure refused with the lock sentence, labels and the privacy link written', () => {
  const t = tar('A szerkezet az alapnyelvi lapon változik.');
  const r = t.urlapBeallit('kapcsolat', { mezok: ALAP_MEZOK });
  assert.equal(r.ok ? null : r.hiba, 'szerkezet_zarolva');
  // a page that already has a form: relabel and the privacy link are not structure
  const lap = LAP();
  (lap.blocks[1]!.props as Record<string, unknown>).urlap = { mezok: [{ key: 'nev', fajta: 'nev', cimke: 'Name' }] };
  const t2 = letrehozSzerkesztoTar({ lap, mintaPropsok: {}, ment: async () => ({ ok: true }), szerkezetZar: 'zár' });
  assert.deepEqual(
    t2.urlapBeallit('kapcsolat', { mezok: [{ key: 'nev', fajta: 'nev', cimke: 'Full name' }], adatkezeles: { href: '/privacy', cimke: 'Privacy' } }),
    { ok: true },
  );
  const r2 = t2.urlapBeallit('kapcsolat', { mezok: [{ key: 'nev', fajta: 'nev' }, { fajta: 'email' }] });
  assert.equal(r2.ok ? null : r2.hiba, 'szerkezet_zarolva');
});

test('UP-06 a form with no field list: a label change on a locked page is not structure (it is compared as the defaults)', () => {
  const lap = LAP();
  (lap.blocks[1]!.props as Record<string, unknown>).urlap = { gomb: 'Küldés' };
  const t = letrehozSzerkesztoTar({ lap, mintaPropsok: {}, ment: async () => ({ ok: true }), szerkezetZar: 'zár' });
  const mezok = ALAP_MEZOK.map((m, i) => (i === 0 ? { ...m, cimke: 'Teljes név' } : m));
  assert.deepEqual(t.urlapBeallit('kapcsolat', { gomb: 'Küldés', mezok }), { ok: true });
});

test('UP-05 the generic field tree leaves the form to the panel; the heading and the contact people stay', () => {
  const props = { heading: 'H', urlap: VISSZAHIVAS, kapcsolattartok: [{ key: 'anna', nev: 'Minta Anna' }] };
  const gyokerek = mezoFa(props, 'landing-contact').map((n) => String(n.ut[0]));
  assert.ok(!gyokerek.includes('urlap'), gyokerek.join(','));
  assert.ok(gyokerek.includes('heading') && gyokerek.includes('kapcsolattartok'), gyokerek.join(','));
  // another block type with an `urlap` key is not touched
  assert.ok(mezoFa({ urlap: 'szöveg' }, 'landing-hero').some((n) => n.ut[0] === 'urlap'));
});
