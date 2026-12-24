#!/usr/bin/env node
/**
 * `npm run site:language` — the switch of a second language in code (`site-second-language-guided`, design D6, D7).
 *
 *   npm run site:language -- status [<locale>]   read-only: prepared or not, on or off, what would show unfinished
 *   npm run site:language -- enable <locale>     switches a prepared language on: berlo.json and the locale file
 *   npm run site:language -- sync                re-renders only the locale file from berlo.json
 *
 * `--lang hu|en` sets the language of the sentences (Hungarian by default). Every person-facing line is a key of the
 * `setup` catalogue namespace; the last line is the walk's result line (`{step, exit, key}`). Lines that start with
 * `  | ` are a gate's own output, quoted.
 *
 * - It writes two files at most, `berlo.json` and `src/tenant/nyelvek.ts`, never the rest of the tenant layer, and on
 *   any failure after the first write both get their bytes back.
 * - It records nothing in git, uploads and deploys nothing, and does not write the provisioner's ledger.
 * - The store is the one `check:locale-content` reads (`chooseStore`), opened for reading only. A credential is never
 *   printed.
 *
 * Exit codes (C11 `cli`): 0 done, 1 a store or network failure, 2 usage or configuration, 3 `gh` is needed and not
 * installed, 4 refused on purpose, 6 `gh` is not signed in, 130 interrupted.
 *
 * ⚠ The modules of `src/` are imported when a command needs them, not at the top: they load the locale file, and
 * `sync` is the way out of a hand edit of that file.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

import { renderelMind } from '../berlo/init.mjs';
import { BerloLeiro, ellenoriz } from '../berlo/leiro.mjs';
import { EXIT } from '../studio-admin/exit.mjs';
import { msg } from '../studio-admin/messages.mjs';
import { tokenShapedArg } from '../studio-admin/store-env.mjs';
import { resultLine } from './check-step.mjs';
import { run, toolCommand } from './spawn.mjs';
import { readState } from './state.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DESCRIPTOR_FILE = 'berlo.json';
const LOCALE_FILE = 'src/tenant/nyelvek.ts';

export const COMMANDS = Object.freeze(['status', 'enable', 'sync']);
/** The languages that can be switched on: the descriptor's enum without the base (its first value). */
const SWITCHABLE = Object.freeze(BerloLeiro.shape.locales.element.options.slice(1));

/** A command that ends here: the exit code, the sentence's key and variables, and a gate's lines to quote. */
class Stop extends Error {
  constructor(exit, key, vars = {}, output = []) {
    super(`[site-language] ${key}`);
    this.exit = exit;
    this.key = key;
    this.vars = vars;
    this.output = output;
  }
}

/** `{command, locale, lang}`; throws `Stop` (usage) on anything else. A refusal never echoes an argument. */
export function parseArgs(argv) {
  if (tokenShapedArg(argv)) throw new Stop(EXIT.USAGE, 'setup.secretOnArgv');
  const usage = () => new Stop(EXIT.USAGE, 'setup.siteLanguageUsage');
  const rest = [...argv];
  let lang = 'hu';
  const at = rest.indexOf('--lang');
  if (at >= 0) {
    lang = rest[at + 1];
    if (lang !== 'hu' && lang !== 'en') throw usage();
    rest.splice(at, 2);
  }
  const [command, locale, ...more] = rest;
  if (!COMMANDS.includes(command) || more.length > 0) throw usage();
  if (command === 'enable' && locale === undefined) throw usage();
  if (command === 'sync' && locale !== undefined) throw usage();
  return { command, locale, lang };
}

/* ── THE TREE ──────────────────────────────────────────────────────────────────────────────── */

function readDescriptor(deps) {
  const bytes = deps.read(DESCRIPTOR_FILE);
  try {
    const descriptor = JSON.parse(bytes.toString('utf8'));
    if (!Array.isArray(descriptor.locales) || descriptor.locales.length === 0) throw new Error('no locales');
    return { text: bytes.toString('utf8'), descriptor };
  } catch {
    throw new Stop(EXIT.USAGE, 'setup.descriptorUnreadable');
  }
}

