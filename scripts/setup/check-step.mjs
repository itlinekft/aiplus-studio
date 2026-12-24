#!/usr/bin/env node
/**
 * The setup walk's steps and checks (studio-self-host-setup design D2; task 12.1).
 *
 *     node scripts/setup/check-step.mjs <step> [--check] [--lang hu|en] [answers as flags]
 *     node scripts/setup/check-step.mjs resume
 *     node scripts/setup/check-step.mjs app [--open claude|system] [--replace read|write|both]
 *     node scripts/setup/check-step.mjs renew-token --target production|preview
 *     node scripts/setup/check-step.mjs rotate --secret session|oauth|webhook
 *     node scripts/setup/check-step.mjs --help
 *
 * A step runs its scripted part, then its check; `--check` runs the check only. The check of a step the person does
 * (`signin`, `connect`, `golive`) is the whole step; `app` makes the person's own content Apps and waits for their two
 * confirmations on GitHub (selfhost-github-app-setup), printing each line at once so the skill can open each page. `resume` runs the check of every passed step again and
 * names the step to go on with (design D2: the state is a hint, not proof).
 *
 * - The scripts never prompt: the skill asks the person in the conversation and passes each answer as a flag
 *   (`--business yes|no`, `--paid yes|no`, `--plan hobby|pro`, `--region <id>`, `--protection-off yes`, …). A missing
 *   answer exits 2 with its key; a commercial site without a confirmed Pro plan exits 4 (design D7).
 * - A tree it cannot set up (the source repo's marker, or a non-sample `berlo.json` with no walk in progress) is
 *   refused with 4 (design D1).
 * - Every person-facing line is a key of the `setup` catalogue namespace (`messages/mag/<lang>.json`), printed
 *   through `scripts/studio-admin/messages.mjs`. Codes only from `exit.mjs` `EXIT`; the last line is the closed result
 *   `{"step", "exit", "key"}`, and the skill branches on `key`.
 * - Secrets: the webhook, session and OAuth-signing secrets are generated in memory and reach Vercel and `gh` on
 *   stdin only; the store credential for `studio:admin --store-env` comes from `gh auth token` into the child's
 *   environment object (design D3). Nothing here prints or stores a value.
 *
 * Every transport (gh, git, the Vercel helper, the core's scripts, `studio:admin`, HTTP, module loading) is injected
 * through `deps`, so the tests run on fixtures only.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { EXIT } from '../studio-admin/exit.mjs';
import { msg } from '../studio-admin/messages.mjs';
import { tokenShapedArg } from '../studio-admin/store-env.mjs';
import { ownLineSet, szerzodes } from '../check-env.mjs';
import { check as selfhostCheck } from '../selfhost-check.mjs';
import * as vercelModule from './vercel.mjs';
import { childEnv, coreScript, npmCommand, openUrl, readVercelPin, run, runWithStdin, stageVercelLock, toolCommand, vercelCommand, vercelInstallCommand } from './spawn.mjs';
import { STEPS, STATE_DIR, STATE_FILE, markPassed, readState, resume, stripUserinfo, withLock, writeState } from './state.mjs';
import { denyRules, mergeDenyRules } from './deny-merge.mjs';
import { GithubError, authStatus, defaultBranch, findHook, ghCall, ghJson, ghToken, hookUrl, pingProbe, readStoreFile, storeHasForm, upsertHook } from './github.mjs';
import { AppStepError, ROLES, TOKEN_PAGE, appSettingsUrl, appsListUrl, makeApp } from './github-app.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

/** The steps this script runs: the walk's (design D2) and the renew, rotate and resume paths. */
export const COMMANDS = Object.freeze([...STEPS, 'renew-token', 'rotate', 'resume']);
/** The source repo's marker (design D1): the provisioner never ships in a release. */
export const SOURCE_MARKER = path.join('services', 'provisioner', 'package.json');
/** The sample descriptor's id: a fresh clone still holds it. */
export const SAMPLE_ID = 'pelda';
/** The repo-local credential helper of `signin` (design D2). */
export const CREDENTIAL_HELPER = '!gh auth git-credential';

/**
 * The repo-local helper list `signin` writes: an empty value first, then gh's helper. git asks every configured helper
 * in order (system, global, local), and Git for Windows ships `credential.helper=manager` in its system config, so a
 * bare local entry came after Git Credential Manager, whose "Connect to GitHub" window then stopped the repos step's
 * push (measured on the Windows test machine, 2026-11-21). An empty value resets the list read so far; `gh auth
 * setup-git` writes the same pair.
 */
export const CREDENTIAL_HELPERS = Object.freeze(['', CREDENTIAL_HELPER]);

/** The local `credential.helper` values in order; an empty value is kept (it is the reset). */
async function localHelpers(ctx) {
  const out = await ctx.deps.git(['config', '--local', '--get-all', 'credential.helper']);
  if (out.code !== 0) return [];
  return String(out.stdout ?? '').replace(/\r/g, '').replace(/\n$/, '').split('\n');
}
/** The minimum Node major (design D2 `prereq`). */
export const NODE_MAJOR = 24;

/** The runtimes the walk needs before its first Node script (selfhost-install-path D2), in the order they are named. */
export const RUNTIMES = Object.freeze(['node', 'git', 'gh']);
const WINGET_IDS = Object.freeze({ node: 'OpenJS.NodeJS.LTS', git: 'Git.Git', gh: 'GitHub.cli' });
/**
 * The Linux lines, from each tool's own documentation (read 2026-11-30): git from the distribution; gh from GitHub's
 * own apt repository (cli.github.com docs/install_linux.md, the Debian/Ubuntu block on one line), since a distribution's
 * gh can be years old; Node.js 24 from NodeSource's `setup_24.x` (it pins `NODE_VERSION="24.x"`), since a distribution's
 * own Node is older than 24. Each needs `sudo`, so the person runs them.
 */
export const LINUX_LINES = Object.freeze({
  git: 'sudo apt install -y git',
  gh: '(type -p wget >/dev/null || (sudo apt update && sudo apt install wget -y)) && sudo mkdir -p -m 755 /etc/apt/keyrings && out=$(mktemp) && wget -nv -O$out https://cli.github.com/packages/githubcli-archive-keyring.gpg && cat $out | sudo tee /etc/apt/keyrings/githubcli-archive-keyring.gpg > /dev/null && sudo chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg && sudo mkdir -p -m 755 /etc/apt/sources.list.d && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" | sudo tee /etc/apt/sources.list.d/github-cli.list > /dev/null && sudo apt update && sudo apt install gh -y',
  node: 'ns=$(mktemp) && curl -fsSL https://deb.nodesource.com/setup_24.x -o $ns && sudo -E bash $ns && sudo apt install -y nodejs; rm -f $ns',
});
/**
 * The headless Chromium probe's exit code as the `prereq` check reads it: 0 starts (true); 4 is downloaded but failed to
 * launch, a 60 s launch timeout included ('wontStart'); anything else, 3 (no executable) or 1 (Playwright not
 * loadable), is not downloaded (false), which `--downloads yes` fixes.
 */
export function chromiumResult(code) {
  return code === 0 ? true : code === 4 ? 'wontStart' : false;
}
/** Homebrew's own install line (brew.sh, read 2026-11-30): the person runs it, it asks for the Mac's password. */
export const BREW_INSTALL = '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"';

/**
 * The one command that installs the `missing` runtimes on `platform` (selfhost-install-path D2), or null when none is
 * missing. Windows and macOS: Claude runs it after the person's yes (`by: 'claude'`). Linux: the person runs it, since it
 * needs `sudo` (`by: 'person'`). The skill's step 0 table must equal this output (a test keeps them equal), because the
 * skill runs before Node exists.
 */
export function installCommand(platform, missing) {
  const list = RUNTIMES.filter((t) => missing.includes(t));
  if (list.length === 0) return null;
  if (platform === 'win32') {
    return { by: 'claude', command: list.map((t) => `winget install --id ${WINGET_IDS[t]} -e --source winget --accept-package-agreements --accept-source-agreements`).join('; ') };
  }
  if (platform === 'darwin') return { by: 'claude', command: `brew install ${list.join(' ')}` };
  // Linux (Debian, Ubuntu): one line per tool, git first, since the others need nothing of each other
  return { by: 'person', command: ['git', 'gh', 'node'].filter((t) => list.includes(t)).map((t) => LINUX_LINES[t]).join('\n') };
}

/**
 * The editor plugin's marketplace (selfhost-install-path D5): the `aiplus-plugins` repository of the publisher the clone
 * came from, read from the `upstream` remote that `repos` set. The core names no publisher itself (`check:mag` M12, M16);
 * the release's README names it in full.
 */
export const PLUGIN_MARKETPLACE_NAME = 'aiplus-plugins';
export const PLUGIN_NAME = 'aiplus-studio';
/** A GitHub owner as the remote URL gives it: letters, digits and single hyphens, at most 39 characters. */
const GITHUB_OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

/** The GitHub owner of a remote URL (`https://github.com/<owner>/<repo>[.git]` or `git@github.com:<owner>/<repo>`), or null. */
export function githubOwner(url) {
  const m = /^(?:https:\/\/github\.com\/|git@github\.com:)([^/]+)\/[^/]+?(?:\.git)?\/?$/.exec(String(url ?? '').trim());
  return m && GITHUB_OWNER.test(m[1]) ? m[1] : null;
}

