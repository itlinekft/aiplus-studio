import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LOCALES, MenuOpError, insertEntry, moveEntry, type NavDocs } from './menu-ops.ts';
import { MENU_DEPTH_LIMIT, menuFor, menuRank, validateNavDocument, type NavDocument } from './nav-model.ts';

// SELFTEST — `menu-third-level` 1.1, 1.2: the live menu has up to three levels; a fourth level and a parent cycle are
// refused. The pages are store pages (not in the code's page table), so the fixture needs no test store.

const PAGES = new Set(['/polok/felnott', '/polok', '/polok/gyerek', '/polok/gyerek/kapucnis', '/polok/gyerek/kapucnis/csikos', '/mas']);

/** Pólók › Gyerek › Kapucnis (three levels) and a lone top entry „Más". */
const threeLevels = (): NavDocument => ({
  entries: [
    { href: '/polok', label: 'Pólók', order: 1 },
    { href: '/polok/gyerek', label: 'Gyerek', parent: '/polok', order: 1 },
    { href: '/polok/gyerek/kapucnis', label: 'Kapucnis', parent: '/polok/gyerek', order: 1 },
    { href: '/mas', label: 'Más', order: 2 },
  ],
});

const docs = (): NavDocs => Object.fromEntries(LOCALES.map((l) => [l, threeLevels()]));

const refusal = (fn: () => unknown): MenuOpError => {
  try {
    fn();
  } catch (err) {
    if (err instanceof MenuOpError) return err;
    throw err;
  }
  return assert.fail('no MenuOpError');
};

test('MD-1 menuFor carries a grandchild', () => {
  assert.equal(MENU_DEPTH_LIMIT, 3);
  const polok = menuFor(threeLevels(), 'nav').find((i) => i.label === 'Pólók');
  assert.ok(polok);
  assert.deepEqual(polok.children.map((c) => c.label), ['Gyerek']);
  const gyerek = polok.children[0];
  assert.deepEqual(gyerek.children.map((c) => [c.label, c.href, c.match, c.planned]), [
    ['Kapucnis', '/polok/gyerek/kapucnis', '/polok/gyerek/kapucnis', false],
  ]);
  assert.deepEqual(gyerek.children[0].children, []);
});

test('MD-2 a planned grandchild shows as planned, without a link; an unpublished one too', () => {
  const doc = threeLevels();
  doc.entries.push({ label: 'Hamarosan', parent: '/polok/gyerek', order: 2, planned: true });
  const grand = menuFor(doc, 'nav').find((i) => i.label === 'Pólók')!.children[0].children;
  assert.deepEqual(grand.map((c) => [c.label, c.planned, c.href]), [
    ['Kapucnis', false, '/polok/gyerek/kapucnis'],
    ['Hamarosan', true, undefined],
  ]);
  // A store page that is not published is planned at the third level as well.
  const unpublished = menuFor(threeLevels(), 'nav', { elo: (h) => h !== '/polok/gyerek/kapucnis' });
  const g = unpublished.find((i) => i.label === 'Pólók')!.children[0].children[0];
  assert.deepEqual([g.label, g.planned, g.href], ['Kapucnis', true, undefined]);
});

test('MD-3 a hidden section anchor is left out at the third level', () => {
  const doc = threeLevels();
  doc.entries.push({ href: '/polok/gyerek#meret', label: 'Méret', parent: '/polok/gyerek', order: 2 });
  const menu = menuFor(doc, 'nav', { elo: (h) => !h.includes('#') });
  assert.deepEqual(menu[0].children[0].children.map((c) => c.label), ['Kapucnis']);
});

test('MD-4 a planned top entry without a link has no children (it used to inherit every top entry)', () => {
  const doc: NavDocument = {
    entries: [
      { label: 'Majd', order: 1, planned: true },
      { href: '/mas', label: 'Más', order: 2 },
    ],
  };
  assert.deepEqual(menuFor(doc, 'nav').find((i) => i.label === 'Majd')!.children, []);
});

test('MD-5 menuRank walks three levels depth-first', () => {
  const doc = threeLevels();
  doc.entries.push({ href: '/polok/felnott', label: 'Felnőtt', parent: '/polok', order: 2 });
  const rank = menuRank(doc);
  assert.deepEqual(
    [...rank.entries()].sort((a, b) => a[1] - b[1]).map(([href]) => href),
    ['/polok', '/polok/gyerek', '/polok/gyerek/kapucnis', '/polok/felnott', '/mas'],
  );
});

test('MD-6 validateNavDocument refuses a fourth level and a parent cycle', () => {
  const four = threeLevels();
  four.entries.push({ href: '/polok/gyerek/kapucnis/csikos', label: 'Csíkos', parent: '/polok/gyerek/kapucnis', order: 1 });
  assert.throws(() => validateNavDocument(four, 'test'), /Csíkos.*level 4.*at most 3 levels/);

  const cycle: NavDocument = {
    entries: [
      { href: '/a', label: 'A', parent: '/b', order: 1 },
      { href: '/b', label: 'B', parent: '/a', order: 1 },
    ],
  };
  assert.throws(() => validateNavDocument(cycle, 'test'), /its own ancestor/);
  const self: NavDocument = { entries: [{ href: '/a', label: 'A', parent: '/a', order: 1 }] };
  assert.throws(() => validateNavDocument(self, 'test'), /its own ancestor/);

  assert.doesNotThrow(() => validateNavDocument(threeLevels(), 'test'));
});

