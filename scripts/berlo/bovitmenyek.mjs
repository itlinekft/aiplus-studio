#!/usr/bin/env node
/**
 * THE EXTENSION-POINT GATE AND ITS PAGE — `tenant-extension-points`, tasks 3.5, 3.6 (D3).
 *
 *   npm run check:extensions                       # the gate (exit 1 on any ERROR line)
 *   npm run tenant:extensions -- --doc             # writes docs/extension-points.md from the manifest
 *   npm run tenant:extensions -- --felulet        # writes src/lib/tenant-api/surface.json (the tenant API's names)
 *
 * The manifest is `src/tenant/extensions.ts` (contract: `TenantExtensions`). What the gate checks:
 *
 * - `ERROR EX0 <old path>: …`  FIRST, on the filesystem only (before the core reader is imported): the tree still has an
 *                              old (Hungarian) tenant path (`src/tenant/bovitmenyek.ts`, `(berlo)` …; the rows of
 *                              `english-names.json`). One fixed sentence naming `npm run tenant:migrate-names`; exit 1.
 *                              After the v0.14 merge the new sample manifest exists beside the old one, so without this
 *                              check every later one would pass on the empty sample (design D6).
 * - `ERROR BV1 <file>`         a declared item has no file (page, endpoint, gate, skill, renderer, support glob)
 * - `ERROR BV2 <file>`         a file in an extension home that the manifest does not declare
 * - `ERROR BV3 <item>`         a declaration is malformed: wrong home or file name, `ut` ≠ the path the file
 *                              serves, a name that is not a kebab word, a duplicate
 * - `ERROR BV4 <file> …`       a tenant page shadows a core route (names both), sits in a core route's tree, or
 *                              starts with a dynamic segment (it would swallow every store page)
 * - `ERROR BV5 <message>`      the block types / templates do not pass the core's own check (`berlo-tipusok.ts`)
 * - `ERROR BV6 docs/extension-points.md` the page is stale — prints the command that regenerates it
 * - `ERROR BV7 <file>`         a `'use client'` file imports the server surface `@/lib/tenant-api` (or, in v0.14, `@/lib/berlo-api`)
 * - `ERROR BV8 …`              the tenant API's name list (`surface.json`) is stale, or a name was removed
 *                              without a MAJOR bump of `TENANT_API_VERSION` or a migration note in CHANGELOG.md
 * - `ERROR BV9 <file>`         a locale-independent tenant page whose first segment is not in
 *                              `hosztok.ts` `foHosztNyersElotagok` (the proxy would rewrite it under the default locale)
 * - `ERROR BV10 <row> …`       a tenant redirect or rewrite is invalid (`src/lib/tenant-routing.ts`, tenant-extension-gaps D2)
 * - `ERROR BV11 tenant-deps/…` the tenant's npm workspace is not private, misnamed, carries scripts, or repeats a core
 *                              dependency (tenant-extension-gaps D5)
 *
 * The extension homes where EVERY file must be declared: `src/app/[locale]/(tenant)/`, `src/app/(tenant)/`,
 * `src/app/api/tenant/`, `scripts/tenant-gates/`, `plugin-tenant/skills/`. A non-page file inside a declared page's
 * (endpoint's) directory belongs to that page; a gate's `<nev>.test.mjs` belongs to the gate; anything else
 * needs a `helpers` entry. `src/tenant/**` is a tenant home too, but its shape is the tenant contract (entry
 * points + layout), so its files are not listed one by one; a declared `renderelo` there must exist (BV1).
 *
 * `--gyoker <dir>` runs the gate on another tree (the mutation harness uses a copy).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { globRe } from '../env-leltar.mjs';
import { COMMAND as MIGRATE_COMMAND, oldPathPresent } from './migrate-names.mjs';

const TAG = `[${'check'}:extensions]`;
const argErtek = (n) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
export const ROOT = resolve(argErtek('gyoker') ?? join(import.meta.dirname, '..', '..'));

export const DOKSI = 'docs/extension-points.md';
export const FELULET = 'src/lib/tenant-api/surface.json';
/** The v1 name list (v0.14 compatibility, removed in v0.15): the baseline of the v1 → v2 major bump. */
export const FELULET_V1 = 'src/lib/berlo-api/felulet.json';
export const API_BELEPOK = ['index.ts', 'shared.ts', 'gate.ts'];
export const DOKSI_PARANCS = 'npm run tenant:extensions -- --doc';
export const FELULET_PARANCS = 'npm run tenant:extensions -- --felulet';

/** The extension homes: every file under them must be declared (BV2). */
export const OTTHONOK = {
  lapLokalis: 'src/app/[locale]/(tenant)/',
  lapNyers: 'src/app/(tenant)/',
  vegpont: 'src/app/api/tenant/',
  kapu: 'scripts/tenant-gates/',
  skill: 'plugin-tenant/skills/',
};
const OTTHON_LISTA = Object.values(OTTHONOK);
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DINAMIKUS = /^\[.*\]$/;
const CSOPORT = /^\(.+\)$/;
/** Next's segment files: allowed in the ancestor directories of a declared page (a localeless tree's own <html> layout). */
const SZEGMENS_FAJL = /\/(layout|template|error|not-found|loading)\.tsx$/;

// ── paths ──────────────────────────────────────────────────────────────────────────────────────

/** The URL a route file under `src/app/` serves: `{ ut, szegmensek, lokalis }`; `null` when it is not a route file. */
export function utFajlbol(fajl) {
  if (!fajl.startsWith('src/app/')) return null;
  const reszek = fajl.slice('src/app/'.length).split('/');
  const nev = reszek.pop();
  const METAADAT = { 'robots.ts': 'robots.txt', 'sitemap.ts': 'sitemap.xml', 'manifest.ts': 'manifest.webmanifest' };
  if (nev !== 'page.tsx' && nev !== 'route.ts' && !(nev in METAADAT)) return null;
  let lokalis = false;
  if (reszek[0] === '[locale]') {
    lokalis = true;
    reszek.shift();
  }
  const szegmensek = reszek.filter((r) => !CSOPORT.test(r));
  if (nev in METAADAT) szegmensek.push(METAADAT[nev]);
  return { ut: `/${szegmensek.join('/')}`, szegmensek, lokalis };
}

