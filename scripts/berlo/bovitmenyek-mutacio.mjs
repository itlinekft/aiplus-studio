#!/usr/bin/env node
/**
 * MUTATION PROOF of the extension-point gate, the tenant-gate runner, the snapshot and the generalised SEO gates
 * (`tenant-extension-points` 3.5, 3.7, 3.9, 3.10).
 *
 *   node scripts/berlo/bovitmenyek-mutacio.mjs
 *
 * Each mutation breaks one thing on the REAL tree, asserts that the mutation APPLIED (the pattern matched, the
 * file appeared), runs the gate, and requires the TARGETED line (`ERROR BV<n> <file>…`, or a TAP `not ok` of the
 * targeted test) — a red exit code alone proves nothing. Afterwards every touched file is restored byte for byte,
 * every created file and directory is removed, and the gate must be green again.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');
const MANIFEST = 'src/tenant/extensions.ts';
const kapu = () => spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', 'scripts/berlo/bovitmenyek.mjs'], { cwd: ROOT, encoding: 'utf8' });
const runner = () => spawnSync(process.execPath, ['scripts/berlo/kapuk-futtat.mjs'], { cwd: ROOT, encoding: 'utf8' });
const { NODE_TEST_CONTEXT: _, ...env } = process.env;
const node = (script, strip = true) => () => spawnSync(process.execPath, [...(strip ? ['--experimental-strip-types', '--no-warnings'] : []), script], { cwd: ROOT, encoding: 'utf8' });
const snt = () => spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'scripts/berlo/snapshot.test.mjs'], { cwd: ROOT, encoding: 'utf8', env });
const bt = () =>
  spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', '--test', '--test-reporter=tap', 'src/lib/blocks/berlo-tipusok.test.ts'], { cwd: ROOT, encoding: 'utf8', env });

/** A text edit: the pattern MUST be present, else the mutation would not apply. */
const csere = (fajl, regi, uj) => ({ fajl, regi, uj });
/** A created file (the topmost missing ancestor is removed afterwards). */
const uj = (fajl, tartalom = 'export {};\n') => ({ fajl, tartalom });
const manifestbe = (lista, elem) => csere(MANIFEST, `  ${lista}: [],`, `  ${lista}: [${elem}],`);

