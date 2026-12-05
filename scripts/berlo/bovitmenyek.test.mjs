/**
 * Tests of the extension-point gate (`tenant-extension-points` 3.5/3.6). The `BVT-xx` ids are what the mutation
 * harness (`bovitmenyek-mutacio.mjs`) and a reader grep for.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CREDENTIAL_IN_URL, doksi, exportNevek, routingErrors, feluletValtozas, forma, kliensSzerverImport, magUtak, tenantDeps, tenantDepsProblems, utFajlbol, vizsgal } from './bovitmenyek.mjs';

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
const ures = { blockTypes: [], templates: [], pages: [], endpoints: [], gates: [], skills: [], helpers: [], integrations: { gaMeasurementId: null }, hosts: [] };
const m = (x) => ({ ...ures, ...x });
const LAP = { path: '/kamara/[slug]', file: 'src/app/[locale]/(tenant)/kamara/[slug]/page.tsx', description: 'Campaign pages.' };
const kodok = (h) => h.map((x) => x.split(' ').slice(0, 3).join(' '));

test('BVT-01 the URL of a route file: locale and groups dropped, metadata routes named, shapes compare dynamic segments', () => {
  assert.deepEqual(utFajlbol('src/app/[locale]/(tenant)/kamara/[slug]/page.tsx'), { ut: '/kamara/[slug]', szegmensek: ['kamara', '[slug]'], lokalis: true });
  assert.equal(utFajlbol('src/app/(tenant)/hirlevel/[slug]/page.tsx').lokalis, false);
  assert.equal(utFajlbol('src/app/robots.ts').ut, '/robots.txt');
  assert.equal(utFajlbol('src/app/[locale]/page.tsx').ut, '/');
  assert.equal(utFajlbol('src/tenant/x.ts'), null);
  assert.equal(forma(['kamara', '[slug]']), forma(['kamara', '[id]']));
  assert.equal(forma(['[...rest]']), '/[...]');
  assert.deepEqual(magUtak([...MAG_FA, LAP.file]).map((r) => r.ut), ['/', '/[...rest]', '/mcp', '/studio', '/articles/[slug]', '/api/urlap', '/llms.txt', '/robots.txt']);
});

test('BVT-02 a declared page that exists, with its own components, is green; the empty manifest on the core tree is green', () => {
  assert.deepEqual(vizsgal({ m: ures, fa: MAG_FA }), []);
  const fa = [...MAG_FA, LAP.file, 'src/app/[locale]/(tenant)/kamara/[slug]/KampanyKartya.tsx'];
  assert.deepEqual(vizsgal({ m: m({ pages: [LAP] }), fa }), []);
});

test('BVT-03 BV1 declared but missing; BV2 present but undeclared (a nested page.tsx needs its own entry)', () => {
  assert.deepEqual(kodok(vizsgal({ m: m({ pages: [LAP] }), fa: MAG_FA })), [`ERROR BV1 ${LAP.file}:`]);
  const fa = [...MAG_FA, LAP.file, 'src/app/[locale]/(tenant)/kamara/[slug]/reszlet/page.tsx', 'src/app/api/tenant/x/route.ts', 'scripts/tenant-gates/a.mjs', 'plugin-tenant/skills/s/SKILL.md'];
  const h = vizsgal({ m: m({ pages: [LAP] }), fa });
  assert.deepEqual(kodok(h), [
    'ERROR BV2 src/app/[locale]/(tenant)/kamara/[slug]/reszlet/page.tsx:',
    'ERROR BV2 src/app/api/tenant/x/route.ts:',
    'ERROR BV2 scripts/tenant-gates/a.mjs:',
    'ERROR BV2 plugin-tenant/skills/s/SKILL.md:',
  ]);
});

test('BVT-04 BV3 malformed: wrong home, ut ≠ file, bad gate name/file, duplicate', () => {
  const fa = [...MAG_FA, LAP.file, 'scripts/tenant-gates/Rossz.mjs'];
  const h = vizsgal({
    m: m({
      pages: [LAP, { ...LAP }, { ...LAP, file: 'src/tenant/lap/page.tsx' }, { ...LAP, path: '/kampany/[slug]', file: LAP.file }],
      gates: [{ name: 'Rossz', file: 'scripts/tenant-gates/Rossz.mjs', description: 'x' }],
    }),
    fa,
  });
  assert.ok(h.some((x) => /^ERROR BV3 page „.*" declared twice/.test(x)), h.join('\n'));
  assert.ok(h.some((x) => x.startsWith('ERROR BV3 src/tenant/lap/page.tsx: a tenant page is a page.tsx under')));
  assert.ok(h.some((x) => x.includes('`path` is /kampany/[slug], the file serves /kamara/[slug]')));
  assert.ok(h.some((x) => x.startsWith('ERROR BV3 gate „Rossz": the name is a kebab word')));
});

test('BVT-05 BV4 shadowing: same path as a core route (names both), inside a core tree, a leading dynamic segment, the home page', () => {
  const lap = (path, file) => ({ path, file, description: 'x' });
  const eset = (l) => vizsgal({ m: m({ pages: [l] }), fa: [...MAG_FA, l.file] }).filter((x) => x.startsWith('ERROR BV4'));
  assert.deepEqual(eset(lap('/mcp', 'src/app/[locale]/(tenant)/mcp/page.tsx')), ['ERROR BV4 src/app/[locale]/(tenant)/mcp/page.tsx (/mcp) shadows the core route src/app/[locale]/mcp/page.tsx (/mcp)']);
  assert.match(eset(lap('/studio/sajat', 'src/app/[locale]/(tenant)/studio/sajat/page.tsx'))[0], /sits in the core route tree \/studio \(src\/app\/\[locale\]\/\(studio\)\/studio\/page\.tsx\)/);
  assert.match(eset(lap('/[slug]', 'src/app/[locale]/(tenant)/[slug]/page.tsx'))[0], /starts with a dynamic segment: it would swallow every store page/);
  assert.match(eset(lap('/', 'src/app/[locale]/(tenant)/page.tsx'))[0], /shadows the core home page src\/app\/\[locale\]\/page\.tsx/);
  assert.match(eset(lap('/articles/[id]', 'src/app/(tenant)/articles/[id]/page.tsx'))[0], /shadows the core route src\/app\/articles\/\[slug\]\/page\.tsx/);
});

test('BVT-06 BV9 a locale-independent page needs its prefix in foHosztNyersElotagok', () => {
  const l = { path: '/hirlevel/[slug]', file: 'src/app/(tenant)/hirlevel/[slug]/page.tsx', description: 'Newsletters.' };
  const fa = [...MAG_FA, l.file];
  assert.match(vizsgal({ m: m({ pages: [l] }), fa }).join('\n'), /^ERROR BV9 src\/app\/\(tenant\)\/hirlevel\/\[slug\]\/page\.tsx/);
  assert.deepEqual(vizsgal({ m: m({ pages: [l] }), fa, nyersElotagok: ['/hirlevel'] }), []);
});

test('BVT-07 endpoints, gates (+ own test), skills (+ references), support globs and renderers are covered; a missing renderer is BV1', () => {
  const fa = [
    ...MAG_FA,
    'src/app/api/tenant/foglalas/route.ts',
    'src/app/api/tenant/foglalas/cors.ts',
    'scripts/tenant-gates/seo.mjs',
    'scripts/tenant-gates/seo.test.mjs',
    'scripts/tenant-gates/lib/kozos.mjs',
    'plugin-tenant/skills/termekvideo/SKILL.md',
    'plugin-tenant/skills/termekvideo/references/lepesek.md',
  ];
  const mm = m({
    endpoints: [{ path: '/api/tenant/foglalas', file: 'src/app/api/tenant/foglalas/route.ts', description: 'Booking.' }],
    gates: [{ name: 'seo', file: 'scripts/tenant-gates/seo.mjs', description: 'SEO.' }],
    skills: [{ name: 'termekvideo', description: 'Video.' }],
    helpers: [{ file: 'scripts/tenant-gates/lib/**', description: 'Shared gate helpers.' }],
    templates: [{ key: 'tenant-l6-csalad', label: 'C', allow: ['solution-faq'], renderer: 'src/tenant/layout/CsaladLap.tsx' }],
  });
  assert.deepEqual(vizsgal({ m: mm, fa }), ['ERROR BV1 src/tenant/layout/CsaladLap.tsx: renderer of tenant-l6-csalad has no file']);
  assert.deepEqual(vizsgal({ m: mm, fa: [...fa, 'src/tenant/layout/CsaladLap.tsx'] }), []);
  assert.deepEqual(kodok(vizsgal({ m: m({ helpers: [{ file: 'scripts/tenant-gates/nincs/**', description: 'x' }] }), fa: MAG_FA })), ['ERROR BV1 scripts/tenant-gates/nincs/**:']);
});

test('BVT-08 BV7 a client file on the server surface (tenant-api, and berlo-api while the v0.14 compatibility files exist); shared and components are fine; a server file may use the index', () => {
  const kod = {
    'src/tenant/layout/components/A.tsx': "'use client';\nimport { companyDetails } from '@/lib/tenant-api';\n",
    'src/tenant/layout/components/B.tsx': "'use client';\nimport { cn } from '@/lib/tenant-api/shared';\nimport Y from '@/lib/tenant-api/components/YouTubePlayer';\n",
    'src/app/[locale]/(tenant)/x/page.tsx': "import { pageMetadata } from '@/lib/tenant-api';\n",
    'src/tenant/layout/components/C.tsx': "/** doc */\n\"use client\";\nimport { x } from '../../../lib/tenant-api/index.ts';\n",
    'src/tenant/layout/components/D.tsx': "'use client';\nimport { cegAdatok } from '@/lib/berlo-api';\n",
    'src/tenant/layout/components/E.tsx': "'use client';\nimport { cn } from '@/lib/berlo-api/kozos';\nimport Y from '@/lib/berlo-api/komponens/YouTubeLejatszo';\n",
    'src/tenant/layout/components/F.tsx': "'use client';\nimport { x } from '../../../lib/berlo-api/index.ts';\n",
  };
  const h = kliensSzerverImport(Object.keys(kod), (f) => kod[f]);
  assert.deepEqual(kodok(h), [
    'ERROR BV7 src/tenant/layout/components/A.tsx:',
    'ERROR BV7 src/tenant/layout/components/C.tsx:',
    'ERROR BV7 src/tenant/layout/components/D.tsx:',
    'ERROR BV7 src/tenant/layout/components/F.tsx:',
  ]);
});

