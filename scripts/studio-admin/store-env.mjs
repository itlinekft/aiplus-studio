/**
 * `studio:admin --store-env` (studio-self-host-setup design D3, C2.1): the store settings and token come from the
 * child's environment, which the setup walk builds in memory (`scripts/setup/spawn.mjs` `childEnv('studioAdmin')`).
 *
 * The values are read once into an object, and every one of them is deleted from `process.env` at once, so nothing
 * this process starts later inherits the token (C6 rule 8). The token is never printed; the CLI scrubs every value
 * from an error before it prints it. The token gets the family placeholder check (C6 rule 6).
 */
import { IntakeRefused, isPlaceholder } from './secret-intake.mjs';

/** The names `--store-env` reads; the same list the walk's child environment allows. */
export const STORE_ENV_NAMES = Object.freeze(['STUDIO_CONTENT_BACKEND', 'STUDIO_CONTENT_REPO', 'STUDIO_CONTENT_BRANCH', 'STUDIO_CONTENT_DIR', 'STUDIO_CONTENT_GITHUB_TOKEN']);

/** Reads the store settings from `env` (an object, `process.env` in use) and deletes them from it. */
export function takeStoreEnv(env = process.env) {
  const out = {};
  for (const k of STORE_ENV_NAMES) {
    const v = env[k];
    delete env[k];
    if (typeof v === 'string' && v.trim() !== '') out[k] = v.trim();
  }
  const token = out.STUDIO_CONTENT_GITHUB_TOKEN;
  if (token !== undefined && isPlaceholder(token)) throw new IntakeRefused('placeholder', 'the store token looks like a placeholder');
  return out;
}

/** GitHub token shapes (classic, fine-grained, OAuth, app); an argument holding one is refused (C6 rule 7). */
const TOKEN_SHAPE = /(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/;

/** The 1-based position of the first argument shaped like a token, or 0. */
export function tokenShapedArg(argv) {
  const i = argv.findIndex((a) => TOKEN_SHAPE.test(String(a)));
  return i + 1;
}