/** The tuple of the generated locale file, or null when it cannot be read from it. */
async function routedLocales(deps) {
  const { generatedLocales } = await import('../check-locale-content.mjs');
  const bytes = deps.read(LOCALE_FILE);
  return bytes === null ? null : generatedLocales(bytes.toString('utf8'));
}

/** The descriptor's text with `locales` replaced, everything else byte for byte where the file's shape allows it. */
export function withLocales(text, locales) {
  const wanted = { ...JSON.parse(text), locales };
  const found = /^([ \t]*)("locales"\s*:\s*)\[[^[\]]*\]/m.exec(text) ?? /()("locales"\s*:\s*)\[[^[\]]*\]/.exec(text);
  if (found) {
    const [whole, indent, name] = found;
    const items = locales.map((l) => JSON.stringify(l));
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const itemIndent = /\[\r?\n([ \t]*)/.exec(whole)?.[1];
    const list = itemIndent === undefined ? `[${items.join(', ')}]` : `[${eol}${items.map((i) => `${itemIndent}${i}`).join(`,${eol}`)}${eol}${indent}]`;
    const next = text.replace(whole, () => `${indent}${name}${list}`);
    if (isDeepStrictEqual(JSON.parse(next), wanted)) return next;
  }
  return `${JSON.stringify(wanted, null, 2)}\n`;
}

async function refuseDirty(deps) {
  for (const file of [DESCRIPTOR_FILE, LOCALE_FILE]) {
    const out = await deps.git(['status', '--porcelain', '--', file]);
    if (out.code !== 0) throw new Stop(EXIT.FAILED, 'setup.stepFailed');
    if (String(out.stdout).trim() !== '') throw new Stop(EXIT.REFUSED, 'setup.siteLanguageDirty', { file });
  }
}

function refuseDescriptor(deps, descriptor) {
  const faults = deps.validate(descriptor);
  if (faults.length === 0) return;
  // `ellenoriz` answers `<field>: <why>`; the sentence names the fields
  const field = [...new Set(faults.map((f) => String(f).split(':')[0]))].join(', ');
  throw new Stop(EXIT.REFUSED, 'setup.siteLanguageDescriptorRefused', { field });
}

function rendered(deps, descriptor) {
  const text = deps.render(descriptor);
  if (typeof text !== 'string') throw new Stop(EXIT.FAILED, 'setup.stepFailed');
  return text;
}

const errorLines = (result) => result.lines.filter((l) => l.level === 'ERROR').map((l) => `[check:locale-content] ${l.level} ${l.text}`);

/** Set while files are being replaced, so an interrupt puts them back too. */
let pendingRestore = null;

/** Writes the files, then runs the gate; any failure after the first write puts every file back. */
async function writeThenCheck(deps, files) {
  const before = files.map(([rel]) => [rel, deps.read(rel)]);
  const restore = () => {
    for (const [rel, bytes] of before) deps.write(rel, bytes);
  };
  pendingRestore = restore;
  try {
    for (const [rel, text] of files) deps.write(rel, text);
    const result = await deps.gate();
    if (result.exit !== 0) throw new Stop(EXIT.FAILED, 'setup.siteLanguageGateFailed', {}, errorLines(result));
  } catch (e) {
    restore();
    throw e;
  } finally {
    pendingRestore = null;
  }
}

/* ── THE STORE ─────────────────────────────────────────────────────────────────────────────── */

/** Why a store could not be opened, as an exit code and a sentence. */
function storeStop(reason) {
  if (reason === 'gh-missing') return new Stop(EXIT.UNAVAILABLE, 'setup.siteLanguageGhMissing');
  if (reason === 'gh-not-signed-in') return new Stop(EXIT.SIGN_IN_REQUIRED, 'setup.siteLanguageSignIn');
  if (reason === 'gh-failed' || reason === 'open-failed') return new Stop(EXIT.FAILED, 'setup.siteLanguageStoreFailed');
  // no store setting at all, or a half-set one: a configuration error
  return new Stop(EXIT.USAGE, 'setup.siteLanguageNoStore');
}

/** The store `check:locale-content` would read, opened for reading. */
async function openStore(deps) {
  const { chooseStore, openReader } = await import('../check-locale-content-store.mjs');
  let setupState;
  try {
    setupState = deps.readState();
  } catch {
    throw new Stop(EXIT.USAGE, 'setup.stateUnreadable');
  }
  const chosen = chooseStore({ env: deps.env, setupState, root: deps.root });
  if (chosen.choice === 'none') throw storeStop(chosen.reason);
  const opened = await openReader(chosen, { env: deps.env, root: deps.root, deps: { gh: deps.gh } });
  if (!opened.ok) throw storeStop(opened.reason);
  return { ...opened, choice: chosen.choice, why: chosen.why };
}

/** Runs store reads; a failed one is one sentence, never the error's text (it may quote a remote body). */
async function reading(fn) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Stop) throw e;
    throw new Stop(EXIT.FAILED, 'setup.siteLanguageStoreFailed');
  }
}

