/**
 * Person-facing text of `studio:admin`'s own-line commands and of the setup walk, from the core catalogue
 * (`messages/mag/<lang>.json` → `studioAdmin`, `setup`; C12 F13). Hungarian by default.
 *
 * Plain `{var}` substitution, not ICU: a key of these namespaces holds plain placeholders only
 * (`scripts/setup/messages.test.mjs` refuses ICU syntax in `setup`).
 */
import { katalogus } from '../katalogus.mjs';

let cache = null;

/** `key` of `namespace` (`studioAdmin` by default) in `lang`, its `{var}` placeholders filled from `vars`. */
export function msg(key, vars = {}, lang = 'hu', namespace = 'studioAdmin') {
  cache ??= new Map();
  const id = `${lang}:${namespace}`;
  if (!cache.has(id)) cache.set(id, katalogus(lang)[namespace] ?? {});
  const text = cache.get(id)[key];
  if (typeof text !== 'string') throw new Error(`[studio:admin] missing catalogue entry ${namespace}.${key} (${lang})`);
  return text.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
}
