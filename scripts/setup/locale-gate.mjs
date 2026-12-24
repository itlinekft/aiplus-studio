/**
 * What the self-hosted walks share about the locale gate (`site-second-language-guided`, design D5).
 *
 * `check:locale-content` proves a second language against the content store, so on a two-language site the gate needs
 * a store, and only that gate may get one: store settings in the whole `npm run check` child would reach every gate
 * and dev tool of the chain (C6 `child-env`), and `STUDIO_CONTENT_STORE_PATH` alone would switch on
 * `check:content-mirror`'s second layer, which no self-hosted walk keeps in step. So both walks split the chain
 * (`checkGates`, `update.mjs`) and hand the store to the one gate. This module holds the names and the one question
 * both ask first: does the site name a second language at all. A one-language site keeps the walks as they were.
 *
 * No store import and no `.ts` import: the walks load this before any check ran on the tree.
 */

/** The gate's npm script name, as it stands in the `check` chain. */
export const LOCALE_GATE = 'check:locale-content';
/** The variable that names a store clone (`content-sync.mjs`); the design walk gives it to the gate alone. */
export const STORE_PATH_ENV = 'STUDIO_CONTENT_STORE_PATH';
/** The `setup` catalogue key of the stop when the chain cannot be split on a two-language site. */
export const CHECK_NOT_SPLIT = 'siteLanguageCheckNotSplit';
export const DESCRIPTOR_FILE = 'berlo.json';
export const LOCALE_FILE = 'src/tenant/nyelvek.ts';

/**
 * The locale tuple of the generated locale file's source text, or null when it cannot be read from it. The same
 * reading as the gate's own (`generatedLocales`, `check-locale-content.mjs`); a test holds the two together.
 */
export function tupleLocales(source) {
  const m = /export\s+const\s+locales\s*=\s*\[([^\]]*)\]\s*as\s+const/.exec(String(source));
  if (!m) return null;
  const out = [];
  for (const item of m[1].split(',').map((s) => s.trim()).filter((s) => s !== '')) {
    const q = /^(["'])([^"'\\]*)\1$/.exec(item);
    if (!q) return null;
    out.push(q[2]);
  }
  return out;
}

/**
 * Whether the site names a language beside the base one: in the descriptor's `locales`, or in the generated tuple (a
 * hand edit of either is caught, as the gate's union does). A file that cannot be read names none here: the gate
 * refuses such a tree by name and needs no store for that.
 */
export function namesSecondLanguage({ descriptorText, localeFileText }) {
  let descriptor = [];
  try {
    const list = JSON.parse(descriptorText ?? '')?.locales;
    if (Array.isArray(list)) descriptor = list;
  } catch {
    descriptor = [];
  }
  const tuple = localeFileText === null || localeFileText === undefined ? [] : (tupleLocales(localeFileText) ?? []);
  return descriptor.length > 1 || tuple.length > 1;
}

/** A content repository as the setup state names it: `owner/name`, nothing else. */
export const isRepoName = (repo) => typeof repo === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/.test(repo);
