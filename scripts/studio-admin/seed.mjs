/**
 * `seed-content`: writes the starting content tree into an empty content repo without the provisioner
 * (studio-self-host-mode D8; prior art `services/provisioner/src/tartalom-fa.ts`, `scripts/berlo/import-tar.mjs`).
 *
 * The seed pages for the site's languages and the site state `oldal.json` (`epul`), never an editor list,
 * in one commit anchored on the branch head. Refuses when `oldal.json` exists.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

import { OLDAL_KULCS, UJ_OLDAL, oldalJson } from '../../src/lib/oldal/allapot.ts';
import { EDITORS_KEY } from '../../src/lib/studio/content-scope.ts';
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

/** The writes of the seed, filtered to the languages; the site state always starts as `epul`. */
export async function seedWrites(seedDir, locales) {
  const enc = new TextEncoder();
  const writes = [];
  for await (const rel of files(seedDir)) {
    const lang = LANG_FILE.exec(rel)?.[1];
    if (lang && !locales.includes(lang)) continue;
    if (rel === OLDAL_KULCS || rel === EDITORS_KEY) continue;
    writes.push({ op: 'put', path: rel, bytes: enc.encode(await readFile(join(seedDir, rel), 'utf8')) });
  }
  if (!writes.some((w) => w.path.startsWith('pages/'))) throw new AdminError(EXIT.USAGE, msg('noPages', { locales: locales.join(', ') }));
  writes.push({ op: 'put', path: OLDAL_KULCS, bytes: enc.encode(oldalJson(UJ_OLDAL)) });
  return writes.sort((a, b) => a.path.localeCompare(b.path));
}

export async function seedContent(store, { seedDir, locales, branch }) {
  const writes = await seedWrites(seedDir, locales);
  const head = await headOrRefuse(store, branch);
  if ((await store.read(OLDAL_KULCS)) !== null) throw new AdminError(EXIT.REFUSED, msg('seedExists'));
  try {
    await store.commit(writes, { message: `studio:admin — seed-content (${locales.join(', ')})`, expectedVersion: head });
  } catch (e) {
    if (e instanceof ContentStoreConflictError) throw new AdminError(EXIT.REFUSED, msg('seedExists'));
    throw e;
  }
  return { count: writes.length, locales };
}
