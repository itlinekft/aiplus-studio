#!/usr/bin/env node
/**
 * check:locale-content — a second language is proven against the content store before it builds
 * (`site-second-language-guided`, design D5).
 *
 *   node --experimental-strip-types scripts/check-locale-content.mjs
 *
 * 1. The locales to prove: `berlo.json` `locales` and the tuple in `src/tenant/nyelvek.ts` must be the same list; every
 *    one but the base is proven. A one-language site passes with one INFO line: no store is resolved, no network.
 * 2. The store is chosen by `scripts/check-locale-content-store.mjs` (`chooseStore`), and the line says which and why.
 * 3. Per locale: the landing must be published and the menu in step with the base's.
 *
 * Lines:
 * - `INFO`   one language; the store that was read; `frame: inherited`; a landing whose blocks differ from the base's
 *            (reported, never a failure here).
 * - `ERROR`  the two locale lists differ; no readable store; a read error (it never falls through to another store);
 *            a locale's landing or menu that is not ready. Each names the way out.
 *
 * Exit 1 on any ERROR, as the other gates. A credential never reaches a line: every line passes the store module's
 * scrub, and a failed read is named by its code only.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { LANDING_PATH, documentKey } from '../src/lib/blocks/document-key.ts';
import { localeReadiness, localesToProve } from '../src/lib/site-language/readiness.ts';

// The tag is built at run time: a bracketed "name:value" literal is an arbitrary-property class for Tailwind's
// automatic source detection and would put a junk rule into the site's CSS (`check-upstream.mjs`).
const TAG = `[${'check:locale-content'}]`;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const DESCRIPTOR_FILE = 'berlo.json';
export const LOCALE_FILE = 'src/tenant/nyelvek.ts';

const PREPARE = 'prepare the content with studio_prepare_site_language in the Studio, then run this check again';
const STORE_VARIABLES =
  'STUDIO_CONTENT_BACKEND=git with STUDIO_CONTENT_REPO, STUDIO_CONTENT_BRANCH and one credential ' +
  '(STUDIO_CONTENT_GITHUB_TOKEN, or STUDIO_CONTENT_GITHUB_APP_ID + STUDIO_CONTENT_GITHUB_APP_KEY, or ' +
  'STUDIO_CONTENT_TOKEN_SERVICE_URL + STUDIO_CONTENT_TOKEN_SECRET), or STUDIO_CONTENT_STORE_PATH=<a clone of the content repository>';

const LOCALE_CODE = /^[a-z]{2}$/;

/** The locale tuple of the generated locale file's source text, or null when it cannot be read from it. */
export function generatedLocales(source) {
  const m = /export\s+const\s+locales\s*=\s*\[([^\]]*)\]\s*as\s+const/.exec(String(source));
  if (!m) return null;
  const items = m[1].split(',').map((s) => s.trim()).filter((s) => s !== '');
  const out = [];
  for (const item of items) {
    const q = /^(["'])([^"'\\]*)\1$/.exec(item);
    if (!q) return null;
    out.push(q[2]);
  }
  return out;
}

/** The way out of a store that could not be opened, by its reason. */
function storeRefusal(result) {
  switch (result.reason) {
    case 'git-env-incomplete':
      return `the declared git store is incomplete, missing: ${result.missing.join(', ')}. Set them, then run this check again`;
    case 'git-env-conflict':
      return `the declared git store has more than one credential branch set: ${result.names.join(', ')}. Keep exactly one, then run this check again`;
    case 'gh-missing':
      return `the setup state names the content repository, and the GitHub CLI (gh) is not installed or not on PATH. Install it and sign in (gh auth login), or set ${STORE_VARIABLES}`;
    case 'gh-not-signed-in':
      return 'the setup state names the content repository, and gh is not signed in. Run: gh auth login';
    case 'gh-failed':
      return `the setup state names the content repository, and gh could not read it${result.code ? ` (${result.code})` : ''}. Check the network and gh auth status, or set ${STORE_VARIABLES}`;
    case 'open-failed':
      return `the content store could not be opened (${result.code}). Check the store variables: ${STORE_VARIABLES}`;
    default:
      return `no readable content store: a site with a second language is not proven without one. Set ${STORE_VARIABLES}, or sign in with: gh auth login`;
  }
}

/**
 * The gate's core, with everything injected.
 *
 * - `descriptorLocales`, `generatedLocales`: the two lists (`null` or a non-list = that file could not be read);
 * - `resolveStore()`: called only when there is a locale to prove. Resolves `{ ok: true, choice, why, describe, read,
 *   scrub? }` or `{ ok: false, choice, reason, … , scrub? }` (`chooseStore` + `openReader`).
 *
 * Returns `{ exit, lines }`, each line `{ level: 'INFO' | 'ERROR', text }`, already scrubbed.
 */
export async function checkLocaleContent({ descriptorLocales, generatedLocales: generated, resolveStore }) {
  const lines = [];
  let scrub = (text) => text;
  const say = (level, text) => lines.push({ level, text: scrub(text) });
  const done = () => ({ exit: lines.some((l) => l.level === 'ERROR') ? 1 : 0, lines });

  const isList = (l) => Array.isArray(l) && l.length > 0 && l.every((x) => typeof x === 'string');
  if (!isList(descriptorLocales)) say('ERROR', `${DESCRIPTOR_FILE} has no readable "locales" list. Fix the descriptor (npm run check:tenant names what is wrong)`);
  if (!isList(generated)) say('ERROR', `${LOCALE_FILE} has no readable locale tuple. Re-render it with: npm run site:language -- sync`);
  if (lines.length > 0) return done();

  const plan = localesToProve(descriptorLocales, generated);
  if (plan.kind === 'lists-differ') {
    say('ERROR', `the locale lists differ: ${DESCRIPTOR_FILE} has [${plan.descriptor.join(', ')}], ${LOCALE_FILE} has [${plan.generated.join(', ')}]. Re-render the locale file with: npm run site:language -- sync`);
    return done();
  }
  const base = descriptorLocales[0];
  if (plan.locales.length === 0) {
    say('INFO', `one language (${base}): nothing to prove, no store was read`);
    return done();
  }
  const odd = [base, ...plan.locales].filter((l) => !LOCALE_CODE.test(l));
  if (odd.length > 0) {
    say('ERROR', `${odd.length} locale code(s) are not two lower-case letters. Fix "locales" in ${DESCRIPTOR_FILE}, then: npm run site:language -- sync`);
    return done();
  }

  let store;
  try {
    store = await resolveStore();
  } catch {
    store = { ok: false, reason: 'open-failed', code: 'read failed' };
  }
  if (typeof store?.scrub === 'function') scrub = store.scrub;
  if (!store?.ok) {
    say('ERROR', storeRefusal(store ?? {}));
    return done();
  }
  say('INFO', `read the content store: ${store.choice} (${store.describe}), because ${store.why}`);

  for (const locale of plan.locales) {
    let state;
    try {
      state = await localeReadiness(store.read, locale, base);
    } catch (e) {
      const { readErrorCode } = await import('./check-locale-content-store.mjs');
      // a read error is named and stops here: it never falls through to another store
      say('ERROR', `${locale}: reading the ${store.choice} store failed (${readErrorCode(e)}). Check the network and the credential (gh auth login, or the store variables: ${STORE_VARIABLES}), then run this check again`);
      continue;
    }
    if (state.landing !== 'published') say('ERROR', `${locale}: the landing ${documentKey(LANDING_PATH, locale)} is ${state.landing}. To fix: ${PREPARE}`);
    if (state.nav !== 'ok') {
      const what = state.nav === 'out-of-step' ? `out-of-step with nav.${base}.json (the entries differ)` : state.nav;
      say('ERROR', `${locale}: the menu nav.${locale}.json is ${what}. To fix: ${PREPARE}`);
    }
    if (state.landingStructure === 'differs') say('INFO', `${locale}: the landing's blocks differ from the base landing's (${documentKey(LANDING_PATH, base)}); reported, not a failure here`);
    if (state.frame === 'inherited') say('INFO', `${locale}: no frame document of its own, the site shows the ${base} frame (frame: inherited)`);
    if (state.landing === 'published' && state.nav === 'ok') say('INFO', `${locale}: the landing is published and the menu is in step`);
  }
  return done();
}

const readText = (root, rel) => {
  try {
    return readFileSync(path.join(root, rel), 'utf8');
  } catch {
    return null;
  }
};

/** The two locale lists of the tree at `root`; `null` for one that cannot be read. */
export function readLocaleLists(root) {
  let descriptorLocales = null;
  try {
    const locales = JSON.parse(readText(root, DESCRIPTOR_FILE) ?? '')?.locales;
    if (Array.isArray(locales)) descriptorLocales = locales;
  } catch {
    descriptorLocales = null;
  }
  const source = readText(root, LOCALE_FILE);
  return { descriptorLocales, generatedLocales: source === null ? null : generatedLocales(source) };
}

/** The whole gate on the tree at `root` with the environment `env`. `deps` reaches `openReader` (tests). */
export async function runGate({ root = ROOT, env = process.env, deps = {} } = {}) {
  return checkLocaleContent({
    ...readLocaleLists(root),
    resolveStore: async () => {
      // loaded only when a second language is there: a one-language build loads no store code
      const { chooseStore, openReader, makeScrub, envSecrets } = await import('./check-locale-content-store.mjs');
      const scrub = makeScrub(envSecrets(env));
      let setupState = null;
      try {
        const { readState } = await import('./setup/state.mjs');
        setupState = deps.readState ? deps.readState() : readState(root);
      } catch {
        return { ok: false, choice: 'none', reason: 'open-failed', code: 'the setup state (.studio-setup/state.json) is unreadable', scrub };
      }
      const chosen = chooseStore({ env, setupState, root, probe: deps.probe });
      if (chosen.choice === 'none') return { ok: false, ...chosen, scrub };
      const opened = await openReader(chosen, { env, root, deps });
      return { ...opened, choice: chosen.choice, why: chosen.why };
    },
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let result;
  try {
    result = await runGate();
  } catch {
    // never the error's own text: it may quote a remote body
    result = { exit: 1, lines: [{ level: 'ERROR', text: 'the check itself failed before it could judge the locales. Run it again; if it repeats, report it with this line' }] };
  }
  for (const l of result.lines) (l.level === 'ERROR' ? console.error : console.log)(`${TAG} ${l.level} ${l.text}`);
  process.exit(result.exit);
}
