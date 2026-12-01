/**
 * The brand list of `check:mag` (M3, M9, M12) — `studio-open-licence` D7.
 *
 * The list lives in `scripts/studio-core/brand.json` (`brand`), a private file of the source repo, outside every core
 * glob: no shipped file holds it. The source repo is recognised by `services/provisioner/package.json`.
 *
 * - source repo, file present, non-empty `brand` list → `{ mode: 'source', brand }`;
 * - source repo, file missing, unreadable, or without a non-empty `brand` list → `{ mode: 'error', message }`
 *   (fail closed: the gate stops and names the file);
 * - outside the source repo (a tenant, the public line, an extract) → `{ mode: 'outside' }`: the brand checks are
 *   skipped with one note.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const BRAND_FILE = 'scripts/studio-core/brand.json';
export const SOURCE_MARKER = 'services/provisioner/package.json';

export const isSourceRepo = (root) => existsSync(join(root, SOURCE_MARKER));

export function loadBrand(root) {
  if (!isSourceRepo(root)) return { mode: 'outside' };
  const path = join(root, BRAND_FILE);
  if (!existsSync(path)) return { mode: 'error', message: `${BRAND_FILE} is missing (the source repo needs the brand list)` };
  let data;
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    return { mode: 'error', message: `${BRAND_FILE} is not valid JSON (${e instanceof SyntaxError ? 'parse error' : e.code ?? 'read error'})` };
  }
  const brand = data?.brand;
  if (!Array.isArray(brand) || brand.some((x) => typeof x !== 'string' || x.trim() === '')) {
    return { mode: 'error', message: `${BRAND_FILE}: "brand" must be a list of non-empty strings` };
  }
  if (brand.length === 0) return { mode: 'error', message: `${BRAND_FILE}: the "brand" list is empty` };
  return { mode: 'source', brand };
}

/** A case-insensitive pattern of the literals, or `null` for an empty list (an empty alternation matches every line). */
export function brandPattern(list) {
  const items = (list ?? []).filter((x) => typeof x === 'string' && x !== '');
  if (items.length === 0) return null;
  return new RegExp(items.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i');
}

// ── M16: the release's own patterns over the core files (`studio-open-licence` D5) ─────────────────────

/** The module of the release's own patterns; outside every core glob, so it is loaded only behind the marker. */
export const RELEASE_LIB = 'scripts/studio-core/release-lib.mjs';
/** M16 reads these categories: no `tenant` (that list needs the operator's ledger). */
export const M16_CATEGORIES = Object.freeze(['decision-id', 'board-id', 'dictation', 'brand']);

/**
 * Whether M16 runs, and its sources:
 * - outside the source repo → `{ mode: 'outside' }`;
 * - the source repo without `"m16": true` in the brand file → `{ mode: 'off' }`;
 * - switched on → `{ mode: 'on', brand, private }`;
 * - a missing or broken brand file, or a `private` list that is not a list of non-empty strings →
 *   `{ mode: 'error', message }` (fail closed; the message names the file, never a value).
 */
export function loadM16(root) {
  if (!isSourceRepo(root)) return { mode: 'outside' };
  const base = loadBrand(root);
  if (base.mode !== 'source') return base;
  const data = JSON.parse(readFileSync(join(root, BRAND_FILE), 'utf8'));
  if (data.m16 !== true) return { mode: 'off' };
  const priv = data.private ?? [];
  if (!Array.isArray(priv) || priv.some((x) => typeof x !== 'string' || x.trim() === '')) {
    return { mode: 'error', message: `${BRAND_FILE}: "private" must be a list of non-empty strings` };
  }
  return { mode: 'on', brand: base.brand, private: priv };
}

/**
 * M16's check: the own patterns of `release-lib.mjs` over `files` (paths relative to `root`), with the brand file's
 * `brand` and `private` lists and the module's fixed company masks; no tenant list and no run-time exact masks.
 * `release-lib.mjs` is imported by a computed path, only in the source repo with the switch on: a static import would
 * break this shipped file wherever the module is absent (and M14 would refuse it).
 *
 * @returns {Promise<{ mode: string, message?: string, hits: { path: string, line: number, category: string }[] }>}
 *   a hit carries the path, the line and the category, never the text.
 */
export async function m16Hits(root, files) {
  const state = loadM16(root);
  if (state.mode !== 'on') return { ...state, hits: [] };
  const lib = await import(pathToFileURL(join(root, RELEASE_LIB)).href);
  const sources = { brand: state.brand, private: state.private, categories: M16_CATEGORIES };
  const hits = [];
  for (const path of files) {
    let text;
    try {
      text = readFileSync(join(root, path), 'utf8');
    } catch {
      continue;
    }
    for (const h of lib.ownPatternHits(path, text, sources)) hits.push({ path, line: h.line, category: h.category });
  }
  return { mode: 'on', hits };
}
