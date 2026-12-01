// `map-embed` 2.2 — the page save stores a map embed as its canonical address, or refuses it. Invented pages.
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
import { mentLapot, type MentesFuggosegek } from './lap-mentes.ts';

const alany: Subject = {
  origin: 'machine',
  editor: { id: 'agent-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
};
const seo = { title: 'Próba lap', description: 'd' } as unknown as PageDocument['seo'];
const LAP = (embed: string): PageDocument => ({
  path: 'megoldasok/proba',
  template: 'l2-solution',
  allow: [...allowFor('l2-solution')],
  seo,
  blocks: [{ id: 'faq', type: 'solution-faq', props: { items: [{ key: 'k1', q: 'Hol vagytok?', a: 'Itt.', embed }] } }],
});

async function kornyezet() {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-embed-'));
  const store: ContentStore = createFileStore(gyoker);
  const f: MentesFuggosegek = { store, subject: alany, audit: { backend: createMemoryAuditBackend() } };
  const ment = async (lap: PageDocument) => mentLapot(f, { lap, locale: 'hu', expectedVersion: await store.head() });
  const draft = async () => {
    const d = await store.read('pages-draft/megoldasok__proba.hu.json');
    return d === null ? null : (JSON.parse(new TextDecoder().decode(d.bytes)) as PageDocument);
  };
  return { ment, draft, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

test('a pasted Google Maps snippet is saved as its address, and the answer says so', async () => {
  const k = await kornyezet();
  try {
    const v = await k.ment(LAP('<iframe src="https://www.google.com/maps/embed?pb=!1m18!1m12" width="600"></iframe>'));
    assert.equal(v.ok, true, JSON.stringify(v));
    assert.deepEqual(v.ok && 'embedNormalizalva' in v ? v.embedNormalizalva : null, [{ mezo: 'faq/items/0/embed' }]);
    const d = await k.draft();
    const item = (d?.blocks[0]?.props as { items: { embed: string }[] }).items[0]!;
    assert.equal(item.embed, 'https://www.google.com/maps/embed?pb=!1m18!1m12');
  } finally {
    k.takarit();
  }
});

test('an embed from another host refuses the whole save, and nothing is written', async () => {
  const k = await kornyezet();
  try {
    const v = await k.ment(LAP('<iframe src="https://evil.example/x"></iframe>'));
    assert.equal(v.ok, false);
    assert.equal(!v.ok && v.hiba, 'embed_ervenytelen');
    assert.match(!v.ok ? v.uzenet : '', /faq\/items\/0\/embed/);
    assert.doesNotMatch(!v.ok ? v.uzenet : '', /evil\.example/, 'the refusal never echoes the value');
    assert.equal(await k.draft(), null);
  } finally {
    k.takarit();
  }
});

test('an empty embed saves as it is', async () => {
  const k = await kornyezet();
  try {
    const v = await k.ment(LAP(''));
    assert.equal(v.ok, true, JSON.stringify(v));
    assert.equal(v.ok && 'embedNormalizalva' in v, false);
  } finally {
    k.takarit();
  }
});

test('a version restore keeps an embed the table now refuses, and still saves (D2)', async () => {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-embed-'));
  try {
    const store: ContentStore = createFileStore(gyoker);
    const f: MentesFuggosegek = { store, subject: alany, audit: { backend: createMemoryAuditBackend() } };
    const v = await mentLapot(f, { lap: LAP('https://evil.example/x'), locale: 'hu', expectedVersion: await store.head(), forras: { oid: 'a'.repeat(40) } });
    assert.equal(v.ok, true, JSON.stringify(v));
  } finally {
    rmSync(gyoker, { recursive: true, force: true });
  }
});