/** `none` | `prepared` | `differs` (the base landing changed since) | `incomplete`. */
function stateOf(readiness) {
  if (readiness.landing === 'missing' && readiness.nav === 'missing') return 'none';
  if (readiness.landing !== 'published' || readiness.nav !== 'ok') return 'incomplete';
  if (readiness.landingStructure === 'same') return 'prepared';
  return readiness.landingStructure === 'differs' ? 'differs' : 'incomplete';
}

/** The company context of the legal pages, as the Studio's deployment resolves it (both hosting lines run on Vercel). */
async function treeLegalContext(store) {
  const [{ berlo }, { readCeg }, { cegNezet, nyilvanosNezet }, { demoCegAktiv }, { buildLegalContext }] = await Promise.all([
    import('../../src/tenant/index.ts'),
    import('../../src/lib/oldal/read.ts'),
    import('../../src/lib/oldal/ceg-nezet.ts'),
    import('../../src/lib/demo-ceg.ts'),
    import('../../src/lib/legal-pages/context-build.ts'),
  ]);
  const ceg = await readCeg(store);
  // the catalogue's lines (`llms`, the description) are no part of a legal page
  const base = { ...berlo.org, ...berlo.geo, llmsIntro: {}, llmsServices: [], metaDescription: {} };
  return buildLegalContext({ view: nyilvanosNezet(cegNezet(base, ceg), demoCegAktiv()), ceg, host: 'vercel' });
}

/* ── STATUS ────────────────────────────────────────────────────────────────────────────────── */

// Control characters (ANSI escapes included) are dropped before the whitespace is folded: a text of the store
// reaches the person's terminal here.
export const oneLine = (s) =>
  String(s)
    .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|\u001b./g, '')
    .replace(/\s+/g, ' ')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .trim();

/** What the privacy link of the new landing waits for, one sentence key per kind of notice. */
async function privacyWaysOut(deps, store, locale, base, targets, on) {
  const [{ documentKey }, { parsePageDocument }, { olvasPublikalt }, { isGeneratedNotice }] = await Promise.all([
    import('../../src/lib/blocks/document-key.ts'),
    import('../../src/lib/blocks/parse-page.ts'),
    import('../../src/lib/studio/lap-mentes.ts'),
    import('../../src/lib/studio/site-language.ts'),
  ]);
  const keys = new Set();
  let context = null;
  for (const target of targets) {
    const variant = await store.read(documentKey(target, locale));
    let hidden = false;
    try {
      hidden = variant !== null && parsePageDocument(variant.bytes).publishAt === null;
    } catch {
      hidden = false;
    }
    if (hidden) {
      keys.add(on ? 'setup.siteLanguagePrivacyHiddenOn' : 'setup.siteLanguagePrivacyHiddenOff');
      continue;
    }
    context ??= await deps.legalContext(store);
    const notice = await olvasPublikalt(store, target, base);
    // anything that is not the generator's own text is the firm's wording (the protected reading)
    keys.add(notice !== null && isGeneratedNotice(notice, context, base) ? 'setup.siteLanguagePrivacyLink' : 'setup.siteLanguageOwnNotice');
  }
  return [...keys];
}

