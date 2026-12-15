import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import type { PageDocument } from './block-model.ts';
import { parsePageDocument } from './parse-page.ts';
import { isTenantName, mapLegacyTenantName, mapLegacyTenantNames } from './tenant-names.ts';

// `english-public-names` D4 — the `tenant-` prefix and the permanent read mapping of the stored `berlo-` names.

const legacyDoc = () =>
  ({
    path: 'proba',
    template: 'berlo-l6-csalad',
    allow: ['solution-faq', 'berlo-galeria'],
    blocks: [
      { id: 'berlo-galeria', type: 'berlo-galeria', props: { note: 'berlo-galeria stays in props' } },
      { id: 'faq', type: 'solution-faq', props: {} },
    ],
  }) as unknown as PageDocument;

test('TN-01 isTenantName: only the tenant- prefix; the legacy spelling is not a tenant name after the mapping', () => {
  assert.equal(isTenantName('tenant-galeria'), true);
  assert.equal(isTenantName('berlo-galeria'), false);
  assert.equal(isTenantName('solution-faq'), false);
  assert.equal(isTenantName('l2-solution'), false);
});

test('TN-02 mapLegacyTenantNames maps block type, template and every allow entry — and nothing else (ids and props keep their text)', () => {
  const d = mapLegacyTenantNames(legacyDoc());
  assert.equal(d.template, 'tenant-l6-csalad');
  assert.deepEqual(d.allow, ['solution-faq', 'tenant-galeria']);
  assert.deepEqual(d.blocks.map((b) => b.type), ['tenant-galeria', 'solution-faq']);
  assert.equal(d.blocks[0]!.id, 'berlo-galeria', 'a block id is the instance’s, never renamed');
  assert.deepEqual(d.blocks[0]!.props, { note: 'berlo-galeria stays in props' });
});

test('TN-03 the mapping is pure and idempotent: the input is untouched, a mapped or core document comes back as the same object', () => {
  const input = legacyDoc();
  const before = JSON.stringify(input);
  const once = mapLegacyTenantNames(input);
  assert.equal(JSON.stringify(input), before);
  assert.notEqual(once, input);
  assert.equal(mapLegacyTenantNames(once), once);
  const core = { path: 'x', template: 'l2-solution', allow: ['solution-faq'], blocks: [{ id: 'a', type: 'solution-faq', props: {} }] } as unknown as PageDocument;
  assert.equal(mapLegacyTenantNames(core), core);
  assert.equal(mapLegacyTenantName('tenant-x'), 'tenant-x');
  assert.equal(mapLegacyTenantName('berlo-x'), 'tenant-x');
});

test('TN-04 parsePageDocument maps from bytes and from text, and throws on broken JSON like JSON.parse', () => {
  const text = JSON.stringify(legacyDoc());
  for (const source of [text, new TextEncoder().encode(text)]) {
    const d = parsePageDocument(source);
    assert.deepEqual(d.blocks.map((b) => b.type), ['tenant-galeria', 'solution-faq']);
    assert.deepEqual(d.allow, ['solution-faq', 'tenant-galeria']);
  }
  assert.throws(() => parsePageDocument('{"path":'), SyntaxError);
});

test('TN-05 a stored berlo- page reads and lists as tenant-; a history version restores; a save and a restore write tenant- (child process, real read/restore/save paths)', () => {
  const child = fileURLToPath(new URL('./__fixtures__/tenant-names-child.ts', import.meta.url));
  const out = execFileSync(process.execPath, ['--experimental-strip-types', '--experimental-test-module-mocks', '--no-warnings', child], { encoding: 'utf8' });
  const e = JSON.parse(out.trim().split('\n').at(-1)!);
  assert.equal(e.storedHasLegacy, true, 'the seed really is a pre-v0.14 document');
  assert.deepEqual(e.read, { types: ['solution-faq', 'tenant-showcase'], allow: ['tenant-showcase'] });
  // A tenant tree's own theme (src/tenant/tema.ts) adds its block types to the list, so only the mocked one is pinned.
  assert.deepEqual([e.list.has, e.list.legacy, e.list.labels['tenant-showcase']], [true, false, 'Vitrin']);
  assert.deepEqual(Object.keys(e.list.labels).filter((k) => !k.startsWith('tenant-')), [], 'every listed label key carries tenant-');
  assert.equal(e.restore.ok, true, JSON.stringify(e.restore));
  assert.ok(e.restore.draft.includes('tenant-showcase') && !e.restore.draft.includes('berlo-'), 'the restored draft carries tenant- and no berlo-');
  assert.equal(e.save.ok, true, JSON.stringify(e.save));
  assert.ok(e.save.draft.includes('tenant-showcase') && !e.save.draft.includes('berlo-'), 'the saved draft carries tenant- and no berlo-');
});

test('TN-06 every theme block renderer table is keyed by the theme’s declared tenant- types (a missed key gives no component)', { skip: !existsSync(join(import.meta.dirname, '..', '..', '..', 'temak')) && 'temak/ is absent in this tree' }, () => {
  const root = join(import.meta.dirname, '..', '..', '..');
  const temak = join(root, 'temak');
  let seen = 0;
  for (const name of readdirSync(temak)) {
    const tema = join(temak, name, 'tenant', 'tema.ts');
    const blocks = join(temak, name, 'layout', 'components', 'blocks', 'berloBlocks.tsx');
    if (!statSync(join(temak, name)).isDirectory()) continue;
    let temaText: string;
    try {
      temaText = readFileSync(tema, 'utf8');
    } catch {
      continue;
    }
    const declared = [...temaText.matchAll(/type:\s*'([^']+)'/g)].map((m) => m[1]!);
    for (const type of declared) {
      seen++;
      assert.ok(isTenantName(type), `${name}: the declared type ${type} carries the tenant- prefix`);
      assert.ok(readFileSync(blocks, 'utf8').includes(`'${type}':`), `${name}: the renderer table has the key ${type}`);
    }
    assert.ok(!/berlo-[a-z]/.test(temaText.replace(/`[^`]*`/g, '')), `${name}: tema.ts spells no berlo- type`);
  }
  assert.ok(seen > 0, 'at least one theme declares a tenant block type');
});

// ── the guard: one parse helper (design D4) ──────────────────────────────────────────────────

function* sources(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) yield* sources(p);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) yield p;
  }
}

test('TN-07 guard: no page document is parsed outside the helper (JSON.parse(…) as PageDocument, a generic json<PageDocument>)', () => {
  const src = join(import.meta.dirname, '..', '..');
  const bad: string[] = [];
  for (const file of sources(src)) {
    if (file.endsWith(join('blocks', 'parse-page.ts'))) continue;
    const text = readFileSync(file, 'utf8');
    // `PageDocument['blocks']` (a deep clone of blocks, not a stored document) is not a parse of a document.
    if (/JSON\.parse\([^\n]*\)\s+as\s+PageDocument\b(?!\[)/.test(text) || /\b\w*[jJ]son<PageDocument>\(/.test(text) || /:\s*PageDocument\s*=\s*JSON\.parse\(/.test(text)) {
      bad.push(file.slice(src.length + 1));
    }
  }
  assert.deepEqual(bad, [], 'read stored page documents with parsePageDocument (src/lib/blocks/parse-page.ts)');
});
