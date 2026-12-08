import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { createMemoryAuditBackend } from '../studio/audit/index.ts';
import type { Subject } from '../studio/types.ts';
import type { MentesFuggosegek } from '../studio/lap-mentes.ts';
import { FILL_IN_RE } from '../studio/placeholder-gate.ts';
import { assertElhelyezve } from '../studio/elerhetoseg.ts';
import { eloBlokkTipusok, eloTipusHiba } from '../studio/elo-tipusok.ts';
import { osszesBlokkTipus } from '../blocks/berlo-tipusok.ts';
import { routing } from '../../i18n/routing.ts';

import { createLegalPage, kitTextType, legalBlocks, legalBlockType, type LegalContext } from './create.ts';

// SELFTEST — `legal-pages-and-registration-number` D4: the content-line route on a throwaway copy of the seed pages.

const ADMIN: Subject = {
  origin: 'human',
  editor: { id: 'e-1', kind: 'human', email: 'a@pelda.example', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
};

const CTX: LegalContext = {
  displayName: 'Minta',
  legalName: 'Minta Kft.',
  article: () => 'a',
  company: {
    email: 'iroda@pelda.example',
    adoszam: '12345678-1-42',
    szekhely: { iranyitoszam: '1111', telepules: 'Budapest', utca: 'Minta utca 1.' },
    registrationNumber: '01-09-000000',
  },
  demo: false,
  host: 'vercel',
  countsVisits: false,
  limit: () => undefined,
};

function seedStore(extra: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'legal-pages-'));
  cpSync('seed/pages', join(root, 'pages'), { recursive: true });
  for (const [path, text] of Object.entries(extra)) writeFileSync(join(root, path), text);
  const store = createFileStore(root);
  const f: MentesFuggosegek = { store, subject: ADMIN, audit: { backend: createMemoryAuditBackend() } };
  return { store, f, done: () => rmSync(root, { recursive: true, force: true }) };
}

const read = async (s: ReturnType<typeof seedStore>['store'], key: string): Promise<(PageDocument & { publishAt?: unknown }) | null> => {
  const d = await s.read(key);
  return d === null ? null : JSON.parse(new TextDecoder().decode(d.bytes));
};

test('LPC-01 a complete company: the imprint is created hidden on every seed locale, on the core section block, no fill-in mark', async () => {
  const k = seedStore();
  try {
    const r = await createLegalPage(k.f, 'imprint', CTX);
    assert.equal(r.ok, true, JSON.stringify(r));
    if (!r.ok) return;
    assert.equal(r.path, 'impresszum');
    assert.deepEqual([...r.locales].sort(), [...routing.locales].sort());
    assert.deepEqual(r.advice, []);
    for (const l of routing.locales) {
      const doc = (await read(k.store, `pages/impresszum.${l}.json`))!;
      assert.ok(doc, l);
      assert.equal(doc.publishAt, null, 'hidden');
      assert.equal(doc.template, 'l5-explainer');
      assert.ok(doc.blocks.every((b) => b.type === 'explainer-section'), 'the seed has no kit text block');
      assert.equal(FILL_IN_RE.test(JSON.stringify(doc)), false);
      assert.match(JSON.stringify(doc), /01-09-000000/);
    }
    assert.equal((await read(k.store, 'pages/impresszum.hu.json'))!.blocks[0].props.anchor, 'uzemelteto');
  } finally {
    k.done();
  }
});

test('LPC-02 a missing seat refuses before any write, naming the field', async () => {
  const k = seedStore();
  try {
    const head = (await k.store.head()).oid;
    const r = await createLegalPage(k.f, 'imprint', { ...CTX, company: { ...CTX.company, szekhely: undefined } });
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.error, 'company_details_missing');
    assert.deepEqual(r.fields, ['szekhely']);
    assert.match(r.message, /székhely/);
    assert.equal((await k.store.head()).oid, head, 'nothing written');
  } finally {
    k.done();
  }
});