/** The menu entries and links without a page, and the privacy-link hold. Returns whether the language is live-ready. */
async function sayUnfinished(deps, store, say, { locale, base, on, judgeLive }) {
  const [{ LANDING_PATH, documentKey }, { parsePageDocument }, { validateNavDocument }, { liveReady, unfinishedFor }] = await Promise.all([
    import('../../src/lib/blocks/document-key.ts'),
    import('../../src/lib/blocks/parse-page.ts'),
    import('../../src/lib/nav/nav-model.ts'),
    import('../../src/lib/studio/site-language.ts'),
  ]);
  const landing = parsePageDocument((await store.read(documentKey(LANDING_PATH, locale))).bytes);
  const menuKey = `nav.${locale}.json`;
  const menu = validateNavDocument(JSON.parse(new TextDecoder().decode((await store.read(menuKey)).bytes)), menuKey, { tolerant: true });
  const unfinished = await unfinishedFor(store, locale, landing, menu, base);
  if (unfinished.menuEntries.length > 0) say('setup.siteLanguageUnlinked', { labels: unfinished.menuEntries.map((e) => oneLine(e.label)).join(', ') });
  if (unfinished.links.length > 0) say('setup.siteLanguageLinks', { links: unfinished.links.map((l) => oneLine(l.href)).join(', ') });
  if (!judgeLive) return null;
  if (liveReady(unfinished)) {
    say('setup.siteLanguageLiveReady');
    return true;
  }
  say('setup.siteLanguageNotLiveReady');
  for (const key of await privacyWaysOut(deps, store, locale, base, unfinished.privacyTargets, on)) say(key);
  return false;
}

const STATE_KEYS = Object.freeze({
  none: 'setup.siteLanguageStatusNotPrepared',
  prepared: 'setup.siteLanguageStatusPrepared',
  differs: 'setup.siteLanguageLandingDiffers',
  incomplete: 'setup.siteLanguageStatusIncomplete',
});

/** One language's status; returns the key of the result line. */
async function statusOf(deps, store, say, { locale, base, on }) {
  const { localeReadiness } = await import('../../src/lib/site-language/readiness.ts');
  const readiness = await localeReadiness(async (key) => (await store.read(key))?.bytes ?? null, locale, base);
  const state = stateOf(readiness);
  let key = STATE_KEYS[state];
  if (on) {
    key = 'setup.siteLanguageStatusOn';
    say(key);
    if (state === 'differs') say(STATE_KEYS.differs);
    else if (state !== 'prepared') {
      key = STATE_KEYS.incomplete;
      say(key);
    }
  } else {
    say(key);
  }
  if (state === 'none' && !on) return key;
  if (readiness.frame === 'inherited') say('setup.siteLanguageFrameInherited');
  if (readiness.landing !== 'published' || (readiness.nav !== 'ok' && readiness.nav !== 'out-of-step')) return key;
  const judgeLive = state === 'prepared' || (on && readiness.nav === 'ok');
  const ready = await sayUnfinished(deps, store, say, { locale, base, on, judgeLive });
  if (ready === null) return key;
  return ready ? 'setup.siteLanguageLiveReady' : 'setup.siteLanguageNotLiveReady';
}

/* ── THE COMMANDS ──────────────────────────────────────────────────────────────────────────── */