test('BVT-09 BV8 the surface: names parsed with types; a removal needs a MAJOR bump or a CHANGELOG note; a new name warns without a bump', () => {
  assert.deepEqual(exportNevek("export const V = '1';\nexport type { A, B as C } from 'x';\nexport { d, type E, f as default } from 'y';\nexport function g() {}\n"), ['V', 'd', 'default', 'g', 'type:A', 'type:C', 'type:E']);
  const regi = { version: '1.0.0', entries: { 'index.ts': ['a', 'b'] } };
  const nincsB = { version: '1.0.0', entries: { 'index.ts': ['a'] } };
  assert.match(feluletValtozas(regi, nincsB).hibak[0], /^ERROR BV8 a breaking change to the tenant API: index\.ts:b removed/);
  assert.deepEqual(feluletValtozas(regi, { ...nincsB, version: '2.0.0' }).hibak, []);
  assert.deepEqual(feluletValtozas(regi, nincsB, '## [Unreleased]\n- berlo-api: `b` removed, use `a`').hibak, []);
  assert.match(feluletValtozas(regi, { version: '1.0.0', entries: { 'index.ts': ['a', 'b', 'c'] } }).figy[0], /^WARN BV8 new tenant-API name/);
});

test('BVT-10 the page: deterministic, lists every declared item, names every point and the local-development steps', () => {
  const felulet = { version: '2.0.0', entries: { 'index.ts': ['a'], 'shared.ts': [], 'gate.ts': [], 'components/YouTubePlayer.ts': ['default'] } };
  const mm = m({ pages: [LAP], gates: [{ name: 'seo', file: 'scripts/tenant-gates/seo.mjs', description: 'SEO phrases.' }] });
  const a = doksi({ m: mm, felulet, azonossag: { displayName: 'Minta' } });
  assert.equal(a, doksi({ m: mm, felulet, azonossag: { displayName: 'Minta' } }));
  for (const s of ['## Block types', '## Templates', '## Pages', '## Endpoints', '## Gates', '## Editor skills', '## Support files', '## Importing the core', '## Core upgrades', '## Local development', 'npm run tenant:snapshot', '`/kamara/[slug]`', 'SEO phrases.', '`YouTubePlayer`']) {
    assert.ok(a.includes(s), s);
  }
  assert.notEqual(a, doksi({ m: ures, felulet, azonossag: { displayName: 'Minta' } }));
});