test('MD-7 insert: a fourth level is refused, nothing is written; the third level is accepted', () => {
  const before = JSON.stringify(docs());
  const input = docs();
  const err = refusal(() =>
    insertEntry(input, { parent: '/polok/gyerek/kapucnis', href: '/polok/gyerek/kapucnis/csikos', labels: Object.fromEntries(LOCALES.map((l) => [l, 'Csíkos'])) }, PAGES),
  );
  assert.equal(err.kod, 'melyseg');
  assert.deepEqual(err.copy, { key: 'studio.menuOps.tooDeep', vars: { label: 'Csíkos', limit: 3 } });
  assert.equal(JSON.stringify(input), before, 'the input documents are untouched');

  const ok = insertEntry(docs(), { parent: '/polok/gyerek', href: '/polok/felnott', labels: Object.fromEntries(LOCALES.map((l) => [l, 'Felnőtt'])) }, PAGES);
  assert.ok(ok.hu!.entries.some((e) => e.href === '/polok/felnott' && e.parent === '/polok/gyerek'));
});

test('MD-8 move: a fourth level is refused, also for an entry that carries children', () => {
  const input = docs();
  // „Más" is a top entry; under „Kapucnis" it would be the fourth level.
  const leaf = refusal(() => moveEntry(input, { href: '/mas' }, { parent: '/polok/gyerek/kapucnis' }));
  assert.equal(leaf.kod, 'melyseg');
  assert.equal(leaf.copy?.key, 'studio.menuOps.tooDeep');

  // „Gyerek" (with „Kapucnis" below it) under „Más" would put „Kapucnis" on the fourth level once „Más" is under „Pólók".
  const withKids = moveEntry(input, { href: '/mas' }, { parent: '/polok' });
  const deepSubtree = refusal(() => moveEntry(withKids, { href: '/polok/gyerek' }, { parent: '/mas' }));
  assert.equal(deepSubtree.kod, 'melyseg');

  // One level less is fine: „Gyerek" with its child directly under the top entry „Más" is three levels.
  const fine = moveEntry(input, { href: '/polok/gyerek' }, { parent: '/mas' });
  assert.equal(fine.hu!.entries.find((e) => e.href === '/polok/gyerek')!.parent, '/mas');
  assert.equal(JSON.stringify(input), JSON.stringify(docs()), 'the input documents are untouched');
});

test('MD-9 move: under its own child or grandchild is refused as a cycle, the menu is unchanged', () => {
  const input = docs();
  const before = JSON.stringify(input);
  for (const under of ['/polok', '/polok/gyerek', '/polok/gyerek/kapucnis']) {
    const err = refusal(() => moveEntry(input, { href: '/polok' }, { parent: under }));
    assert.equal(err.kod, 'ciklus', under);
  }
  const own = refusal(() => moveEntry(input, { href: '/polok' }, { parent: '/polok/gyerek' }));
  assert.deepEqual(own.copy, { key: 'studio.menuOps.underDescendant', vars: { label: 'Pólók' } });
  assert.equal(JSON.stringify(input), before);
});

test('MD-10 the read path is tolerant: a stored four-level document and a cycle neither throw nor reach past level 3', () => {
  const four = threeLevels();
  four.entries.push({ href: '/polok/gyerek/kapucnis/csikos', label: 'Csíkos', parent: '/polok/gyerek/kapucnis', order: 1 });
  // The write path (the default) still refuses it; the read path takes it.
  assert.throws(() => validateNavDocument(four, 'test'), /level 4/);
  const read = validateNavDocument(four, 'test', { tolerant: true });
  assert.equal(read.entries.length, 5);

  const polok = menuFor(read, 'nav').find((i) => i.label === 'Pólók')!;
  assert.deepEqual(polok.children[0].children.map((c) => c.label), ['Kapucnis']);
  assert.deepEqual(polok.children[0].children[0].children, [], 'the fourth level is ignored');
  assert.deepEqual(
    [...menuRank(read).entries()].sort((a, b) => a[1] - b[1]).map(([href]) => href),
    ['/polok', '/polok/gyerek', '/polok/gyerek/kapucnis', '/mas'],
    'menuRank ignores the fourth level too',
  );

  // A cycle: its entries hang from no top entry, so they are not in the menu; a top entry next to it still is.
  const cycle: NavDocument = {
    entries: [
      { href: '/a', label: 'A', parent: '/b', order: 1 },
      { href: '/b', label: 'B', parent: '/a', order: 1 },
      { href: '/mas', label: 'Más', order: 2 },
    ],
  };
  assert.throws(() => validateNavDocument(cycle, 'test'), /its own ancestor/);
  const cyc = validateNavDocument(cycle, 'test', { tolerant: true });
  assert.deepEqual(menuFor(cyc, 'nav').map((i) => i.label), ['Más']);
  assert.deepEqual([...menuRank(cyc).keys()], ['/mas']);
});

test('MD-11 a stored four-level document: an unrelated write is refused with the person-facing way out, not a raw error', () => {
  const legacy = (): NavDocs =>
    Object.fromEntries(
      LOCALES.map((l) => {
        const d = threeLevels();
        d.entries.push({ href: '/polok/gyerek/kapucnis/csikos', label: 'Csíkos', parent: '/polok/gyerek/kapucnis', order: 1 });
        return [l, d];
      }),
    );
  const err = refusal(() => insertEntry(legacy(), { href: '/polok/felnott', labels: Object.fromEntries(LOCALES.map((l) => [l, 'Felnőtt'])) }, PAGES));
  assert.equal(err.kod, 'melyseg');
  assert.deepEqual(err.copy, { key: 'studio.menuOps.savedTooDeep', vars: { label: 'Csíkos', limit: 3 } });
});
