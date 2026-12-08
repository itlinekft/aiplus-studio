/**
 * `seed-content`: writes the starting content tree into an empty content repo without the provisioner
 * (studio-self-host-mode D8; prior art `services/provisioner/src/tartalom-fa.ts`, `scripts/berlo/import-tar.mjs`).
 *
 * The seed pages for the site's languages, the site state `oldal.json` (`epul`), the rule set and the shared-plugin
 * marker, never an editor list, in one commit anchored on the branch head. Refuses when `oldal.json` exists.
 *
 * `ifEmpty` (`--if-empty`, the server's first deploy): a store that holds any document is
 * left alone without a refusal (`skipped`). A repo with no commit is still refused.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

import { CEG_KULCS, cegHibai, cegJson } from '../../src/lib/oldal/ceg.ts';
import { OLDAL_KULCS, UJ_OLDAL, oldalJson } from '../../src/lib/oldal/allapot.ts';
import { EDITORS_KEY } from '../../src/lib/studio/content-scope.ts';
import { PLUGIN_VERZIO_UT } from '../../src/lib/studio/plugin-marker.ts';
import { startingRuleDocuments } from '../../src/lib/studio/rules-seed.ts';
import { ContentStoreConflictError } from '../../src/lib/content-store/contract.ts';
import { AdminError, EXIT } from './exit.mjs';
import { msg } from './messages.mjs';
import { headOrRefuse } from './head.mjs';

const LANG_FILE = /\.([a-z]{2})\.json$/;
const LOCALE = /^[a-z]{2}$/;

async function* files(root, d = root) {
  for (const e of await readdir(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) yield* files(root, p);
    else yield relative(root, p).split('\\').join('/');
  }
}

/** The site's languages: `--locales` first, else the site repo's `berlo.json` `locales`. */
export async function resolveLocales({ option, berloJsonPath }) {
  let list = [];
  if (option) list = option.split(',').map((x) => x.trim()).filter(Boolean);
  else if (berloJsonPath) {
    try {
      const j = JSON.parse(await readFile(berloJsonPath, 'utf8'));
      if (Array.isArray(j.locales)) list = j.locales.filter((x) => typeof x === 'string');
    } catch (e) {
      if (e.code !== 'ENOENT') throw new AdminError(EXIT.USAGE, msg('noLocales'));
    }
  }
  list = [...new Set(list)];
  if (list.length === 0 || !list.every((l) => LOCALE.test(l))) throw new AdminError(EXIT.USAGE, msg('noLocales'));
  return list;
}

/**
 * The company details the person gave at the `site` step (the descriptor's `org`): the e-mail and phone, and the tax
 * number when given, in the store's `ceg.json` shape. `null` when there is no descriptor or nothing usable in it, so
 * the seed never fails on this (walk finding #11).
 */
export async function companyFromBerlo(berloJsonPath) {
  if (!berloJsonPath) return null;
  let org;
  try {
    org = JSON.parse(await readFile(berloJsonPath, 'utf8')).org;
  } catch {
    return null;
  }
  if (org === null || typeof org !== 'object') return null;
  const c = { v: 1 };
  if (typeof org.phone === 'string' && org.phone !== '') c.telefon = org.phone;
  if (typeof org.contactEmail === 'string' && org.contactEmail !== '') c.email = org.contactEmail;
  if (typeof org.taxNumber === 'string' && org.taxNumber !== '') c.adoszam = org.taxNumber;
  if (Array.isArray(org.serviceArea) && org.serviceArea.length > 0) c.terulet = org.serviceArea;
  if (Object.keys(c).length === 1 || cegHibai(c).length > 0) return null;
  return c;
}

/** The plugin marker of a site with no provisioner: the shared plugin (`tenant-kit.ts` `parsePluginPath`). */
const OWN_LINE_MARKER = `${JSON.stringify({ path: 'shared' }, null, 2)}\n`;

/** The writes of the seed, filtered to the languages; the site state always starts as `epul`. */
export async function seedWrites(seedDir, locales, { berloJsonPath } = {}) {
  const enc = new TextEncoder();
  const writes = [];
  for await (const rel of files(seedDir)) {
    const lang = LANG_FILE.exec(rel)?.[1];
    if (lang && !locales.includes(lang)) continue;
    if (rel === OLDAL_KULCS || rel === EDITORS_KEY) continue;
    const text = await readFile(join(seedDir, rel), 'utf8');
    // an article carries its language in the file (`lang`): none for a language the site does not have
    if (rel.startsWith('articles/') && !LANG_FILE.test(rel)) {
      let articleLang = null;
      try { articleLang = JSON.parse(text).lang; } catch { articleLang = null; }
      if (typeof articleLang === 'string' && !locales.includes(articleLang)) continue;
    }
    writes.push({ op: 'put', path: rel, bytes: enc.encode(text) });
  }
  if (!writes.some((w) => w.path.startsWith('pages/'))) throw new AdminError(EXIT.USAGE, msg('noPages', { locales: locales.join(', ') }));
  const company = await companyFromBerlo(berloJsonPath);
  if (company !== null && !writes.some((w) => w.path === CEG_KULCS)) writes.push({ op: 'put', path: CEG_KULCS, bytes: enc.encode(cegJson(company)) });
  // A site with no provisioner starts with its rule set (the three lists empty, the default direction: the same
  // documents the Studio's own-line fallback writes, `rules-seed.ts`) and with the shared-plugin marker, so the shared
  // plugin's first article does not stop on `lists: null`, and the article gate reads `shared` whatever the store's auth
  // kind. A document the seed folder brings itself is kept.
  for (const [path, text] of [...startingRuleDocuments(), [PLUGIN_VERZIO_UT, OWN_LINE_MARKER]]) {
    if (!writes.some((w) => w.path === path)) writes.push({ op: 'put', path, bytes: enc.encode(text) });
  }
  writes.push({ op: 'put', path: OLDAL_KULCS, bytes: enc.encode(oldalJson(UJ_OLDAL)) });
  return writes.sort((a, b) => a.path.localeCompare(b.path));
}

export async function seedContent(store, { seedDir, locales, branch, berloJsonPath, ifEmpty = false }) {
  const head = await headOrRefuse(store, branch);
  // any document at all counts as content (an article, the company details, a rule set of a half-done import)
  if (ifEmpty && (await store.list('')).some((key) => key !== EDITORS_KEY)) return { skipped: true };
  const writes = await seedWrites(seedDir, locales, { berloJsonPath });
  if ((await store.read(OLDAL_KULCS)) !== null) throw new AdminError(EXIT.REFUSED, msg('seedExists'));
  try {
    await store.commit(writes, { message: `studio:admin — seed-content (${locales.join(', ')})`, expectedVersion: head });
  } catch (e) {
    if (e instanceof ContentStoreConflictError) throw new AdminError(EXIT.REFUSED, msg('seedExists'));
    throw e;
  }
  return { count: writes.length, locales };
}