const MUTACIOK = [
  { nev: 'BV1 — a declared page with no file', lepesek: [manifestbe('pages', "{ path: '/kamara', file: 'src/app/[locale]/(tenant)/kamara/page.tsx', description: 'x' }")], celzott: 'ERROR BV1 src/app/[locale]/(tenant)/kamara/page.tsx' },
  { nev: 'BV2 — an undeclared endpoint file', lepesek: [uj('src/app/api/tenant/rejtett/route.ts')], celzott: 'ERROR BV2 src/app/api/tenant/rejtett/route.ts' },
  { nev: 'BV2 — an undeclared skill', lepesek: [uj('plugin-tenant/skills/rejtett/SKILL.md', '# x\n')], celzott: 'ERROR BV2 plugin-tenant/skills/rejtett/SKILL.md' },
  {
    nev: 'BV3 — `path` disagrees with the file',
    lepesek: [uj('src/app/[locale]/(tenant)/kamara/page.tsx'), manifestbe('pages', "{ path: '/kampany', file: 'src/app/[locale]/(tenant)/kamara/page.tsx', description: 'x' }")],
    celzott: 'ERROR BV3 src/app/[locale]/(tenant)/kamara/page.tsx: `path` is /kampany, the file serves /kamara',
  },
  {
    nev: 'BV4 — a tenant page on a core route (/mcp)',
    lepesek: [uj('src/app/[locale]/(tenant)/mcp/page.tsx'), manifestbe('pages', "{ path: '/mcp', file: 'src/app/[locale]/(tenant)/mcp/page.tsx', description: 'x' }")],
    celzott: 'ERROR BV4 src/app/[locale]/(tenant)/mcp/page.tsx (/mcp) shadows the core route src/app/[locale]/mcp/page.tsx',
  },
  {
    nev: 'BV4 — a tenant page with a leading dynamic segment',
    lepesek: [uj('src/app/[locale]/(tenant)/[slug]/page.tsx'), manifestbe('pages', "{ path: '/[slug]', file: 'src/app/[locale]/(tenant)/[slug]/page.tsx', description: 'x' }")],
    celzott: 'ERROR BV4 src/app/[locale]/(tenant)/[slug]/page.tsx (/[slug]) starts with a dynamic segment',
  },
  { nev: 'BV5 — a block type without the tenant- prefix', lepesek: [manifestbe('blockTypes', "{ type: 'galeria', label: 'G', templates: ['l1-landing'] }")], celzott: 'ERROR BV5 ' },
  {
    nev: 'BV5 — a tenant template that allows an unknown type',
    lepesek: [manifestbe('templates', "{ key: 'tenant-l6-csalad', label: 'C', allow: ['nincs-ilyen'] }")],
    celzott: 'ERROR BV5 [berlo-tipusok] template „tenant-l6-csalad": unknown block type(s) on the allow list: nincs-ilyen',
  },
  { nev: 'BV6 — the page edited by hand', lepesek: [csere('docs/extension-points.md', '# Extension points', '# Extension points (edited)')], celzott: 'ERROR BV6 docs/extension-points.md: stale' },
  {
    nev: 'BV7 — a client file on the server surface',
    lepesek: [uj('src/tenant/kliens-proba.tsx', "'use client';\nimport { companyDetails } from '@/lib/tenant-api';\nexport const x = companyDetails;\n")],
    celzott: 'ERROR BV7 src/tenant/kliens-proba.tsx',
  },
  { nev: 'BV8 — a tenant-API name removed without a major bump', lepesek: [csere('src/lib/tenant-api/index.ts', 'export { isPublished, seoRendereleshez as seoForRender }', 'export { seoRendereleshez as seoForRender }')], celzott: 'ERROR BV8 a breaking change to the tenant API: index.ts:isPublished removed' },
  {
    nev: 'BV9 — a locale-independent page without its proxy prefix',
    lepesek: [uj('src/app/(tenant)/hirlevel/page.tsx'), manifestbe('pages', "{ path: '/hirlevel', file: 'src/app/(tenant)/hirlevel/page.tsx', description: 'x' }")],
    celzott: 'ERROR BV9 src/app/(tenant)/hirlevel/page.tsx (/hirlevel)',
  },
  {
    nev: 'runner — a red tenant gate turns check:tenant red',
    futtat: runner,
    lepesek: [uj('scripts/tenant-gates/piros.mjs', 'process.exit(4);\n')],
    celzott: '[check:tenant kapuk] ERROR ✗ scripts/tenant-gates/piros.mjs (exit 4',
  },
  {
    nev: 'BT-10 — allowForBerlo ignores the tenant templates',
    futtat: bt,
    lepesek: [csere('src/lib/blocks/berlo-tipusok.ts', 'return allowBovitve(sajat ? sajat.allow : allowFor(kulcs), kulcs, berloBlokkTipusok());', 'return allowBovitve(allowFor(kulcs), kulcs, berloBlokkTipusok());')],
    celzott: /^not ok \d+ - BT-10 /m,
  },
  {
    nev: 'SN — editors.json is no longer on the never list',
    futtat: snt,
    lepesek: [csere('scripts/berlo/snapshot.mjs', "export const SOHA = ['editors.json', ...NEVER_MIRRORED];", 'export const SOHA = [...NEVER_MIRRORED];')],
    celzott: /^not ok \d+ - SN-01 /m,
  },
  {
    nev: 'SN — the secret scan finds nothing',
    futtat: snt,
    lepesek: [csere('scripts/berlo/snapshot.mjs', "  const hibak = [];\n  szoveg.split('\\n').forEach", "  const hibak = [];\n  if (szoveg) return hibak;\n  szoveg.split('\\n').forEach")],
    celzott: /^not ok \d+ - SN-04 /m,
  },
  {
    nev: 'SN — a symlink in an archive is followed',
    futtat: snt,
    lepesek: [csere('scripts/berlo/snapshot.mjs', '    if (e.isSymbolicLink()) return [];', '')],
    celzott: /^not ok \d+ - SN-05 /m,
  },
  {
    nev: 'S1 — a tenant page with no site-map node',
    futtat: node('scripts/check-sitemap.mjs'),
    lepesek: [uj('src/app/[locale]/(tenant)/kamara/page.tsx', 'export default function P() { return null; }\n')],
    celzott: 'ERROR S1 src/app/[locale]/(tenant)/kamara/page.tsx (/kamara)',
  },
  {
    nev: 'S3 — a node excluded without a reason',
    futtat: node('scripts/check-sitemap.mjs'),
    lepesek: [csere('src/tenant/site-map.ts', "{ path: '/mcp', role: 'fanout', index: true, priority: 0.5 }", "{ path: '/mcp', role: 'fanout', index: false, priority: 0.5 }")],
    celzott: 'ERROR S3 /mcp: index: false without unindexedReason',
  },
  {
    nev: 'L1 — a nav link to a page that does not exist',
    futtat: node('scripts/check-belso-linkek.mjs'),
    lepesek: [csere('content/nav.hu.json', '"href": "/szolgaltatasok/minta"', '"href": "/szolgaltatasok/torolt"')],
    celzott: 'ERROR L1 content/nav.hu.json:/entries/0/href /szolgaltatasok/torolt',
  },
  {
    nev: 'O1 — a core module nothing imports',
    futtat: node('scripts/check-orphans.mjs', false),
    lepesek: [uj('src/lib/halott-modul.ts', 'export const x = 1;\n')],
    celzott: 'ERROR O1 src/lib/halott-modul.ts',
  },
  {
    nev: 'O4 — an exception whose module became reachable',
    futtat: node('scripts/check-orphans.mjs', false),
    lepesek: [uj('scripts/arva-proba.mjs', "import '../src/lib/cms/teszt-cikkek.ts';\n")],
    celzott: 'ERROR O4 src/lib/cms/teszt-cikkek.ts',
  },
];

