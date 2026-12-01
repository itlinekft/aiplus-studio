#!/usr/bin/env node
/**
 * `node scripts/setup/vercel-login.mjs [--lang hu|en] [--logout] [--help]`: the person's Vercel sign-in, run in their own
 * terminal (principle 9: the sign-in is the person's act). `--logout` ends it with the same pinned CLI: the CLI is not on
 * `PATH`, so a bare `vercel logout` is not found on the person's machine (install review round 3, 2026-11-30).
 *
 * Why a wrapper and not "run vercel login" (measured in the 9.6 person walk on Windows, 2026-11-21):
 * - the walk's Vercel CLI is the pinned copy under `.studio-setup/vercel-cli/`, not on `PATH`;
 * - in PowerShell `npm` and `npx` are `.ps1` shims that the default execution policy blocks, while `node` is an
 *   `.exe` and always runs;
 * - when the device code expired, `vercel login` exited without a word. This script asks `whoami` afterwards and says
 *   whether the sign-in finished, and what to do when it did not.
 *
 * The CLI's own prompts go straight to the terminal (stdio inherited); this script reads nothing of them, and prints
 * no account name.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { EXIT } from '../studio-admin/exit.mjs';
import { msg } from '../studio-admin/messages.mjs';
import { childEnv, run, vercelCommand } from './spawn.mjs';
import { checkLogin } from './vercel.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The sign-in, with `deps` as the seams for the tests. Returns `{code, lines}`. */
export async function main(argv, deps = {}) {
  const lines = [];
  const i = argv.indexOf('--lang');
  const lang = i >= 0 && ['hu', 'en'].includes(argv[i + 1]) ? argv[i + 1] : 'hu';
  const say = (key) => lines.push(msg(key.replace(/^setup\./, ''), {}, lang, 'setup'));
  // selfhost-install-path D4: `--help` prints the help and starts no sign-in
  if (argv.includes('--help') || argv.includes('-h')) {
    say('setup.vercelLoginHelp');
    return { code: EXIT.OK, lines };
  }
  const root = deps.root ?? ROOT;
  const cli = (deps.vercelCommand ?? vercelCommand)(root);
  if (!cli.ok) {
    say(cli.key);
    return { code: EXIT.FAILED, lines };
  }
  const exec = deps.run ?? run;
  const env = childEnv('vercel');
  const whoami = (args) => exec(cli.file, [...cli.prefixArgs, ...args], { env, cwd: root });
  if (argv.includes('--logout')) {
    let loggedOut = false;
    try {
      loggedOut = (await exec(cli.file, [...cli.prefixArgs, 'logout'], { env, cwd: root, stdio: 'inherit' })).code === 0;
    } catch {
      loggedOut = false;
    }
    const after = await checkLogin(whoami);
    // principle 2: done only when the logout exited 0 AND whoami says "not signed in"; a whoami that failed for another
    // reason also exits non-zero, so a failed logout is never reported as done
    if (loggedOut && !after.ok && after.key === 'setup.vercelLoginMissing') {
      say('setup.vercelLogoutOk');
      return { code: EXIT.OK, lines };
    }
    say(after.ok || after.key === 'setup.vercelLoginMissing' ? 'setup.vercelLogoutNotFinished' : after.key);
    return { code: EXIT.FAILED, lines };
  }
  try {
    await exec(cli.file, [...cli.prefixArgs, 'login'], { env, cwd: root, stdio: 'inherit' });
  } catch {
    // the result is judged by whoami below, whatever the CLI did
  }
  const login = await checkLogin(whoami);
  if (login.ok) {
    say('setup.vercelLoginOk');
    return { code: EXIT.OK, lines };
  }
  say(login.key === 'setup.vercelLoginMissing' ? 'setup.vercelLoginNotFinished' : login.key);
  return { code: EXIT.FAILED, lines };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { code, lines } = await main(process.argv.slice(2));
  for (const l of lines) process.stdout.write(`${l}\n`);
  process.exitCode = code;
}
