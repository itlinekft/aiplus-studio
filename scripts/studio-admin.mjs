#!/usr/bin/env node
/**
 * SZERKESZTŐ-JELSZÓ ÉS AGENT-KULCS SÁVON KÍVÜL — `studio-password-login` 2.1–2.5, D5;
 * `first-tenant-fixes` 5.4, D10.
 *
 *     npm run studio:admin -- jelszo --env-file <fájl> --email <cím>
 *     npm run studio:admin -- kulcs --env-file <fájl> --email <cím> --nap <1–30>
 *     npm run studio:admin -- kulcs-vissza --env-file <fájl> --email <cím> [--id <kulcs-azonosító>]
 *     npm run studio:admin -- seed-content --env-file <fájl> [--locales hu,en] [--if-empty]
 *     npm run studio:admin -- first-admin --env-file <fájl> --email <cím> --name <név>
 *     npm run studio:admin -- invite-editor --env-file <fájl> --email <cím> --name <név> --studio-host <gépnév> [--role <szerep>]
 *     npm run studio:admin -- revoke-editor --env-file <fájl> --email <cím>
 *     npm run studio:admin -- restore-editor --env-file <fájl> --email <cím> --studio-host <gépnév>
 *
 * ## Editors after the first
 *
 * `invite-editor`, `revoke-editor` and `restore-editor` are the shipped path to add, revoke and restore an editor
 * (logic in `scripts/studio-admin/editor-access.mjs`). An invitation's link is opened in the operator's browser and
 * never printed; the operator passes it on. The last active admin cannot be revoked.
 *
 * ## The own line (studio-self-host-mode D6, D8)
 *
 * `seed-content` and `first-admin` let a site outside the provisioner seed its content repo and create
 * its first editor (logic in `scripts/studio-admin/`). Every command takes the store's access from an
 * env file (`--env-file`), handled per aiplus-secret-store v2 rules 5, 6 and 8: a checked read, the
 * placeholder check, the values passed to the store as an object, never into `process.env`, and the
 * store built uncached. Exit codes (aiplus-exit-codes v1, cli): 0 OK, 1 FAILED (a store or network
 * failure only), 2 USAGE (every usage or config error), 4 REFUSED (a refusal by the store's state:
 * `first-admin` / `seed-content` on a store that holds their file, an empty repo, a revoked editor),
 * 130 INTERRUPTED.
 *
 * ## Without a file: `--store-env` and `first-admin --invite` (studio-self-host-setup D3)
 *
 * `--store-env` takes the store settings and the token from this process's environment, as the setup walk passes
 * them (`scripts/setup/spawn.mjs`, `childEnv('studioAdmin')`): read once, deleted from `process.env`, never printed,
 * refused together with `--env-file`. Every command takes it the same way. An argument shaped like a token is
 * refused before anything else. `first-admin --invite --studio-host <host>` writes an invited admin (the hash, one
 * use and expiry of `meghivo.ts`; `scripts/studio-admin/invite.mjs`) instead of reading a password, or re-issues the
 * invitation of a list that holds only that invited admin, and opens the link with the setup's opener. The link is
 * never printed: when the opener fails, the command stops with exit 1 and its way out.
 *
 * ## Az agent-kulcs (`kulcs`, `kulcs-vissza`)
 *
 * A `kulcs` egy LÉTEZŐ, nem visszavont szerkesztőnek ad agent-kulcsot (`issueSecret`), legfeljebb
 * 30 napra. Az értéket EGYSZER írja ki, a tárba csak a hash kerül, egy commitban; a kimenet egy
 * `[studio.audit]` sort is ír (érték nélkül). A `kulcs-vissza` egy kulcsot (`--id`) vagy a szerkesztő
 * MINDEN élő kulcsát visszavonja (`revokedAt`); a szerkesztő aktív marad. Ugyanaz a cél-tár szabály
 * áll, mint a jelszónál: a tárat ki kell mondani, a generált tükör tilos.
 *
 * ⚠ A `--` KÖTELEZŐ: nélküle az npm a `--email`-t a SAJÁT konfigurációjaként nyeli el.
 *
 * ## Miért script, és miért nem felület
 *
 * A referencia (a referencia-oldal kód-repójának `scripts/studio-admin.mjs`-e) ezt mérte és döntötte el: egy
 * hálózat felől elérhető jelszó-beállító vagy admin-létrehozó út ÖRÖKRE ott állna, miközben
 * ritkán kell. A jelszót az operátor állítja, a telepítés környezetéhez hozzáféréssel, és
 * a nyoma a tár-commit. Elfelejtett jelszóra ugyanez a parancs; emlékeztető levél nincs.
 *
 * ## ⚠⚠ A JELSZÓT AZ EMBER GÉPELI, ÉS SEHOL NEM JELENIK MEG
 *
 *   • nem parancssori kapcsoló — az `argv` a `ps aux`-ban és a shell-historyban látszik;
 *   • nem környezeti változó — ez ELTÉRÉS a referenciától, szándékosan: egy
 *     `STUDIO_ADMIN_PASSWORD=… npm run …` sor ugyanúgy a historyba kerül;
 *   • terminálon NÉMA a bemenet (a visszhang elnyomva) — ez is eltérés: a referencia
 *     látható sort olvas, azzal az indokkal, hogy a nyers TTY-mód csővezetéken elhasal. Ez
 *     az érv a csővezetékre áll, a terminálra nem, ezért itt a kettő külön ágon megy;
 *   • a script NEM GENERÁL jelszót és NEM ÍR KI egyet sem. Üres bemenetre megáll.
 * A `studio-admin.test.ts` ezt FUTTATVA méri, nem a forrás olvasásával.
 *
 * ## ⚠ A cél-tárat KI KELL MONDANI
 *
 * A tár-feloldás hiányzó `STUDIO_CONTENT_BACKEND` mellett a `file` ágra, és a `content/`
 * könyvtárra esik vissza. EBBEN a repóban az a GENERÁLT TÜKÖR (`scripts/content-sync.mjs`):
 * oda írni egy jelszót annyi, mint egy olyan fájlba írni, amit a következő szinkron
 * felülír, és amit a telepítés soha nem olvas. Ezért a script mindkettőt MEGKÖVETELI, és a
 * tükröt kifejezetten elutasítja.
 *
 *   git-tár (a telepítésé): az env fájlban (0600) STUDIO_CONTENT_BACKEND=git, STUDIO_CONTENT_REPO,
 *                           STUDIO_CONTENT_BRANCH és a hitelesítés (STUDIO_CONTENT_GITHUB_TOKEN)
 *   lemez (a tár-repó egy klónja): STUDIO_CONTENT_BACKEND=file, STUDIO_CONTENT_DIR=<klón>/content
 *   ⚠ A lemez-ágon a változást KÉZZEL kell commitolni és feltolni.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createEditorStore } from '../src/lib/studio/editors/store.ts';
import { jelszotAllit, azonosCim } from '../src/lib/studio/editors/jelszo-allitas.ts';
import { hashNewPassword, WeakPasswordError, PASSWORD_LIMITS } from '../src/lib/studio/password.ts';
import { issueSecret, revokeSecret } from '../src/lib/studio/editors/operations.ts';
import { createMemoryAuditBackend } from '../src/lib/studio/audit/backend-memory.ts';
import { AdminError, EXIT } from './studio-admin/exit.mjs';
import { IntakeRefused, readEnvFile, scrubWith, secretFlagIn } from './studio-admin/secret-intake.mjs';
import { msg } from './studio-admin/messages.mjs';
import { storeFromEnv } from './studio-admin/store.mjs';
import { resolveLocales, seedContent } from './studio-admin/seed.mjs';
import { firstAdmin } from './studio-admin/first-admin.mjs';
import { INVITE_DAYS, inviteFirstAdmin, inviteLink, newInviteToken, studioHostOrNull } from './studio-admin/invite.mjs';
import { inviteInList, restoreInList, revokeInList, roleOrRefuse } from './studio-admin/editor-access.mjs';
import { meghivoHash } from '../src/lib/studio/meghivo.ts';
import { EditorStoreMissingError } from '../src/lib/studio/editors/store.ts';
import { randomUUID } from 'node:crypto';
import { takeStoreEnv, tokenShapedArg } from './studio-admin/store-env.mjs';
import { openUrl } from './setup/spawn.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TUKOR = path.join(ROOT, 'content');

const KULCS_MAX_NAP = 30;

const SUGO = `
${msg('usage', { max: KULCS_MAX_NAP, min: PASSWORD_LIMITS.MIN_HOSSZ })}

${msg('usageStoreEnv')}
`;

/** Every usage or config error is 2 (C11 rule 1); a refusal by the store's state passes its code. */
function hiba(uzenet, code = EXIT.USAGE) {
  console.error(`\n✗ ${uzenet}\n`);
  process.exit(code);
}

