import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NAV_SEAT_LIMIT } from '../site-map.ts';
import { LOCALES, MenuOpError, firstRowValue, indentEntry, insertEntry, moveEntry, outdentEntry, removeEntry, renameEntry, type NavDocs } from './menu-ops.ts';
import { MENU_DEPTH_LIMIT, menuFor, menuRank, validateNavDocument, type NavDocument } from './nav-model.ts';

// SELFTEST — `menu-third-level` 1.1, 1.2, 6.1–6.3: the live menu has at most two levels; a third level and a parent
// cycle are refused for the entry being written only. The pages are store pages, so the fixture needs no test store.

const PAGES = new Set(['/polok/felnott', '/polok', '/polok/gyerek', '/polok/gyerek/kapucnis', '/mas', '/rolam']);

/** Pólók › Gyerek (two levels), a lone top entry „Más" and „Rólam". */
const twoLevels = (): NavDocument => ({
  entries: [
    { href: '/polok', label: 'Pólók', order: 1 },
    { href: '/polok/gyerek', label: 'Gyerek', parent: '/polok', order: 1 },
    { href: '/mas', label: 'Más', order: 2 },
    { href: '/rolam', label: 'Rólam', order: 3 },
  ],
});

/** The same plus a stored third level: Pólók › Gyerek › Kapucnis. */
const threeLevels = (): NavDocument => {
  const d = twoLevels();
  d.entries.push({ href: '/polok/gyerek/kapucnis', label: 'Kapucnis', parent: '/polok/gyerek', order: 1 });
  return d;
};

const docsOf = (make: () => NavDocument): NavDocs => Object.fromEntries(LOCALES.map((l) => [l, make()]));
const docs = (): NavDocs => docsOf(twoLevels);
const labelsOf = (label: string) => Object.fromEntries(LOCALES.map((l) => [l, label]));

const refusal = (fn: () => unknown): MenuOpError => {
  try {
    fn();
  } catch (err) {
    if (err instanceof MenuOpError) return err;
    throw err;
  }
  return assert.fail('no MenuOpError');
};

test('MD-1 menuFor carries the second level and nothing below it', () => {
  assert.equal(MENU_DEPTH_LIMIT, 2);
  const polok = menuFor(twoLevels(), 'nav').find((i) => i.label === 'Pólók');
  assert.ok(polok);
  assert.deepEqual(polok.children.map((c) => [c.label, c.href, c.match, c.planned]), [['Gyerek', '/polok/gyerek', '/polok/gyerek', false]]);
  assert.deepEqual(polok.children[0].children, []);
});

test('MD-2 a planned second-level entry shows as planned, without a link; an unpublished one too', () => {
  const doc = twoLevels();
  doc.entries.push({ label: 'Hamarosan', parent: '/polok', order: 2, planned: true });
  const kids = menuFor(doc, 'nav').find((i) => i.label === 'Pólók')!.children;
  assert.deepEqual(kids.map((c) => [c.label, c.planned, c.href]), [
    ['Gyerek', false, '/polok/gyerek'],
    ['Hamarosan', true, undefined],
  ]);
  const unpublished = menuFor(twoLevels(), 'nav', { elo: (h) => h !== '/polok/gyerek' });
  const g = unpublished.find((i) => i.label === 'Pólók')!.children[0];
  assert.deepEqual([g.label, g.planned, g.href], ['Gyerek', true, undefined]);
});

