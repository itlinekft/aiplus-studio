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
import { lapKulcs, kozzetetelIrasok, mentLapot, olvasSzerkesztoi, type MentesFuggosegek } from './lap-mentes.ts';
import { setFormFields } from './form-fields.ts';
import { setFormFieldsAnswer } from './form-fields-mcp.ts';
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

test('BH-25: explicit privacy link is saved and passes publish; published /adatkezeles is auto-linked; missing privacy & mail off warn in nextStep (W2-4)', async () => {
  const k = await kornyezet();
  try {
    // 1. Seed a contact block with no urlap and no published privacy page
    await k.store.commit(
      [{ op: 'put', path: lapKulcs('kapcsolat', 'hu'), bytes: bajt({ ...LAP(ALAP), blocks: [{ id: 'contact', type: 'contact-section', props: { heading: 'Kapcsolat' } }] }) }],
      { message: 'no form' },
    );
    const noPrivacy = await setFormFields(
      k.f,
      { path: 'kapcsolat', blockId: 'contact', fields: [{ kind: 'nev', label: 'Név', required: true }] },
      { formMail: async () => false },
    );
    assert.equal(noPrivacy.ok, true, JSON.stringify(noPrivacy));
    if (!noPrivacy.ok) return;
    assert.equal(noPrivacy.privacyLink, false);
    assert.equal(noPrivacy.mailConfigured, false);
    const ansOwn = setFormFieldsAnswer(noPrivacy, { ownLine: true });
    assert.match(String(ansOwn.nextStep), /adatkezelési tájékoztató link/);
    assert.match(String(ansOwn.nextStep), /mailConfigured: false/);
    assert.match(String(ansOwn.nextStep), /állítsuk be az űrlap levélküldését/);
    const ansOp = setFormFieldsAnswer(noPrivacy, { ownLine: false });
    assert.match(String(ansOp.nextStep), /üzemeltető/);

    // 2. Explicit privacy: '/' is refused
    const badHref = await setFormFields(k.f, {
      path: 'kapcsolat',
      blockId: 'contact',
      fields: [{ kind: 'nev', label: 'Név', required: true }],
      privacy: { href: '/', label: 'Főoldal' },
    });
    assert.equal(!badHref.ok && badHref.error, 'bad_request');

    // 3. Explicit privacy: '/adatkezeles' (once page exists) saves and unlocks publish
    await k.store.commit(
      [{ op: 'put', path: lapKulcs('adatkezeles', 'hu'), bytes: bajt({ ...LAP([]), path: 'adatkezeles', publishAt: '2026-01-01T00:00:00Z' }) }],
      { message: 'seed published privacy page' },
    );
    const withPrivacy = await setFormFields(k.f, {
      path: 'kapcsolat',
      blockId: 'contact',
      fields: [{ kind: 'nev', label: 'Név', required: true }],
      privacy: { href: '/adatkezeles', label: 'Adatkezelési tájékoztató' },
    });
    assert.equal(withPrivacy.ok, true, JSON.stringify(withPrivacy));
    if (!withPrivacy.ok) return;
    assert.equal(withPrivacy.privacyLink, true);
    assert.deepEqual(withPrivacy.privacy, { href: '/adatkezeles', label: 'Adatkezelési tájékoztató' });
    const pub = await kozzetetelIrasok(k.store, 'kapcsolat', ['hu']);
    assert.equal(pub.ok, true, `publish must succeed with privacy link: ${JSON.stringify(pub)}`);

    // 4. Auto-link when a published /adatkezeles page exists and privacy is omitted on a fresh block
    await k.store.commit(
      [
        { op: 'put', path: lapKulcs('kapcsolat', 'hu'), bytes: bajt({ ...LAP(ALAP), blocks: [{ id: 'contact', type: 'contact-section', props: { heading: 'Kapcsolat' } }] }) },
        { op: 'delete', path: `pages-draft/kapcsolat.hu.json` },
      ],
      { message: 'reset contact block without form' },
    );
    const autoLinked = await setFormFields(k.f, {
      path: 'kapcsolat',
      blockId: 'contact',
      fields: [{ kind: 'nev', label: 'Név', required: true }],
    });
    assert.equal(autoLinked.ok, true, JSON.stringify(autoLinked));
    if (!autoLinked.ok) return;
    assert.equal(autoLinked.privacyLink, true);
    assert.deepEqual(autoLinked.privacy, { href: '/adatkezeles', label: 'Adatkezelési tájékoztató' });
  } finally {
    k.takarit();
  }
});

