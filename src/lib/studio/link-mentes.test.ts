import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFileStore } from '../content-store/store-file.ts';
import type { ContentStore } from '../content-store/contract.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { allowFor } from '../blocks/templates.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import type { Subject } from './types.ts';
import { lapKulcs, mentLapot, type MentesFuggosegek } from './lap-mentes.ts';
import { horgonyok, hrefMezok, valtozottLinkek } from './link-mentes.ts';

// `link-target-edit` 2.3 — the save's changed-link check, on invented pages.

const alany: Subject = {
  origin: 'machine',
  editor: { id: 'agent-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
};
const seo = { title: 'Próba lap', description: 'd' } as unknown as PageDocument['seo'];
const LAP = (items: { q: string; a: string; key: string; href?: string }[], extra: Partial<PageDocument> = {}): PageDocument => ({
  path: 'megoldasok/proba',
  template: 'l2-solution',
  allow: [...allowFor('l2-solution')],
  seo,
  blocks: [{ id: 'faq', type: 'solution-faq', props: { items } }],
  ...extra,
});
const bajt = (d: unknown) => new TextEncoder().encode(`${JSON.stringify(d, null, 2)}\n`);

async function kornyezet(seed: Record<string, unknown> = {}) {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-link-'));
  const store: ContentStore = createFileStore(gyoker);
  const elo = (path: string) => ({ path, template: 'l2-solution', allow: [...allowFor('l2-solution')], seo, blocks: [] });
  await store.commit(
    Object.entries({ 'pages/termekek__adatlap-b.hu.json': elo('termekek/adatlap-b'), 'pages-draft/termekek__uj.hu.json': elo('termekek/uj'), 'pages-archive/termekek__regi.hu.json': elo('termekek/regi'), ...seed }).map(([path, d]) => ({ op: 'put' as const, path, bytes: bajt(d) })),
    { message: 'seed' },
  );
  const f: MentesFuggosegek = { store, subject: alany, audit: { backend: createMemoryAuditBackend() } };
  const ment = async (lap: PageDocument, forras?: { oid: string }) => mentLapot(f, { lap, locale: 'hu', expectedVersion: await store.head(), ...(forras ? { forras } : {}) });
  return { store, ment, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

const kartya = (href: string, key = 'k1') => ({ q: 'Adatlap', a: 'A termék adatlapja.', key, href });

test('the href walk, the multiset comparison and the anchor ids', () => {
  const uj = LAP([kartya('/b', 'k2'), kartya('/a', 'k1')]);
  const regi = LAP([kartya('/a', 'k1'), kartya('/b', 'k2')]);
  assert.deepEqual(hrefMezok(uj).map((m) => m.mezo), ['items/0/href', 'items/1/href']);
  assert.deepEqual(valtozottLinkek(hrefMezok(uj), hrefMezok(regi)), [], 'a reorder changes nothing');
  assert.deepEqual(valtozottLinkek(hrefMezok(LAP([kartya('/a'), kartya('/a', 'k2')])), hrefMezok(regi)).map((m) => m.ertek), ['/a']);
  assert.deepEqual([...horgonyok({ blocks: [{ id: 'hero', type: 'x', props: { anchor: 'ajanlat', x: [{ anchor: 'b' }] } }] })].sort(), ['ajanlat', 'b', 'hero']);
});

test('a wrong card link is fixed: an existing page saves', async () => {
  const k = await kornyezet();
  try {
    const v = await k.ment(LAP([kartya('/termekek/adatlap-b')]));
    assert.equal(v.ok, true, JSON.stringify(v));
    assert.equal(v.ok && v.linkFigyelmeztetes, undefined);
  } finally {
    k.takarit();
  }
});

test('a missing page, an archived page, an unsafe form, a locale prefix: refused, nothing written', async () => {
  const k = await kornyezet();
  try {
    for (const [href, minta] of [
      ['/termekek/nincs-ilyen', /nincs ilyen lap/],
      ['/termekek/regi', /archiválták/],
      ['javascript:alert(1)', /csak https:\/\/ cím/],
      ['http://pelda.hu', /csak https:\/\/ cím/],
      ['/hu/termekek/adatlap-b', /nyelvi előtag nélkül/],
    ] as const) {
      const fej = await k.store.head();
      const v = await k.ment(LAP([kartya(href)]));
      assert.equal(v.ok, false, href);
      if (!v.ok) {
        assert.equal(v.hiba, 'link_ervenytelen', href);
        assert.match(v.uzenet, minta, href);
        assert.match(v.uzenet, /faq\/items\/0\/href/);
      }
      assert.equal((await k.store.head()).oid, fej.oid, `${href}: nothing written`);
    }
  } finally {
    k.takarit();
  }
});

test('a hidden page saves with a warning; a same-page anchor, mailto, tel, https save', async () => {
  const k = await kornyezet();
  try {
    const v = await k.ment(LAP([kartya('/termekek/uj')]));
    assert.equal(v.ok, true);
    if (v.ok) {
      assert.equal(v.linkFigyelmeztetes?.[0]?.ok, 'rejtett-lap');
      assert.match(v.uzenet ?? '', /még nem látható/);
    }
    const horgony = await k.ment(LAP([kartya('#kapcsolat')]));
    assert.equal(horgony.ok && horgony.linkFigyelmeztetes?.[0]?.ok, 'horgony-nincs', 'an unknown same-page id warns (layouts hard-code section ids)');
    for (const href of ['#faq', 'mailto:info@pelda.hu', 'tel:+3612345678', 'https://pelda.example/x']) {
      const w = await k.ment(LAP([kartya(href)]));
      assert.equal(w.ok, true, href);
    }
  } finally {
    k.takarit();
  }
});

test('an older document still saves, a reorder judges nothing, and a restore only warns', async () => {
  const k = await kornyezet({
    [lapKulcs('megoldasok/proba', 'hu')]: LAP([kartya('http://regi.example', 'k1'), kartya('/termekek/torolt', 'k2')]),
  });
  try {
    const szoveg = LAP([{ ...kartya('http://regi.example', 'k1'), a: 'Új szöveg.' }, kartya('/termekek/torolt', 'k2')]);
    assert.equal((await k.ment(szoveg)).ok, true, 'a text change does not judge the stored links');
    const csere = LAP([kartya('/termekek/torolt', 'k2'), { ...kartya('http://regi.example', 'k1'), a: 'Új szöveg.' }]);
    assert.equal((await k.ment(csere)).ok, true, 'a reorder judges nothing');
    const regi = await k.ment(LAP([kartya('/termekek/nincs-ilyen')]), { oid: 'abcdef1234567' });
    assert.equal(regi.ok, true, 'a restore is not refused');
    if (regi.ok) assert.equal(regi.linkFigyelmeztetes?.[0]?.ok, 'nincs-ilyen-lap');
  } finally {
    k.takarit();
  }
});

test('a clone or an emptied block keeps its links (D4); page creation does not prefill a link', async () => {
  const { uritSzovegeket } = await import('./mezo-fa.ts');
  const { alkalmazMezok } = await import('./lap-letrehozas.ts');
  assert.deepEqual(uritSzovegeket({ q: 'Kérdés', href: '/termekek/a', items: [{ cim: 'x', href: '#ar' }] }), { q: '', href: '/termekek/a', items: [{ cim: '', href: '#ar' }] });
  const r = alkalmazMezok(LAP([kartya('/termekek/a')]), 'hu', { 'faq/items/0/href': 'javascript:alert(1)', 'faq/items/0/q': 'Új kérdés' });
  assert.deepEqual(r.elutasitott.map((e) => e.mezo), ['faq/items/0/href']);
  assert.deepEqual(r.irt, ['faq/items/0/q (hu)']);
  assert.equal((r.doc.blocks[0].props as { items: { href: string }[] }).items[0].href, '/termekek/a');
});