/** The route's shape: dynamic segments normalised (`/kamara/[slug]` and `/kamara/[id]` are the same route to Next). */
export const forma = (szegmensek) => `/${szegmensek.map((s) => (/^\[\[?\.\.\./.test(s) ? '[...]' : DINAMIKUS.test(s) ? '[]' : s)).join('/')}`;

const otthonban = (f) => OTTHON_LISTA.some((o) => f.startsWith(o));

/** The core's routes in the tree (every route file under `src/app/` outside the tenant homes). */
export function magUtak(fa) {
  return fa
    .filter((f) => !otthonban(f))
    .map((f) => ({ fajl: f, ...utFajlbol(f) }))
    .filter((r) => r.ut !== undefined);
}

// ── the check ──────────────────────────────────────────────────────────────────────────────────

/**
 * Pure: every BV1–BV4, BV9 finding for a manifest against a tree.
 * @param {object} be
 * @param {import('../../src/lib/tenant-extensions.ts').TenantExtensionsFull} be.m the manifest in normal form
 * @param {string[]} be.fa every file in the repo (relative, `/`-separated)
 * @param {readonly string[]} be.nyersElotagok `hosztok.ts` `foHosztNyersElotagok`
 * @returns {string[]} the ERROR lines
 */
export function vizsgal({ m, fa, nyersElotagok = [] }) {
  const hibak = [];
  const hiba = (kod, s) => hibak.push(`ERROR ${kod} ${s}`);
  const van = new Set(fa);
  const lefedve = new Set();
  /** directories (with a trailing `/`) whose non-route files belong to a declared page or endpoint */
  const mappak = [];
  /** ancestor directories of a declared page or endpoint, inside its home: Next's segment files there belong to it */
  const osok = new Set();
  const osokbe = (fajl, otthon) => {
    for (let d = `${dirname(dirname(fajl))}/`; d.startsWith(otthon); d = `${dirname(d)}/`) osok.add(d);
  };

  const ketszer = (lista, kulcs, mi) => {
    const latott = new Set();
    for (const x of lista) {
      if (latott.has(x[kulcs])) hiba('BV3', `${mi} „${x[kulcs]}" declared twice`);
      latott.add(x[kulcs]);
    }
  };

  // pages
  ketszer(m.pages, 'file', 'page');
  const mag = magUtak(fa);
  const magElso = new Map(); // first static segment → a core file that owns it
  for (const r of mag) {
    const elso = r.szegmensek[0];
    if (elso && !DINAMIKUS.test(elso) && !magElso.has(elso)) magElso.set(elso, r);
  }
  for (const l of m.pages) {
    const lokalis = l.file.startsWith(OTTHONOK.lapLokalis);
    if ((!lokalis && !l.file.startsWith(OTTHONOK.lapNyers)) || !l.file.endsWith('/page.tsx')) {
      hiba('BV3', `${l.file}: a tenant page is a page.tsx under ${OTTHONOK.lapLokalis} or ${OTTHONOK.lapNyers}`);
      continue;
    }
    if (!van.has(l.file)) hiba('BV1', `${l.file}: declared page (${l.path}) has no file`);
    lefedve.add(l.file);
    mappak.push(`${dirname(l.file)}/`);
    osokbe(l.file, lokalis ? OTTHONOK.lapLokalis : OTTHONOK.lapNyers);
    const u = utFajlbol(l.file);
    if (u.ut !== l.path) hiba('BV3', `${l.file}: \`path\` is ${l.path}, the file serves ${u.ut}`);
    if (!l.description?.trim()) hiba('BV3', `${l.file}: empty \`description\``);
    const sajatForma = forma(u.szegmensek);
    const elso = u.szegmensek[0];
    if (elso === undefined) {
      const otthon = mag.find((r) => forma(r.szegmensek) === '/');
      hiba('BV4', `${l.file} (/) shadows the core home page ${otthon?.fajl ?? ''}`.trim());
      continue;
    }
    const azonos = mag.find((r) => forma(r.szegmensek) === sajatForma);
    if (azonos) hiba('BV4', `${l.file} (${u.ut}) shadows the core route ${azonos.fajl} (${azonos.ut})`);
    else if (DINAMIKUS.test(elso)) hiba('BV4', `${l.file} (${u.ut}) starts with a dynamic segment: it would swallow every store page (src/app/[locale]/[...rest])`);
    else if (magElso.has(elso)) hiba('BV4', `${l.file} (${u.ut}) sits in the core route tree /${elso} (${magElso.get(elso).fajl})`);
    if (!lokalis && !nyersElotagok.some((e) => u.ut === e || u.ut.startsWith(`${e}/`))) {
      hiba('BV9', `${l.file} (${u.ut}): a locale-independent page needs its prefix /${elso} in src/tenant/hosztok.ts foHosztNyersElotagok — otherwise the proxy rewrites it under the default locale and it never renders`);
    }
  }

  // endpoints
  ketszer(m.endpoints, 'file', 'endpoint');
  for (const v of m.endpoints) {
    if (!v.file.startsWith(OTTHONOK.vegpont) || !v.file.endsWith('/route.ts')) {
      hiba('BV3', `${v.file}: a tenant endpoint is a route.ts under ${OTTHONOK.vegpont}`);
      continue;
    }
    if (!van.has(v.file)) hiba('BV1', `${v.file}: declared endpoint (${v.path}) has no file`);
    lefedve.add(v.file);
    mappak.push(`${dirname(v.file)}/`);
    const u = utFajlbol(v.file);
    if (u.ut !== v.path) hiba('BV3', `${v.file}: \`path\` is ${v.path}, the file serves ${u.ut}`);
    if (!v.description?.trim()) hiba('BV3', `${v.file}: empty \`description\``);
  }

  // gates
  ketszer(m.gates, 'name', 'gate');
  for (const k of m.gates) {
    if (!KEBAB.test(k.name)) hiba('BV3', `gate „${k.name}": the name is a kebab word`);
    const vart = `${OTTHONOK.kapu}${k.name}.mjs`;
    if (k.file !== vart) hiba('BV3', `gate „${k.name}": the file is ${vart}, the manifest says ${k.file}`);
    if (!van.has(k.file)) hiba('BV1', `${k.file}: declared gate „${k.name}" has no file`);
    lefedve.add(k.file);
    lefedve.add(`${OTTHONOK.kapu}${k.name}.test.mjs`);
    if (!k.description?.trim()) hiba('BV3', `gate „${k.name}": empty \`description\``);
  }

  // skills
  ketszer(m.skills, 'name', 'skill');
  for (const s of m.skills) {
    if (!KEBAB.test(s.name)) hiba('BV3', `skill „${s.name}": the name is a kebab word`);
    const fo = `${OTTHONOK.skill}${s.name}/SKILL.md`;
    if (!van.has(fo)) hiba('BV1', `${fo}: declared skill „${s.name}" has no SKILL.md`);
    mappak.push(`${OTTHONOK.skill}${s.name}/`);
    if (!s.description?.trim()) hiba('BV3', `skill „${s.name}": empty \`description\``);
  }

  // support files
  const segedRe = [];
  for (const s of m.helpers) {
    const re = globRe(s.file);
    if (!OTTHON_LISTA.some((o) => s.file.startsWith(o))) hiba('BV3', `support ${s.file}: not under an extension home (${OTTHON_LISTA.join(', ')})`);
    if (!fa.some((f) => re.test(f))) hiba('BV1', `${s.file}: declared support file matches nothing`);
    segedRe.push(re);
  }

  // renderers of block types and templates (under src/tenant/**)
  for (const x of [...m.blockTypes.map((t) => ({ nev: t.type, r: t.renderer })), ...m.templates.map((t) => ({ nev: t.key, r: t.renderer }))]) {
    if (x.r === undefined) continue;
    if (!x.r.startsWith('src/tenant/')) hiba('BV3', `${x.nev}: the renderer lives under src/tenant/ (the manifest says ${x.r})`);
    else if (!van.has(x.r)) hiba('BV1', `${x.r}: renderer of ${x.nev} has no file`);
  }

  // every file in a home is declared
  for (const f of fa.filter(otthonban)) {
    if (lefedve.has(f) || segedRe.some((re) => re.test(f))) continue;
    const route = /\/(page\.tsx|route\.ts)$/.test(f);
    if (!route && mappak.some((d) => f.startsWith(d))) continue;
    if (SZEGMENS_FAJL.test(f) && osok.has(`${dirname(f)}/`)) continue;
    hiba('BV2', `${f}: in an extension home, not declared in src/tenant/extensions.ts${route ? ' (every page.tsx / route.ts is declared by itself)' : ''}`);
  }
  return hibak;
}