/** The marketplace list's URL for `owner`. */
export const pluginListUrl = (owner) => `https://raw.githubusercontent.com/${owner}/${PLUGIN_MARKETPLACE_NAME}/main/.claude-plugin/marketplace.json`;
/** How long the plugin-list read may take, and how large it may be, before it is reported unreadable. */
const PLUGIN_LIST_TIMEOUT_MS = 10_000;
const PLUGIN_LIST_MAX_CHARS = 256_000;
/** A version shown to the person: digits only, so no foreign word reaches the screen. */
const PLUGIN_VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
/** Days before the content tokens' recorded expiry when every start warns (design D2). */
export const EXPIRY_WARN_DAYS = 14;
/** The content tokens' lifetime the walk names (design D3, C6 rule 10). */
export const TOKEN_LIFETIME_DAYS = 365;
/** The generated secrets `rotate` takes, by the name the skill passes. */
export const ROTATABLE = Object.freeze({ session: 'STUDIO_SESSION_SECRET', oauth: 'STUDIO_OAUTH_SIGNING_SECRET', webhook: 'STUDIO_TAR_WEBHOOK_SECRET' });
/** The files whose values must hold no sample after `site`, read as values by dynamic `import()`. */
export const SAMPLE_FILES = Object.freeze([path.join('src', 'tenant', 'org.ts'), path.join('src', 'tenant', 'cikk-keret.ts')]);
const IDENTITY_FILE = path.join('src', 'tenant', 'identity.ts');
/** `check:tenant`'s member scripts, run as files (its `node --test` part is the unit suite's). */
export const BERLO_CHECKS = Object.freeze([
  ['scripts/berlo/katalogus.mjs'],
  ['scripts/berlo/leiro.mjs', 'berlo.json', 'berlo-sablon/pelda.berlo.json'],
  ['scripts/check-lap-szerkezet.mjs', '--dir', 'seed'],
  ['scripts/berlo/kapuk-futtat.mjs'],
  ['scripts/check-studio-language.mjs', '--overrides'],
]);

/** The flags that take a value, and the closed values of the person's answers. */
const VALUE_FLAGS = Object.freeze([
  '--business', '--paid', '--plan', '--downloads', '--region', '--protection-off', '--project', '--team', '--site-repo', '--content-repo',
  '--display-name', '--legal-name', '--contact-email', '--phone', '--tax-number', '--admin-email', '--admin-name', '--domain', '--site-host',
  '--ai-language', '--locales', '--site-id', '--nevelo', '--nev-rol', '--nev-on', '--project-name', '--token-expiry', '--target', '--secret', '--lang',
  '--open', '--replace',
]);
const CLOSED = Object.freeze({
  '--business': ['yes', 'no'],
  '--paid': ['yes', 'no'],
  '--plan': ['hobby', 'pro'],
  '--downloads': ['yes', 'no'],
  '--protection-off': ['yes', 'no'],
  '--ai-language': ['hu', 'en', 'both'],
  '--nevelo': ['a', 'az'],
  '--target': ['production', 'preview'],
  '--secret': Object.keys(ROTATABLE),
  '--lang': ['hu', 'en'],
  // selfhost-github-app-setup D2: one opener, never both (the start page answers once)
  '--open': ['claude', 'system'],
  // merge review: a role whose rows exist is made again only when named (a deleted, uninstalled or swapped App)
  '--replace': ['read', 'write', 'both'],
});
/** The person's answers, each with its own key when missing. */
const ANSWER_KEYS = Object.freeze({
  '--business': 'setup.answerBusinessMissing',
  '--paid': 'setup.answerPaidMissing',
  '--plan': 'setup.answerPlanMissing',
  '--region': 'setup.answerRegionMissing',
  '--protection-off': 'setup.answerProtectionMissing',
});

/** A step's stop: `key` a `setup` message key, `exit` an `EXIT` code, `vars` the message's values (never a secret). */
export class StepError extends Error {
  constructor(key, exit = EXIT.FAILED, vars = {}) {
    super(`[setup/check-step] ${key}`);
    this.name = 'StepError';
    this.key = key;
    this.exit = exit;
    this.vars = vars;
  }
}

/** The closed result line: exactly `step`, `exit` and `key`. */
export function resultLine(step, exit, key) {
  return JSON.stringify({ step: String(step), exit, key: String(key) });
}

/** The command line, parsed: `{command, flags, check, lang}`. Throws StepError (USAGE) on a bad one. */
export function parseArgs(argv) {
  if (tokenShapedArg(argv)) throw new StepError('setup.secretOnArgv', EXIT.USAGE);
  const [command, ...rest] = argv;
  if (!command || command.startsWith('-')) throw new StepError('setup.usage', EXIT.USAGE);
  // principle 6: a refusal names the argument's position (1-based), never its text
  if (!COMMANDS.includes(command)) throw new StepError('setup.stepUnknown', EXIT.USAGE, { position: 1 });
  const flags = {};
  let check = false;
  for (let i = 0; i < rest.length; i += 1) {
    const a = rest[i];
    if (a === '--check') {
      check = true;
      continue;
    }
    if (!VALUE_FLAGS.includes(a)) throw new StepError('setup.flagUnknown', EXIT.USAGE, { position: i + 2 });
    if (a in flags) throw new StepError('setup.flagRepeated', EXIT.USAGE, { flag: a });
    const v = rest[i + 1];
    if (v === undefined || v.startsWith('--')) throw new StepError('setup.flagValueMissing', EXIT.USAGE, { flag: a });
    if (CLOSED[a] && !CLOSED[a].includes(v)) throw new StepError('setup.flagInvalid', EXIT.USAGE, { flag: a, values: CLOSED[a].join('|') });
    flags[a] = v;
    i += 1;
  }
  return { command, flags, check, lang: flags['--lang'] ?? 'hu' };
}

function need(flags, name) {
  const v = flags[name];
  if (v === undefined || v === '') throw new StepError(ANSWER_KEYS[name] ?? 'setup.flagMissing', EXIT.USAGE, { flag: name });
  return v;
}

// ── the default transports ──────────────────────────────────────────────────────────────────────────────────────