test('LPC-03 an existing page, or the combined jogi page, refuses; so does another accepted privacy path', async () => {
  const k = seedStore({ 'pages/jogi.hu.json': JSON.stringify({ path: 'jogi', template: 'l5-explainer', allow: ['explainer-section'], blocks: [] }) });
  try {
    for (const kind of ['imprint', 'privacy'] as const) {
      const r = await createLegalPage(k.f, kind, CTX);
      assert.equal(r.ok ? 'ok' : r.error, 'legal_page_exists', kind);
    }
  } finally {
    k.done();
  }
  const k2 = seedStore({ 'pages/adatvedelem.hu.json': JSON.stringify({ path: 'adatvedelem', template: 'l5-explainer', allow: ['explainer-section'], blocks: [] }) });
  try {
    const r = await createLegalPage(k2.f, 'privacy', CTX);
    assert.equal(r.ok ? 'ok' : r.error, 'legal_page_exists');
    assert.equal((await createLegalPage(k2.f, 'imprint', CTX)).ok, true, 'the imprint is not blocked by a privacy page');
  } finally {
    k2.done();
  }
});

test('LPC-04 the privacy notice; conditional fields and an own server are advised, not refused', async () => {
  const k = seedStore();
  try {
    const p = await createLegalPage(k.f, 'privacy', CTX);
    assert.equal(p.ok, true, JSON.stringify(p));
    const doc = (await read(k.store, 'pages/adatkezeles.hu.json'))!;
    assert.deepEqual(doc.blocks.map((b) => b.id), ['adatkezelo', 'adatok', 'megorzes', 'jogok']);
    const i = await createLegalPage(k.f, 'imprint', { ...CTX, host: 'other', company: { ...CTX.company, adoszam: undefined, registrationNumber: undefined } });
    assert.equal(i.ok, true, JSON.stringify(i));
    if (!i.ok) return;
    assert.deepEqual([...i.advice].sort(), ['adoszam', 'hostingProvider', 'registrationNumber']);
    assert.match(i.message, /áfaalany/);
    const imprint = JSON.stringify(await read(k.store, 'pages/impresszum.hu.json'));
    assert.doesNotMatch(imprint, /Adószám|Cégjegyzékszám|Vercel/);
    assert.match(imprint, /KITÖLTENDŐ: a tárhely-szolgáltató/, 'the one line the person fills on an own server');
  } finally {
    k.done();
  }
});

test('LPC-05 a sentence over the field limit refuses before any write', async () => {
  const k = seedStore();
  try {
    const head = (await k.store.head()).oid;
    const r = await createLegalPage(k.f, 'imprint', { ...CTX, limit: (_t, field) => (field === 'paragraphs/*' ? 20 : undefined) });
    assert.equal(r.ok ? 'ok' : r.error, 'legal_page_too_long');
    assert.equal((await k.store.head()).oid, head);
  } finally {
    k.done();
  }
});

test('LPC-06 the kit text block wins over the core section when the explainer allows it', () => {
  assert.equal(kitTextType(['explainer-section', 'tenant-text']), 'tenant-text');
  assert.equal(kitTextType(['berlo-text']), 'berlo-text');
  assert.equal(kitTextType(['explainer-section']), null);
});