/** The flags whose value would be a secret on the command line (C6 rule 7). */
const SECRET_FLAGS = ['--jelszo', '--password', '--pass', '--token', '--pat', '--github-token', '--secret'];

/* ───────────────────────────── parancssor ───────────────────────────── */

function kapcsolok(argv) {
  const ki = { parancs: '', email: '', nap: '', id: '', envFile: '', name: '', locales: '', ifEmpty: false, storeEnv: false, invite: false, studioHost: null, role: null, help: false };
  // ⚠ FIRST of all a token-shaped value, under any flag or none (C6 rule 7); its position only, never the value.
  const tokenAt = tokenShapedArg(argv);
  if (tokenAt) hiba(msg('tokenOnArgv', { index: tokenAt }));
  // ⚠ FIRST the secret flags (C6 rule 7): the value is already in `argv` even if the command is otherwise wrong.
  const titkos = secretFlagIn(argv, SECRET_FLAGS.filter((f) => !/jelszo|password|pass$/.test(f)));
  if (titkos) hiba(msg('secretOnArgv', { flag: titkos }));
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    // ⚠ FIRST the password flag: the password is already in `argv` even if the command is otherwise wrong, so this
    // refusal comes before every other error. It names the flag's canonical form, never what was typed (a `=value`).
    const jelszoKapcsolo = /^--?(jelszo|password|pass)\b/i.exec(a);
    if (jelszoKapcsolo) hiba(msg('secretOnArgv', { flag: `--${jelszoKapcsolo[1].toLowerCase()}` }));
    if (a === '--help' || a === '-h') ki.help = true;
    else if (a === '--email') ki.email = String(argv[++i] ?? '').trim();
    else if (a === '--nap') ki.nap = String(argv[++i] ?? '').trim();
    else if (a === '--id') ki.id = String(argv[++i] ?? '').trim();
    else if (a === '--env-file') ki.envFile = String(argv[++i] ?? '').trim();
    else if (a === '--name') ki.name = String(argv[++i] ?? '').trim();
    else if (a === '--locales') ki.locales = String(argv[++i] ?? '').trim();
    else if (a === '--store-env') ki.storeEnv = true;
    else if (a === '--if-empty') ki.ifEmpty = true;
    else if (a === '--invite') ki.invite = true;
    else if (a === '--studio-host') ki.studioHost = String(argv[++i] ?? '');
    else if (a === '--role') ki.role = String(argv[++i] ?? '');
    else if (!a.startsWith('-') && ki.parancs === '') ki.parancs = a;
    else hiba(`${msg('flagUnknown', { index: i + 1 })}\n${SUGO}`);
  }
  return ki;
}