test('MD-3 a hidden section anchor is left out at the second level', () => {
  const doc = twoLevels();
  doc.entries.push({ href: '/polok#meret', label: 'Méret', parent: '/polok', order: 2 });
  const menu = menuFor(doc, 'nav', { elo: (h) => !h.includes('#') });
  assert.deepEqual(menu[0].children.map((c) => c.label), ['Gyerek']);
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

test('MD-5 menuRank walks two levels depth-first', () => {
  const doc = twoLevels();
  doc.entries.push({ href: '/polok/felnott', label: 'Felnőtt', parent: '/polok', order: 2 });
  const rank = menuRank(doc);
  assert.deepEqual(
    [...rank.entries()].sort((a, b) => a[1] - b[1]).map(([href]) => href),
    ['/polok', '/polok/gyerek', '/polok/felnott', '/mas', '/rolam'],
  );
});

test('MD-6 validateNavDocument (strict) refuses a third level and a parent cycle', () => {
  assert.throws(() => validateNavDocument(threeLevels(), 'test'), /Kapucnis.*level 3.*at most 2 levels/);

  const cycle: NavDocument = {
    entries: [
      { href: '/a', label: 'A', parent: '/b', order: 1 },
      { href: '/b', label: 'B', parent: '/a', order: 1 },
    ],
  };
  assert.throws(() => validateNavDocument(cycle, 'test'), /its own ancestor/);
  const self: NavDocument = { entries: [{ href: '/a', label: 'A', parent: '/a', order: 1 }] };
  assert.throws(() => validateNavDocument(self, 'test'), /its own ancestor/);

  assert.doesNotThrow(() => validateNavDocument(twoLevels(), 'test'));
});

test('MD-7 insert: a third level is refused with limit 2, nothing is written; the second level is accepted', () => {
  const before = JSON.stringify(docs());
  const input = docs();
  const err = refusal(() => insertEntry(input, { parent: '/polok/gyerek', href: '/polok/gyerek/kapucnis', labels: labelsOf('Kapucnis') }, PAGES));
  assert.equal(err.kod, 'melyseg');
  assert.deepEqual(err.copy, { key: 'studio.menuOps.tooDeep', vars: { label: 'Kapucnis', limit: 2 } });
  assert.equal(JSON.stringify(input), before, 'the input documents are untouched');

  const ok = insertEntry(docs(), { parent: '/polok', href: '/polok/felnott', labels: labelsOf('Felnőtt') }, PAGES);
  assert.ok(ok.hu!.entries.some((e) => e.href === '/polok/felnott' && e.parent === '/polok'));
});

test('MD-8 move: a third level is refused, also for an entry that carries children', () => {
  const input = docs();
  // „Más" is a top entry; under „Gyerek" it would be the third level.
  const leaf = refusal(() => moveEntry(input, { href: '/mas' }, { parent: '/polok/gyerek' }));
  assert.equal(leaf.kod, 'melyseg');
  assert.deepEqual(leaf.copy, { key: 'studio.menuOps.tooDeep', vars: { label: 'Más', limit: 2 } });

  // „Pólók" carries „Gyerek": under „Más" the child would be on the third level.
  const withKids = refusal(() => moveEntry(input, { href: '/polok' }, { parent: '/mas' }));
  assert.equal(withKids.kod, 'melyseg');

  // A leaf under a top entry is fine.
  const fine = moveEntry(input, { href: '/mas' }, { parent: '/polok' });
  assert.equal(fine.hu!.entries.find((e) => e.href === '/mas')!.parent, '/polok');
  assert.equal(JSON.stringify(input), JSON.stringify(docs()), 'the input documents are untouched');
});

test('MD-9 move: under its own child is refused as a cycle, the menu is unchanged', () => {
  const input = docs();
  const before = JSON.stringify(input);
  const err = refusal(() => moveEntry(input, { href: '/polok' }, { parent: '/polok/gyerek' }));
  assert.equal(err.kod, 'ciklus');
  assert.deepEqual(err.copy, { key: 'studio.menuOps.underDescendant', vars: { label: 'Pólók' } });
  assert.equal(refusal(() => moveEntry(input, { href: '/polok' }, { parent: '/polok' })).kod, 'ciklus');
  assert.equal(JSON.stringify(input), before);
});

test('MD-10 the read path is tolerant: a stored three-level document and a cycle neither throw nor reach past level 2', () => {
  assert.throws(() => validateNavDocument(threeLevels(), 'test'), /level 3/);
  const read = validateNavDocument(threeLevels(), 'test', { tolerant: true });
  assert.equal(read.entries.length, 5);

  const polok = menuFor(read, 'nav').find((i) => i.label === 'Pólók')!;
  assert.deepEqual(polok.children.map((c) => c.label), ['Gyerek']);
  assert.deepEqual(polok.children[0].children, [], 'the third level is ignored');
  assert.deepEqual(
    [...menuRank(read).entries()].sort((a, b) => a[1] - b[1]).map(([href]) => href),
    ['/polok', '/polok/gyerek', '/mas', '/rolam'],
    'menuRank ignores the third level too',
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

test('MD-11 a stored three-level document stays editable for unrelated changes; only what is written is checked', () => {
  // Rename „Rólam" and add a top entry: both succeed although „Kapucnis" is stored on the third level.
  const renamed = renameEntry(docsOf(threeLevels), { href: '/rolam' }, labelsOf('Rólam mi'));
  assert.equal(renamed.hu!.entries.find((e) => e.href === '/rolam')!.label, 'Rólam mi');
  const added = insertEntry(docsOf(threeLevels), { href: '/polok/felnott', labels: labelsOf('Felnőtt') }, PAGES);
  assert.ok(added.hu!.entries.some((e) => e.href === '/polok/felnott' && e.parent === undefined));
  // Removing the stored third-level leaf is allowed too.
  const removed = removeEntry(docsOf(threeLevels), { href: '/polok/gyerek/kapucnis' });
  assert.ok(!removed.hu!.entries.some((e) => e.href === '/polok/gyerek/kapucnis'));

  // Inserting under a second-level entry is still a third level.
  const err = refusal(() => insertEntry(docsOf(threeLevels), { parent: '/polok/gyerek', href: '/polok/felnott', labels: labelsOf('Felnőtt') }, PAGES));
  assert.deepEqual(err.copy, { key: 'studio.menuOps.tooDeep', vars: { label: 'Felnőtt', limit: 2 } });
});

test('MD-12 savedTooDeep only when the moved entry itself sits under its own child in the stored document', () => {
  const cyclic = (): NavDocument => ({
    entries: [
      { href: '/a', label: 'A', parent: '/b', order: 1 },
      { href: '/b', label: 'B', parent: '/a', order: 1 },
      { href: '/mas', label: 'Más', order: 1 },
    ],
  });
  const input = docsOf(cyclic);
  const err = refusal(() => moveEntry(input, { href: '/a' }, { parent: '/mas' }));
  assert.equal(err.kod, 'melyseg');
  assert.deepEqual(err.copy, { key: 'studio.menuOps.savedTooDeep', vars: { label: 'A', limit: 2 } });
  // An unrelated entry moves although the document holds a cycle elsewhere.
  const free = docsOf(() => ({ entries: [...cyclic().entries, { href: '/rolam', label: 'Rólam', order: 2 }] }));
  const moved = moveEntry(free, { href: '/rolam' }, { parent: '/mas' });
  assert.equal(moved.hu!.entries.find((e) => e.href === '/rolam')!.parent, '/mas');
});

const HAS_EN = (LOCALES as readonly string[]).includes('en');

test('MD-13 the first child writes no allLabel; an existing allLabel stays', () => {
  const input: NavDocs = { hu: twoLevels(), en: twoLevels() };
  input.en!.entries.find((e) => e.href === '/mas')!.label = 'More';
  /** The entry's stored `allLabel` and the first row the header's model derives, per locale. */
  const firstRowOf = (d: NavDocs, href: string, l: (typeof LOCALES)[number]) => ({
    stored: d[l]!.entries.find((e) => e.href === href)!.allLabel,
    shown: menuFor(d[l]!, 'nav').find((i) => i.href === href)!.allLabel,
    label: d[l]!.entries.find((e) => e.href === href)!.label,
  });
  // Insert: „Más" has no children and no allLabel.
  const ins = insertEntry(input, { parent: '/mas', href: '/polok/felnott', labels: { hu: 'Felnőtt', en: 'Adult' } }, PAGES);
  // Move: „Rólam" gets its first child.
  const mv = moveEntry(docs(), { href: '/mas' }, { parent: '/rolam' });
  // The writers follow the site's own locales: a Hungarian-only site (a tenant tree runs these tests) has no en.
  for (const l of LOCALES) {
    for (const [d, href] of [[ins, '/mas'], [mv, '/rolam']] as const) {
      const row = firstRowOf(d, href, l);
      assert.equal(row.stored, undefined, `${l} ${href}`);
      assert.equal(row.shown, row.label, `${l} ${href}`);
    }
  }
  // An existing allLabel is kept.
  const kept = docs();
  kept.hu!.entries.find((e) => e.href === '/rolam')!.allLabel = 'Mind';
  assert.equal(moveEntry(kept, { href: '/mas' }, { parent: '/rolam' }).hu!.entries.find((e) => e.href === '/rolam')!.allLabel, 'Mind');
});

test('MD-14 moving an unrelated entry in a stored three-level document succeeds', () => {
  const moved = moveEntry(docsOf(threeLevels), { href: '/rolam' }, { parent: '/mas' });
  for (const l of LOCALES) assert.equal(moved[l]!.entries.find((e) => e.href === '/rolam')!.parent, '/mas');
  // The stored third level is left as it is.
  assert.equal(moved.hu!.entries.find((e) => e.href === '/polok/gyerek/kapucnis')!.parent, '/polok/gyerek');
});

const cyclic = (): NavDocument => ({
  entries: [
    { href: '/a', label: 'A', parent: '/b', order: 1 },
    { href: '/b', label: 'B', parent: '/a', order: 1 },
    { href: '/mas', label: 'Más', order: 1 },
  ],
});

test('MD-15 inserting under a parent inside a stored cycle is refused with tooDeep', () => {
  const input = docsOf(cyclic);
  const before = JSON.stringify(input);
  const err = refusal(() => insertEntry(input, { parent: '/a', href: '/rolam', labels: labelsOf('Rólam') }, PAGES));
  assert.equal(err.kod, 'melyseg');
  assert.deepEqual(err.copy, { key: 'studio.menuOps.tooDeep', vars: { label: 'Rólam', limit: 2 } });
  assert.equal(JSON.stringify(input), before);
});

test('MD-16 moveEntry stores no allLabel; the first row is the label of each language', () => {
  const input: NavDocs = { hu: twoLevels(), en: twoLevels() };
  input.en!.entries.find((e) => e.href === '/rolam')!.label = 'About me';
  const moved = moveEntry(input, { href: '/mas' }, { parent: '/rolam' });
  for (const l of LOCALES) assert.equal(moved[l]!.entries.find((e) => e.href === '/rolam')!.allLabel, undefined, l);
  const rolam = moved.hu!.entries.find((e) => e.href === '/rolam')!;
  if (HAS_EN) assert.equal(firstRowValue(moved, rolam, 'en'), 'About me');
  assert.equal(firstRowValue(moved, rolam, 'hu'), 'Rólam');
});

test('MD-17 moving an entry out of a stored cycle to the top succeeds', () => {
  const moved = moveEntry(docsOf(cyclic), { href: '/a' }, { parent: null });
  for (const l of LOCALES) {
    const a = moved[l]!.entries.find((e) => e.href === '/a')!;
    assert.equal(a.parent, undefined);
    assert.equal(moved[l]!.entries.find((e) => e.href === '/b')!.parent, '/a');
  }
});

test('MD-18 an entry with children and no stored allLabel gets its own name as the drop-down first row', () => {
  const kollekcio = menuFor(twoLevels(), 'nav').find((i) => i.children.length > 0)!;
  assert.equal(kollekcio.allLabel, kollekcio.label);
  const stored = twoLevels();
  stored.entries.find((e) => e.href === kollekcio.href)!.allLabel = 'Mind';
  assert.equal(menuFor(stored, 'nav').find((i) => i.href === kollekcio.href)!.allLabel, 'Mind');
});

test('MD-19 an entry with children cannot be indented: the depth refusal, the menu unchanged', () => {
  // „Más" above „Pólók"; „Pólók" carries „Gyerek", so under „Más" the child would be on the third level.
  const input: NavDocs = docsOf(() => ({
    entries: [
      { href: '/mas', label: 'Más', order: 1 },
      { href: '/polok', label: 'Pólók', order: 2 },
      { href: '/polok/gyerek', label: 'Gyerek', parent: '/polok', order: 1 },
    ],
  }));
  const before = JSON.stringify(input);
  const err = refusal(() => indentEntry(input, { href: '/polok' }));
  assert.equal(err.kod, 'melyseg');
  assert.deepEqual(err.copy, { key: 'studio.menuOps.tooDeep', vars: { label: 'Pólók', limit: 2 } });
  assert.equal(JSON.stringify(input), before);
  // The leaf above is fine: „Gyerek" has no children and goes under „Más" only if it is a top entry; a child is refused.
  assert.equal(refusal(() => indentEntry(input, { href: '/polok/gyerek' })).kod, 'no-entry-above');
});

test('MD-20 outdent over the seat limit is refused with the bar-full sentence, the menu unchanged', () => {
  // The bar holds NAV_SEAT_LIMIT seats and the Kapcsolat anchor takes one: fill every other seat with a top entry.
  const entries: NavDocument['entries'] = [{ href: '/polok', label: 'Pólók', order: 1 }];
  for (let i = 0; i < NAV_SEAT_LIMIT - 3; i += 1) entries.push({ href: `/t${i}`, label: `T${i}`, order: i + 2 });
  entries.push({ href: '/polok/gyerek', label: 'Gyerek', parent: '/polok', order: 1 });
  const input = docsOf(() => ({ entries: entries.map((e) => ({ ...e })) }));
  const before = JSON.stringify(input);
  // One seat is free: the first child fits.
  assert.ok(outdentEntry(input, { href: '/polok/gyerek' }).hu!.entries.some((e) => e.href === '/polok/gyerek' && e.parent === undefined));
  // Fill the last seat too: the bar is full.
  const full = docsOf(() => ({ entries: [...entries.map((e) => ({ ...e })), { href: '/t-last', label: 'Last', order: NAV_SEAT_LIMIT - 1 }] }));
  const err = refusal(() => outdentEntry(full, { href: '/polok/gyerek' }));
  assert.equal(err.kod, 'sav-plafon');
  // `entries` is what the sentence names: the menu entries the top row takes, one less than the seats (the anchor's seat).
  assert.deepEqual(err.copy, { key: 'studio.menuOps.moveOverLimit', vars: { limit: NAV_SEAT_LIMIT, entries: NAV_SEAT_LIMIT - 1 } });
  assert.equal(JSON.stringify(input), before);
});