/** The real transports of the clone at `root`. Tests pass their own. */
export function defaultDeps(root = ROOT) {
  const tool = (name) => async (args, { input, secrets } = {}) => {
    const c = toolCommand(name, args);
    if (!c.file) throw new StepError(name === 'gh' ? 'setup.ghMissing' : 'setup.gitMissing');
    return input === undefined ? run(c.file, c.args, { env: c.env, cwd: root }) : runWithStdin(c.file, c.args, input, { env: c.env, cwd: root, secrets });
  };
  return {
    root,
    now: () => new Date(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    exists: (rel) => existsSync(path.join(root, rel)),
    readText: (rel) => readFileSync(path.join(root, rel), 'utf8'),
    writeText: (rel, text) => writeFileSync(path.join(root, rel), text),
    nodeVersion: () => process.versions.node,
    platform: process.platform,
    gh: tool('gh'),
    git: tool('git'),
    /** A core script as `process.execPath` plus the file (design D1). */
    core: (rel, args = []) => {
      const c = coreScript(root, rel);
      return run(c.file, [...c.prefixArgs, ...args], { env: childEnv('core'), cwd: root });
    },
    /** `studio:admin` with `--store-env`: the store settings and token in the child's environment object only. */
    studioAdmin: (args, storeEnv) => {
      const c = coreScript(root, 'scripts/studio-admin.mjs');
      return run(c.file, ['--experimental-strip-types', '--no-warnings', ...c.prefixArgs, ...args], { env: childEnv('studioAdmin', { extra: storeEnv }), cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    },
    npm: (args) => {
      const n = npmCommand();
      if (!n.file) throw new StepError('setup.npmMissing');
      return run(n.file, [...n.prefixArgs, ...args], { env: childEnv('npm'), cwd: root });
    },
    vercelInstall: () => {
      const c = vercelInstallCommand(root);
      if (!c.ok) throw new StepError(c.key);
      stageVercelLock(root);
      return run(c.file, c.args, { env: childEnv('npm'), cwd: root });
    },
    /** The installed CLI's version, or null. */
    vercelVersion: async () => {
      const c = vercelCommand(root);
      if (!c.ok) return null;
      const out = await run(c.file, [...c.prefixArgs, '--version'], { env: childEnv('vercel'), cwd: root });
      return out.code === 0 ? (/\b(\d+\.\d+\.\d+)\b/.exec(`${out.stdout}\n${out.stderr}`)?.[1] ?? null) : null;
    },
    vercelPin: () => readVercelPin(root),
    /**
     * Chromium launches headless (design D2 `prereq`): true; false when it is not downloaded; 'wontStart' when it is
     * downloaded and the launch fails (on Linux: missing system libraries; install review round 3, 2026-11-30).
     * Playwright's own launch error names a missing executable as "Executable doesn't exist".
     */
    chromium: async () => {
      const code = "import('@playwright/test').then(async(m)=>{try{const b=await m.chromium.launch({headless:true,timeout:60000});await b.close()}catch(e){process.exit(/Executable doesn't exist/.test(String(e&&e.message))?3:4)}})";
      return chromiumResult((await run(process.execPath, ['-e', code], { env: childEnv('core'), cwd: root })).code);
    },
    denyRules: () => denyRules(),
    mergeDeny: (settingsPath) => mergeDenyRules({ root, settingsPath }),
    settingsPath: path.join(root, '.claude', 'settings.local.json'),
    importModule: (rel) => import(`${pathToFileURL(path.join(root, rel)).href}?t=${Date.now()}`),
    /** `signal` aborts the request; `maxChars` refuses a body whose declared length is larger, before reading it. */
    fetch: async (url, { signal, maxChars } = {}) => {
      const res = await fetch(url, { redirect: 'manual', ...(signal ? { signal } : {}) });
      const declared = Number(res.headers.get('content-length'));
      if (maxChars && Number.isFinite(declared) && declared > maxChars) {
        await res.body?.cancel();
        return { status: 413, text: '' };
      }
      return { status: res.status, text: await res.text() };
    },
    contracts: () => ({
      mag: szerzodes(readFileSync(path.join(root, '.env.example'), 'utf8'), '.env.example'),
      berlo: szerzodes(readFileSync(path.join(root, '.env.berlo.example'), 'utf8'), '.env.berlo.example'),
    }),
    vercel: { ...vercelModule, makeClient: ({ project, team }) => vercelModule.createClient({ runner: vercelModule.cliRunner(root), project, team: team ?? null }) },
    readState: () => readState(root),
    writeState: (s) => writeState(root, s),
    withLock: (fn) => withLock(root, fn),
    pollMs: 5000,
    /** selfhost-github-app-setup: GitHub's API with the standard fetch (the App module reads `status` and `text()`). */
    githubFetch: (url, init) => fetch(url, { redirect: 'error', ...init }),
    /** Opens a page in the person's browser (`--open system`). */
    open: (url) => openUrl(url),
    makeApp,
  };
}

// ── shared parts ────────────────────────────────────────────────────────────────────────────────────────────────

const unwrapFailure = (r) => {
  if (!r.ok) throw new StepError(r.key, r.exit ?? EXIT.FAILED, { ...(r.name ? { name: r.name } : {}), ...(r.code ? { code: r.code } : {}) });
  return r;
};

async function gitOut(ctx, args) {
  const out = await ctx.deps.git(args);
  return { code: out.code, text: String(out.stdout ?? '').trim() };
}

async function gitMust(ctx, args, key) {
  const out = await ctx.deps.git(args);
  if (out.code !== 0) throw new StepError(key);
  return String(out.stdout ?? '').trim();
}

function ids(ctx, ...names) {
  for (const n of names) if (!ctx.state.ids?.[n]) throw new StepError('setup.earlierStepMissing', EXIT.FAILED, { name: n });
  return ctx.state.ids;
}

function client(ctx) {
  if (!ctx.client) {
    const { vercelProject, vercelTeam } = ids(ctx, 'vercelProject');
    ctx.client = ctx.deps.vercel.makeClient({ project: vercelProject, team: vercelTeam ?? null });
  }
  return ctx.client;
}

function ownSet(ctx) {
  ctx.contractsCache ??= ctx.deps.contracts();
  return ownLineSet(ctx.contractsCache);
}

/** The root `berlo.json`, or null. */
function readDescriptor(ctx) {
  if (!ctx.deps.exists('berlo.json')) return null;
  try {
    return JSON.parse(ctx.deps.readText('berlo.json'));
  } catch {
    throw new StepError('setup.descriptorUnreadable');
  }
}

async function contentBranch(ctx) {
  ctx.branch ??= await defaultBranch(ctx.deps.gh, ids(ctx, 'contentRepo').contentRepo);
  return ctx.branch;
}

/**
 * The store settings of a content repository, the token from `gh auth token`, in an object only: never printed, never
 * in argv, never on disk. Exported for `check:locale-content` (`scripts/check-locale-content-store.mjs`), which reads
 * a self-hosted clone's store with the same settings the walk gives `studio:admin --store-env`.
 */
export async function storeSettings(gh, contentRepo, branch) {
  const token = await ghToken(gh);
  return { STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_REPO: contentRepo, STUDIO_CONTENT_BRANCH: branch, STUDIO_CONTENT_GITHUB_TOKEN: token };
}

/** The store settings for `studio:admin --store-env`, the token from `gh auth token`, in an object only. */
async function storeEnv(ctx) {
  const { contentRepo } = ids(ctx, 'contentRepo');
  const branch = await contentBranch(ctx);
  return storeSettings(ctx.deps.gh, contentRepo, branch);
}

/** The `dev` alias's shape for the project `name` (5.2: `<project>-git-dev-<scope>.vercel.app`). */
export function devAliasPattern(name) {
  return new RegExp(`^${String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-git-dev-[a-z0-9-]+\\.vercel\\.app$`);
}

/**
 * The hosts that receive a credential (the invitation link, the webhook target) are read from Vercel again, never
 * trusted from the state file, which the agent can write: the project's `dev` alias and production host must equal the
 * recorded ones, and the alias must have the project's own shape. Refused with 1 and `setup.hostsChanged` otherwise.
 * Checked once per command.
 */
async function verifyHosts(ctx) {
  if (ctx.hostsVerified) return;
  const { vercelProject, devAlias, productionHost } = ids(ctx, 'vercelProject', 'devAlias', 'productionHost');
  if (!devAliasPattern(vercelProject).test(devAlias)) throw new StepError('setup.hostsChanged');
  const live = unwrapFailure(await ctx.deps.vercel.readHosts(client(ctx)));
  if (live.devAlias !== devAlias || live.productionHost !== productionHost) throw new StepError('setup.hostsChanged');
  ctx.hostsVerified = { devAlias: live.devAlias, productionHost: live.productionHost };
}

/** The deployment hosts by target, checked against Vercel first (`verifyHosts`). */
async function hostOf(ctx, target) {
  await verifyHosts(ctx);
  const { devAlias, productionHost } = ids(ctx, 'devAlias', 'productionHost');
  return target === 'production' ? productionHost : devAlias;
}

/**
 * The probe's finding for a target (design D3): the swapped rows named, an unusable token named. `kind` is the site's
 * credential (`credentialFindings`): on an App site an unusable credential is the App's, and its way out is
 * `app --replace <role>`, never a new token.
 */
export function probeFinding(target, answer, kind = 'pat') {
  if (answer.probe === 'pass') return null;
  const role = target === 'production' ? 'read' : 'write';
  // selfhost-github-app-setup D7: the App on this target is the other role's
  if (answer.code === 'app_permission') return { key: 'setup.appWrongPermission', vars: { target, role } };
  if (kind === 'apps' && (answer.code === 'token_invalid' || answer.code === 'no_read')) return { key: 'setup.appUnusable', vars: { target, code: answer.code, role } };
  if (target === 'production' && answer.code === 'stale_head') return { key: 'setup.writeTokenOnProduction', vars: { target } };
  if (target === 'preview' && answer.code === 'permission') return { key: 'setup.readTokenOnPreview', vars: { target } };
  if (answer.code === 'token_invalid' || answer.code === 'no_read') return { key: 'setup.tokenUnusable', vars: { target, code: answer.code } };
  return { key: 'setup.probeFailed', vars: { target, code: answer.code ?? 'unexpected' } };
}

/** A fresh ping to the target's hook, that delivery read by id: a finding, or null on pass. */
async function probeTarget(ctx, target) {
  const { contentRepo } = ids(ctx, 'contentRepo');
  const hook = await findHook(ctx.deps.gh, contentRepo, hookUrl(await hostOf(ctx, target)));
  if (!hook) return { key: 'setup.hookMissing', vars: { target } };
  const answer = await pingProbe(ctx.deps.gh, contentRepo, hook.id, { sleep: ctx.deps.sleep, pollMs: ctx.deps.pollMs ?? 2000 });
  if (answer.probe === 'pass') return null;
  ctx.credentialKind ??= credentialFindings(await ctx.deps.vercel.readRows(client(ctx)), ctx.deps.vercel).kind;
  return probeFinding(target, answer, ctx.credentialKind);
}

/** The webhook secret, row → redeploy → hooks (design D2): no delivery is signed with a secret the site lacks. */
async function sendWebhookSecret(ctx, secret) {
  const V = ctx.deps.vercel;
  const c = client(ctx);
  const { siteRepo, contentRepo, devAlias } = ids(ctx, 'siteRepo', 'contentRepo', 'devAlias', 'productionHost');
  await verifyHosts(ctx);
  unwrapFailure(await V.redeployAndPrune(c, { repo: siteRepo, devAlias }));
  for (const target of ['production', 'preview']) await upsertHook(ctx.deps.gh, contentRepo, hookUrl(await hostOf(ctx, target)), secret);
}

async function envInputs(ctx) {
  const studioHost = ctx.state.ids?.devAlias;
  return { contentRepo: ids(ctx, 'contentRepo').contentRepo, contentBranch: await contentBranch(ctx), ...(studioHost ? { studioOrigin: `https://${studioHost}` } : {}) };
}

const pass = (key, vars) => ({ ok: true, key, findings: [], ...(vars ? { vars } : {}) });
const fail = (findings, key = findings[0].key, exit = EXIT.FAILED) => ({ ok: false, key, findings, exit });

// ── the steps ───────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The Vercel plan the answers stand for: the one named, and Hobby for a personal, unpaid site that named none (the setup
 * skill asks the plan only when one of the two answers is yes).
 */
function planAnswer(flags) {
  const personal = flags['--business'] === 'no' && flags['--paid'] === 'no';
  return personal ? (flags['--plan'] ?? 'hobby') : need(flags, '--plan');
}

const prereq = {
  validate(ctx) {
    const business = need(ctx.flags, '--business');
    const paid = need(ctx.flags, '--paid');
    const plan = planAnswer(ctx.flags);
    // design D7: a business, or paid set-up or upkeep, needs the person's confirmed Pro plan
    if ((business === 'yes' || paid === 'yes') && plan !== 'pro') throw new StepError('setup.proPlanRequired', EXIT.REFUSED);
  },
  async action(ctx) {
    const d = ctx.deps;
    ctx.state = { ...ctx.state, answers: { business: ctx.flags['--business'] === 'yes', paid: ctx.flags['--paid'] === 'yes', plan: planAnswer(ctx.flags) } };
    if (ctx.flags['--downloads'] === 'yes') {
      if ((await d.npm(['ci', '--no-audit', '--no-fund'])).code !== 0) throw new StepError('setup.npmCiFailed');
      if ((await d.npm(['exec', '--', 'playwright', 'install', 'chromium'])).code !== 0) throw new StepError('setup.chromiumInstallFailed');
      if ((await d.vercelInstall()).code !== 0) throw new StepError('setup.vercelInstallFailed');
    }
    try {
      d.mergeDeny(d.settingsPath);
    } catch (e) {
      throw new StepError(e?.key ?? 'setup.settingsUnreadable');
    }
    // the merge recorded `denyAdded` in the state file itself
    const recorded = d.readState();
    if (recorded.denyAdded) ctx.state = { ...ctx.state, denyAdded: recorded.denyAdded };
  },
  async check(ctx) {
    const d = ctx.deps;
    const f = [];
    const missing = [];
    if (Number.parseInt(String(d.nodeVersion()).split('.')[0], 10) < NODE_MAJOR) {
      f.push({ key: 'setup.nodeTooOld', vars: { major: NODE_MAJOR } });
      missing.push('node');
    }
    for (const [name, key] of [['git', 'setup.gitMissing'], ['gh', 'setup.ghMissing']]) {
      let ok = false;
      try {
        ok = (await d[name](['--version'])).code === 0;
      } catch {
        ok = false;
      }
      if (!ok) {
        f.push({ key });
        missing.push(name);
      }
    }
    // selfhost-install-path D2: the command Claude may run after the person's yes, or the line the person runs
    const install = installCommand(d.platform ?? process.platform, missing);
    if (install) f.push({ key: install.by === 'claude' ? 'setup.runtimeInstallCommand' : 'setup.runtimeInstallLinux', vars: { command: install.command } });
    if (!d.exists('node_modules')) f.push({ key: 'setup.nodeModulesMissing' });
    else {
      const chromium = await d.chromium();
      if (chromium === 'wontStart') f.push({ key: 'setup.chromiumWontStart' });
      else if (!chromium) f.push({ key: 'setup.chromiumMissing' });
    }
    const pin = d.vercelPin();
    const version = await d.vercelVersion();
    if (!pin.ok) f.push({ key: pin.key });
    else if (version === null) f.push({ key: 'setup.vercelCliMissing' });
    else if (version !== pin.version) f.push({ key: 'setup.vercelCliVersionWrong', vars: { version: pin.version } });
    let have = [];
    try {
      have = JSON.parse(readFileSync(d.settingsPath, 'utf8'))?.permissions?.deny ?? [];
    } catch {
      have = [];
    }
    if (!d.denyRules().every((r) => have.includes(r))) f.push({ key: 'setup.denyRulesMissing' });
    const a = ctx.state.answers ?? {};
    if (typeof a.business !== 'boolean' || typeof a.paid !== 'boolean' || !a.plan) f.push({ key: 'setup.planAnswersMissing' });
    else if ((a.business || a.paid) && a.plan !== 'pro') return fail([{ key: 'setup.proPlanRequired' }], 'setup.proPlanRequired', EXIT.REFUSED);
    return f.length ? fail(f) : pass('setup.prereqOk');
  },
  /** selfhost-install-path D3: what this check leaves out, and which step checks it. */
  notes: () => [{ key: 'setup.prereqNotChecked' }],
};

const signin = {
  async action(ctx) {
    const st = await authStatus(ctx.deps.gh);
    if (!st.ok) return;
    await gitMust(ctx, ['config', '--local', '--replace-all', 'credential.helper', ''], 'setup.credentialHelperNotSet');
    await gitMust(ctx, ['config', '--local', '--add', 'credential.helper', CREDENTIAL_HELPER], 'setup.credentialHelperNotSet');
  },
  async check(ctx) {
    const st = await authStatus(ctx.deps.gh);
    if (!st.ok) return fail([{ key: 'setup.ghLoginMissing' }]);
    const missing = ['repo', 'user:email'].filter((s) => !st.scopes.includes(s));
    if (missing.length) return fail([{ key: 'setup.ghScopesMissing', vars: { scopes: missing.join(', ') } }]);
    const helpers = await localHelpers(ctx);
    if (helpers.join('\n') !== CREDENTIAL_HELPERS.join('\n')) return fail([{ key: 'setup.credentialHelperMissing' }]);
    return pass('setup.signinOk');
  },
};

// Match berlo.schema.json (`github.repos.{web,content}`): strictly lowercase starting with a letter, so `repos`
// refuses uppercase names upfront instead of letting them fail later at `site`.
const REPO_NAME = /^[a-z][a-z0-9._-]{1,99}$/;

const repos = {
  validate(ctx) {
    for (const f of ['--site-repo', '--content-repo']) if (!REPO_NAME.test(need(ctx.flags, f))) throw new StepError('setup.flagInvalid', EXIT.USAGE, { flag: f, values: 'name' });
  },
  async action(ctx) {
    // selfhost-update-path D1: without the driver the `merge=ours` lines of .gitattributes do nothing on an update; set
    // first, so a re-run after a failed `gh` call still sets it
    await gitMust(ctx, ['config', '--local', 'merge.ours.driver', 'true'], 'setup.mergeDriverMissing');
    const gh = ctx.deps.gh;
    const login = (await ghJson(gh, 'user'))?.login;
    if (typeof login !== 'string' || !/^[A-Za-z0-9-]{1,39}$/.test(login)) throw new StepError('setup.ghOutputUnreadable');
    const siteRepo = `${login}/${ctx.flags['--site-repo']}`;
    const contentRepo = `${login}/${ctx.flags['--content-repo']}`;
    const upstream = await gitOut(ctx, ['remote', 'get-url', 'upstream']);
    if (upstream.code !== 0) {
      const origin = await gitMust(ctx, ['remote', 'get-url', 'origin'], 'setup.originMissing');
      ctx.state = { ...ctx.state, originUrl: stripUserinfo(origin) };
      await gitMust(ctx, ['remote', 'rename', 'origin', 'upstream'], 'setup.remoteRenameFailed');
    }
    if ((await ghJson(gh, `repos/${siteRepo}`, { notFound: true })) === null) {
      await ghCall(gh, ['repo', 'create', siteRepo, '--private', '--source=.', '--remote=origin', '--push']);
    } else if ((await gitOut(ctx, ['remote', 'get-url', 'origin'])).code !== 0) {
      await gitMust(ctx, ['remote', 'add', 'origin', `https://github.com/${siteRepo}.git`], 'setup.remoteAddFailed');
    }
    const dev = await gitOut(ctx, ['ls-remote', '--heads', 'origin', 'dev']);
    if (dev.code !== 0 || dev.text === '') await gitMust(ctx, ['push', 'origin', 'main:refs/heads/dev'], 'setup.pushFailed');
    if ((await ghJson(gh, `repos/${contentRepo}`, { notFound: true })) === null) {
      await ghCall(gh, ['repo', 'create', contentRepo, '--private', '--add-readme']);
    }
    ctx.state = { ...ctx.state, ids: { ...ctx.state.ids, siteRepo, contentRepo } };
  },
  async check(ctx) {
    const { siteRepo, contentRepo } = ids(ctx, 'siteRepo', 'contentRepo');
    const f = [];
    for (const [repo, which] of [[siteRepo, 'site'], [contentRepo, 'content']]) {
      const r = await ghJson(ctx.deps.gh, `repos/${repo}`, { notFound: true });
      if (r === null) f.push({ key: 'setup.repoMissing', vars: { repo } });
      else if (r.private !== true) f.push({ key: 'setup.repoNotPrivate', vars: { repo } });
      else if (which === 'content') {
        const commits = await ghJson(ctx.deps.gh, `repos/${repo}/commits?per_page=1`, { notFound: true });
        if (!Array.isArray(commits) || commits.length === 0) f.push({ key: 'setup.contentRepoEmpty', vars: { repo } });
      }
    }
    const upstream = await gitOut(ctx, ['remote', 'get-url', 'upstream']);
    if (upstream.code !== 0 || !ctx.state.originUrl || stripUserinfo(upstream.text) !== ctx.state.originUrl) f.push({ key: 'setup.upstreamWrong' });
    const driver = await gitOut(ctx, ['config', '--local', '--get', 'merge.ours.driver']);
    if (driver.code !== 0 || driver.text !== 'true') f.push({ key: 'setup.mergeDriverMissing' });
    return f.length ? fail(f) : pass('setup.reposOk');
  },
};

const NOREPLY = /^\d+\+[A-Za-z0-9-]+@users\.noreply\.github\.com$/;

const author = {
  async action(ctx) {
    const gh = ctx.deps.gh;
    const user = await ghJson(gh, 'user');
    const emails = await ghJson(gh, 'user/emails');
    const verified = (Array.isArray(emails) ? emails : []).filter((e) => e?.verified === true).map((e) => e.email);
    const current = await gitOut(ctx, ['config', '--get', 'user.email']);
    if (current.code !== 0 || !(verified.includes(current.text) || NOREPLY.test(current.text))) {
      if (typeof user?.login !== 'string' || !/^\d+$/.test(String(user?.id))) throw new StepError('setup.ghOutputUnreadable');
      await gitMust(ctx, ['config', '--local', 'user.email', `${user.id}+${user.login}@users.noreply.github.com`], 'setup.authorNotSet');
    }
    if ((await gitOut(ctx, ['config', '--get', 'user.name'])).code !== 0) await gitMust(ctx, ['config', '--local', 'user.name', user.login], 'setup.authorNotSet');
    await gitMust(ctx, ['commit', '--allow-empty', '-m', 'Start the site as its owner'], 'setup.commitFailed');
    await gitMust(ctx, ['push', 'origin', 'main'], 'setup.pushFailed');
    await gitMust(ctx, ['push', 'origin', 'main:refs/heads/dev'], 'setup.pushFailed');
  },
  async check(ctx) {
    const { siteRepo } = ids(ctx, 'siteRepo');
    const email = await gitOut(ctx, ['config', '--get', 'user.email']);
    const emails = await ghJson(ctx.deps.gh, 'user/emails');
    const verified = (Array.isArray(emails) ? emails : []).filter((e) => e?.verified === true).map((e) => e.email);
    if (email.code !== 0 || !(verified.includes(email.text) || NOREPLY.test(email.text))) return fail([{ key: 'setup.authorNotVerified' }]);
    const f = [];
    for (const branch of ['main', 'dev']) {
      const head = await ghJson(ctx.deps.gh, `repos/${siteRepo}/commits/${branch}`, { notFound: true });
      if (head?.commit?.author?.email !== email.text) f.push({ key: 'setup.headNotAuthored', vars: { branch } });
    }
    return f.length ? fail(f) : pass('setup.authorOk');
  },
};

const vercel = {
  validate(ctx) {
    need(ctx.flags, '--region');
    // design D8: the person's yes to the notice, or the step is refused on purpose
    if (need(ctx.flags, '--protection-off') !== 'yes') throw new StepError('setup.protectionLeftOn', EXIT.REFUSED);
    if (!ctx.state.ids?.vercelProject && !ctx.flags['--project']) throw new StepError('setup.flagMissing', EXIT.USAGE, { flag: '--project' });
  },
  async action(ctx) {
    const V = ctx.deps.vercel;
    const next = { ...ctx.state.ids };
    if (ctx.flags['--project']) next.vercelProject = ctx.flags['--project'];
    if (ctx.flags['--team']) next.vercelTeam = ctx.flags['--team'];
    ctx.state = { ...ctx.state, ids: next };
    const c = client(ctx);
    unwrapFailure(await V.checkLogin(c.runner));
    unwrapFailure(await V.setRegion(c, ctx.flags['--region']));
    unwrapFailure(await V.turnProtectionOff(c, { confirmed: true }));
    const hosts = unwrapFailure(await V.deployDevAndReadHosts(c, { repo: ids(ctx, 'siteRepo').siteRepo }));
    ctx.state = { ...ctx.state, ids: { ...ctx.state.ids, devAlias: hosts.devAlias, productionHost: hosts.productionHost } };
  },
  async check(ctx) {
    const V = ctx.deps.vercel;
    const c = client(ctx);
    const login = await V.checkLogin(c.runner);
    if (!login.ok) return fail([{ key: login.key }]);
    const f = [];
    const p = await V.readProject(c);
    if (!p.region || (ctx.flags['--region'] && p.region !== ctx.flags['--region'])) f.push({ key: 'setup.regionNotSet' });
    if (!p.protectionOff) return fail([{ key: 'setup.protectionLeftOn' }], 'setup.protectionLeftOn', EXIT.REFUSED);
    const rows = await V.readRows(c);
    if (!rows.some((r) => r.key === 'BLOB_READ_WRITE_TOKEN')) f.push({ key: 'setup.blobRowMissing', vars: { name: 'BLOB_READ_WRITE_TOKEN' } });
    if (!(await V.listDeployments(c, 'dev')).some((d) => d.state === 'READY')) f.push({ key: 'setup.devDeploymentMissing' });
    if (!ctx.state.ids?.devAlias || !ctx.state.ids?.productionHost) f.push({ key: 'setup.vercelHostsMissing' });
    if (f.length) return fail(f);
    // the Studio's address is a host, not a secret: the pass line names it, so the skill can show it. It is the host
    // Vercel shows now (`verifyHosts`), never the state file's alone, which the agent can write
    try {
      await verifyHosts(ctx);
    } catch (e) {
      if (e instanceof StepError) return fail([{ key: e.key, vars: e.vars }], e.key, e.exit);
      throw e;
    }
    return pass('setup.vercelOk', { alias: ctx.hostsVerified.devAlias });
  },
};

/** Every string in `value` (walked through objects and arrays) that holds a sample marker. */
export function sampleStrings(value, seen = new Set()) {
  if (typeof value === 'string') return /MINTA:|SAMPLE:/.test(value) ? [value] : [];
  if (value === null || typeof value !== 'object' || seen.has(value)) return [];
  seen.add(value);
  return Object.values(value).flatMap((v) => sampleStrings(v, seen));
}

/** The ownership file whose `tenant` globs name the tenant's files (studio-packaging D5). */
export const OWNERSHIP_FILE = 'ownership.json';

/**
 * The `site` step's pathspecs: each `tenant` glob of the ownership file that exists in the clone, as a literal pathspec
 * (`dir/**` becomes the folder `dir`, so a `[locale]` or `(tenant)` segment is never read as a pattern). Every glob of
 * that list is a plain file or `<folder>/**`; any other shape is refused. The glob is read as a POSIX path and checked
 * segment by segment, letter case ignored (Windows and macOS find `.ENV` as `.env`): a backslash, an empty, `.` or `..`
 * segment, `.git`, `.studio-setup` or `.claude` anywhere, and an env file (`.env`, `.env.<name>`, `.envrc`) refuse the
 * whole list. A committed template such as `.env.berlo.example` is not an env file and passes.
 */
/** A path segment no ownership glob may hold (compared without letter case). */
function refusedSegment(segment) {
  const p = segment.toLowerCase();
  if (p === '' || p === '.' || p === '..' || p === '.git' || p === STATE_DIR || p === '.claude') return true;
  // an env file: `.env`, `.env.<name>` (`.env.production`, `.env.local`) and `.envrc`; a `.example` template is not one
  return (p === '.env' || p.startsWith('.env.') || p === '.envrc') && !p.endsWith('.example');
}

export function tenantPathspecs(ctx) {
  let globs;
  try {
    globs = JSON.parse(ctx.deps.readText(OWNERSHIP_FILE))?.tenant;
  } catch {
    globs = null;
  }
  if (!Array.isArray(globs) || !globs.every((g) => typeof g === 'string' && g.length > 0)) throw new StepError('setup.ownershipUnreadable');
  const out = [];
  for (const g of globs) {
    const rel = g.endsWith('/**') ? g.slice(0, -3) : g;
    if (rel === '' || rel.includes('*') || rel.includes('\\') || rel.startsWith('/')) throw new StepError('setup.ownershipUnreadable');
    if (rel.split('/').some(refusedSegment)) throw new StepError('setup.ownershipUnreadable');
    if (ctx.deps.exists(rel)) out.push(`:(literal)${rel}`);
  }
  if (!out.includes(':(literal)berlo.json') && ctx.deps.exists('berlo.json')) out.push(':(literal)berlo.json');
  return out;
}

/** The NUL-separated paths a git listing prints, each as a literal pathspec, once; a failed listing stops the step. */
async function listPaths(ctx, args) {
  const r = await ctx.deps.git(args);
  if (r.code !== 0) throw new StepError('setup.commitFailed');
  return [...new Set(r.stdout.split('\0').filter(Boolean))].map((p) => `:(literal)${p}`);
}

const site = {
  validate(ctx) {
    for (const f of ['--display-name', '--legal-name', '--contact-email', '--phone', '--tax-number', '--admin-email', '--admin-name']) need(ctx.flags, f);
  },
  async action(ctx) {
    const f = ctx.flags;
    const r = ids(ctx, 'siteRepo', 'contentRepo', 'devAlias', 'productionHost', 'vercelProject');
    const region = (await ctx.deps.vercel.readProject(client(ctx))).region ?? 'fra1';
    // loaded here, not at the top: the descriptor's schema needs the clone's packages (zod), which `prereq` installs,
    // and `resume` and `prereq` must run on a fresh clone before that
    const { DescriptorError, buildDescriptor, deriveId } = await import('./descriptor.mjs');
    let d;
    try {
      d = buildDescriptor(
        {
          displayName: f['--display-name'], legalName: f['--legal-name'], contactEmail: f['--contact-email'], phone: f['--phone'], taxNumber: f['--tax-number'],
          adminEmail: f['--admin-email'], adminName: f['--admin-name'], domain: f['--domain'], siteHost: f['--site-host'], aiSurfaceLanguage: f['--ai-language'],
          locales: f['--locales'] ? f['--locales'].split(',') : undefined, id: f['--site-id'], nevelo: f['--nevelo'], nevRol: f['--nev-rol'], nevOn: f['--nev-on'],
        },
        { ...r, projectName: f['--project-name'] ?? deriveId(r.siteRepo.split('/')[1]), region },
      );
    } catch (e) {
      if (e instanceof DescriptorError) throw new StepError(e.key, EXIT.USAGE, { fields: e.errors.map((x) => x.split(':')[0]).join(', ') });
      throw e;
    }
    ctx.deps.writeText('berlo.json', `${JSON.stringify(d, null, 2)}\n`);
    if ((await ctx.deps.core('scripts/berlo/init.mjs', ['--leiro', 'berlo.json', '--cel', '.', '--felulir'])).code !== 0) throw new StepError('setup.renderFailed');
    if ((await ctx.deps.core('scripts/berlo/arculat.mjs', ['--leiro', 'berlo.json', '--cel', '.'])).code !== 0) throw new StepError('setup.brandFailed');
    // only the tenant's files (what the render and the brand step write, and `berlo.json`), never `git add -A`: the
    // clone's `.claude/` settings and anything else the person has lying around stay out of the commit
    // The staged check and the commit take the same pathspecs, so a path staged before the walk stays out of the
    // commit (`git commit -- <specs>` commits those paths only). No pathspec at all means nothing of the tenant's to
    // commit: a bare `git commit` would take the whole index.
    const specs = tenantPathspecs(ctx);
    // The add and the commit name files, not the ownership folders: a folder git knows no file in (empty, or ignored
    // only) makes `git add -- <folder>` or `git commit -- <folder>` fail. So the files come from `ls-files` (tracked, or
    // new and not ignored) under the specs, the commit takes what is staged among them, and a re-run with nothing new
    // commits nothing and still pushes.
    const known = specs.length > 0 ? await listPaths(ctx, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...specs]) : [];
    if (known.length > 0) {
      await gitMust(ctx, ['add', '-A', '--', ...known], 'setup.commitFailed');
      const staged = await listPaths(ctx, ['diff', '--cached', '--name-only', '-z', '--', ...known]);
      if (staged.length > 0) await gitMust(ctx, ['commit', '-m', 'Render the site from its descriptor', '--', ...staged], 'setup.commitFailed');
    }
    await gitMust(ctx, ['push', 'origin', 'main'], 'setup.pushFailed');
    await gitMust(ctx, ['push', 'origin', 'main:refs/heads/dev'], 'setup.pushFailed');
    ctx.state = { ...ctx.state, ids: { ...ctx.state.ids, siteId: d.id } };
  },
  async check(ctx) {
    const f = [];
    for (const [file, ...args] of BERLO_CHECKS) {
      if ((await ctx.deps.core(file, args)).code !== 0) f.push({ key: 'setup.berloCheckFailed', vars: { script: file } });
    }
    for (const file of SAMPLE_FILES) {
      let mod;
      try {
        mod = await ctx.deps.importModule(file);
      } catch {
        f.push({ key: 'setup.tenantModuleUnreadable', vars: { file } });
        continue;
      }
      if (sampleStrings({ ...mod }).length > 0) f.push({ key: 'setup.sampleLeft', vars: { file } });
    }
    const d = readDescriptor(ctx);
    let host = null;
    try {
      host = new URL((await ctx.deps.importModule(IDENTITY_FILE)).azonossag.siteUrl).host;
    } catch {
      host = null;
    }
    const served = [ctx.state.ids?.productionHost, d?.siteHost && !d.siteHost.endsWith('.vercel.app') ? d.siteHost : null].filter(Boolean);
    if (!host || !served.includes(host)) f.push({ key: 'setup.siteUrlHostWrong' });
    const head = await gitOut(ctx, ['rev-parse', 'HEAD']);
    const remote = await gitOut(ctx, ['ls-remote', 'origin', 'refs/heads/main', 'refs/heads/dev']);
    const heads = remote.text.split('\n').filter(Boolean).map((l) => l.split(/\s+/)[0]);
    if (head.code !== 0 || heads.length !== 2 || !heads.every((h) => h === head.text)) f.push({ key: 'setup.branchesNotPushed' });
    return f.length ? fail(f) : pass('setup.siteOk');
  },
};

// ── the `app` step (selfhost-github-app-setup) ──────────────────────────────────────────────────────────────────

const ROLE_ORDER = Object.freeze(['read', 'write']);
const branchOf = (target) => (target === 'preview' ? 'dev' : null);

/** The credential rows on one target, by name (no value): the App pair, the marker, the PAT. */
function credentialRows(rows, target, V) {
  const on = (name) => rows.filter((r) => r.key === name && r.targets.length === 1 && r.targets[0] === target && r.gitBranch === branchOf(target));
  return { id: on(V.APP_ID), key: on(V.APP_KEY), marker: on(V.OWN_LINE), pat: on(V.PAT) };
}

/**
 * D6's explicit presence. A site is one kind: the App pair with its key Sensitive and the marker on both targets, and
 * no PAT (`apps`); or an older site's PAT on both targets, Sensitive, with no App row (`pat`). A PAT and an App row at
 * once is a move half done (`mixed`): the deployment would fail to resolve. Findings name the row and the target.
 */
export function credentialFindings(rows, V) {
  const f = [];
  const by = Object.fromEntries(['production', 'preview'].map((t) => [t, credentialRows(rows, t, V)]));
  for (const [target, c] of Object.entries(by)) {
    for (const [name, list] of [[V.APP_ID, c.id], [V.APP_KEY, c.key], [V.OWN_LINE, c.marker], [V.PAT, c.pat]]) {
      if (list.length > 1) f.push({ key: 'setup.envRowDuplicated', vars: { name, target } });
    }
  }
  // merge review: a PAT row on any branch counts (one row on both targets, or on every Preview branch, is still a second
  // credential branch the deployment would refuse); round 2: only rows a Production or Preview deployment reads
  const patRows = rows.filter((r) => r.key === V.PAT && r.targets.some((t) => t === 'production' || t === 'preview'));
  const anyPat = patRows.length > 0;
  const anyApp = Object.values(by).some((c) => c.id.length > 0 || c.key.length > 0);
  if (anyPat && anyApp) {
    const targets = new Set(patRows.flatMap((r) => r.targets.filter((t) => t === 'production' || t === 'preview')));
    for (const target of targets.size > 0 ? targets : ['production']) f.push({ key: 'setup.appMoveUnfinished', vars: { target } });
    return { findings: f, kind: 'mixed' };
  }
  if (anyPat) {
    for (const [target, c] of Object.entries(by)) {
      if (c.pat.length === 0) f.push({ key: 'setup.secretRowMissing', vars: { name: V.PAT, target } });
      else if (c.pat[0].type !== 'sensitive') f.push({ key: 'setup.secretNotSensitive', vars: { name: V.PAT, target } });
    }
    return { findings: f, kind: 'pat' };
  }
  for (const [target, c] of Object.entries(by)) {
    if (c.id.length === 0) f.push({ key: 'setup.appRowsMissing', vars: { name: V.APP_ID, target } });
    if (c.key.length === 0) f.push({ key: 'setup.appRowsMissing', vars: { name: V.APP_KEY, target } });
    else if (c.key[0].type !== 'sensitive') f.push({ key: 'setup.secretNotSensitive', vars: { name: V.APP_KEY, target } });
    if (c.marker.length === 0) f.push({ key: 'setup.appRowsMissing', vars: { name: V.OWN_LINE, target } });
  }
  return { findings: f, kind: 'apps' };
}

/** The content repo's owner, from GitHub (D1): `{login, id, type}`, recorded in the state. */
async function appOwner(ctx, contentRepo) {
  const r = await ghJson(ctx.deps.gh, `repos/${contentRepo}`);
  const o = r?.owner;
  // `ghJson` keeps every `id` as its source digits (a string), so the owner id is read back from them
  const id = typeof o?.id === 'string' && /^\d{1,15}$/.test(o.id) ? Number(o.id) : o?.id;
  if (!o || typeof o.login !== 'string' || !Number.isSafeInteger(id) || id <= 0 || (o.type !== 'User' && o.type !== 'Organization')) throw new StepError('setup.ghOutputUnreadable');
  return { login: o.login, id, type: o.type };
}

/** Records `githubApp` in the state and writes it at once (D6: each App recorded right after its conversion). */
function recordApp(ctx, change) {
  const prev = ctx.state.ids?.githubApp ?? {};
  ctx.state = { ...ctx.state, ids: { ...ctx.state.ids, githubApp: change(prev) } };
  ctx.deps.writeState(ctx.state);
}

/** The proven Apps' rows (D4): id plain, key Sensitive, the marker plain; on stdin, through `{allow: APP_ROWS}`. */
async function writeAppRows(ctx, proven) {
  const V = ctx.deps.vercel;
  const rows = proven.flatMap(({ target, made }) => {
    const at = { target, gitBranch: branchOf(target) };
    return [
      { name: V.APP_ID, ...at, sensitive: false, value: String(made.id) },
      { name: V.APP_KEY, ...at, sensitive: true, value: made.pem },
      { name: V.OWN_LINE, ...at, sensitive: false, value: 'true' },
    ];
  });
  unwrapFailure(await V.upsertRows(client(ctx), rows, { allow: V.APP_ROWS }));
  for (const p of proven) p.made.pem = null;
}

const app = {
  validate(ctx) {
    ids(ctx, 'contentRepo', 'siteId', 'vercelProject', 'productionHost', 'devAlias');
  },
  /**
   * D4's order per App: convert → record → install → scope → probe → rows. On an older site (PAT rows) no row is
   * written until both Apps are proven; then the App rows, the PAT rows removed, both branches redeployed, and the
   * token page printed for the revoke.
   */
  async action(ctx) {
    const d = ctx.deps;
    const V = d.vercel;
    const c = client(ctx);
    await verifyHosts(ctx);
    const { contentRepo, siteId, productionHost } = ids(ctx, 'contentRepo', 'siteId', 'productionHost');
    const branch = await contentBranch(ctx);
    const owner = await appOwner(ctx, contentRepo);
    recordApp(ctx, (g) => ({ ...g, owner: owner.login, ownerType: owner.type, ownerId: owner.id }));
    const opener = ctx.flags['--open'] === 'system'
      ? async (url) => {
          const r = await d.open(url);
          if (!r?.ok) ctx.say(r?.key ?? 'setup.openerFailed');
        }
      : null;
    const before = await V.readRows(c);
    const older = before.some((r) => r.key === V.PAT);
    const replace = ctx.flags['--replace'];
    const asked = replace === 'both' ? ROLE_ORDER : replace ? [replace] : [];
    // round 2: a replace is recorded before anything is made, and stays until both branches are rebuilt. A run that
    // stops on the way (a failed App, a failed row write, a failed rebuild) leaves it, and the next run finishes it
    const setReplace = (change) => {
      const prev = ctx.state.appReplace ?? { roles: [], orphans: [] };
      ctx.state = { ...ctx.state, appReplace: change(prev) };
      d.writeState(ctx.state);
    };
    if (asked.length > 0) setReplace((p) => ({ ...p, roles: ROLE_ORDER.filter((r) => p.roles.includes(r) || asked.includes(r)) }));
    const replacing = new Set(ctx.state.appReplace?.roles ?? []);
    const pending = [];
    for (const role of ROLE_ORDER) {
      const target = ROLES[role].target;
      const on = credentialRows(before, target, V);
      const present = on.id.length > 0 && on.key.length > 0 && on.marker.length > 0;
      if (present && !replacing.has(role)) continue;
      const recorded = ctx.state.ids.githubApp?.[role];
      const oldUrl = recorded ? appSettingsUrl({ ownerType: owner.type, ownerLogin: owner.login, slug: recorded.slug }) : null;
      // an App being replaced is still the site's until the new one is live: it is named for deletion after the rebuild
      if (!replacing.has(role) && oldUrl) ctx.say('setup.appOrphaned', { url: oldUrl });
      const made = await d.makeApp({
        role,
        siteId,
        homeUrl: `https://${productionHost}`,
        owner,
        repo: contentRepo,
        branch,
        fetchFn: d.githubFetch,
        say: ctx.say,
        open: opener,
        text: (key) => ctx.text(key),
        lang: ctx.lang,
        now: () => d.now().getTime(),
        sleep: d.sleep,
        pollMs: d.pollMs,
        listen: d.listen,
        onCreated: ({ id, slug }) => {
          // round 2: the App this one replaces (the site's, or an earlier run's that never went live) is kept by name
          // before the record is overwritten; with no record, the owner's Apps page is named instead
          if (replacing.has(role)) {
            const prev = ctx.state.ids.githubApp?.[role]?.slug ?? null;
            setReplace((p) => (prev === null ? { ...p, unnamed: true } : p.orphans.includes(prev) ? p : { ...p, orphans: [...p.orphans, prev] }));
          }
          recordApp(ctx, (g) => ({ ...g, [role]: { id, slug } }));
        },
        onInstalled: (installation) => recordApp(ctx, (g) => ({ ...g, [role]: { ...g[role], installation } })),
      });
      const proven = { role, target, made };
      if (older) pending.push(proven);
      else {
        await writeAppRows(ctx, [proven]);
        if (replacing.has(role)) setReplace((p) => ({ ...p, roles: p.roles.filter((r) => r !== role) }));
      }
    }
    if (pending.length > 0) {
      await writeAppRows(ctx, pending);
      if (ctx.state.appReplace) setReplace((p) => ({ ...p, roles: p.roles.filter((r) => !pending.some((x) => x.role === r)) }));
    }
    if (older) {
      // both Apps' rows are now present (written here, or by an earlier run that stopped before the PAT rows went)
      const now = await V.readRows(c);
      if (ROLE_ORDER.every((role) => {
        const on = credentialRows(now, ROLES[role].target, V);
        return on.id.length > 0 && on.key.length > 0 && on.marker.length > 0;
      })) {
        // merge review: recorded before the rows go, so a re-run after a failed redeploy still finishes the move
        ctx.state = { ...ctx.state, appMove: 'pending' };
        d.writeState(ctx.state);
        unwrapFailure(await V.removeRows(c, [V.PAT]));
        const { tokenExpiry, ...rest } = ctx.state;
        ctx.state = rest;
        d.writeState(ctx.state);
      }
    }
    const moving = ctx.state.appMove === 'pending';
    const replacement = ctx.state.appReplace ?? null;
    if (moving || replacement) {
      // a deployment keeps the rows it was built with: both branches are rebuilt on the new ones
      const { siteRepo, devAlias } = ids(ctx, 'siteRepo', 'devAlias');
      unwrapFailure(await V.redeployAndPrune(c, { repo: siteRepo, devAlias }));
    }
    if (replacement) {
      for (const slug of replacement.orphans) ctx.say('setup.appReplaced', { url: appSettingsUrl({ ownerType: owner.type, ownerLogin: owner.login, slug }) });
      if (replacement.unnamed) ctx.say('setup.appReplacedUnknown', { url: appsListUrl({ ownerType: owner.type, ownerLogin: owner.login }) });
      const { appReplace, ...rest } = ctx.state;
      ctx.state = rest;
      d.writeState(ctx.state);
    }
    if (moving) {
      // principle 3: a removed row does not end a live token
      ctx.say('setup.appRevokeTokens', { url: TOKEN_PAGE });
      // round 2: the expiry warning belongs to the tokens; it goes with the move even when an earlier run removed the rows
      const { appMove, tokenExpiry, ...rest } = ctx.state;
      ctx.state = rest;
      d.writeState(ctx.state);
    }
  },
  async check(ctx) {
    const V = ctx.deps.vercel;
    const r = credentialFindings(await V.readRows(client(ctx)), V);
    if (r.findings.length > 0) return fail(r.findings);
    if (ctx.state.appMove === 'pending') return fail([{ key: 'setup.appMoveNotRedeployed' }]);
    if (ctx.state.appReplace) return fail([{ key: 'setup.appReplaceUnfinished' }]);
    return pass(r.kind === 'pat' ? 'setup.appOkTokens' : 'setup.appOk');
  },
};

const env = {
  /**
   * One step (C2.6): the webhook secret generated in memory every run; the session and OAuth-signing secrets only
   * when their row is missing or not Sensitive; the rows sent on stdin; `main` and `dev` redeployed; both hooks
   * created or patched by URL with the same webhook secret.
   */
  async action(ctx, { rotate = [] } = {}) {
    const V = ctx.deps.vercel;
    const c = client(ctx);
    await verifyHosts(ctx);
    const plan = V.planGeneratedSecrets(await V.readRows(c), { rotate });
    const generated = Object.fromEntries(plan.map((n) => [n, V.generateSecret()]));
    const rows = V.buildRows(ownSet(ctx), { inputs: await envInputs(ctx), generated });
    unwrapFailure(await V.upsertRows(c, rows));
    await sendWebhookSecret(ctx, generated[V.WEBHOOK_SECRET]);
  },
  async check(ctx) {
    const V = ctx.deps.vercel;
    const c = client(ctx);
    const f = [];
    const rows = await V.readRows(c);
    const contracts = (ctx.contractsCache ??= ctx.deps.contracts());
    for (const target of ['production', 'preview']) {
      const r = selfhostCheck({ ...contracts, rows, target });
      for (const x of r.findings.filter((y) => y.level === 'error')) f.push({ key: 'setup.selfhostFinding', vars: { target, name: x.name ?? '-', code: x.code } });
    }
    const secrets = await V.checkSecretRows(c, { set: ownSet(ctx) });
    if (!secrets.ok) {
      if (!secrets.findings) return fail([{ key: secrets.key }]);
      for (const x of secrets.findings) f.push({ key: x.key, vars: { name: x.name, target: x.target } });
    }
    if (f.length) return fail(f);
    // every run of the check sends a fresh ping per hook and reads that delivery by id
    for (const target of ['production', 'preview']) {
      const finding = await probeTarget(ctx, target);
      if (finding) f.push(finding);
    }
    return f.length ? fail(f) : pass('setup.envOk');
  },
};

/** `studio:admin` with the store credential in the child's environment; its code reduced to a key. */
async function adminCommand(ctx, args) {
  const out = await ctx.deps.studioAdmin([...args, '--store-env'], await storeEnv(ctx));
  return out.code;
}

const seed = {
  async action(ctx) {
    const code = await adminCommand(ctx, ['seed-content']);
    // 4: the store already holds a site state; the check decides (exit 4 alone never passes it)
    if (code !== EXIT.OK && code !== EXIT.REFUSED) throw new StepError(code === EXIT.USAGE ? 'setup.adminCommandUsage' : 'setup.adminCommandFailed');
  },
  async check(ctx) {
    const doc = await readStoreFile(ctx.deps.gh, ids(ctx, 'contentRepo').contentRepo, 'site', { branch: await contentBranch(ctx) });
    return doc === null ? fail([{ key: 'setup.storeNotSeeded' }]) : pass('setup.seedOk');
  },
};

const admin = {
  async action(ctx) {
    const d = readDescriptor(ctx);
    const a = d?.firstAdmin;
    if (!a?.email || !a?.displayName) throw new StepError('setup.descriptorUnreadable');
    await verifyHosts(ctx);
    const { devAlias } = ids(ctx, 'devAlias');
    const code = await adminCommand(ctx, ['first-admin', '--invite', '--studio-host', devAlias, '--email', a.email, '--name', a.displayName]);
    if (code === EXIT.OK) {
      ctx.say('setup.inviteOpened');
      return;
    }
    if (code === EXIT.REFUSED) return; // a list that is not just the invited admin: the check decides
    if (code === EXIT.FAILED) throw new StepError('setup.inviteNotOpened');
    throw new StepError('setup.adminCommandUsage', EXIT.USAGE);
  },
  async check(ctx) {
    const doc = await readStoreFile(ctx.deps.gh, ids(ctx, 'contentRepo').contentRepo, 'editors', { branch: await contentBranch(ctx) });
    const list = Array.isArray(doc?.editors) ? doc.editors : [];
    if (!list.some((e) => e?.role === 'admin' && e?.status === 'active')) return fail([{ key: 'setup.noActiveAdmin' }]);
    const res = await ctx.deps.fetch(`https://${ids(ctx, 'devAlias').devAlias}/studio/belepes/`);
    if (res.status !== 200) return fail([{ key: 'setup.studioUnreachable', vars: { status: res.status } }]);
    return pass('setup.adminOk');
  },
};

/**
 * The editor plugin's state in the public marketplace (selfhost-install-path D5): one info line, never an exit. The list
 * is foreign text: only a plugin's `name` (compared with the constant) and a semver-shaped `version` are read.
 */
export async function pluginNote(fetchFn, owner, timeoutMs = PLUGIN_LIST_TIMEOUT_MS) {
  if (!owner || !GITHUB_OWNER.test(owner)) return { key: 'setup.pluginListUnreadable', vars: { plugin: PLUGIN_NAME, marketplace: PLUGIN_MARKETPLACE_NAME } };
  const vars = { plugin: PLUGIN_NAME, marketplace: `${owner}/${PLUGIN_MARKETPLACE_NAME}` };
  let list;
  let timer;
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
      timer.unref?.();
    });
    // the signal aborts a real request; the race also bounds a transport that ignores it
    const res = await Promise.race([fetchFn(pluginListUrl(owner), { signal: AbortSignal.timeout(timeoutMs), maxChars: PLUGIN_LIST_MAX_CHARS }), timeout]);
    if (res?.status !== 200 || typeof res.text !== 'string' || res.text.length > PLUGIN_LIST_MAX_CHARS) return { key: 'setup.pluginListUnreadable', vars };
    list = JSON.parse(res.text);
  } catch {
    return { key: 'setup.pluginListUnreadable', vars };
  } finally {
    clearTimeout(timer);
  }
  const entry = Array.isArray(list?.plugins) ? list.plugins.find((p) => p?.name === PLUGIN_NAME) : undefined;
  if (!entry) return { key: 'setup.pluginNotPublished', vars };
  const version = typeof entry.version === 'string' && PLUGIN_VERSION.test(entry.version) ? entry.version : null;
  return version ? { key: 'setup.pluginListed', vars: { ...vars, version } } : { key: 'setup.pluginListedNoVersion', vars };
}