/* ─────────────────────────────── a cél-tár ─────────────────────────────── */

/**
 * The target store from the env file (C6 rules 5, 6, 8). Returns `{store, tar, branch, values}`; `values`
 * are the file's values, kept only to scrub them from an error before it is printed.
 */
function celTar(envFile, storeEnv) {
  if (storeEnv && envFile) hiba(msg('storeEnvWithEnvFile'));
  if (!envFile && !storeEnv) hiba(msg('envFileNeeded'));
  let env;
  if (storeEnv) {
    // read once and deleted from process.env in the same call (C6 rule 8); the values live in `env` only
    try {
      env = takeStoreEnv(process.env);
    } catch (e) {
      if (e instanceof IntakeRefused) hiba(msg('storeEnvUnusable', { reason: msg(`reason_${e.reason}`) }));
      throw e;
    }
  } else {
    try {
      const r = readEnvFile(path.resolve(process.cwd(), envFile));
      env = r.env;
      if (r.warning) console.error(`⚠ ${msg('envFileWidened', { oldMode: r.warning.oldMode })}`);
    } catch (e) {
      if (e instanceof IntakeRefused) hiba(msg('envFileUnusable', { reason: msg(`reason_${e.reason}`) }));
      throw e;
    }
  }
  try {
    const t = storeFromEnv(env, { repoRoot: ROOT });
    return { store: t.store, tar: t.describe, branch: t.branch, values: Object.values(env) };
  } catch (e) {
    if (e instanceof AdminError) hiba(e.message, e.code);
    throw e;
  }
}

