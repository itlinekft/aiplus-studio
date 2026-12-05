/**
 * The content store `studio:admin` writes to, built from the env file's values as an object
 * (C6 rule 8: never `process.env`), uncached (studio-self-host-mode D8).
 *
 * Every command needs the content store only, so the git store is built alone, without the Blob
 * transport: no Blob token is needed for the editor tool.
 */
import path from 'node:path';

import { contentDir, gitCoordinates } from '../../src/lib/content-store/backend-resolve.ts';
import { createFileStore } from '../../src/lib/content-store/store-file.ts';
import { createGitStore } from '../../src/lib/content-store/store-git.ts';
import { createGitHubTransport } from '../../src/lib/content-store/transport-github.ts';
import { AdminError, EXIT } from './exit.mjs';
import { msg } from './messages.mjs';

/** The transport for the resolved auth branch, the same switch the site uses (`server.ts`). */
function githubTransport(auth, repo) {
  if (auth.kind === 'pat') return createGitHubTransport({ token: auth.token });
  if (auth.kind === 'app') return createGitHubTransport({ app: { appId: auth.appId, privateKey: auth.privateKey, repo, scope: 'write' } });
  return createGitHubTransport({ tokenService: { url: auth.url, secret: auth.secret, repo, scope: 'write' } });
}

/**
 * `{kind, store, describe, branch}`; `describe` names the target without any token.
 * Throws AdminError(USAGE) for a missing or wrong setting.
 */
export function storeFromEnv(env, { gitTransport, repoRoot, cwd = process.cwd() } = {}) {
  const backend = env.STUDIO_CONTENT_BACKEND?.trim();
  if (backend !== 'git' && backend !== 'file') {
    throw new AdminError(EXIT.USAGE, msg('storeConfig', { detail: 'STUDIO_CONTENT_BACKEND must be git or file' }));
  }
  if (backend === 'file') {
    const dir = env.STUDIO_CONTENT_DIR?.trim();
    if (!dir) throw new AdminError(EXIT.USAGE, msg('storeConfig', { detail: 'STUDIO_CONTENT_DIR is needed for the file backend' }));
    const abs = path.resolve(cwd, dir);
    if (repoRoot && abs === path.join(repoRoot, 'content')) throw new AdminError(EXIT.USAGE, msg('mirrorRefused'));
    return { kind: 'file', store: createFileStore(abs), describe: `file · ${abs}`, branch: null };
  }
  let coords;
  try {
    coords = gitCoordinates(env);
  } catch (e) {
    // the resolver's messages name variables only, never a value
    throw new AdminError(EXIT.USAGE, msg('storeConfig', { detail: String(e.message).replace(/^\[content-store\]\s*/, '') }));
  }
  const store = createGitStore({
    repo: coords.repo,
    branch: coords.branch,
    transport: gitTransport ?? githubTransport(coords.auth, coords.repo),
    root: contentDir(env.STUDIO_CONTENT_DIR),
  });
  return { kind: 'git', store, describe: `git · ${coords.repo}@${coords.branch}`, branch: coords.branch, authKind: coords.auth.kind };
}
