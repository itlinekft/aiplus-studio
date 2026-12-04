import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

import { baselineErrors, icuArgs, isStrictKey, lowered, overrideErrors, parityErrors, run, scanSource, STRICT_PREFIXES } from './check-studio-language.mjs';

// `studio-i18n-en` 1.3, design D4.

const ROOT = resolve(import.meta.dirname, '..');

test('the AST scan finds JSX text (an own line too), attributes, strings and templates', () => {
  const src = [
    "export function A({ n }: { n: number }) {",
    "  const s = 'Mentés';",
    '  const t = `Még ${n} lap`;',
    '  return (',
    '    <div title="Bezárás">',
    '      Közzététel',
    '      <span>{s}{t}</span>',
    '    </div>',
    '  );',
    '}',
  ].join('\n');
  const f = scanSource(src, 'a.tsx');
  assert.deepEqual(f.map((x) => x.kind).sort(), ['jsx-attr', 'jsx-text', 'string', 'template']);
  assert.equal(f.find((x) => x.kind === 'jsx-text')?.line, 6);
});

test('skipped: comments, imports, keys, console and logger arguments, the allow-list, accent-free text', () => {
  const src = [
    "import x from './fájl.ts';",
    '// Megjegyzés: ékezetes',
    '/* Több soros ékezetes */',
    "const o = { 'kulcsé': 1, ['számított']: 2 };",
    "type T = 'típus';",
    "console.info(`[oldal] élesítve: ${o}`);",
    "console.warn('figyelmeztetés');",
    "logger.error('hiba történt');",
    "const m = 'Mintaszöveg MINTA: és [KITÖLTENDŐ…]'.length;",
    "const a = 'MINTA: [KITÖLTENDŐ…]';",
    "const v = 'Vissza';",
  ].join('\n');
  const f = scanSource(src, 'b.ts');
  assert.deepEqual(f.map((x) => x.line), [9], JSON.stringify(f));
});

test('skipped: the message of a content-store commit (a log trail, D7); counted: any other message or commit text', () => {
  const src = [
    "await f.store.commit(w, { message: 'oldal: élesítve (Studio, Indulás)', expectedVersion: v });",
    'await store.commit(w, {',
    '  message:',
    '    `studio: ${p} mentve a draftba` +',
    "    (n > 0 ? `; szerkezet igazítva: ${n}` : ''),",
    '});',
    "const r = { message: 'Ez a szerkesztőnek szól.' };",
    "notify({ message: 'Ez is neki szól.' });",
    "await f.store.commit(w, { note: 'nem az üzenet' });",
  ].join('\n');
  const f = scanSource(src, 'c.ts');
  assert.deepEqual(f.map((x) => x.line), [7, 8, 9], JSON.stringify(f));
});

test('ICU arguments: plain, typed, nested plural branches, quoting', () => {
  assert.deepEqual(icuArgs('Szia {nev}!'), ['nev']);
  assert.deepEqual(icuArgs('{n, number} lap, {d, date, short}'), ['d', 'n']);
  assert.deepEqual(icuArgs('{n, plural, one {# lap {x}} other {# lap}}'), ['n', 'x']);
  assert.deepEqual(icuArgs("Írd: '{igen}' és ''{a}''"), ['a']);
  assert.deepEqual(icuArgs("'<'meta> # jel"), []);
  assert.throws(() => icuArgs('Nyitott {'));
  assert.throws(() => icuArgs('Zárt }'));
});

test('parity: a key in one language, different arguments, broken ICU — over the given (core) catalogue', () => {
  const hu = { studio: { golive: { x: 'Csak itt', a: '{n} lap' }, ok: 'Igen' }, cegadat: { y: 'régi' } };
  const en = { studio: { golive: { a: '{m} pages' }, ok: 'Yes {' }, cegadat: { y: 'old' } };
  const e = parityErrors(hu, en);
  assert.ok(e.includes('ERROR SL2 studio.golive.x: only in hu'), e.join('\n'));
  assert.ok(e.some((l) => l.startsWith('ERROR SL3 studio.golive.a:')), e.join('\n'));
  assert.ok(e.includes('ERROR SL4 studio.ok: not a valid ICU message (en)'), e.join('\n'));
  assert.equal(e.length, 3);
});