/* ─────────────────────────────── a jelszó ─────────────────────────────── */

/**
 * NÉMA sor-olvasás terminálon. A visszhangot a nyers mód nyomja el; a Ctrl-C kilép, a
 * Backspace töröl. ⚠ Semmi nem íródik vissza — csillag sem, mert a hossz is információ.
 */
function nemaSor(kerdes) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stderr.write(kerdes);
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    let buf = '';
    const vege = () => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stderr.write('\n');
    };
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n' || ch === '\u0004') {
          vege();
          resolve(buf);
          return;
        }
        if (ch === '\u0003') {
          vege();
          process.exit(EXIT.INTERRUPTED);
        }
        if (ch === '\u007f' || ch === '\b') {
          buf = [...buf].slice(0, -1).join('');
          continue;
        }
        buf += ch;
      }
    };
    stdin.on('data', onData);
  });
}

/** Csővezeték: az ELSŐ sor, a záró `\r` nélkül. */
async function elsoSor() {
  let adat = '';
  for await (const chunk of process.stdin) adat += chunk;
  return (adat.split('\n')[0] ?? '').replace(/\r$/, '');
}

async function jelszoBeolvasasa() {
  if (process.stdin.isTTY) {
    const egy = await nemaSor(msg('newPasswordPrompt'));
    const ketto = await nemaSor(msg('passwordAgain'));
    // ⚠ Néma bemenetnél az elgépelés NEM látszik — a második kör ez ellen van, nem díszítés.
    if (egy !== ketto) hiba(msg('passwordMismatch'));
    return egy;
  }
  return elsoSor();
}

/* ──────────────────────────────── futás ──────────────────────────────── */

const ACCESS_COMMANDS = ['invite-editor', 'revoke-editor', 'restore-editor'];
const HOST_COMMANDS = ['invite-editor', 'restore-editor'];
const PARANCSOK = ['jelszo', 'kulcs', 'kulcs-vissza', 'seed-content', 'first-admin', ...ACCESS_COMMANDS];
const opt = kapcsolok(process.argv.slice(2));
if (opt.help || opt.parancs === '') {
  console.log(SUGO);
  process.exit(opt.help ? EXIT.OK : EXIT.USAGE);
}
if (!PARANCSOK.includes(opt.parancs)) hiba(`${msg('commandUnknown')}\n${SUGO}`);
if (opt.parancs !== 'seed-content' && !opt.email) hiba(msg('missingOption', { command: opt.parancs, option: '--email' }));
if ((opt.parancs === 'first-admin' || opt.parancs === 'invite-editor') && !opt.name) hiba(msg('missingOption', { command: opt.parancs, option: '--name' }));
if (opt.invite && opt.parancs !== 'first-admin') hiba(msg('inviteOnlyFirstAdmin'));
const takesHost = opt.invite || HOST_COMMANDS.includes(opt.parancs);
if (opt.studioHost !== null && !takesHost) hiba(msg('inviteOnlyFirstAdmin'));
if (opt.invite && !opt.studioHost) hiba(msg('missingOption', { command: 'first-admin --invite', option: '--studio-host' }));
if (HOST_COMMANDS.includes(opt.parancs) && !opt.studioHost) hiba(msg('missingOption', { command: opt.parancs, option: '--studio-host' }));
if (takesHost && studioHostOrNull(opt.studioHost) === null) hiba(msg('studioHostInvalid'));
if (opt.role !== null && opt.parancs !== 'invite-editor') hiba(msg('roleOnlyInviteEditor'));
const accessRole = opt.parancs === 'invite-editor' ? roleOrUsage(opt.role) : null;