let rossz = 0;
for (const m of MUTACIOK) {
  const eredeti = new Map();
  const letrehozott = [];
  try {
    for (const l of m.lepesek) {
      const p = join(ROOT, l.fajl);
      if ('regi' in l) {
        const s = eredeti.get(l.fajl) ?? readFileSync(p, 'utf8');
        if (!eredeti.has(l.fajl)) eredeti.set(l.fajl, s);
        const most = readFileSync(p, 'utf8');
        if (!most.includes(l.regi)) throw new Error(`the pattern does NOT match in ${l.fajl} — the mutation would not apply: ${l.regi}`);
        writeFileSync(p, most.replace(l.regi, l.uj));
        if (readFileSync(p, 'utf8') === most) throw new Error(`${l.fajl} unchanged after the mutation`);
      } else {
        if (existsSync(p)) throw new Error(`${l.fajl} already exists — the mutation would not create it`);
        let felso = p;
        while (!existsSync(dirname(felso))) felso = dirname(felso);
        mkdirSync(dirname(p), { recursive: true });
        writeFileSync(p, l.tartalom);
        letrehozott.push(felso);
      }
    }
    const r = (m.futtat ?? kapu)();
    const ki = `${r.stdout}\n${r.stderr}`;
    const talalt = typeof m.celzott === 'string' ? ki.split('\n').some((s) => s.startsWith(m.celzott)) : m.celzott.test(ki);
    if (talalt && r.status !== 0) console.log(`✓ ${m.nev}`);
    else {
      rossz++;
      console.log(`✗ ${m.nev}: ${talalt ? `exit ${r.status}` : 'the targeted line did NOT appear'}\n${ki.split('\n').slice(0, 12).join('\n')}`);
    }
  } catch (e) {
    rossz++;
    console.log(`✗ ${m.nev}: ${e.message}`);
  } finally {
    for (const [f, s] of eredeti) writeFileSync(join(ROOT, f), s);
    for (const d of letrehozott.reverse()) rmSync(d, { recursive: true, force: true });
  }
}

const vege = kapu();
const tiszta = spawnSync('git', ['status', '--porcelain', '--', 'src/app', 'plugin-tenant', 'scripts/tenant-gates', 'src/tenant', 'src/lib/berlo-api', 'src/lib/tenant-api', 'docs/extension-points.md', 'src/lib/blocks/berlo-tipusok.ts', 'scripts/berlo/snapshot.mjs', 'src/tenant/site-map.ts', 'content/nav.hu.json', 'src/lib', 'scripts/arva-proba.mjs'], { cwd: ROOT, encoding: 'utf8' }).stdout;
console.log(`${MUTACIOK.length - rossz}/${MUTACIOK.length} mutations fired on their targeted line; restored gate: ${vege.status === 0 ? 'green' : 'RED'}`);
if (vege.status !== 0) console.log(vege.stderr);
if (rossz || vege.status !== 0) process.exit(1);
if (tiszta.trim()) console.log(`(working-tree state of the touched paths after restore — compare with before:)\n${tiszta}`);
