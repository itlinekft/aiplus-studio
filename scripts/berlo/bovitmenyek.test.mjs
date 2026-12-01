/**
 * Tests of the extension-point gate (`tenant-extension-points` 3.5/3.6). The `BVT-xx` ids are what the mutation
 * harness (`bovitmenyek-mutacio.mjs`) and a reader grep for.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { doksi, exportNevek, feluletValtozas, forma, kliensSzerverImport, magUtak, utFajlbol, vizsgal } from './bovitmenyek.mjs';

const MAG_FA = [
  'src/app/[locale]/page.tsx',
  'src/app/[locale]/[...rest]/page.tsx',
  'src/app/[locale]/mcp/page.tsx',
  'src/app/[locale]/(studio)/studio/page.tsx',
  'src/app/articles/[slug]/page.tsx',
  'src/app/api/urlap/route.ts',
  'src/app/llms.txt/route.ts',
  'src/app/robots.ts',
];
const ures = { blokkTipusok: [], sablonok: [], lapok: [], vegpontok: [], kapuk: [], skillek: [], segedek: [], integraciok: { gaMeasurementId: null }, hosztok: [] };
const m = (x) => ({ ...ures, ...x });
const LAP = { ut: '/kamara/[slug]', fajl: 'src/app/[locale]/(berlo)/kamara/[slug]/page.tsx', leiras: 'Campaign pages.' };
const kodok = (h) => h.map((x) => x.split(' ').slice(0, 3).join(' '));

test('BVT-01 the URL of a route file: locale and groups dropped, metadata routes named, shapes compare dynamic segments', () => {
  assert.deepEqual(utFajlbol('src/app/[locale]/(berlo)/kamara/[slug]/page.tsx'), { ut: '/kamara/[slug]', szegmensek: ['kamara', '[slug]'], lokalis: true });
  assert.equal(utFajlbol('src/app/(berlo)/hirlevel/[slug]/page.tsx').lokalis, false);
  assert.equal(utFajlbol('src/app/robots.ts').ut, '/robots.txt');
  assert.equal(utFajlbol('src/app/[locale]/page.tsx').ut, '/');
  assert.equal(utFajlbol('src/tenant/x.ts'), null);
  assert.equal(forma(['kamara', '[slug]']), forma(['kamara', '[id]']));
  assert.equal(forma(['[...rest]']), '/[...]');
  assert.deepEqual(magUtak([...MAG_FA, LAP.fajl]).map((r) => r.ut), ['/', '/[...rest]', '/mcp', '/studio', '/articles/[slug]', '/api/urlap', '/llms.txt', '/robots.txt']);
});

test('BVT-02 a declared page that exists, with its own components, is green; the empty manifest on the core tree is green', () => {
  assert.deepEqual(vizsgal({ m: ures, fa: MAG_FA }), []);
  const fa = [...MAG_FA, LAP.fajl, 'src/app/[locale]/(berlo)/kamara/[slug]/KampanyKartya.tsx'];
  assert.deepEqual(vizsgal({ m: m({ lapok: [LAP] }), fa }), []);
});

test('BVT-03 BV1 declared but missing; BV2 present but undeclared (a nested page.tsx needs its own entry)', () => {
  assert.deepEqual(kodok(vizsgal({ m: m({ lapok: [LAP] }), fa: MAG_FA })), [`ERROR BV1 ${LAP.fajl}:`]);
  const fa = [...MAG_FA, LAP.fajl, 'src/app/[locale]/(berlo)/kamara/[slug]/reszlet/page.tsx', 'src/app/api/berlo/x/route.ts', 'scripts/berlo/kapuk/a.mjs', 'plugin-berlo/skills/s/SKILL.md'];
  const h = vizsgal({ m: m({ lapok: [LAP] }), fa });
  assert.deepEqual(kodok(h), [
    'ERROR BV2 src/app/[locale]/(berlo)/kamara/[slug]/reszlet/page.tsx:',
    'ERROR BV2 src/app/api/berlo/x/route.ts:',
    'ERROR BV2 scripts/berlo/kapuk/a.mjs:',
    'ERROR BV2 plugin-berlo/skills/s/SKILL.md:',
  ]);
});

test('BVT-04 BV3 malformed: wrong home, ut ≠ file, bad gate name/file, duplicate', () => {
  const fa = [...MAG_FA, LAP.fajl, 'scripts/berlo/kapuk/Rossz.mjs'];
  const h = vizsgal({
    m: m({
      lapok: [LAP, { ...LAP }, { ...LAP, fajl: 'src/tenant/lap/page.tsx' }, { ...LAP, ut: '/kampany/[slug]', fajl: LAP.fajl }],
      kapuk: [{ nev: 'Rossz', fajl: 'scripts/berlo/kapuk/Rossz.mjs', leiras: 'x' }],
    }),
    fa,
  });
  assert.ok(h.some((x) => /^ERROR BV3 page „.*" declared twice/.test(x)), h.join('\n'));
  assert.ok(h.some((x) => x.startsWith('ERROR BV3 src/tenant/lap/page.tsx: a tenant page is a page.tsx under')));
  assert.ok(h.some((x) => x.includes('`ut` is /kampany/[slug], the file serves /kamara/[slug]')));
  assert.ok(h.some((x) => x.startsWith('ERROR BV3 gate „Rossz": the name is a kebab word')));
});

test('BVT-05 BV4 shadowing: same path as a core route (names both), inside a core tree, a leading dynamic segment, the home page', () => {
  const lap = (ut, fajl) => ({ ut, fajl, leiras: 'x' });
  const eset = (l) => vizsgal({ m: m({ lapok: [l] }), fa: [...MAG_FA, l.fajl] }).filter((x) => x.startsWith('ERROR BV4'));
  assert.deepEqual(eset(lap('/mcp', 'src/app/[locale]/(berlo)/mcp/page.tsx')), ['ERROR BV4 src/app/[locale]/(berlo)/mcp/page.tsx (/mcp) shadows the core route src/app/[locale]/mcp/page.tsx (/mcp)']);
  assert.match(eset(lap('/studio/sajat', 'src/app/[locale]/(berlo)/studio/sajat/page.tsx'))[0], /sits in the core route tree \/studio \(src\/app\/\[locale\]\/\(studio\)\/studio\/page\.tsx\)/);
  assert.match(eset(lap('/[slug]', 'src/app/[locale]/(berlo)/[slug]/page.tsx'))[0], /starts with a dynamic segment: it would swallow every store page/);
  assert.match(eset(lap('/', 'src/app/[locale]/(berlo)/page.tsx'))[0], /shadows the core home page src\/app\/\[locale\]\/page\.tsx/);
  assert.match(eset(lap('/articles/[id]', 'src/app/(berlo)/articles/[id]/page.tsx'))[0], /shadows the core route src\/app\/articles\/\[slug\]\/page\.tsx/);
});

test('BVT-06 BV9 a locale-independent page needs its prefix in foHosztNyersElotagok', () => {
  const l = { ut: '/hirlevel/[slug]', fajl: 'src/app/(berlo)/hirlevel/[slug]/page.tsx', leiras: 'Newsletters.' };
  const fa = [...MAG_FA, l.fajl];
  assert.match(vizsgal({ m: m({ lapok: [l] }), fa }).join('\n'), /^ERROR BV9 src\/app\/\(berlo\)\/hirlevel\/\[slug\]\/page\.tsx/);
  assert.deepEqual(vizsgal({ m: m({ lapok: [l] }), fa, nyersElotagok: ['/hirlevel'] }), []);
});

test('BVT-07 endpoints, gates (+ own test), skills (+ references), support globs and renderers are covered; a missing renderer is BV1', () => {
  const fa = [
    ...MAG_FA,
    'src/app/api/berlo/foglalas/route.ts',
    'src/app/api/berlo/foglalas/cors.ts',
    'scripts/berlo/kapuk/seo.mjs',
    'scripts/berlo/kapuk/seo.test.mjs',
    'scripts/berlo/kapuk/lib/kozos.mjs',
    'plugin-berlo/skills/termekvideo/SKILL.md',
    'plugin-berlo/skills/termekvideo/references/lepesek.md',
  ];
  const mm = m({
    vegpontok: [{ ut: '/api/berlo/foglalas', fajl: 'src/app/api/berlo/foglalas/route.ts', leiras: 'Booking.' }],
    kapuk: [{ nev: 'seo', fajl: 'scripts/berlo/kapuk/seo.mjs', leiras: 'SEO.' }],
    skillek: [{ nev: 'termekvideo', leiras: 'Video.' }],
    segedek: [{ fajl: 'scripts/berlo/kapuk/lib/**', leiras: 'Shared gate helpers.' }],
    sablonok: [{ kulcs: 'berlo-l6-csalad', cimke: 'C', allow: ['solution-faq'], renderelo: 'src/tenant/layout/CsaladLap.tsx' }],
  });
  assert.deepEqual(vizsgal({ m: mm, fa }), ['ERROR BV1 src/tenant/layout/CsaladLap.tsx: renderer of berlo-l6-csalad has no file']);
  assert.deepEqual(vizsgal({ m: mm, fa: [...fa, 'src/tenant/layout/CsaladLap.tsx'] }), []);
  assert.deepEqual(kodok(vizsgal({ m: m({ segedek: [{ fajl: 'scripts/berlo/kapuk/nincs/**', leiras: 'x' }] }), fa: MAG_FA })), ['ERROR BV1 scripts/berlo/kapuk/nincs/**:']);
});

test('BVT-08 BV7 a client file on the server surface; kozos and komponens are fine; a server file may use the index', () => {
  const kod = {
    'src/tenant/layout/components/A.tsx': "'use client';\nimport { cegAdatok } from '@/lib/berlo-api';\n",
    'src/tenant/layout/components/B.tsx': "'use client';\nimport { cn } from '@/lib/berlo-api/kozos';\nimport Y from '@/lib/berlo-api/komponens/YouTubeLejatszo';\n",
    'src/app/[locale]/(berlo)/x/page.tsx': "import { pageMetadata } from '@/lib/berlo-api';\n",
    'src/tenant/layout/components/C.tsx': "/** doc */\n\"use client\";\nimport { x } from '../../../lib/berlo-api/index.ts';\n",
  };
  const h = kliensSzerverImport(Object.keys(kod), (f) => kod[f]);
  assert.deepEqual(kodok(h), ['ERROR BV7 src/tenant/layout/components/A.tsx:', 'ERROR BV7 src/tenant/layout/components/C.tsx:']);
});