/** `--role` checked before any store access: a usage error (2) names the allowed roles. */
function roleOrUsage(value) {
  try {
    return roleOrRefuse(value);
  } catch (e) {
    if (e instanceof AdminError) hiba(e.message, e.code);
    throw e;
  }
}

const cel = celTar(opt.envFile, opt.storeEnv);
const tar = cel.tar;
const editors = createEditorStore(cel.store);

/** A store or network failure: exit 1, the message scrubbed of every value the env file held. */
async function tarHibaval(fn) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AdminError) hiba(e.message, e.code);
    console.error(`\n✗ ${msg('storeFailed')}\n  (${scrubWith(cel.values, e?.message ?? e)})\n`);
    process.exit(EXIT.FAILED);
  }
}

if (opt.parancs === 'seed-content') {
  const locales = await tarHibaval(() => resolveLocales({ option: opt.locales, berloJsonPath: path.join(ROOT, 'berlo.json') }));
  const r = await tarHibaval(() => seedContent(cel.store, { seedDir: path.join(ROOT, 'seed'), locales, branch: cel.branch, berloJsonPath: path.join(ROOT, 'berlo.json'), ifEmpty: opt.ifEmpty }));
  if (r.skipped) process.exit(EXIT.OK);
  console.log(`\n✓ ${msg('seedDone', { count: r.count, locales: r.locales.join(', ') })}\n  ${tar}\n`);
  process.exit(EXIT.OK);
}

if (opt.parancs === 'first-admin') {
  if (opt.invite) await firstAdminMeghivo(opt);
  else await firstAdminParancs(opt);
  process.exit(EXIT.OK);
}

if (ACCESS_COMMANDS.includes(opt.parancs)) {
  await tarHibaval(() => editorAccess(opt));
  process.exit(EXIT.OK);
}

if (opt.parancs === 'kulcs' || opt.parancs === 'kulcs-vissza') {
  await tarHibaval(() => kulcsParancs(opt));
  process.exit(EXIT.OK);
}

// ⚠ A szerkesztőt a jelszó BEKÉRÉSE ELŐTT keressük: egy elgépelt címre ne gépeljen be
// senki jelszót feleslegesen (2.5 — nevesített hiba, nem néma sikertelenség).
const editor = (await tarHibaval(() => editors.list())).find((e) => azonosCim(e.email, opt.email));
if (editor === undefined) {
  hiba(msg('editorNotFound', { store: tar }));
}
if (editor.status === 'revoked') {
  hiba(msg('editorRevokedNoPassword', { id: editor.id }), EXIT.REFUSED);
}

const jelszo = await jelszoBeolvasasa();
// ⚠⚠ ÜRES bemenetre MEGÁLLUNK. Egy „akkor generálok egyet" ág pontosan az, amit a D5 tilt.
if (jelszo === '') hiba(msg('passwordEmpty'));

let hash;
try {
  hash = await hashNewPassword(jelszo, { email: editor.email, displayName: editor.displayName });
} catch (err) {
  if (err instanceof WeakPasswordError) {
    hiba(`${msg('passwordWeak')}\n  • ${err.problems.join('\n  • ')}`);
  }
  throw err;
}

const most = new Date();
const verzio = await tarHibaval(() =>
  editors.mutate(`studio:admin — jelszó beállítva: ${editor.id}`, (list) => jelszotAllit(list, editor.email, hash, most)),
);
const utana = await tarHibaval(() => editors.get(editor.id));

// A folyam-napló sora — ⚠ jelszó és hash NÉLKÜL.
console.log(`[studio.audit] ${most.toISOString()} human script editor.password editor/${editor.id}`);
console.log(
  `\n✓ ${msg('passwordSet', { name: editor.displayName, email: editor.email, store: tar, version: verzio.oid, from: editor.tokenVersion, to: utana?.tokenVersion ?? '?' })}\n`,
);
if (tar.startsWith('file')) console.log(`⚠ ${msg('fileStoreCommit')}\n`);