/**
 * A version spec with userinfo in an http(s) address (`git+https://user:token@…`, `https://<token>@…`) carries a
 * credential. `git+ssh://git@host/…` names an SSH user, not a secret, and is allowed.
 */
export const CREDENTIAL_IN_URL = /(?:^|\+)https?:\/\/[^/@\s]+@/i;

// ── BV10: the tenant's redirects and rewrites (tenant-extension-gaps D2) ────────────────────────────────
/**
 * Every routing problem of the manifest as a BV10 line. `b` carries the validator and the site's facts (locales, the
 * core's and the site map's redirect sources, the live pages); the gate loads them from the tree.
 */
export function routingErrors(b, m) {
  return b.tenantRoutingProblems(m, b.locales, b.coreSources, b.livePages(m.pages ?? []), b.foHosztNyersElotagok ?? []).map((p) => `ERROR BV10 ${p}`);
}

// ── BV11: the tenant's npm workspace (tenant-extension-gaps D5) ─────────────────────────────────────────
export const TENANT_DEPS = 'tenant-deps/package.json';

/**
 * Pure: every problem of `tenant-deps/package.json` against the core's `package.json`. `tenantPkg` is null when the
 * tenant has no workspace (nothing to check). A dependency the core already declares would be installed twice, the
 * second copy nested where the site's code does not resolve it.
 */
export function tenantDepsProblems(tenantPkg, corePkg) {
  if (tenantPkg === null) return [];
  const out = [];
  const hiba = (m) => out.push(`ERROR BV11 ${TENANT_DEPS}: ${m}`);
  if (typeof tenantPkg !== 'object' || Array.isArray(tenantPkg)) return [`ERROR BV11 ${TENANT_DEPS}: not a JSON object`];
  if (tenantPkg.name !== 'tenant-deps') hiba(`\`name\` is "tenant-deps" (the core's package.json names this workspace)`);
  if (tenantPkg.private !== true) hiba('`private` is true: the workspace is never published');
  if (tenantPkg.scripts !== undefined) hiba('no `scripts`: a workspace script runs on every npm install, the update\'s too — a build step of your own is a tenant gate');
  const core = new Set([...Object.keys(corePkg.dependencies ?? {}), ...Object.keys(corePkg.devDependencies ?? {})]);
  for (const kind of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const [name, spec] of Object.entries(tenantPkg[kind] ?? {})) {
      if (core.has(name)) hiba(`${name} is already a core dependency — import the core's copy and remove it here`);
      // principle 3: the file is committed, so a version spec never carries a credential (`git+https://user:token@…`)
      if (typeof spec === 'string' && CREDENTIAL_IN_URL.test(spec)) hiba(`${name}: the version spec carries a credential — use a registry or a token in the npm config, never in this file`);
    }
  }
  return out;
}

/** The tenant's own npm dependencies, for the page (name → range), empty without a workspace. */
/**
 * The tenant's dependencies of every kind for the generated page. A spec that carries a credential is never copied:
 * `--doc` writes the page before BV11 runs, and the update commits it (principle 3).
 */
export function tenantDeps(tenantPkg) {
  if (!tenantPkg || typeof tenantPkg !== 'object' || Array.isArray(tenantPkg)) return {};
  const out = {};
  for (const kind of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const [name, spec] of Object.entries(tenantPkg[kind] ?? {})) {
      out[name] = typeof spec === 'string' && CREDENTIAL_IN_URL.test(spec) ? '(hidden: the spec carries a credential)' : spec;
    }
  }
  return out;
}