const connect = {
  async check(ctx) {
    const doc = await readStoreFile(ctx.deps.gh, ids(ctx, 'contentRepo').contentRepo, 'site', { branch: await contentBranch(ctx) });
    return doc?.elsoKapcsolat ? pass('setup.connectOk') : fail([{ key: 'setup.notConnected' }]);
  },
  notes: async (ctx) => {
    const upstream = await gitOut(ctx, ['remote', 'get-url', 'upstream']);
    return [await pluginNote(ctx.deps.fetch, upstream.code === 0 ? githubOwner(upstream.text) : null)];
  },
};

/** The contact form's mail settings (`src/lib/urlap/kuldes.ts`); without all three the form answers "not sent". */
export const FORM_MAIL_ENV = Object.freeze(['STUDIO_URLAP_RESEND_KEY', 'STUDIO_URLAP_CIMZETT', 'STUDIO_URLAP_FELADO']);

/**
 * The status note of `resume` and `golive`: a page carries a contact form and Production lacks some of the mail
 * settings, by name (a value is never read). Null otherwise. Optional step: the note never changes an exit.
 */
async function formMailNote(ctx) {
  const rows = await ctx.deps.vercel.readRows(client(ctx));
  const names = FORM_MAIL_ENV.filter((n) => !rows.some((r) => r.key === n && r.targets.includes('production')));
  if (names.length === 0) return [];
  if (!(await storeHasForm(ctx.deps.gh, ids(ctx, 'contentRepo').contentRepo, { branch: await contentBranch(ctx) }))) return [];
  // selfhost-github-app-setup D9: the exact page the person adds the rows on
  const url = await ctx.deps.vercel.envPageUrl(client(ctx), ids(ctx, 'vercelProject').vercelProject);
  return [{ key: 'setup.formMailMissing', vars: { names: names.join(', ') } }, ...(url ? [{ key: 'setup.formMailPage', vars: { url } }] : [])];
}