/* ──────────────────────────── az agent-kulcs ──────────────────────────── */

/**
 * The operator as the acting subject: an admin that exists only for this run, never written to the store.
 * Its name is what the audit entry and the `withAudit` record show.
 */
function operatorAlany() {
  return {
    editor: { id: 'studio-admin', kind: 'human', email: 'studio-admin@localhost', displayName: 'studio:admin (operátor)', role: 'admin', status: 'active', tokenVersion: 0, secrets: [] },
    origin: 'human',
  };
}

async function kulcsParancs(o) {
  const cel = (await editors.list()).find((e) => azonosCim(e.email, o.email));
  if (cel === undefined) hiba(msg('editorNotFound', { store: tar }));
  const deps = { editors, audit: { backend: createMemoryAuditBackend() } };
  const most = new Date();
  if (o.parancs === 'kulcs') {
    if (cel.status === 'revoked') hiba(msg('editorRevokedNoKey', { id: cel.id }), EXIT.REFUSED);
    const nap = Number(o.nap);
    if (!Number.isInteger(nap) || nap < 1 || nap > KULCS_MAX_NAP) hiba(msg('keyDaysInvalid', { max: KULCS_MAX_NAP }));
    const k = await issueSecret(operatorAlany(), cel.id, nap * 86_400, deps);
    console.log(`[studio.audit] ${most.toISOString()} human script secret.issue editor/${cel.id} secret/${k.id}`);
    console.log(
      `\n✓ ${msg('keyIssued', { name: cel.displayName, email: cel.email, store: tar, id: k.id, expires: k.expiresAt })}\n  ${k.value}\n`,
    );
  } else {
    const elo = cel.secrets.filter((x) => !x.revokedAt && (o.id === '' || x.id === o.id));
    if (o.id !== '' && elo.length === 0) hiba(msg('noLiveKeyWithId', { id: cel.id }));
    if (elo.length === 0) {
      console.log(`\n✓ ${msg('noLiveKey', { id: cel.id })}\n`);
      return;
    }
    for (const x of elo) {
      await revokeSecret(operatorAlany(), cel.id, x.id, deps);
      console.log(`[studio.audit] ${most.toISOString()} human script secret.revoke editor/${cel.id} secret/${x.id}`);
    }
    console.log(`\n✓ ${msg('keysRevoked', { count: elo.length, name: cel.displayName, email: cel.email, store: tar })}\n`);
  }
  if (tar.startsWith('file')) console.log(`⚠ ${msg('fileStoreCommit')}\n`);
}

/* ──────────────────────────── az első admin ──────────────────────────── */

/** `first-admin`: the password from the input (silent on a terminal, twice; the first line on a pipe). */
async function firstAdminParancs(o) {
  let jelszo;
  if (process.stdin.isTTY) {
    const egy = await nemaSor(msg('passwordPrompt'));
    const ketto = await nemaSor(msg('passwordAgain'));
    if (egy !== ketto) hiba(msg('passwordMismatch'));
    jelszo = egy;
  } else jelszo = await elsoSor();
  if (jelszo === '') hiba(msg('passwordEmpty'));
  let passwordHash;
  try {
    passwordHash = await hashNewPassword(jelszo, { email: o.email, displayName: o.name });
  } catch (err) {
    if (err instanceof WeakPasswordError) hiba(`${msg('passwordWeak')}\n  • ${err.problems.join('\n  • ')}`);
    throw err;
  }
  const most = new Date();
  const r = await tarHibaval(() => firstAdmin(cel.store, { email: o.email, displayName: o.name, passwordHash, now: most, branch: cel.branch }));
  console.log(`[studio.audit] ${most.toISOString()} human script editor.create editor/${r.id}`);
  console.log(`\n✓ ${msg('firstAdminDone', { name: o.name, email: o.email })}\n  ${tar}\n`);
}