test('BVT-11 a localeless page tree may carry its own <html> layout in an ancestor directory; other files there are still BV2', () => {
  const l = { path: '/hirlevel/[slug]', file: 'src/app/(tenant)/hirlevel/[slug]/page.tsx', description: 'Newsletters.' };
  const fa = [...MAG_FA, l.file, 'src/app/(tenant)/hirlevel/layout.tsx', 'src/app/(tenant)/layout.tsx', 'src/app/(tenant)/hirlevel/[slug]/Lev.tsx'];
  assert.deepEqual(vizsgal({ m: m({ pages: [l] }), fa, nyersElotagok: ['/hirlevel'] }), []);
  assert.deepEqual(kodok(vizsgal({ m: m({ pages: [l] }), fa: [...fa, 'src/app/(tenant)/hirlevel/kozos.tsx'], nyersElotagok: ['/hirlevel'] })), ['ERROR BV2 src/app/(tenant)/hirlevel/kozos.tsx:']);
  assert.deepEqual(kodok(vizsgal({ m: ures, fa: [...MAG_FA, 'src/app/(tenant)/layout.tsx'] })), ['ERROR BV2 src/app/(tenant)/layout.tsx:']);
});

// `tenant-extension-gaps` D5: the tenant's npm workspace.
test('BVT-12 BV11 tenant-deps: absent is fine; private, named, no scripts and no core dependency', () => {
  const core = { dependencies: { next: '16.0.0', react: '19.0.0' }, devDependencies: { typescript: '5.9.0' } };
  assert.deepEqual(tenantDepsProblems(null, core), []);
  const jo = { name: 'tenant-deps', private: true, version: '0.0.0', dependencies: { 'lucide-react': '^0.468.0' } };
  assert.deepEqual(tenantDepsProblems(jo, core), []);
  const rossz = tenantDepsProblems(
    { name: 'x', scripts: { postinstall: 'node a.js' }, dependencies: { next: '15.0.0' }, devDependencies: { typescript: '5.0.0' } },
    core,
  );
  for (const re of [/`name` is "tenant-deps"/, /`private` is true/, /no `scripts`/, /next is already a core dependency/, /typescript is already a core dependency/]) {
    assert.ok(rossz.some((h) => h.startsWith('ERROR BV11 tenant-deps/package.json: ') && re.test(h)), `${re}: ${rossz.join('\n')}`);
  }
  assert.match(tenantDepsProblems([], core).join(), /not a JSON object/);
  const titok = tenantDepsProblems({ ...jo, dependencies: { privat: 'git+https://user:secret@example.invalid/x.git' } }, core);
  assert.match(titok.join(), /privat: the version spec carries a credential/);
  assert.ok(!titok.join().includes('secret'), 'the refusal never echoes the credential');
  for (const spec of ['https://ghp_token@github.com/x/y.git', 'git+https://tok@example.invalid/x.git', 'HTTP://u:p@example.invalid/x.tgz']) {
    assert.ok(CREDENTIAL_IN_URL.test(spec), spec);
  }
  for (const spec of ['git+ssh://git@github.com/x/y.git', '^1.2.3', 'github:x/y', 'npm:@scope/pkg@^1', 'https://example.invalid/x.tgz']) {
    assert.ok(!CREDENTIAL_IN_URL.test(spec), spec);
  }
  assert.deepEqual(tenantDeps(jo), { 'lucide-react': '^0.468.0' });
  // the page never copies a credential, and lists every kind of dependency
  const rejtett = tenantDeps({ ...jo, devDependencies: { tipus: '1.0.0' }, dependencies: { privat: 'git+https://user:invented-token@example.invalid/x.git' } });
  assert.deepEqual(rejtett, { privat: '(hidden: the spec carries a credential)', tipus: '1.0.0' });
  const lap = doksi({ m: ures, felulet: { version: '2.2.0', entries: { 'index.ts': ['x'] } }, azonossag: { displayName: 'Minta' }, deps: rejtett });
  assert.ok(!lap.includes('invented-token'), 'the generated page never holds the credential');
  assert.deepEqual(tenantDeps(null), {});
});