const golive = {
  notes: async (ctx) => formMailNote(ctx),
  async check(ctx) {
    const doc = await readStoreFile(ctx.deps.gh, ids(ctx, 'contentRepo').contentRepo, 'site', { branch: await contentBranch(ctx) });
    if (doc?.allapot !== 'elo') return fail([{ key: 'setup.notLive' }]);
    const d = readDescriptor(ctx);
    const host = d?.siteHost ?? ids(ctx, 'productionHost').productionHost;
    const res = await ctx.deps.fetch(`https://${host}/`);
    const title = /<title[^>]*>([^<]*)<\/title>/i.exec(res.text ?? '')?.[1] ?? '';
    if (res.status !== 200 || !d?.displayName || !title.includes(d.displayName)) return fail([{ key: 'setup.siteNotServing', vars: { status: res.status } }]);
    return pass('setup.goliveOk');
  },
};

/** The walk's steps, in design D2's order. */
export const STEP_TABLE = Object.freeze({ prereq, signin, repos, author, vercel, site, app, seed, env, admin, connect, golive });

// ── the renew and rotate paths (design D2) ──────────────────────────────────────────────────────────────────────

/** A content token renewed in Vercel's form: that branch redeployed, then its hook pinged; on pass, revoke the old. */
async function renewToken(ctx) {
  const target = need(ctx.flags, '--target');
  const V = ctx.deps.vercel;
  const c = client(ctx);
  await verifyHosts(ctx);
  // selfhost-github-app-setup D6: an App site has no token to renew (an App key does not expire)
  const rows = await V.readRows(c);
  if (!rows.some((r) => r.key === V.PAT) && rows.some((r) => r.key === V.APP_ID)) return pass('setup.renewNotNeeded');
  const { siteRepo, devAlias } = ids(ctx, 'siteRepo', 'devAlias');
  const dep = unwrapFailure(await V.deployBranch(c, { repo: siteRepo, ref: target === 'production' ? 'main' : 'dev' }));
  if (target === 'preview') unwrapFailure(await V.pruneDevDeployments(c, { keep: dep.uid, devAlias }));
  const finding = await probeTarget(ctx, target);
  if (finding) return fail([finding]);
  const given = ctx.flags['--token-expiry'];
  if (given !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(given)) throw new StepError('setup.flagInvalid', EXIT.USAGE, { flag: '--token-expiry', values: 'YYYY-MM-DD' });
    ctx.state = { ...ctx.state, tokenExpiry: given };
  }
  return pass('setup.tokenRenewed');
}