test('BVT-09 BV8 the surface: names parsed with types; a removal needs a MAJOR bump or a CHANGELOG note; a new name warns without a bump', () => {
  assert.deepEqual(exportNevek("export const V = '1';\nexport type { A, B as C } from 'x';\nexport { d, type E, f as default } from 'y';\nexport function g() {}\n"), ['V', 'd', 'default', 'g', 'type:A', 'type:C', 'type:E']);
  const regi = { verzio: '1.0.0', belepok: { 'index.ts': ['a', 'b'] } };
  const nincsB = { verzio: '1.0.0', belepok: { 'index.ts': ['a'] } };
  assert.match(feluletValtozas(regi, nincsB).hibak[0], /^ERROR BV8 a breaking change to the tenant API: index\.ts:b removed/);
  assert.deepEqual(feluletValtozas(regi, { ...nincsB, verzio: '2.0.0' }).hibak, []);
  assert.deepEqual(feluletValtozas(regi, nincsB, '## [Unreleased]\n- berlo-api: `b` removed, use `a`').hibak, []);
  assert.match(feluletValtozas(regi, { verzio: '1.0.0', belepok: { 'index.ts': ['a', 'b', 'c'] } }).figy[0], /^WARN BV8 new tenant-API name/);
});

test('BVT-10 the page: deterministic, lists every declared item, names every point and the local-development steps', () => {
  const felulet = { verzio: '1.0.0', belepok: { 'index.ts': ['a'], 'kozos.ts': [], 'kapu.ts': [], 'komponens/YouTubeLejatszo.ts': ['default'] } };
  const mm = m({ lapok: [LAP], kapuk: [{ nev: 'seo', fajl: 'scripts/berlo/kapuk/seo.mjs', leiras: 'SEO phrases.' }] });
  const a = doksi({ m: mm, felulet, azonossag: { displayName: 'Minta' } });
  assert.equal(a, doksi({ m: mm, felulet, azonossag: { displayName: 'Minta' } }));
  for (const s of ['## Block types', '## Templates', '## Pages', '## Endpoints', '## Gates', '## Editor skills', '## Support files', '## Importing the core', '## Core upgrades', '## Local development', 'npm run berlo:snapshot', '`/kamara/[slug]`', 'SEO phrases.', '`YouTubeLejatszo`']) {
    assert.ok(a.includes(s), s);
  }
  assert.notEqual(a, doksi({ m: ures, felulet, azonossag: { displayName: 'Minta' } }));
});

test('BVT-11 a localeless page tree may carry its own <html> layout in an ancestor directory; other files there are still BV2', () => {
  const l = { ut: '/hirlevel/[slug]', fajl: 'src/app/(berlo)/hirlevel/[slug]/page.tsx', leiras: 'Newsletters.' };
  const fa = [...MAG_FA, l.fajl, 'src/app/(berlo)/hirlevel/layout.tsx', 'src/app/(berlo)/layout.tsx', 'src/app/(berlo)/hirlevel/[slug]/Lev.tsx'];
  assert.deepEqual(vizsgal({ m: m({ lapok: [l] }), fa, nyersElotagok: ['/hirlevel'] }), []);
  assert.deepEqual(kodok(vizsgal({ m: m({ lapok: [l] }), fa: [...fa, 'src/app/(berlo)/hirlevel/kozos.tsx'], nyersElotagok: ['/hirlevel'] })), ['ERROR BV2 src/app/(berlo)/hirlevel/kozos.tsx:']);
  assert.deepEqual(kodok(vizsgal({ m: ures, fa: [...MAG_FA, 'src/app/(berlo)/layout.tsx'] })), ['ERROR BV2 src/app/(berlo)/layout.tsx:']);
});