// ── BV7: a client file must not import the server surface ─────────────────────────────────────
// Both spellings while the v0.14 compatibility files exist: `berlo-api` goes with the v0.15 removal (v0.15).
const SZERVER_API = /\bfrom\s*['"](?:@\/lib\/(?:tenant|berlo)-api|(?:\.\.?\/)+(?:[\w-]+\/)*lib\/(?:tenant|berlo)-api)(?:\/index(?:\.ts)?)?['"]/;
export function kliensSzerverImport(fa, olvas) {
  const hibak = [];
  for (const f of fa.filter((x) => /\.(tsx?|mjs)$/.test(x) && (otthonban(x) || x.startsWith('src/tenant/')))) {
    const kod = olvas(f);
    if (kod === null || !/^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*['"]use client['"]/.test(kod)) continue;
    if (SZERVER_API.test(kod)) hibak.push(`ERROR BV7 ${f}: a 'use client' file imports the server surface of the tenant API — use @/lib/tenant-api/shared or a components/ file`);
  }
  return hibak;
}

// ── BV8: the tenant API's names ────────────────────────────────────────────────────────────────

/** The exported names of one tenant-API file (types prefixed `type:`), sorted. */
export function exportNevek(kod) {
  const nevek = new Set();
  const tiszta = kod.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const m of tiszta.matchAll(/export\s+(type\s+)?\{([^}]*)\}/g)) {
    for (const darab of m[2].split(',').map((x) => x.trim()).filter(Boolean)) {
      const tipus = Boolean(m[1]) || /^type\s/.test(darab);
      const nev = darab.replace(/^type\s+/, '').split(/\s+as\s+/).pop().trim();
      nevek.add(`${tipus ? 'type:' : ''}${nev}`);
    }
  }
  for (const m of tiszta.matchAll(/export\s+(?:const|let|function|async\s+function|class)\s+([A-Za-z_$][\w$]*)/g)) nevek.add(m[1]);
  for (const m of tiszta.matchAll(/export\s+(?:type|interface)\s+([A-Za-z_$][\w$]*)/g)) nevek.add(`type:${m[1]}`);
  return [...nevek].sort();
}

/** The surface now: `{ version, entries: { file → names } }`. */
export function feluletMost(root = ROOT) {
  const mappa = join(root, 'src', 'lib', 'tenant-api');
  const entries = {};
  const komponensek = existsSync(join(mappa, 'components')) ? readdirSync(join(mappa, 'components')).filter((n) => n.endsWith('.ts')).map((n) => `components/${n}`) : [];
  for (const b of [...API_BELEPOK, ...komponensek.sort()]) {
    if (existsSync(join(mappa, b))) entries[b] = exportNevek(readFileSync(join(mappa, b), 'utf8'));
  }
  const indexFile = join(mappa, 'index.ts');
  const version = existsSync(indexFile) ? (readFileSync(indexFile, 'utf8').match(/TENANT_API_VERSION = '(\d+\.\d+\.\d+)'/)?.[1] ?? null) : null;
  return { version, entries };
}

/**
 * The recorded surface to compare with: `surface.json`; before it exists (the v1 → v2 step) the v1 list
 * `felulet.json`, read into the same shape, so the major bump is judged against the old names.
 */
export function feluletRogzitett(root = ROOT) {
  const p = join(root, FELULET);
  if (existsSync(p)) return { surface: JSON.parse(readFileSync(p, 'utf8')), fromV1: false };
  const p1 = join(root, FELULET_V1);
  if (existsSync(p1)) {
    const v1 = JSON.parse(readFileSync(p1, 'utf8'));
    return { surface: { version: v1.verzio, entries: v1.belepok }, fromV1: true };
  }
  return { surface: null, fromV1: false };
}

const nevLista = (f) => Object.entries(f.entries).flatMap(([b, n]) => n.map((x) => `${b}:${x}`));

/**
 * Pure: may the recorded surface `regi` become `most`? A removed name needs a MAJOR bump, or a migration note
 * that names it in CHANGELOG.md's `[Unreleased]` section. A new name without a version change is a warning.
 */
export function feluletValtozas(regi, most, changelogUj = '') {
  const hibak = [];
  const figy = [];
  if (!most.version) hibak.push('ERROR BV8 src/lib/tenant-api/index.ts: no TENANT_API_VERSION');
  if (!regi) return { hibak, figy, eltunt: [], uj: nevLista(most) };
  const r = new Set(nevLista(regi));
  const m = new Set(nevLista(most));
  const eltunt = [...r].filter((x) => !m.has(x));
  const uj = [...m].filter((x) => !r.has(x));
  const major = (v) => Number(String(v).split('.')[0]);
  const jegyzet = eltunt.filter((x) => !changelogUj.includes(x.split(':').pop()));
  if (eltunt.length && major(most.version) <= major(regi.version) && jegyzet.length) {
    hibak.push(
      `ERROR BV8 a breaking change to the tenant API: ${jegyzet.join(', ')} removed while TENANT_API_VERSION stays on major ${major(most.version)} — bump the MAJOR version, or name each removed export in a migration note under CHANGELOG.md [Unreleased]`,
    );
  }
  if (uj.length && most.version === regi.version) figy.push(`WARN BV8 new tenant-API name(s) without a version change (${uj.join(', ')}) — a new name is a MINOR bump`);
  return { hibak, figy, eltunt, uj };
}

/** CHANGELOG.md's `[Unreleased]` section (the migration notes of the next release). */
export function changelogUj(root = ROOT) {
  const p = join(root, 'CHANGELOG.md');
  if (!existsSync(p)) return '';
  const s = readFileSync(p, 'utf8');
  const eleje = s.indexOf('## [Unreleased]');
  if (eleje < 0) return '';
  const vege = s.indexOf('\n## [', eleje + 1);
  return s.slice(eleje, vege < 0 ? undefined : vege);
}

// ── the generated page ─────────────────────────────────────────────────────────────────────────

const kod = (s) => `\`${s}\``;
const cella = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
function tabla(fejlec, sorok, ures) {
  if (sorok.length === 0) return `_${ures}_\n`;
  return [`| ${fejlec.join(' | ')} |`, `|${fejlec.map(() => '---').join('|')}|`, ...sorok.map((s) => `| ${s.map(cella).join(' | ')} |`)].join('\n') + '\n';
}

/** The page `docs/extension-points.md`, from the manifest and the tenant API. Deterministic (no dates). */
export function doksi({ m, felulet, azonossag, magTipusDb = 'built-in', deps = {} }) {
  const redirects = m.redirects ?? [];
  const rewrites = m.rewrites ?? [];
  const nev = azonossag?.displayName ?? 'this tenant';
  const db = (l) => l.length;
  const apiNevek = Object.fromEntries(Object.entries(felulet.entries).map(([b, n]) => [b, n.length]));
  return `<!-- GENERATED by \`${DOKSI_PARANCS}\` from src/tenant/extensions.ts — do not edit by hand. check:extensions (BV6) fails when this page is stale. -->

# Extension points — where custom code connects to AI+ Studio

This repository is a **tenant** of AI+ Studio: the **core** (everything \`ownership.json\` lists under \`core\` and
\`coreOther\`) is the same in every tenant and arrives as a studio-core release; the **tenant layer** is ${nev}'s
own. Custom code enters the core only at the points below. Each point has a fixed home in the tree, one entry in
the manifest \`src/tenant/extensions.ts\`, and a gate that checks the two agree. You read this page, not the
core, to see every custom connection of this site.

| Point | Home (the files go here) | Declared in the manifest as | Declared now |
|---|---|---|---|
| Block type | renderer under \`src/tenant/\`, name \`tenant-…\` | \`blockTypes\` | ${db(m.blockTypes)} |
| Template | renderer under \`src/tenant/\`, key \`tenant-…\` | \`templates\` | ${db(m.templates)} |
| Page (with locale prefix) | \`src/app/[locale]/(tenant)/<path>/page.tsx\` | \`pages\` | ${db(m.pages.filter((l) => l.file.startsWith(OTTHONOK.lapLokalis)))} |
| Page (locale-independent) | \`src/app/(tenant)/<path>/page.tsx\` | \`pages\` | ${db(m.pages.filter((l) => l.file.startsWith(OTTHONOK.lapNyers)))} |
| Endpoint | \`src/app/api/tenant/<path>/route.ts\` | \`endpoints\` | ${db(m.endpoints)} |
| Gate | \`scripts/tenant-gates/<name>.mjs\` | \`gates\` | ${db(m.gates)} |
| Editor skill | \`plugin-tenant/skills/<name>/SKILL.md\` | \`skills\` | ${db(m.skills)} |
| Support file | any of the homes above | \`helpers\` | ${db(m.helpers)} |
| Outside services | \`src/tenant/integraciok.ts\` | \`integrations\` (a reference) | ${m.integrations.gaMeasurementId ? 'GA on' : 'no GA'}${m.integrations.vercelWebAnalytics ? ', Vercel Web Analytics on' : ''} |
| Extra hosts | \`src/tenant/hosztok.ts\` | \`hosts\` (a reference) | ${db(m.hosts)} |
| Redirect | the manifest itself | \`redirects\` | ${db(redirects)} |
| Rewrite | the manifest itself | \`rewrites\` | ${db(rewrites)} |
| npm dependency | \`tenant-deps/package.json\` (an npm workspace) | not in the manifest | ${Object.keys(deps).length} |
| Field label of a tenant block | \`messages/tenant/<lang>.json\` \`studio.fieldLabel.<key>\` | not in the manifest | — |

Everything else in \`src/tenant/**\` (the layout, the identity, the site map, the copy rules) is the tenant
contract (\`src/lib/tenant-szerzodes.ts\`) that every tenant fills in; it is not an extension and is not listed here.

## Block types — \`blockTypes\`

**For:** a section the core's ${magTipusDb} block types cannot express (a product-family card row, a gallery). The core
learns that the type exists (\`validatePage\`), on which templates it is allowed, and its Studio label; the
props and the rendering are the tenant's.

**Files:** the renderer anywhere under \`src/tenant/\` (usually \`src/tenant/layout/components/blocks/\`), wired
into the tenant's \`BLOCK_COMPONENTS\` table.

**Declare:**

\`\`\`ts
blockTypes: [
  { type: 'tenant-galeria', label: 'Galéria', templates: ['l1-landing', 'tenant-l6-csalad'], renderer: 'src/tenant/layout/components/blocks/Galeria.tsx' },
],
\`\`\`

A type may be allowed on a core template (\`l1-landing\`) and on a tenant template. A theme's own types arrive
through \`src/tenant/tema.ts\` and are read together with these; the same name in both is an error.

**Starter sample (optional):** \`samples: { hu: { … } }\` is the props of one filled instance per language, in that
language. The Studio offers a type with a sample for the page's language even when no page holds an instance yet, and
inserts the sample as written (a sample borrowed from another page is emptied instead). \`check:extensions\` fails,
naming the type, when a sample is not a plain JSON object or a one-block page with it fails \`validatePage\`.

${tabla(['Type', 'Studio label', 'Allowed on', 'Renderer', 'Sample'], m.blockTypes.map((t) => [kod(t.type), t.label, t.templates.map(kod).join(', '), t.renderer ? kod(t.renderer) : '—', Object.keys(t.samples ?? {}).join(', ') || '—']), 'No tenant block type yet.')}
## Templates — \`templates\`

**For:** a page type of its own (a product-family page, a training page): a renderer and an allow list. Store
pages carry the key in \`template\`; the read path, the Studio and the MCP accept it like a core template.

**Files:** the renderer under \`src/tenant/\`, added to the tenant's \`TEMPLATE_RENDERERS\` in
\`src/tenant/layout/components/blocks/StorePage.tsx\`.

**Declare:**

\`\`\`ts
templates: [
  { key: 'tenant-l6-csalad', label: 'Termékcsalád', allow: ['tenant-galeria', 'solution-faq', 'content-section'], renderer: 'src/tenant/layout/components/blocks/CsaladLap.tsx' },
],
\`\`\`

${tabla(['Key', 'Studio label', 'Allow list', 'Renderer'], m.templates.map((s) => [kod(s.key), s.label, s.allow.map(kod).join(', '), s.renderer ? kod(s.renderer) : '—']), 'No tenant template yet.')}
## Pages — \`pages\`

**For:** a hand-coded route that is not store content (a campaign page with its own data, an interactive
tool). Store pages are edited in the Studio; a tenant page is code.

**Files:** \`src/app/[locale]/(tenant)/<path>/page.tsx\` — served like every page, \`/<path>/\` in the default
locale and \`/en/<path>/\` in the others. A page for one locale only emits \`generateStaticParams\` for that locale
with \`dynamicParams = false\`. A page outside the locale tree goes to \`src/app/(tenant)/<path>/page.tsx\`, and its
first segment must be listed in \`src/tenant/hosztok.ts\` \`foHosztNyersElotagok\` (BV9), or the proxy rewrites it
under the default locale. The root layout is a passthrough (\`<html>\` lives in \`[locale]/layout.tsx\`), so a
locale-independent tree brings its own \`layout.tsx\` with \`<html lang>\` and \`<body>\`, as \`src/app/articles/\` does;
Next's segment files (\`layout\`, \`template\`, \`error\`, \`not-found\`, \`loading\`) in a declared page's parent
directories belong to it. Components and data used by one page sit in its directory and need no declaration;
files shared by several pages are a \`helpers\` entry.

**Declare:**

\`\`\`ts
pages: [
  { path: '/kamara/[slug]', file: 'src/app/[locale]/(tenant)/kamara/[slug]/page.tsx', description: 'Chamber campaign landings, one per slug.' },
],
\`\`\`

**Rules the gate enforces (BV4):** a tenant page never has the path of a core route, never sits in a core
route's tree (\`/studio\`, \`/mcp\`, \`/articles\`, \`/api\` …), and never starts with a dynamic segment — that
would swallow every store page served by \`[locale]/[...rest]\`. A specific route always beats the catch-all,
so \`/kamara/x\` renders the tenant page even if the store had a \`kamara/x\` page; the Studio refuses to create
a store page on a code route (\`src/lib/pages/statikus-utak.generated.json\`, \`npm run pages:utak\`).

**Sitemap and llms.txt:** add a node to \`src/tenant/site-map.ts\` (\`index: true\` and a \`priority\`): a static
page then enters \`sitemap.xml\`, the nav tooling and the JSON-LD like a core page. A dynamic page gets a node with
\`dynamic: true\`, and its concrete URLs come from the tenant's \`src/tenant/sitemap.ts\` (\`osszeallit\` receives
the core's pages and articles and returns the list) and \`src/tenant/llms-lapok.ts\` (\`tobbletLapok\`). The core
gate \`check:sitemap\` fails when a tenant page has no site-map node.

${tabla(['Path', 'File', 'What'], m.pages.map((l) => [kod(l.path), kod(l.file), l.description]), 'No tenant page yet.')}
## Endpoints — \`endpoints\`

**For:** a server route of the tenant's own (a form that posts to an outside platform, a download redirect).
The core's own form endpoint \`POST /api/urlap/\` already covers contact forms.

**Files:** \`src/app/api/tenant/<path>/route.ts\`, served at \`/api/tenant/<path>\`. The proxy does not
locale-prefix \`/api/\`; the CSP of an outside service it calls goes into \`integrations.csp\`.

**Declare:**

\`\`\`ts
endpoints: [
  { path: '/api/tenant/foglalas', file: 'src/app/api/tenant/foglalas/route.ts', description: 'Forwards a training booking to the platform.' },
],
\`\`\`

${tabla(['Path', 'File', 'What'], m.endpoints.map((v) => [kod(v.path), kod(v.file), v.description]), 'No tenant endpoint yet.')}
## Gates — \`gates\`

**For:** a check only this site needs (its SEO phrases, its figures, its copy rules). \`npm run check\` runs every
core gate and, through \`check:tenant\`, every tenant gate.

**Files:** \`scripts/tenant-gates/<name>.mjs\` (exit 0 is green), and optionally its test
\`scripts/tenant-gates/<name>.test.mjs\` (\`node --test\`). Import the core only from
\`src/lib/tenant-api/gate.ts\` (loadable with \`node --experimental-strip-types\`). Prove a new gate can fail: break
what it measures on purpose, and check that its own ERROR line fires.

**Declare:**

\`\`\`ts
gates: [
  { name: 'kereshetoseg', file: 'scripts/tenant-gates/kereshetoseg.mjs', description: 'Every target phrase maps to exactly one page.' },
],
\`\`\`

${tabla(['Name', 'File', 'What'], m.gates.map((k) => [kod(k.name), kod(k.file), k.description]), 'No tenant gate yet.')}
## Editor skills — \`skills\`

**For:** an instruction the site's editors need in Claude (a house style for one page family, a product-video
routine). The tenant's generated editor plugin carries the core's skills plus these.

**Files:** \`plugin-tenant/skills/<name>/SKILL.md\` (with \`references/\` beside it if needed). The plugin
generator adds the shared rule block to each skill and lists it on the plugin's skill map; the description line
stays under 200 characters.

**Declare:**

\`\`\`ts
skills: [{ name: 'termekvideo', description: 'Places a product video on a family page.' }],
\`\`\`

${tabla(['Name', 'Folder', 'What'], m.skills.map((s) => [kod(s.name), kod(`${OTTHONOK.skill}${s.name}/`), s.description]), 'No tenant skill yet.')}
## Support files — \`helpers\`

A file in one of the homes that is not itself a page, endpoint or gate — a component shared by two tenant
pages, a helper shared by two gates. A glob is allowed: \`{ file: 'src/app/[locale]/(tenant)/_kozos/**', description: '…' }\`.

${tabla(['File', 'What'], m.helpers.map((s) => [kod(s.file), s.description]), 'No support file declared.')}
## Redirects — \`redirects\`

**For:** an old address that must keep working: a moved file (\`/old/guide.zip\`), a retired campaign path. For a moved
**page** use the site map's \`redirectTo\` instead (\`src/tenant/site-map.ts\`): it also redirects the \`/en/\` form,
and \`redirectHuOnly: true\` sends that form to the Hungarian page when the target has no English version.

**Declare:**

\`\`\`ts
redirects: [
  { source: '/old/guide.zip', destination: '/new/guide.zip', permanent: true, why: 'the guide moved with its page' },
],
\`\`\`

\`source\` takes Next's syntax (\`:param\`, \`:path*\`); \`destination\` is a path or an \`https://\` address. The core
adds the rows after its own, on the main host only. **Rules the gate enforces (BV10, and the build stops on the
same):** the source starts with \`/\` and not under a path the core serves (\`/studio\`, \`/mcp\`, \`/api\` other than
\`/api/tenant\`, \`/_next\`, \`/kereses\`, \`/articles\`, \`/.well-known\`, the home page, \`sitemap.xml\`, \`robots.txt\`,
\`llms.txt\`, also after a locale prefix), not starting with a pattern, not declared twice, not a live code page, not already redirected by the site
map; no loop and no chain; a page address with its trailing slash; \`permanent\` is true or
false; \`why\` is not empty.

${tabla(['Source', 'Destination', 'Permanent', 'Why'], redirects.map((r) => [kod(r.source), kod(r.destination), r.permanent ? 'yes' : 'no', r.why]), 'No tenant redirect yet.')}
## Rewrites — \`rewrites\`

**For:** an address answered by another path of this site without a redirect (an archive's old \`.html\` addresses served
by today's pages).

**Declare:**

\`\`\`ts
rewrites: [
  { source: '/newsletter/:issue.html', destination: '/hu/archivum/:issue', phase: 'beforeFiles', why: 'the old archive addresses' },
],
\`\`\`

\`phase\` is Next's: \`beforeFiles\` answers before a static file of \`public/\` with the same address, \`afterFiles\` (the
default) after the files and pages, \`fallback\` only where nothing else answered. **A rewrite destination is always a
path on this site**: a rewrite never fetches another host (BV10). The source rules are the redirects'.

**A rewrite works beside the site's proxy, not through it.** The proxy gives a page address its locale (\`/x/\` →
\`/hu/x/\`) before any rewrite runs, so (BV10):
- the source is an address the proxy leaves alone: a file (\`/old/a.html\`), \`/api/tenant/…\`, a path under
  \`/newsletter\`, \`/articles\` and the proxy's other skipped trees, or a locale-independent tree listed in
  \`src/tenant/hosztok.ts\` \`foHosztNyersElotagok\`. A page address as a source never fires: use a redirect;
- the destination carries its locale (\`/hu/archivum/:issue\`), unless it is such an address itself (a file,
  \`/api/tenant/…\`, a locale-independent tree). A locale-independent tree lives outside the locale routes, so its
  address is written without a locale (\`/hirlevel/:issue\` when \`/hirlevel\` is listed in \`foHosztNyersElotagok\`).

${tabla(['Source', 'Destination', 'Phase', 'Why'], rewrites.map((r) => [kod(r.source), kod(r.destination), r.phase ?? 'afterFiles', r.why]), 'No tenant rewrite yet.')}
## npm dependencies — \`tenant-deps/package.json\`

**For:** an npm package the tenant's own code needs (an icon set, a chart library). The core's \`package.json\` is
the core's: a dependency added there conflicts with the next release that touches it. The core declares one npm
workspace, \`tenant-deps\`, which is yours (\`merge=ours\`):

\`\`\`json
{ "name": "tenant-deps", "private": true, "version": "0.0.0", "dependencies": { "lucide-react": "^0.468.0" } }
\`\`\`

Write it, run \`npm install\` (npm installs the package into the root \`node_modules\`, so your code imports it by
name), and commit the file with \`package-lock.json\`. **Rules the gate enforces (BV11):** \`name\` is
\`tenant-deps\`, \`private\` is true, no \`scripts\`, and no package the core already declares (import the core's copy).

${tabla(['Package', 'Version range'], Object.entries(deps).map(([n, v]) => [kod(n), kod(v)]), 'No tenant npm dependency.')}
## Field labels of tenant blocks

A tenant block's props keys get their Studio labels from the tenant catalogue: \`studio.fieldLabel.<key>\` in
\`messages/tenant/hu.json\` and \`messages/tenant/en.json\` (the Studio speaks both). \`check:lap-szerkezet\` H4 names
every props key of the content that has no label in either language.

## Importing the core — the tenant API

Tenant code imports the core **only** through \`src/lib/tenant-api\` (version **${felulet.version}**):

| Entry point | Use it from | Exports now |
|---|---|---|
| \`@/lib/tenant-api\` | server components, routes, metadata | ${apiNevek['index.ts'] ?? 0} |
| \`@/lib/tenant-api/shared\` | \`'use client'\` components (navigation, \`cn\`, YouTube helpers) | ${apiNevek['shared.ts'] ?? 0} |
| \`@/lib/tenant-api/components/<Name>\` | one core component per file | ${Object.keys(apiNevek).filter((b) => b.startsWith('components/')).map((b) => kod(b.slice('components/'.length, -3))).join(', ') || '—'} |
| \`src/lib/tenant-api/gate.ts\` | tenant gates (Node) | ${apiNevek['gate.ts'] ?? 0} |

\`check:mag\` M15 reports any other core import from tenant code, with the file and the import. The tenant entry
points may still import the contract types they implement (\`ownership.json\` \`tenantApi.contract\`). The layout
under \`src/tenant/layout/\` is a copy of the theme and renders the core's block model; its deep imports are a
warning, not an error — move them to the tenant API when you touch a file. The core's internals (Studio, store)
are an error from anywhere. A \`'use client'\` file must not import \`@/lib/tenant-api\` itself (BV7).

The name list is recorded in \`src/lib/tenant-api/surface.json\`. A release that removes or narrows a name is a
studio-core **major** version, or carries a migration note naming it in the release notes (BV8 refuses otherwise).

## Core upgrades

1. \`git fetch upstream --tags && git merge <studio-core tag>\`. Every home above is \`merge=ours\` in
   \`.gitattributes\` (the driver is set by \`git config merge.ours.driver true\`, which \`tenant:init\` runs): a core
   merge never changes a tenant file. A file the core adds (a new tenant entry point, like this manifest) arrives
   as a new file with the sample tenant's empty content.
2. Read the release notes for tenant-api changes (a major version or a migration note).
3. \`npm install\`, \`npm run lastmod\`, \`npm run pages:utak\`, \`${DOKSI_PARANCS}\`, then \`npm run check\`.

## Local development

You need read access to this web repo and a content snapshot. No Vercel, store or Studio credentials.

\`\`\`bash
git clone <this web repo> && cd <it>
npm install
npm run tenant:snapshot -- --tar <the content repo's path or git URL, or a .zip of it>
npm run studio:dev            # prints the dev server line and the session cookie
STUDIO_CONTENT_BACKEND=file … npm run dev   # the line studio:dev printed
npm run check                 # every core and tenant gate
\`\`\`

\`tenant:snapshot\` copies what the site serves, the company data (\`ceg.json\`) and the copy rules (\`szabalyok/\`) into
\`.set/berlo-snapshot/\` and refreshes the \`content/\` mirror and its manifest; \`editors.json\`, drafts and archives stay
behind, and a snapshot that still carries a password hash, a key or a token is refused as a whole. \`studio:dev\` builds a
throwaway store from \`content/\` and the snapshot, with one local admin, and prints the server line and the session
cookie. Nothing you do locally reaches the real store: push a branch, and review it on the branch's preview deployment.

## The gates of this page

- \`npm run check:extensions\` — BV1 declared but missing, BV2 present but undeclared, BV3 malformed
  declaration, BV4 a core route shadowed, BV5 block types or templates rejected by the core, BV6 this page
  stale, BV7 a client file on the server surface, BV8 the tenant API changed without a version, BV9 a
  locale-independent page the proxy would not let through, BV10 an invalid redirect or rewrite, BV11 an invalid
  \`tenant-deps/package.json\`.
- \`npm run check:mag\` — M15 core imports outside the tenant API; M6 the homes are \`merge=ours\`.
- \`npm run check:tenant\` — runs every tenant gate and its test.
`;
}

// ── CLI ────────────────────────────────────────────────────────────────────────────────────────

function fajlok(root) {
  return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
    .split('\n')
    .filter((f) => f && existsSync(join(root, f)));
}

async function betolt(root) {
  const be = (p) => import(pathToFileURL(join(root, p)).href);
  const { readTenantExtensions } = await be('src/lib/tenant-extensions.ts');
  const { berloBlokkTipusok, berloSablonok } = await be('src/lib/blocks/berlo-tipusok.ts');
  const { foHosztNyersElotagok } = await be('src/tenant/hosztok.ts');
  const { azonossag } = await be('src/tenant/identity.ts');
  const { KNOWN_TYPES } = await be('src/lib/blocks/registry.ts');
  const { tenantRoutingProblems, coreRedirectSources, livePageSources } = await be('src/lib/tenant-routing.ts');
  const { siteMap } = await be('src/lib/site-map.ts');
  const { locales } = await be('src/tenant/nyelvek.ts');
  return { readTenantExtensions, berloBlokkTipusok, berloSablonok, foHosztNyersElotagok, azonossag, magTipusDb: KNOWN_TYPES.length, tenantRoutingProblems, locales, coreSources: coreRedirectSources(siteMap), livePages: (pages) => livePageSources(siteMap, pages) };
}

/** EX0's one fixed sentence (it never echoes file content). */
export const EX0_SENTENCE = `this tree still uses the old (Hungarian) tenant names: run \`${MIGRATE_COMMAND}\`, review and commit its changes, then run this gate again`;

async function main() {
  // EX0 first, before any import of the tree's code (the reader would load the release's empty sample manifest)
  const regi = oldPathPresent(ROOT);
  if (regi) {
    console.error(`ERROR EX0 ${regi}: ${EX0_SENTENCE}`);
    process.exit(1);
  }
  const b = await betolt(ROOT);
  let m;
  const hibak = [];
  try {
    m = b.readTenantExtensions();
    b.berloBlokkTipusok();
    b.berloSablonok();
  } catch (e) {
    hibak.push(`ERROR BV5 ${e.message}`);
  }
  if (!m) {
    for (const h of hibak) console.error(h);
    process.exit(1);
  }
  const felulet = feluletMost(ROOT);

  if (process.argv.includes('--felulet')) {
    const p = join(ROOT, FELULET);
    const v = feluletValtozas(feluletRogzitett(ROOT).surface, felulet, changelogUj(ROOT));
    for (const f of v.figy) console.warn(`${TAG} ${f}`);
    if (v.hibak.length) {
      for (const h of v.hibak) console.error(h);
      console.error(`${TAG} surface.json NOT written`);
      process.exit(1);
    }
    writeFileSync(p, `${JSON.stringify(felulet, null, 2)}\n`);
    console.log(`${TAG} INFO ${FELULET} written: ${felulet.version}, ${nevLista(felulet).length} names (${v.uj.length} new, ${v.eltunt.length} removed)`);
    return;
  }

  const jsonOf = (f) => (existsSync(join(ROOT, f)) ? JSON.parse(readFileSync(join(ROOT, f), 'utf8')) : null);
  let tenantPkg = null;
  try {
    tenantPkg = jsonOf(TENANT_DEPS);
  } catch {
    hibak.push(`ERROR BV11 ${TENANT_DEPS}: not valid JSON`);
  }
  const lap = doksi({ m, felulet, azonossag: b.azonossag, magTipusDb: b.magTipusDb, deps: tenantDeps(tenantPkg) });
  if (process.argv.includes('--doc')) {
    writeFileSync(join(ROOT, DOKSI), lap);
    console.log(`${TAG} INFO ${DOKSI} written from the manifest (${lap.split('\n').length} lines)`);
    return;
  }

  const fa = fajlok(ROOT);
  hibak.push(...vizsgal({ m, fa, nyersElotagok: b.foHosztNyersElotagok }));
  hibak.push(...kliensSzerverImport(fa, (f) => (existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f), 'utf8') : null)));
  hibak.push(...routingErrors(b, m));
  hibak.push(...tenantDepsProblems(tenantPkg, jsonOf('package.json') ?? {}));
  const dp = join(ROOT, DOKSI);
  if (!existsSync(dp) || readFileSync(dp, 'utf8') !== lap) hibak.push(`ERROR BV6 ${DOKSI}: ${existsSync(dp) ? 'stale' : 'missing'} — regenerate: ${DOKSI_PARANCS}`);
  const { surface: rogzitett, fromV1 } = feluletRogzitett(ROOT);
  if (fromV1 || JSON.stringify(rogzitett) !== JSON.stringify(felulet)) {
    const v = feluletValtozas(rogzitett, felulet, changelogUj(ROOT));
    hibak.push(...v.hibak);
    if (!v.hibak.length) hibak.push(`ERROR BV8 ${FELULET}: ${rogzitett && !fromV1 ? 'stale' : 'missing'} (${v.uj.length} new, ${v.eltunt.length} removed name(s)) — regenerate: ${FELULET_PARANCS}`);
  }

  if (hibak.length) {
    for (const h of hibak) console.error(h);
    console.error(`${TAG} ${hibak.length} error(s)`);
    process.exit(1);
  }
  const n = (l) => l.length;
  console.log(
    `${TAG} INFO the manifest and the tree agree: ${n(m.blockTypes)} block type(s), ${n(m.templates)} template(s), ${n(m.pages)} page(s), ` +
      `${n(m.endpoints)} endpoint(s), ${n(m.gates)} gate(s), ${n(m.skills)} skill(s); tenant API ${felulet.version}, ${nevLista(felulet).length} names; ${DOKSI} fresh`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