/**
 * A generated secret rotated: regenerated in memory and sent on stdin. The session secret signs every editor out, the
 * OAuth-signing secret makes the Claude connector reconnect (the Studio's `dev` deployment redeployed); the webhook
 * secret goes row → redeploy → hook patch → ping.
 */
async function rotate(ctx) {
  const which = need(ctx.flags, '--secret');
  const name = ROTATABLE[which];
  const V = ctx.deps.vercel;
  const c = client(ctx);
  await verifyHosts(ctx);
  const value = V.generateSecret();
  const rows = V.buildRows(ownSet(ctx), { inputs: await envInputs(ctx), generated: { [name]: value } }).filter((r) => r.name === name);
  if (rows.length === 0) throw new StepError('setup.envRowUnmapped', EXIT.FAILED, { name });
  unwrapFailure(await V.upsertRows(c, rows));
  if (name === V.WEBHOOK_SECRET) {
    await sendWebhookSecret(ctx, value);
    const f = [];
    for (const target of ['production', 'preview']) {
      const finding = await probeTarget(ctx, target);
      if (finding) f.push(finding);
    }
    return f.length ? fail(f) : pass('setup.webhookRotated');
  }
  const { siteRepo, devAlias } = ids(ctx, 'siteRepo', 'devAlias');
  const dep = unwrapFailure(await V.deployBranch(c, { repo: siteRepo, ref: 'dev' }));
  unwrapFailure(await V.pruneDevDeployments(c, { keep: dep.uid, devAlias }));
  const back = await V.checkSecretRows(c, { set: ownSet(ctx), only: [name] });
  if (!back.ok) return fail((back.findings ?? [{ key: back.key }]).map((x) => ({ key: x.key, vars: { name: x.name, target: x.target } })));
  return pass(which === 'session' ? 'setup.sessionRotated' : 'setup.oauthRotated');
}

