import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { utFeloldas } from './ajto.ts';
import { letrehozSzerkesztoTar } from './ajto-allapot.ts';
import { ajtoLapSzerkezet, lapLista, lapSzerkezetOlvas, lapUrl } from './lap-olvasas.ts';
import { TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';

// SELFTEST — `page-read-create` 1.3. A valódi tár-lapok (content/pages) egy eldobható tárban.

const MINTA = 'megoldasok/gyartoszoftver';

function tar() {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-lapolv-'));
  cpSync('tests/fixtures/tar/pages', join(gyoker, 'pages'), { recursive: true });
  mkdirSync(join(gyoker, 'pages-draft'));
  return { gyoker, store: createFileStore(gyoker), takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

const valodi = (ut: string, l = 'hu'): PageDocument =>
  JSON.parse(readFileSync(`tests/fixtures/tar/pages/${ut.replaceAll('/', '__')}.${l}.json`, 'utf8'));

test('LAPOLV-FORRAS draft-first: a draft érvényes, és a válasz KIMONDJA, hogy draft', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  try {
    const elotte = await lapSzerkezetOlvas(t.store, { ut: MINTA });
    assert.ok(elotte.ok);
    assert.equal(elotte.ok && elotte.lap.source, 'published');
    assert.equal(elotte.ok && elotte.lap.hasDraft, false);

    const doc = valodi(MINTA);
    const b0 = doc.blocks[0];
    const mezo = elotte.ok ? elotte.lap.editableFields.find((m) => m.blockId === b0.id && !m.ertekek) : undefined;
    assert.ok(mezo, 'az első blokknak nincs szabad szöveg-mezője — a próba üres');
    const draft = structuredClone(doc);
    const props = draft.blocks[0].props as Record<string, unknown>;
    let hol: Record<string, unknown> = props;
    const ut = utFeloldas(mezo.field);
    for (const sz of ut.slice(0, -1)) hol = hol[sz as string] as Record<string, unknown>;
    hol[ut[ut.length - 1] as string] = 'DRAFT-SZÖVEG';
    writeFileSync(join(t.gyoker, 'pages-draft', `${MINTA.replaceAll('/', '__')}.hu.json`), JSON.stringify(draft));

    const utana = await lapSzerkezetOlvas(t.store, { ut: `/${MINTA}/` });
    assert.ok(utana.ok);
    if (!utana.ok) return;
    assert.equal(utana.lap.source, 'draft');
    assert.equal(utana.lap.hasDraft, true);
    assert.equal(utana.lap.editableFields.find((m) => m.path === mezo.path)?.baseValue, 'DRAFT-SZÖVEG');
    assert.equal(ajtoLapSzerkezet(utana.lap).forras, 'draft');
  } finally {
    t.takarit();
  }
});

test('LAPOLV-IRHATO MINDEN visszaadott mező-út a mezoIr-ral írható — minden tár-lapon, elemekkel együtt', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  try {
    const lapok = await lapLista(t.store);
    assert.ok(lapok.length >= 20, `csak ${lapok.length} lap — a próba szűk`);
    let irt = 0;
    for (const { path } of lapok) {
      const r = await lapSzerkezetOlvas(t.store, { ut: path, elemek: true });
      assert.ok(r.ok, path);
      if (!r.ok) continue;
      const ajto = letrehozSzerkesztoTar({ lap: valodi(path), mintaPropsok: {}, ment: async () => ({ ok: true }) });
      for (const m of r.lap.editableFields) {
        // `link-target-edit` D1: a link field takes a valid link form, not free text.
        const v = ajto.mezoIr(m.blockId, utFeloldas(m.field), m.ertekek ? m.ertekek[0] : /(^|\/)href$/.test(m.field) ? '/x' : 'x');
        assert.ok(v.ok, `${path} ${m.path}: ${v.ok ? '' : `${v.hiba} — ${v.uzenet}`}`);
        irt++;
      }
    }
    assert.ok(irt > 200, `csak ${irt} mező — a próba szűk`);
  } finally {
    t.takarit();
  }
});

test('LAPOLV-ELEMEK alapból a felső szint; a kihagyott elem-mezők száma kimondva; `elemek` mindet adja', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  try {
    const felso = await lapSzerkezetOlvas(t.store, { ut: MINTA });
    const mind = await lapSzerkezetOlvas(t.store, { ut: MINTA, elemek: true });
    assert.ok(felso.ok && mind.ok);
    if (!felso.ok || !mind.ok) return;
    assert.ok(felso.lap.omittedElementFields > 0, 'a mintán nincs tömb-elem mező — a próba üres');
    assert.ok(felso.lap.editableFields.every((m) => !m.field.split('/').some((s) => /^\d+$/.test(s))));
    assert.equal(felso.lap.editableFields.length + felso.lap.omittedElementFields, mind.lap.editableFields.length);
    assert.equal(mind.lap.omittedElementFields, 0);
  } finally {
    t.takarit();
  }
});

test('LAPOLV-NINCS nem létező lap és ismeretlen nyelv NEVESÍTVE, a kiúttal', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  try {
    const nincs = await lapSzerkezetOlvas(t.store, { ut: 'nincs/ilyen' });
    assert.ok(!nincs.ok);
    assert.equal(!nincs.ok && nincs.error, 'nincs_lap');
    assert.match(!nincs.ok ? nincs.nextStep : '', /get_page_layout/);
    const nyelv = await lapSzerkezetOlvas(t.store, { ut: MINTA, nyelv: 'de' });
    assert.equal(!nyelv.ok && nyelv.error, 'ismeretlen_nyelv');
  } finally {
    t.takarit();
  }
});

test('LAPOLV-URL a nyilvános út nyelvi előtaggal; a főoldal `/`', { skip: TEST_STORE_SKIP }, async () => {
  assert.equal(lapUrl(MINTA, 'hu'), `/${MINTA}`);
  assert.equal(lapUrl(MINTA, 'en'), `/en/${MINTA}`);
  assert.equal(lapUrl('landing', 'hu'), '/');
  assert.equal(lapUrl('landing', 'en'), '/en');
  const t = tar();
  try {
    const lista = await lapLista(t.store);
    assert.ok(lista.some((l) => l.path === MINTA && l.url === `/${MINTA}` && l.source === 'published'));
    assert.ok(lista.some((l) => l.path === 'landing' && l.url === '/'));
    const fej = await lapSzerkezetOlvas(t.store, { ut: MINTA });
    assert.ok(fej.ok && fej.lap.fej.some((f) => f.path === 'header/title'), 'a fejléc címe hiányzik');
  } finally {
    t.takarit();
  }
});