test('LPC-07 no explainer page left: the legal page is built on any page, on the explainer template with the core section', async () => {
  const root = mkdtempSync(join(tmpdir(), 'legal-pages-'));
  try {
    cpSync('seed/pages', join(root, 'pages'), { recursive: true, filter: (src) => !/(kapcsolat|mcp)\.[a-z]+\.json$/.test(src) });
    const store = createFileStore(root);
    const r = await createLegalPage({ store, subject: ADMIN, audit: { backend: createMemoryAuditBackend() } }, 'imprint', CTX);
    assert.equal(r.ok, true, JSON.stringify(r));
    const doc = (await read(store, 'pages/impresszum.hu.json'))!;
    assert.deepEqual([doc.template, doc.allow], ['l5-explainer', ['explainer-section']]);
    assert.ok(doc.blocks.every((b) => b.type === 'explainer-section'));
    assert.equal('menuKivetel' in doc, false, 'no placement exception is copied from the source');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('LPC-08 the footer link goes into each locale\'s frame draft, so the placement gate passes on a site being built', async () => {
  const k = seedStore({ 'oldal.json': '{"v":1,"allapot":"epul"}\n' });
  try {
    const r = await createLegalPage(k.f, 'imprint', CTX);
    assert.equal(r.ok && r.footerLink, 'written', JSON.stringify(r));
    for (const l of routing.locales) {
      const frame = JSON.parse(new TextDecoder().decode((await k.store.read(`oldal-keret-draft.${l}.json`))!.bytes));
      assert.deepEqual(frame.lablec.linkek.map((x: { href: string }) => x.href), ['/impresszum'], l);
    }
    // the site's own languages only: a tenant tree may have one, and then there is no draft of the other
    const label: Record<string, string> = { hu: 'Impresszum', en: 'Legal notice' };
    for (const l of routing.locales) {
      const frame = JSON.parse(new TextDecoder().decode((await k.store.read(`oldal-keret-draft.${l}.json`))!.bytes));
      assert.equal(frame.lablec.linkek[0].cimke, label[l], l);
    }
    await assertElhelyezve(k.store, ['impresszum']);
    // the second page keeps the first link and adds its own
    const p = await createLegalPage(k.f, 'privacy', CTX);
    assert.equal(p.ok && p.footerLink, 'written');
    const first = JSON.parse(new TextDecoder().decode((await k.store.read(`oldal-keret-draft.${routing.defaultLocale}.json`))!.bytes));
    assert.deepEqual(first.lablec.linkek.map((x: { href: string }) => x.href), ['/impresszum', '/adatkezeles']);
    assert.ok(r.ok && /piszkozat/.test(r.message), 'the answer says where the link went');
  } finally {
    k.done();
  }
});

test('LPC-09 a footer that already links the page is left alone', async () => {
  const frame = JSON.stringify({ v: 1, lablec: { linkek: [{ key: 'impresszum', cimke: 'Impresszum', href: '/impresszum' }] } });
  const k = seedStore({ 'oldal-keret-draft.hu.json': frame, 'oldal-keret-draft.en.json': frame });
  try {
    const r = await createLegalPage(k.f, 'imprint', CTX);
    assert.equal(r.ok && r.footerLink, 'present', JSON.stringify(r));
  } finally {
    k.done();
  }
});

// Measured in a Cowork run: a design install is pending (`design/elo.json` exists) and the Studio
// branch's explainer already allows the new design's text block. A legal page written with it is refused at publish.
const NEW_ALLOW = ['explainer-section', 'tenant-text'];

test('LPC-10 a pending design whose text block is not live: the legal page takes the core section', () => {
  assert.equal(legalBlockType(NEW_ALLOW, new Set()), 'explainer-section');
  assert.equal(legalBlockType(NEW_ALLOW, new Set(['tenant-hero'])), 'explainer-section');
  assert.equal(legalBlockType(['tenant-text'], new Set()), 'explainer-section');
});

test('LPC-11 the kit text block stays when it is live, in either spelling, or when no design install is pending', () => {
  assert.equal(legalBlockType(NEW_ALLOW, null), 'tenant-text');
  assert.equal(legalBlockType(NEW_ALLOW, new Set(['tenant-text'])), 'tenant-text');
  assert.equal(legalBlockType(['berlo-text'], new Set(['tenant-text'])), 'berlo-text');
});

// Measured on a site with an installed design: the run measured its text block's limits on the
// design's own sample (title 30, paragraph 20), and both legal pages were refused.
const CASES = [['paragraph', 'paragraphs/*', 10], ['title', 'title', 5]] as const;
const kitOnly = (field: 'title' | 'paragraphs/*', max: number): LegalContext['limit'] => (type, f) => (type === 'tenant-text' && f === field ? max : undefined);

test('LPC-13 over the text block\'s measured limit the core section carries the text; a fitting text stays', () => {
  const texts = new Map([['hu', { sections: [{ id: 'a', title: 'Az adatkezelő', paragraphs: ['Egy rövid mondat. És még egy.'] }] }]]);
  // only the second locale overflows: both move, one block type for the page set
  const two = legalBlocks('tenant-text', new Map([['en', { sections: [{ id: 'a', title: 'Who', paragraphs: ['Us.'] }] }], ...texts]), kitOnly('paragraphs/*', 10));
  assert.ok(!('over' in two));
  assert.deepEqual([...two.blocks.values()].map((b) => b[0].type), ['explainer-section', 'explainer-section']);
  for (const [name, field, max] of CASES) {
    const fit = legalBlocks('tenant-text', texts, kitOnly(field, max));
    assert.ok(!('over' in fit), name);
    assert.equal(fit.type, 'explainer-section', name);
    assert.deepEqual(fit.blocks.get('hu')![0].props, { title: 'Az adatkezelő', anchor: 'a', paragraphs: ['Egy rövid mondat. És még egy.'] });
  }
  const split = legalBlocks('tenant-text', texts, kitOnly('paragraphs/*', 20));
  assert.ok(!('over' in split) && split.type === 'tenant-text', 'a text the limit only splits stays in the kit block');
  assert.deepEqual(split.blocks.get('hu')![0].props, { title: 'Az adatkezelő', paragraphs: ['Egy rövid mondat.', 'És még egy.'] });
});

// The whole route needs a tree that declares `tenant-text` (a tenant tree); the core tree has no tenant block type.
test(
  'LPC-12 the created page passes the publish guard of a pending design',
  { skip: !osszesBlokkTipus().includes('tenant-text') },
  async () => {
    const root = mkdtempSync(join(tmpdir(), 'legal-pages-'));
    try {
      cpSync('seed/pages', join(root, 'pages'), { recursive: true });
      const source = JSON.stringify({ path: 'kapcsolat', template: 'l5-explainer', allow: NEW_ALLOW, blocks: [] });
      for (const l of routing.locales) writeFileSync(join(root, `pages/kapcsolat.${l}.json`), source);
      mkdirSync(join(root, 'design'), { recursive: true });
      writeFileSync(join(root, 'design/elo.json'), '{"schema":1,"blokkTipusok":[]}');
      const store = createFileStore(root);
      const r = await createLegalPage({ store, subject: ADMIN, audit: { backend: createMemoryAuditBackend() } }, 'imprint', CTX);
      assert.equal(r.ok, true, JSON.stringify(r));
      const doc = (await read(store, `pages/impresszum.${routing.defaultLocale}.json`))!;
      assert.equal(eloTipusHiba(doc, await eloBlokkTipusok(store), 'impresszum', routing.defaultLocale), null);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);

test(
  'LPC-14 the whole route over a measured limit: both legal pages are written on the core section',
  { skip: !osszesBlokkTipus().includes('tenant-text') },
  async () => {
    const source = JSON.stringify({ path: 'kapcsolat', template: 'l5-explainer', allow: ['tenant-text'], blocks: [] });
    // the control: with no limit the kit block is picked, so a core section below is the limit's doing
    const control = seedStore(Object.fromEntries(routing.locales.map((l) => [`pages/kapcsolat.${l}.json`, source])));
    try {
      assert.equal((await createLegalPage(control.f, 'imprint', CTX)).ok, true);
      assert.equal((await read(control.store, `pages/impresszum.${routing.defaultLocale}.json`))!.blocks[0].type, 'tenant-text');
    } finally {
      control.done();
    }
    for (const [name, field, max] of CASES) {
      const k = seedStore(Object.fromEntries(routing.locales.map((l) => [`pages/kapcsolat.${l}.json`, source])));
      try {
        for (const [kind, path] of [['imprint', 'impresszum'], ['privacy', 'adatkezeles']] as const) {
          const r = await createLegalPage(k.f, kind, { ...CTX, limit: kitOnly(field, max) });
          assert.equal(r.ok, true, `${name} ${JSON.stringify(r)}`);
          for (const l of routing.locales) {
            const doc = (await read(k.store, `pages/${path}.${l}.json`))!;
            assert.ok(doc.blocks.length > 0 && doc.blocks.every((b) => b.type === 'explainer-section'), `${name} ${path} ${l}`);
          }
        }
      } finally {
        k.done();
      }
    }
  },
);