test('the baseline is shrink-only; --record never raises it', () => {
  assert.deepEqual(baselineErrors({ 'a.ts': 3, 'b.ts': 1 }, { 'a.ts': 3 }), ['ERROR SL1 b.ts: 1 Hungarian string(s), baseline 0 (+1)']);
  assert.deepEqual(baselineErrors({ 'a.ts': 2 }, { 'a.ts': 3 }), []);
  assert.deepEqual(lowered({ 'a.ts': 5, 'b.ts': 1, 'n.ts': 9 }, { 'a.ts': 3, 'b.ts': 4, 'c.ts': 2 }), { 'a.ts': 3, 'b.ts': 1 });
});

test('the real tree is green against its baseline', () => {
  const r = run(ROOT);
  assert.equal(r.code, 0, r.lines.join('\n'));
});

test('a tenant tree: the tenant catalogue\'s own keys and the tenant layer never break it', () => {
  const tree = mkdtempSync(join(tmpdir(), 'studio-lang-'));
  try {
    for (const d of ['src/components/studio', 'src/lib/studio', 'src/lib/oldal', 'messages', 'scripts/studio-language-baseline.json']) {
      cpSync(join(ROOT, d), join(tree, d), { recursive: true });
    }
    cpSync(join(ROOT, 'src/app'), join(tree, 'src/app'), { recursive: true });
    // The tenant's own catalogue keys (Hungarian only) and a Hungarian tenant-layer component.
    const berloHu = JSON.parse(readFileSync(join(tree, 'messages/tenant/hu.json'), 'utf8'));
    berloHu.sajatNevter = { csakMagyar: 'Csak a bérlőé' };
    berloHu.studio = { tabs: { menu: 'Navigáció' } };
    writeFileSync(join(tree, 'messages/tenant/hu.json'), JSON.stringify(berloHu));
    mkdirSync(join(tree, 'src/tenant/layout'), { recursive: true });
    writeFileSync(join(tree, 'src/tenant/layout/Fejlec.tsx'), 'export const F = () => <p>Üdvözöljük</p>;\n');
    const r = run(tree);
    assert.equal(r.code, 0, r.lines.join('\n'));
  } finally {
    rmSync(tree, { recursive: true, force: true });
  }
});

test('SL5 a tenant override of mcp.* or studio.door.* must format with the core key\'s variables (6.5)', () => {
  const core = {
    hu: { mcp: { instructions: '{siteName} Studio.' }, studio: { door: { page: { archive: 'A(z) /{path} lap ({langs}).' } }, tabs: { menu: 'Menü' } } },
    en: { mcp: { instructions: '{siteName} Studio.' }, studio: { door: { page: { archive: 'Page /{path} ({langs}).' } }, tabs: { menu: 'Menu' } } },
  };
  assert.deepEqual(overrideErrors(core, { hu: {}, en: {} }), []);
  // Good overrides: fewer variables, the same ones, a tenant's own key.
  const good = {
    hu: { mcp: { instructions: 'A {siteName} írófelülete.', sajat: 'Csak a bérlőé {x' }, studio: { door: { page: { archive: 'Archiválás.' } } } },
    en: {},
  };
  assert.deepEqual(overrideErrors(core, good), []);
  // Broken: unparsable, an unknown variable, not a string.
  const bad = {
    hu: { mcp: { instructions: 'Hibás {' }, studio: { door: { page: { archive: '/{ut} lap' } }, tabs: { menu: 'Nav {' } } },
    en: { mcp: { instructions: { nested: 'x' } } },
  };
  const e = overrideErrors(core, bad);
  assert.equal(e.length, 3, e.join('\n'));
  assert.match(e[0], /^ERROR SL5 mcp\.instructions: .*\(hu: INVALID_MESSAGE\)/);
  assert.match(e[1], /^ERROR SL5 studio\.door\.page\.archive: .*\(hu: FORMATTING_ERROR\)/);
  assert.match(e[2], /^ERROR SL5 mcp\.instructions: .*\(en: not a string\)/);
  // `studio.tabs.*` is not strict: its broken override falls back to the core at run time and is not SL5's.
  assert.ok(!e.some((x) => x.includes('studio.tabs')));
});