test('a reorder of options leaves a condition on the answer it named', async () => {
  const k = await kornyezet();
  try {
    const radio = (options: string[]) => ({ kind: 'radio' as const, label: 'Hogyan?', options });
    const phone = { kind: 'telefon' as const, label: 'Telefon', required: true };
    const first = await setFormFields(k.f, { path: 'kapcsolat', blockId: 'contact', fields: [radio(['E-mail', 'Hívás']), phone] });
    assert.ok(first.ok, JSON.stringify(first));
    const [r, p] = first.fields.map((x) => x.key!);
    await setFormFields(k.f, { path: 'kapcsolat', blockId: 'contact', fields: [{ ...radio(['E-mail', 'Hívás']), key: r }, { ...phone, key: p, showWhen: { field: r!, anyOf: ['Hívás'] } }] });
    const after = await setFormFields(k.f, { path: 'kapcsolat', blockId: 'contact', fields: [{ ...radio(['Hívás', 'E-mail']), key: r }, { ...phone, key: p }] });
    assert.ok(after.ok, JSON.stringify(after));
    assert.deepEqual(after.fields[1]!.showWhen, { field: r, anyOf: ['Hívás'] });
  } finally {
    k.takarit();
  }
});

test('a save through the tool keeps the narrowing rules the tool has no input for', async () => {
  const k = await kornyezet();
  try {
    const products = { kind: 'multiselect' as const, label: 'Mit?', options: ['ERP', 'CRM'] };
    const webinar = { kind: 'radio' as const, label: 'Webinár', options: ['ERP webinár', 'CRM webinár'] };
    const first = await setFormFields(k.f, { path: 'kapcsolat', blockId: 'contact', fields: [products, webinar] });
    assert.ok(first.ok, JSON.stringify(first));
    const [a, b] = first.fields.map((x) => x.key!);
    const lap = (await olvasSzerkesztoi(k.f.store, 'kapcsolat', 'hu'))!;
    const rules = [{ key: 'r1', showWhen: { field: a!, anyOf: ['CRM'] }, opciok: ['CRM webinár'] }];
    const blocks = lap.blocks.map((x) => {
      if (x.id !== 'contact') return x;
      const urlap = (x.props as { urlap: { mezok: object[] } }).urlap;
      return { ...x, props: { ...x.props, urlap: { ...urlap, mezok: [urlap.mezok[0], { ...urlap.mezok[1], optionsWhen: rules }] } } };
    });
    const saved = await mentLapot(k.f, { lap: { ...lap, blocks }, locale: 'hu', expectedVersion: await k.f.store.head() });
    assert.ok(saved.ok, JSON.stringify(saved));
    const after = await setFormFields(k.f, { path: 'kapcsolat', blockId: 'contact', fields: [{ ...products, key: a, label: 'Mit vezetnétek be?' }, { ...webinar, key: b }] });
    assert.ok(after.ok, JSON.stringify(after));
    const stored = (await olvasSzerkesztoi(k.f.store, 'kapcsolat', 'hu'))!.blocks.find((x) => x.id === 'contact')!;
    assert.deepEqual((stored.props as { urlap: { mezok: { optionsWhen?: unknown }[] } }).urlap.mezok[1]!.optionsWhen, rules);
  } finally {
    k.takarit();
  }
});
