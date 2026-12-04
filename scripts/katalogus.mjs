/**
 * A KATALÓGUS A SCRIPTEKNEK — `studio-packaging` 3.2 (design D3).
 *
 * `katalogus('hu')` = `messages/mag/hu.json` + `messages/tenant/hu.json`, egyesítve; ütközésnél a
 * bérlő nyer. Ugyanaz a szabály, mint a futásidejű `src/i18n/egyesit.ts`-ben.
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
export const NYELVEK = ['hu', 'en'];
export const katalogusFajlok = (nyelv) => [`messages/mag/${nyelv}.json`, `messages/tenant/${nyelv}.json`];

const objektum = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);
export function egyesit(mag, berlo) {
  const ki = { ...mag };
  for (const [k, v] of Object.entries(berlo)) ki[k] = objektum(v) && objektum(ki[k]) ? egyesit(ki[k], v) : v;
  return ki;
}

export function katalogus(nyelv, root = ROOT) {
  const [mag, berlo] = katalogusFajlok(nyelv).map((f) => JSON.parse(readFileSync(join(root, f), 'utf8')));
  return egyesit(mag, berlo);
}