async function status(deps, { locale }, sayFor) {
  const { descriptor } = readDescriptor(deps);
  const base = descriptor.locales[0];
  const routed = await routedLocales(deps);
  const differ = !isDeepStrictEqual(routed, descriptor.locales);
  if (differ) sayFor(SWITCHABLE[0])('setup.siteLanguageListsDiffer');
  const { store } = await openStore(deps);
  let key = null;
  for (const l of locale === undefined ? SWITCHABLE : [locale]) {
    key = await reading(() => statusOf(deps, store, sayFor(l), { locale: l, base, on: descriptor.locales.includes(l) }));
  }
  return { key: differ ? 'setup.siteLanguageListsDiffer' : key };
}

async function enable(deps, { locale }, sayFor) {
  const say = sayFor(locale);
  const { text, descriptor } = readDescriptor(deps);
  const base = descriptor.locales[0];
  if (!isDeepStrictEqual(await routedLocales(deps), descriptor.locales)) throw new Stop(EXIT.REFUSED, 'setup.siteLanguageListsDiffer');
  if (descriptor.locales.includes(locale)) throw new Stop(EXIT.REFUSED, 'setup.siteLanguageAlreadyOn');
  await refuseDirty(deps);

  const opened = await openStore(deps);
  const next = { ...descriptor, locales: [...descriptor.locales, locale] };
  await reading(async () => {
    const [{ localeReadiness }, { checkLocaleContent }] = await Promise.all([import('../../src/lib/site-language/readiness.ts'), import('../check-locale-content.mjs')]);
    const state = stateOf(await localeReadiness(opened.read, locale, base));
    if (state === 'prepared') return;
    if (state === 'differs') throw new Stop(EXIT.REFUSED, 'setup.siteLanguageLandingDiffers');
    // the gate's own lines on the list this call would write
    const gate = await checkLocaleContent({ descriptorLocales: next.locales, generatedLocales: next.locales, resolveStore: async () => opened });
    throw new Stop(EXIT.REFUSED, 'setup.siteLanguageNotPrepared', {}, errorLines(gate));
  });
  refuseDescriptor(deps, next);
  // both contents are built before the first write
  await writeThenCheck(deps, [
    [DESCRIPTOR_FILE, withLocales(text, next.locales)],
    [LOCALE_FILE, rendered(deps, next)],
  ]);
  say('setup.siteLanguageEnabled', { files: `${DESCRIPTOR_FILE}, ${LOCALE_FILE}` });
  return { key: 'setup.siteLanguageEnabled' };
}

async function sync(deps, _args, sayFor) {
  const { descriptor } = readDescriptor(deps);
  const base = descriptor.locales[0];
  await refuseDirty(deps);
  refuseDescriptor(deps, descriptor);
  const named = descriptor.locales.slice(1);
  if (named.length > 0) {
    const routed = (await routedLocales(deps)) ?? [];
    const opened = await openStore(deps);
    await reading(async () => {
      const { localeReadiness } = await import('../../src/lib/site-language/readiness.ts');
      for (const locale of named) {
        const state = stateOf(await localeReadiness(opened.read, locale, base));
        // a language the code routes already may differ from the base for a while (design D5); one being switched on may not
        if (state === 'prepared' || (state === 'differs' && routed.includes(locale))) continue;
        throw new Stop(EXIT.REFUSED, state === 'differs' ? 'setup.siteLanguageLandingDiffers' : 'setup.siteLanguageNotPrepared', { locale });
      }
    });
  }
  await writeThenCheck(deps, [[LOCALE_FILE, rendered(deps, descriptor)]]);
  sayFor(SWITCHABLE[0])('setup.siteLanguageSynced', { file: LOCALE_FILE });
  return { key: 'setup.siteLanguageSynced' };
}

const TABLE = Object.freeze({ status, enable, sync });

