import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import type { KartyaKeszlet } from '../sarokkartya/resolve.ts';
import { letrehozSzerkesztoTar } from './ajto-allapot.ts';
import { vazlatErtesito } from './vazlat-ertesito.ts';

// SELFTEST — `sarokkartya` 4.2: a szerkesztő-tár sarokkártyája (az ajtó `sarokkartyaBeallit`-je és `allapot().sarokkartya`).

const LAP = (extra: Partial<PageDocument> = {}): PageDocument =>
  ({ path: 'termekek/erp', template: 'l2-solution', allow: [], blocks: [], ...extra }) as PageDocument;

const KESZLET: KartyaKeszlet = {
  alap: 'excel',
  kartyak: [
    { kulcs: 'excel', felirat: 'Szabadulnál az Exceltől?', cel: '/excel-helyett', celPublikalt: true },
    { kulcs: 'rejtett', felirat: 'Rejtett', cel: '/rejtett-lap', celPublikalt: false },
  ],
};

const tar = (lap = LAP(), keszlet: KartyaKeszlet | null = KESZLET, szerkezetZar?: string) =>
  letrehozSzerkesztoTar({
    lap,
    mintaPropsok: {},
    ment: async () => ({ ok: true }),
    ...(keszlet ? { sarokkartyak: keszlet } : {}),
    ...(szerkezetZar ? { szerkezetZar } : {}),
  });

test('SK-4.2 allapot: mező nélkül az oldal-alapértelmezés, forrással', () => {
  assert.deepEqual(tar().allapot().sarokkartya, {
    valasztas: 'default',
    forras: 'alap',
    kulcs: 'excel',
    megjelenik: true,
    valaszthato: ['excel', 'rejtett', 'none', 'default'],
  });
});

test('SK-4.2 allapot: készlet nélkül NINCS sarokkartya mező, és a beállítás nem_tamogatott', () => {
  const t = tar(LAP(), null);
  assert.equal('sarokkartya' in t.allapot(), false);
  const v = t.sarokkartyaBeallit('excel');
  assert.equal(!v.ok && v.hiba, 'nem_tamogatott');
});

test('SK-4.2 none → null a lapon, mentetlen, és az ok: kikapcsolva', () => {
  const t = tar();
  const v = t.sarokkartyaBeallit('none');
  assert.equal(v.ok, true);
  assert.equal(t.lapMost().sarokkartya, null);
  assert.equal(t.allapot().mentetlen, true);
  assert.equal(t.allapot().sarokkartya?.ok, 'kikapcsolva');
  assert.equal(t.allapot().sarokkartya?.valasztas, 'none');
});

test('SK-4.2 default → a mező TÖRLŐDIK a lapról', () => {
  const t = tar(LAP({ sarokkartya: null }));
  assert.equal(t.sarokkartyaBeallit('default').ok, true);
  assert.equal('sarokkartya' in t.lapMost(), false);
  assert.equal(t.allapot().sarokkartya?.forras, 'alap');
});

test('SK-4.2 ismeretlen kulcs → ismeretlen_kartya a választhatókkal, és NINCS írás', () => {
  const t = tar();
  const v = t.sarokkartyaBeallit('nincs-ilyen');
  assert.equal(!v.ok && v.hiba, 'ismeretlen_kartya');
  assert.match(!v.ok ? v.uzenet : '', /excel, rejtett, none, default/);
  assert.equal(t.allapot().mentetlen, false);
});

test('SK-4.2 rejtett cél és saját cél-lap: a választás áll, de kimondja, miért nem jelenik meg', () => {
  const t = tar();
  t.sarokkartyaBeallit('rejtett');
  assert.deepEqual([t.allapot().sarokkartya?.megjelenik, t.allapot().sarokkartya?.ok], [false, 'rejtett-cel']);
  const sajat = tar(LAP({ path: 'excel-helyett' }));
  assert.deepEqual([sajat.allapot().sarokkartya?.megjelenik, sajat.allapot().sarokkartya?.ok], [false, 'sajat-cel']);
});

test('SK-4.2 NYELVENKÉNTI: a szerkezeti zár alatt (nem-alapnyelvű lap) is írható', () => {
  const t = tar(LAP(), KESZLET, 'en lap: a szerkezet zárva');
  assert.equal(t.sarokkartyaBeallit('none').ok, true);
});

test('SK-4.2 a vázlat-értesítő a sikeres választás után újratölt, az elutasított után nem', () => {
  const ertesitesek: PageDocument[] = [];
  const utemezett: (() => void)[] = [];
  const t = vazlatErtesito(tar(), (l) => ertesitesek.push(l), (fn) => utemezett.push(fn));
  t.sarokkartyaBeallit('nincs-ilyen');
  for (const fn of utemezett.splice(0)) fn();
  assert.equal(ertesitesek.length, 0);
  t.sarokkartyaBeallit('none');
  for (const fn of utemezett.splice(0)) fn();
  assert.equal(ertesitesek.length, 1);
  assert.equal(ertesitesek[0]!.sarokkartya, null);
});