// `tenant-extension-gaps` D1, D5, D8: the page lists redirects, rewrites and tenant npm dependencies, and changes with them.
test('BVT-13 the page lists redirects, rewrites and tenant dependencies; a new redirect makes it stale', () => {
  const felulet = { version: '2.2.0', entries: { 'index.ts': ['x'] } };
  const azonossag = { displayName: 'Minta' };
  const mm = m({
    redirects: [{ source: '/old/guide.zip', destination: '/new/guide.zip', permanent: true, why: 'moved with its page' }],
    rewrites: [{ source: '/newsletter/:issue.html', destination: '/hirlevel/:issue', phase: 'beforeFiles', why: 'old archive' }],
  });
  const lap = doksi({ m: mm, felulet, azonossag, deps: { 'lucide-react': '^0.468.0' } });
  for (const s of ['`/old/guide.zip`', 'moved with its page', '`/newsletter/:issue.html`', 'beforeFiles', '`lucide-react`', '## Field labels of tenant blocks', 'BV10', 'BV11']) {
    assert.ok(lap.includes(s), s);
  }
  assert.notEqual(doksi({ m: ures, felulet, azonossag }), doksi({ m: m({ redirects: mm.redirects }), felulet, azonossag }), 'a new redirect changes the page (BV6 then fails)');
  assert.match(doksi({ m: ures, felulet, azonossag }), /No tenant redirect yet\./);
});