/** `first-admin --invite`: an invited admin (or a re-issued invitation), the link opened in the browser, never printed. */
async function firstAdminMeghivo(o) {
  const host = studioHostOrNull(o.studioHost);
  const most = new Date();
  const r = await tarHibaval(() => inviteFirstAdmin(cel.store, { email: o.email, displayName: o.name, now: most, branch: cel.branch }));
  console.log(`[studio.audit] ${most.toISOString()} human script ${r.reissued ? 'editor.invite.reissue' : 'editor.invite'} editor/${r.id}`);
  const expires = `${r.expiresAt.slice(0, 16).replace('T', ' ')} UTC`;
  const opened = await openUrl(inviteLink(host, r.token));
  if (!opened.ok) hiba(msg('inviteOpenerFailed', { expires }), EXIT.FAILED);
  const key = r.reissued ? 'inviteReissued' : 'inviteOpened';
  console.log(`\n✓ ${msg(key, { name: r.displayName, email: r.email, expires })}\n  ${tar}\n`);
}

/* ─────────────────────── editors after the first ─────────────────────── */

/** `invite-editor`, `revoke-editor`, `restore-editor`: one conditional write each, the link opened, never printed. */
async function editorAccess(o) {
  let list;
  try {
    list = await editors.list();
  } catch (e) {
    if (e instanceof EditorStoreMissingError) hiba(msg('editorNotFound', { store: tar }));
    throw e;
  }
  const now = new Date();

  if (o.parancs === 'revoke-editor') {
    const pre = revokeInList(list, o.email, now);
    if (pre.editor === undefined) hiba(msg('editorNotFound', { store: tar }));
    if (pre.already) {
      console.log(`\n✓ ${msg('editorAlreadyRevoked', { id: pre.editor.id })}\n`);
      return;
    }
    let done;
    await editors.mutate(`studio:admin — editor revoked: ${pre.editor.id}`, (l) => (done = revokeInList(l, o.email, now)).list);
    if (done?.editor === undefined) hiba(msg('editorNotFound', { store: tar }));
    console.log(`[studio.audit] ${now.toISOString()} human script editor.revoke editor/${done.editor.id}`);
    console.log(`\n✓ ${msg('editorRevoked', { name: done.editor.displayName, email: done.editor.email, store: tar })}\n`);
  } else {
    const host = studioHostOrNull(o.studioHost);
    const token = newInviteToken();
    const invite = { hash: meghivoHash(token), expiresAt: new Date(now.getTime() + INVITE_DAYS * 86_400_000).toISOString() };
    const id = randomUUID();
    const apply = (l) =>
      o.parancs === 'restore-editor'
        ? restoreInList(l, o.email, invite)
        : inviteInList(l, { email: o.email, displayName: o.name, role: accessRole, id, invite });
    // checked on the read list first, so a refusal writes nothing
    if (apply(list).editor === undefined) hiba(msg('editorNotFound', { store: tar }));
    let done;
    await editors.mutate(`studio:admin — ${o.parancs}, invitation expires ${invite.expiresAt}`, (l) => (done = apply(l)).list);
    if (done?.editor === undefined) hiba(msg('editorNotFound', { store: tar }));
    const action = o.parancs === 'restore-editor' ? 'editor.restore' : done.reissued ? 'editor.invite.reissue' : 'editor.invite';
    console.log(`[studio.audit] ${now.toISOString()} human script ${action} editor/${done.editor.id}`);
    const expires = `${invite.expiresAt.slice(0, 16).replace('T', ' ')} UTC`;
    const opened = await openUrl(inviteLink(host, token));
    if (!opened.ok) hiba(msg('inviteOpenerFailed', { expires }), EXIT.FAILED);
    const key = o.parancs === 'restore-editor' ? 'editorRestored' : done.reissued ? 'editorInviteReissued' : 'editorInvited';
    console.log(`\n✓ ${msg(key, { name: done.editor.displayName, email: done.editor.email, role: done.editor.role, expires })}\n  ${tar}\n`);
  }
  if (tar.startsWith('file')) console.log(`⚠ ${msg('fileStoreCommit')}\n`);
}
