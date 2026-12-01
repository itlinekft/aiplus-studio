import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFileStore } from '../content-store/store-file.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { allowFor } from '../blocks/templates.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import type { Subject } from './types.ts';
import { lapKulcs, olvasSzerkesztoi, type MentesFuggosegek } from './lap-mentes.ts';
import { setFormFields } from './form-fields.ts';
import { locales } from '../../tenant/nyelvek.ts';

// A tenant tree's languages are the tenant's: a Hungarian-only site has no second locale to keep in step.
const TWO_LOCALES = { skip: (locales as readonly string[]).includes('en') ? false : 'Hungarian-only tenant: no second locale' };

// `form-field-types` 3.1 — the tool on a file store, invented pages, both locales.

const alany: Subject = {
  origin: 'machine',
  editor: { id: 'agent-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
};
const LAP = (mezok: unknown[], extra: Record<string, unknown> = {}): PageDocument => ({
  path: 'kapcsolat',
  template: 'l5-explainer',
  allow: [...allowFor('l5-explainer')],
  seo: { title: 'Kapcsolat', description: 'Írj nekünk.' } as unknown as PageDocument['seo'],
  header: { title: 'Kapcsolat' },
  blocks: [{ id: 'contact', type: 'contact-section', props: { heading: 'Kapcsolat', urlap: { mezok, ...extra } } }],
});
const bajt = (d: unknown) => new TextEncoder().encode(`${JSON.stringify(d, null, 2)}\n`);
const ALAP = [
  { key: 'nev', fajta: 'nev', cimke: 'Név', kotelezo: true },
  { key: 'email', fajta: 'email', cimke: 'E-mail', kotelezo: true },
];

async function kornyezet() {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-ff-'));
  const store = createFileStore(gyoker);
  await store.commit(
    [
      { op: 'put', path: lapKulcs('kapcsolat', 'hu'), bytes: bajt(LAP(ALAP, { gomb: 'Küldés most' })) },
      { op: 'put', path: lapKulcs('kapcsolat', 'en'), bytes: bajt(LAP([{ ...ALAP[0], cimke: 'Name' }, { ...ALAP[1], cimke: 'Email' }])) },
    ],
    { message: 'seed' },
  );
  const f: MentesFuggosegek = { store, subject: alany, audit: { backend: createMemoryAuditBackend() } };
  const urlap = async (l: string) => (((await olvasSzerkesztoi(store, 'kapcsolat', l))?.blocks[0].props as { urlap: { mezok: { key: string; fajta: string; cimke?: string; opciok?: string[] }[]; gomb?: string } }).urlap);
  return { store, f, urlap, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

test('the base locale sets a new list; the other locale stays valid and keeps its texts by key', TWO_LOCALES, async () => {
  const k = await kornyezet();
  try {
    const v = await setFormFields(k.f, {
      path: 'kapcsolat',
      blockId: 'contact',
      fields: [
        { key: 'email', kind: 'email', label: 'E-mail', required: true },
        { key: 'nev', kind: 'nev', label: 'Név', required: true },
        { kind: 'datum', label: 'Mikorra?', required: true },
        { kind: 'radio', label: 'Mikor hívjunk?', options: ['Reggel', 'Délután'] },
        { kind: 'jelolo', label: 'Kérek hírlevelet' },
      ],
    });
    assert.equal(v.ok, true, JSON.stringify(v));
    if (v.ok) {
      assert.equal(v.live, false);
      assert.deepEqual(v.otherLocales, ['en']);
    }
    const hu = await k.urlap('hu');
    assert.deepEqual(hu.mezok.map((m) => m.fajta), ['email', 'nev', 'datum', 'radio', 'jelolo']);
    assert.equal(hu.gomb, 'Küldés most', 'the button text is kept when not given');
    const en = await k.urlap('en');
    assert.deepEqual(en.mezok.map((m) => m.key), hu.mezok.map((m) => m.key), 'aligned by key');
    assert.equal(en.mezok.find((m) => m.key === 'nev')?.cimke, 'Name', 'the reordered field kept its English label');
    assert.deepEqual(en.mezok.find((m) => m.fajta === 'radio')?.opciok, ['Reggel', 'Délután'], 'a cloned choice field keeps its options');
    assert.equal(await k.store.read(lapKulcs('kapcsolat', 'hu')).then((r) => new TextDecoder().decode(r!.bytes).includes('datum')), false, 'the published page is unchanged');
  } finally {
    k.takarit();
  }
});

test('another locale writes texts only; a structure change there is refused', TWO_LOCALES, async () => {
  const k = await kornyezet();
  try {
    const keys = (await k.urlap('hu')).mezok.map((m) => m.key);
    const jo = await setFormFields(k.f, { path: 'kapcsolat', locale: 'en', blockId: 'contact', fields: [{ key: keys[0], kind: 'nev', label: 'Full name', required: true }, { key: keys[1], kind: 'email', label: 'Email address', required: true }], button: 'Send' });
    assert.equal(jo.ok, true, JSON.stringify(jo));
    assert.equal((await k.urlap('en')).gomb, 'Send');
    const rossz = await setFormFields(k.f, { path: 'kapcsolat', locale: 'en', blockId: 'contact', fields: [{ key: keys[1], kind: 'email', required: true }, { key: keys[0], kind: 'nev', required: true }] });
    assert.equal(rossz.ok, false);
    if (!rossz.ok) assert.equal(rossz.error, 'szerkezet_zarolva');
  } finally {
    k.takarit();
  }
});

test('refusals: an invalid list, an unknown key, not a contact block, nothing written', async () => {
  const k = await kornyezet();
  try {
    const fej = (await k.store.head()).oid;
    const r1 = await setFormFields(k.f, { path: 'kapcsolat', blockId: 'contact', fields: [{ kind: 'radio', label: 'X' }] });
    assert.equal(!r1.ok && r1.error, 'bad_request');
    if (!r1.ok) assert.match(r1.message, /opciót/);
    const r2 = await setFormFields(k.f, { path: 'kapcsolat', blockId: 'contact', fields: [{ key: 'nincs', kind: 'nev' }] });
    assert.equal(!r2.ok && r2.error, 'bad_request');
    const r3 = await setFormFields(k.f, { path: 'kapcsolat', blockId: 'hero', fields: [{ kind: 'nev' }] });
    assert.equal(!r3.ok && r3.error, 'ismeretlen_blokk');
    assert.equal((await k.store.head()).oid, fej);
  } finally {
    k.takarit();
  }
});

test('a key-less rewrite keeps the keys by kind, so the other locale keeps its labels', async () => {
  const k = await kornyezet();
  try {
    const v = await setFormFields(k.f, { path: 'kapcsolat', blockId: 'contact', fields: [{ kind: 'nev', label: 'Teljes név', required: true }, { kind: 'email', label: 'E-mail', required: true }, { kind: 'datum', label: 'Mikorra?' }] });
    assert.equal(v.ok, true, JSON.stringify(v));
    const en = await k.urlap('en');
    assert.deepEqual(en.mezok.slice(0, 2).map((m) => [m.key, m.cimke]), [['nev', 'Name'], ['email', 'Email']]);
  } finally {
    k.takarit();
  }
});

test('the answer says how the saved form compares with the live one: differs, same (a restore), none', async () => {
  const k = await kornyezet();
  try {
    const uj = await setFormFields(k.f, { path: 'kapcsolat', blockId: 'contact', fields: [{ key: 'nev', kind: 'nev', label: 'Név', required: true }] });
    assert.equal(uj.ok && uj.liveForm, 'differs', JSON.stringify(uj));
    // Back to the published list, key by key: the draft's form equals the live one again.
    const vissza = await setFormFields(k.f, {
      path: 'kapcsolat',
      blockId: 'contact',
      fields: [
        { key: 'nev', kind: 'nev', label: 'Név', required: true },
        { kind: 'email', label: 'E-mail', required: true },
      ],
    });
    assert.equal(vissza.ok && vissza.liveForm, 'same', JSON.stringify(vissza));
    // A published page without that form: not live yet.
    await k.store.commit([{ op: 'put', path: lapKulcs('kapcsolat', 'hu'), bytes: bajt({ ...LAP(ALAP), blocks: [{ id: 'contact', type: 'contact-section', props: { heading: 'Kapcsolat' } }] }) }], { message: 'no form live' });
    const nincs = await setFormFields(k.f, { path: 'kapcsolat', blockId: 'contact', fields: [{ key: 'nev', kind: 'nev', label: 'Név', required: true }] });
    assert.equal(nincs.ok && nincs.liveForm, 'none', JSON.stringify(nincs));
  } finally {
    k.takarit();
  }
});