// `tenant-extension-gaps` D2: the gate wires the validator with the site's own facts.
test('BVT-14 BV10 the gate reports every routing problem with the locales, the core sources and the live pages', async () => {
  const { tenantRoutingProblems } = await import('../../src/lib/tenant-routing.ts');
  const b = { tenantRoutingProblems, locales: ['hu', 'en'], coreSources: ['/moved/'], livePages: (pages) => ['/rolunk/', ...pages.map((p) => `${p.path}/`)] };
  const why = 'x';
  const hibak = routingErrors(b, m({
    pages: [{ path: '/kamara', file: 'f', description: 'd' }],
    redirects: [
      { source: '/en/studio/x/', destination: '/a/', permanent: true, why },
      { source: '/moved/', destination: '/a/', permanent: true, why },
      { source: '/rolunk/', destination: '/a/', permanent: true, why },
      { source: '/kamara/', destination: '/a/', permanent: true, why },
    ],
  }));
  for (const re of [/^ERROR BV10 redirects\[0\]: .*under a path the core serves/, /^ERROR BV10 redirects\[1\]: .*never fires/, /^ERROR BV10 redirects\[2\]: .*live page/, /^ERROR BV10 redirects\[3\]: .*live page/]) {
    assert.ok(hibak.some((h) => re.test(h)), `${re}: ${hibak.join('\n')}`);
  }
  assert.deepEqual(routingErrors(b, ures), []);
});