/** The real tree, git, gate and renderer. A test replaces what it needs. */
export function defaultDeps({ root = ROOT, env = process.env } = {}) {
  const deps = {
    root,
    env,
    /** A file of the tree as bytes, or null when it is not there. */
    read: (rel) => {
      try {
        return readFileSync(path.join(deps.root, rel));
      } catch (e) {
        if (e.code === 'ENOENT') return null;
        throw e;
      }
    },
    write: (rel, data) => writeFileSync(path.join(deps.root, rel), data),
    git: async (args) => {
      const c = toolCommand('git', args, { env: deps.env });
      if (!c.file) throw new Stop(EXIT.FAILED, 'setup.gitMissing');
      return run(c.file, c.args, { env: c.env, cwd: deps.root });
    },
    readState: () => readState(deps.root),
    /** `gh` for the store chooser; absent, the gate's own runner. */
    gh: undefined,
    gate: async () => {
      const { runGate } = await import('../check-locale-content.mjs');
      return runGate({ root: deps.root, env: deps.env, deps: { readState: deps.readState, gh: deps.gh } });
    },
    validate: (descriptor) => ellenoriz(descriptor, { alap: deps.root }),
    /** The one file of the tenant layer this script writes. */
    render: (descriptor) => renderelMind(descriptor, { alap: deps.root }).find((f) => f.ut === LOCALE_FILE)?.tartalom,
    legalContext: treeLegalContext,
  };
  return deps;
}

/** Runs one command. Returns `{code, lines}`: the person-facing lines and, last, the result line. */
export async function main(argv, deps = defaultDeps()) {
  const lines = [];
  const add = (line) => {
    lines[lines.length] = line;
  };
  let lang = 'hu';
  let command = COMMANDS.includes(argv[0]) ? argv[0] : 'usage';
  const sentence = (key, vars = {}) => msg(key.replace(/^setup\./, ''), vars, lang, 'setup');
  const languageName = (locale) => sentence(`siteLanguageName${locale[0].toUpperCase()}${locale.slice(1)}`);
  /** `say` for one language: `{language}` is its name from the catalogue. */
  const sayFor = (locale) => (key, vars = {}) => add(sentence(key, { language: languageName(locale), ...vars }));
  const finish = (exit, key) => {
    add(resultLine(`site-language-${command}`, exit, key));
    return { code: exit, lines };
  };
  try {
    const langAt = argv.indexOf('--lang');
    if (langAt >= 0 && argv[langAt + 1] === 'en') lang = 'en';
    const args = parseArgs(argv);
    command = args.command;
    if (args.locale !== undefined && !SWITCHABLE.includes(args.locale)) {
      throw new Stop(EXIT.USAGE, 'setup.siteLanguageUnsupported', { allowed: SWITCHABLE.map((l) => `${languageName(l)} (${l})`).join(', ') });
    }
    const outcome = await TABLE[command](deps, args, sayFor);
    return finish(EXIT.OK, outcome.key);
  } catch (e) {
    const stop = e instanceof Stop ? e : new Stop(EXIT.FAILED, 'setup.stepFailed');
    // a stopped command names the language it was about, the only one there is to switch today
    const about = SWITCHABLE.find((l) => argv.includes(l)) ?? stop.vars.locale ?? SWITCHABLE[0];
    for (const l of stop.output) add(`  | ${l}`);
    sayFor(about)(stop.key, stop.vars);
    return finish(stop.exit, stop.key);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const command = COMMANDS.includes(process.argv[2]) ? process.argv[2] : 'usage';
  process.on('SIGINT', () => {
    pendingRestore?.();
    const lang = process.argv[process.argv.indexOf('--lang') + 1] === 'en' && process.argv.includes('--lang') ? 'en' : 'hu';
    console.log(msg('interrupted', {}, lang, 'setup'));
    console.log(resultLine(`site-language-${command}`, EXIT.INTERRUPTED, 'setup.interrupted'));
    process.exit(EXIT.INTERRUPTED);
  });
  const r = await main(process.argv.slice(2));
  for (const l of r.lines) console.log(l);
  process.exit(r.code);
}