test('SL5 a tenant override that replaces a subtree of strict keys with a non-object is an error (7.1)', () => {
  const core = {
    hu: { mcp: { instructions: 'x', tools: { a: { title: 'A' } } }, studio: { door: { page: { archive: 'A' }, b: 'B' }, tabs: { menu: 'Menü' } } },
    en: { mcp: { instructions: 'x', tools: { a: { title: 'A' } } }, studio: { door: { page: { archive: 'A' }, b: 'B' }, tabs: { menu: 'Menu' } } },
  };
  // The door replaced by a string: one error for the ancestor, not one per key under it.
  const e1 = overrideErrors(core, { hu: { studio: { door: 'x' } }, en: {} });
  assert.deepEqual(e1, ["ERROR SL5 studio.door: the tenant override is not an object, so it replaces the core's strict keys under it (hu)"]);
  // A deeper ancestor, an array, null, and the whole namespace.
  const e2 = overrideErrors(core, { hu: { mcp: { tools: ['x'] } }, en: { studio: { door: { page: null } } } });
  assert.equal(e2.length, 2, e2.join('\n'));
  assert.match(e2[0], /^ERROR SL5 mcp\.tools: .*\(hu\)$/);
  assert.match(e2[1], /^ERROR SL5 studio\.door\.page: .*\(en\)$/);
  assert.deepEqual(overrideErrors(core, { hu: {}, en: { mcp: 'x' } }), ["ERROR SL5 mcp: the tenant override is not an object, so it replaces the core's strict keys under it (en)"]);
  assert.match(overrideErrors(core, { hu: { studio: 'x' }, en: {} })[0], /^ERROR SL5 studio: /);
  // A non-strict subtree replaced is not SL5's; an object ancestor with a tenant's own keys is fine.
  assert.deepEqual(overrideErrors(core, { hu: { studio: { tabs: 'x', door: { sajat: 'y' } } }, en: {} }), []);
});

test('the strict prefixes are one list with the resolver\'s (7.1)', () => {
  const shared = JSON.parse(readFileSync(join(ROOT, 'src/lib/copy-strict-prefixes.json'), 'utf8'));
  assert.deepEqual(STRICT_PREFIXES, shared.prefixes);
  assert.deepEqual(shared.prefixes, ['mcp', 'studio.door']);
  assert.ok(isStrictKey('studio.door.page.archive') && isStrictKey('mcp.instructions'));
  assert.ok(!isStrictKey('studio.doorway.x') && !isStrictKey('studio.tabs.menu') && !isStrictKey('mcpx.a'));
  const resolver = readFileSync(join(ROOT, 'src/lib/copy-resolver.ts'), 'utf8');
  assert.match(resolver, /from '\.\/copy-strict-prefixes\.json'/);
  assert.doesNotMatch(resolver, /startsWith\('mcp\.'\)/, 'no second, hard-coded list in the resolver');
});

test('SL5 in a tenant tree: run and --overrides fail on a broken mcp.* override', () => {
  const tree = mkdtempSync(join(tmpdir(), 'studio-lang-sl5-'));
  try {
    for (const d of ['src/components/studio', 'src/lib/studio', 'src/lib/oldal', 'messages', 'scripts/studio-language-baseline.json']) {
      cpSync(join(ROOT, d), join(tree, d), { recursive: true });
    }
    cpSync(join(ROOT, 'src/app'), join(tree, 'src/app'), { recursive: true });
    assert.equal(run(tree, { overridesOnly: true }).code, 0);
    const berloEn = JSON.parse(readFileSync(join(tree, 'messages/tenant/en.json'), 'utf8'));
    berloEn.mcp = { instructions: 'Broken {' };
    writeFileSync(join(tree, 'messages/tenant/en.json'), JSON.stringify(berloEn));
    const o = run(tree, { overridesOnly: true });
    assert.equal(o.code, 1);
    assert.match(o.lines.join('\n'), /ERROR SL5 mcp\.instructions: .*\(en: INVALID_MESSAGE\)/);
    assert.equal(run(tree).code, 1);
    // A replaced door subtree in the tenant's hu catalogue fails the gate too (7.1).
    berloEn.mcp = {};
    writeFileSync(join(tree, 'messages/tenant/en.json'), JSON.stringify(berloEn));
    const berloHu = JSON.parse(readFileSync(join(tree, 'messages/tenant/hu.json'), 'utf8'));
    berloHu.studio = { ...(berloHu.studio ?? {}), door: 'x' };
    writeFileSync(join(tree, 'messages/tenant/hu.json'), JSON.stringify(berloHu));
    const d = run(tree, { overridesOnly: true });
    assert.equal(d.code, 1);
    assert.match(d.lines.join('\n'), /ERROR SL5 studio\.door: the tenant override is not an object.*\(hu\)/);
  } finally {
    rmSync(tree, { recursive: true, force: true });
  }
});