// ── the tree stop and the start ─────────────────────────────────────────────────────────────────────────────────

/** Design D1: the source repo, or a set-up tree with no walk in progress, is refused with 4. */
export function treeStop(deps) {
  if (deps.exists(SOURCE_MARKER)) throw new StepError('setup.sourceRepoRefused', EXIT.REFUSED);
  if (deps.exists(path.join(STATE_DIR, STATE_FILE))) return;
  if (!deps.exists('berlo.json')) return;
  let id = null;
  try {
    id = JSON.parse(deps.readText('berlo.json'))?.id ?? null;
  } catch {
    id = null;
  }
  if (id !== SAMPLE_ID) throw new StepError('setup.treeAlreadySetUp', EXIT.REFUSED);
}

/** The start warning: the recorded token expiry within `EXPIRY_WARN_DAYS`. */
export function expiryWarning(state, now) {
  if (!state.tokenExpiry) return null;
  const left = Math.floor((Date.parse(`${state.tokenExpiry}T00:00:00Z`) - now.getTime()) / 86_400_000);
  return left <= EXPIRY_WARN_DAYS ? { key: 'setup.tokenExpirySoon', vars: { date: state.tokenExpiry } } : null;
}

const toFinding = (e) => {
  if (e instanceof StepError) return { key: e.key, exit: e.exit, vars: e.vars };
  if (e instanceof GithubError) return { key: e.key, exit: e.exit, vars: e.code ? { code: e.code } : {} };
  if (e instanceof AppStepError) return { key: e.key, exit: e.exit, vars: e.vars ?? {} };
  if (e?.key && typeof e.key === 'string' && e.key.startsWith('setup.')) return { key: e.key, exit: Number.isInteger(e.exit) ? e.exit : EXIT.FAILED, vars: {} };
  return { key: 'setup.stepFailed', exit: EXIT.FAILED, vars: {} };
};

const ALLOWED_EXITS = new Set(Object.values(EXIT));

/**
 * Runs one command. Returns `{code, lines}`: the person-facing lines (catalogue text) and, last, the result line.
 * `deps` are the transports (`defaultDeps(root)` in use). `onLine` gets each line as it is made (selfhost-github-app-setup
 * D2a: the `app` step prints a page address while it waits); the result line stays last.
 */
export async function main(argv, deps = defaultDeps(), { onLine } = {}) {
  const lines = [];
  let lang = 'hu';
  const emit = (text) => {
    lines.push(text);
    onLine?.(text);
  };
  const text = (key, vars = {}) => {
    try {
      return msg(key.replace(/^setup\./, ''), vars, lang, 'setup');
    } catch {
      return key;
    }
  };
  const say = (key, vars = {}) => emit(text(key, vars));
  const finish = (step, exit, key) => {
    const code = ALLOWED_EXITS.has(exit) ? exit : EXIT.FAILED;
    emit(resultLine(step, code, key));
    return { code, lines };
  };
  // selfhost-install-path D4: the language is read before the parse, so the usage and every parse refusal follow it
  const langAt = argv.indexOf('--lang');
  if (langAt >= 0 && CLOSED['--lang'].includes(argv[langAt + 1])) lang = argv[langAt + 1];
  // `--help` does nothing else: no tree stop, no state, no lock, no transport. A token on the line is still refused.
  if ((argv.includes('--help') || argv.includes('-h')) && !tokenShapedArg(argv)) {
    say('setup.help', { steps: STEPS.join(', ') });
    return finish('setup', EXIT.OK, 'setup.help');
  }
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (e) {
    const f = toFinding(e);
    say(f.key, f.vars);
    return finish(argv[0] && COMMANDS.includes(argv[0]) ? argv[0] : 'setup', f.exit, f.key);
  }
  lang = parsed.lang;
  const { command } = parsed;
  try {
    treeStop(deps);
  } catch (e) {
    const f = toFinding(e);
    say(f.key, f.vars);
    return finish(command, f.exit, f.key);
  }
  const ctx = { deps, flags: parsed.flags, say, text: (key) => text(key), lang, state: null };
  const work = async () => {
    ctx.state = deps.readState();
    const warn = expiryWarning(ctx.state, deps.now());
    if (warn) say(warn.key, warn.vars);
    let outcome;
    if (command === 'resume') {
      const checks = Object.fromEntries(STEPS.map((id) => [id, async () => (await STEP_TABLE[id].check(ctx)).ok]));
      const r = await resume(ctx.state, checks);
      deps.writeState(r.state);
      if (r.next === null) return { ok: true, key: 'setup.walkComplete', findings: [] };
      return { ok: true, key: 'setup.resumeAt', findings: [], vars: { step: r.next } };
    }
    if (command === 'renew-token' || command === 'rotate') {
      outcome = await (command === 'rotate' ? rotate(ctx) : renewToken(ctx));
      deps.writeState(ctx.state);
      return outcome;
    }
    const step = STEP_TABLE[command];
    if (!parsed.check) {
      step.validate?.(ctx);
      await step.action?.(ctx);
    }
    outcome = await step.check(ctx);
    if (outcome.ok) ctx.state = markPassed(ctx.state, command, `${command}-check`, deps.now());
    deps.writeState(ctx.state);
    return outcome;
  };
  try {
    const outcome = await deps.withLock(work);
    // a step's notes (selfhost-install-path D3, D5) follow its own command, `resume` takes golive's only; they run after the lock is
    // released (the plugin note reads the network) and a failed note is dropped, so a note never changes the exit.
    // `resume` is the walk's status output, so it carries the contact form's note
    let notes = [];
    const noted = command === 'resume' ? golive : STEP_TABLE[command];
    if (noted?.notes) {
      try {
        notes = await noted.notes(ctx);
      } catch {
        notes = [];
      }
    }
    for (const x of outcome.findings ?? []) say(x.key, x.vars ?? {});
    // a failed check's key is its first finding's key, already said with its values: say it once, not again bare
    if (!(outcome.findings ?? []).some((x) => x.key === outcome.key)) say(outcome.key, outcome.vars ?? {});
    for (const x of notes) say(x.key, x.vars ?? {});
    return finish(command, outcome.ok ? EXIT.OK : (outcome.exit ?? EXIT.FAILED), outcome.key);
  } catch (e) {
    const f = toFinding(e);
    // what the step changed before it stopped is kept (ids, answers), never a value
    if (ctx.state) {
      try {
        deps.writeState(ctx.state);
      } catch {
        /* the state stays as it was */
      }
    }
    say(f.key, f.vars);
    return finish(command, f.exit, f.key);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const step = COMMANDS.includes(process.argv[2]) ? process.argv[2] : 'setup';
  // SIGTERM too: stopping a background run sends it (selfhost-github-app-setup, round 5); the state was written at
  // each conversion and installation, so a stop between them still names the App
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => {
      console.log(resultLine(step, EXIT.INTERRUPTED, 'setup.interrupted'));
      process.exit(EXIT.INTERRUPTED);
    });
  }
  // every line printed as it is made (D2a), so a step that waits shows its page address at once
  const r = await main(process.argv.slice(2), defaultDeps(), { onLine: (l) => console.log(l) });
  process.exit(r.code);
}
