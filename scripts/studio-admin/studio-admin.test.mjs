// studio-self-host-mode 3.1: seed-content, first-admin and the env-file intake (design D6, D8).
// The git path runs on an in-memory GitHub behind the real git store (`createGitStore`), injected as the
// transport: no network. Invented data only.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readdirSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createEditorStore } from '../../src/lib/studio/editors/store.ts';
import { createThrottle } from '../../src/lib/studio/login-throttle.ts';
import { jelszavasBelepes } from '../../src/lib/studio/jelszavas-belepes.ts';
import { hashNewPassword } from '../../src/lib/studio/password.ts';
import { AdminError, EXIT } from './exit.mjs';
import { firstAdmin } from './first-admin.mjs';
import { resolveLocales, seedContent } from './seed.mjs';
import { storeFromEnv } from './store.mjs';
import { IntakeRefused, checkedRead, isPlaceholder, readEnvFile, scrubWith, secretFlagIn } from './secret-intake.mjs';
import { INVITE_DAYS, inviteFirstAdmin, inviteLink, studioHostOrNull } from './invite.mjs';
import { STORE_ENV_NAMES, takeStoreEnv, tokenShapedArg } from './store-env.mjs';
import { DEFAULT_ROLE, inviteInList, restoreInList, revokeInList, roleOrRefuse } from './editor-access.mjs';
import { meghivotKeres } from '../../src/lib/studio/meghivo.ts';
import { STORE_ENV, childEnv } from '../setup/spawn.mjs';

// Every temp dir this file makes is removed when its tests end; they used to pile up in /tmp (2026-12-05).
const madeTmpDirs = [];
const makeTmpDir = (prefix) => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  madeTmpDirs.push(dir);
  return dir;
};
after(() => {
  for (const dir of madeTmpDirs) rmSync(dir, { recursive: true, force: true });
});

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SEED = join(ROOT, 'seed');
const SCRIPT = join(ROOT, 'scripts', 'studio-admin.mjs');
const PASSWORD = 'Hosszu-kitalalt-jelmondat-a-tesztre-77';
// Built at run time, so no token shape sits in the source file.
const PAT = ['github', 'pat', 'INVENTED0123456789abcdefghijklmnopqrstuv'].join('_');

/** An in-memory GitHub: commits as path→text maps, the branch head, CAS on `expectedHeadOid`. */
function fakeGitHub({ empty = false, files = { 'README.md': '# tár\n' } } = {}) {
  const commits = new Map();
  let n = 0;
  let head = null;
  const put = (tree) => {
    const oid = `c${++n}`;
    commits.set(oid, tree);
    head = oid;
    return oid;
  };
  if (!empty) put(new Map(Object.entries(files)));
  const sha = (t) => createHash('sha1').update(t).digest('hex');
  const state = { beforeCommit: null, commits: 0 };
  const transport = {
    async graphql(query, v) {
      if (query.includes('createCommitOnBranch')) {
        if (state.beforeCommit) {
          const hook = state.beforeCommit;
          state.beforeCommit = null;
          hook();
        }
        const { expectedHeadOid, fileChanges } = v.input;
        if (expectedHeadOid !== head) throw new Error(`Expected branch head oid ${expectedHeadOid} but got ${head}`);
        const tree = new Map(commits.get(head));
        for (const a of fileChanges.additions) tree.set(a.path, Buffer.from(a.contents, 'base64').toString('utf8'));
        for (const d of fileChanges.deletions) tree.delete(d.path);
        state.commits += 1;
        return { createCommitOnBranch: { commit: { oid: put(tree) } } };
      }
      if (query.includes('ref(qualifiedName')) return { repository: { ref: head ? { target: { oid: head } } : null } };
      if (query.includes('object(expression')) {
        const [oid, ...rest] = v.expr.split(':');
        const text = commits.get(oid)?.get(rest.join(':'));
        return { repository: { object: text === undefined ? null : { isBinary: false, text, oid: sha(text) } } };
      }
      throw new Error(`unexpected query: ${query.slice(0, 40)}`);
    },
    async rest(path) {
      const tree = /\/git\/trees\/([^?]+)/.exec(path);
      if (tree) return { tree: [...(commits.get(tree[1]) ?? new Map())].map(([p, t]) => ({ path: p, type: 'blob', sha: sha(t) })), truncated: false };
      const cmp = /\/compare\/([^.]+)\.\.\.(.+)$/.exec(path);
      if (cmp) {
        const [a, b] = [commits.get(cmp[1]), commits.get(cmp[2])];
        const names = new Set([...a.keys(), ...b.keys()]);
        return { files: [...names].filter((p) => a.get(p) !== b.get(p)).map((filename) => ({ filename })) };
      }
      throw new Error(`unexpected rest: ${path}`);
    },
  };
  /** A write by someone else, straight on the branch. */
  const writeAside = (path, text) => {
    const tree = new Map(commits.get(head));
    tree.set(path, text);
    put(tree);
  };
  return { transport, state, tree: () => (head ? commits.get(head) : new Map()), writeAside };
}

const gitEnv = { STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_REPO: 'minta-org/minta-tartalom', STUDIO_CONTENT_BRANCH: 'main', STUDIO_CONTENT_GITHUB_TOKEN: PAT };
const gitStore = (gh) => storeFromEnv(gitEnv, { gitTransport: gh.transport });

const refused = (code) => (e) => e instanceof AdminError && e.code === code;

test('a repo with no initial commit is refused (4), naming the way out', async () => {
  const gh = fakeGitHub({ empty: true });
  const t = gitStore(gh);
  await assert.rejects(seedContent(t.store, { seedDir: SEED, locales: ['hu'], branch: t.branch }), (e) => refused(EXIT.REFUSED)(e) && /Add a README/.test(e.message));
  await assert.rejects(firstAdmin(t.store, { email: 'a@pelda.hu', displayName: 'A', passwordHash: 'x', branch: t.branch }), refused(EXIT.REFUSED));
  assert.equal(gh.state.commits, 0);
});

test('seeding an empty repo writes the pages for the languages and oldal.json (epul), never an editor list', async () => {
  const gh = fakeGitHub();
  const t = gitStore(gh);
  const r = await seedContent(t.store, { seedDir: SEED, locales: ['hu'], branch: t.branch });
  const tree = gh.tree();
  assert.equal(gh.state.commits, 1, 'one commit');
  assert.ok(tree.has('content/pages/landing.hu.json'));
  assert.ok(!tree.has('content/pages/landing.en.json'), 'only the site languages');
  assert.deepEqual(JSON.parse(tree.get('content/oldal.json')), { v: 1, allapot: 'epul' });
  assert.ok(![...tree.keys()].some((p) => p.endsWith('editors.json')));
  assert.equal(r.count, [...tree.keys()].filter((p) => p.startsWith('content/')).length);
});

test('the seed has no article in a language the site lacks (#10)', async () => {
  const { seedWrites } = await import('./seed.mjs');
  const dir = makeTmpDir('seed-lang-');
  mkdirSync(join(dir, 'pages'));
  mkdirSync(join(dir, 'articles'));
  writeFileSync(join(dir, 'pages', 'landing.hu.json'), '{"path":"landing"}\n');
  writeFileSync(join(dir, 'articles', 'a.json'), '{"slug":"a","lang":"hu"}\n');
  writeFileSync(join(dir, 'articles', 'b.json'), '{"slug":"b","lang":"en"}\n');
  const paths = (await seedWrites(dir, ['hu'])).map((w) => w.path);
  assert.ok(paths.includes('articles/a.json'));
  assert.ok(!paths.includes('articles/b.json'), 'an en article on a hu-only seed is left out');
  assert.ok((await seedWrites(dir, ['hu', 'en'])).some((w) => w.path === 'articles/b.json'));
});

test('the e-mail and phone given at the site step reach ceg.json; the tax number only when given (#11, #12)', async () => {
  const { seedWrites } = await import('./seed.mjs');
  const dir = makeTmpDir('seed-ceg-');
  const berlo = join(dir, 'berlo.json');
  writeFileSync(berlo, JSON.stringify({ org: { contactEmail: 'info@pelda.example', phone: '+36 1 234 5678', taxNumber: null } }));
  const ceg = (await seedWrites(SEED, ['hu'], { berloJsonPath: berlo })).find((w) => w.path === 'ceg.json');
  assert.deepEqual(JSON.parse(new TextDecoder().decode(ceg.bytes)), { v: 1, telefon: '+36 1 234 5678', email: 'info@pelda.example' });
  writeFileSync(berlo, JSON.stringify({ org: { contactEmail: 'info@pelda.example', phone: null } }));
  const noPhone = (await seedWrites(SEED, ['hu'], { berloJsonPath: berlo })).find((w) => w.path === 'ceg.json');
  assert.deepEqual(JSON.parse(new TextDecoder().decode(noPhone.bytes)), { v: 1, email: 'info@pelda.example' });
  assert.ok(!(await seedWrites(SEED, ['hu'])).some((w) => w.path === 'ceg.json'), 'no descriptor, no ceg.json');
});

test('a seeded repo is refused (4) and left as it was', async () => {
  const gh = fakeGitHub({ files: { 'content/oldal.json': '{"v":1,"allapot":"elo"}\n' } });
  const t = gitStore(gh);
  await assert.rejects(seedContent(t.store, { seedDir: SEED, locales: ['hu', 'en'], branch: t.branch }), (e) => refused(EXIT.REFUSED)(e) && /oldal\.json/.test(e.message));
  assert.equal(gh.state.commits, 0);
});

test('seed: oldal.json written between the read and the write is a refusal, not an overwrite', async () => {
  const gh = fakeGitHub();
  const t = gitStore(gh);
  gh.state.beforeCommit = () => gh.writeAside('content/oldal.json', '{"v":1,"allapot":"elo"}\n');
  await assert.rejects(seedContent(t.store, { seedDir: SEED, locales: ['hu'], branch: t.branch }), refused(EXIT.REFUSED));
  assert.equal(gh.tree().get('content/oldal.json'), '{"v":1,"allapot":"elo"}\n');
});

test('first admin on an empty store: one active admin, and password sign-in succeeds (spec scenario)', async () => {
  const gh = fakeGitHub();
  const t = gitStore(gh);
  const passwordHash = await hashNewPassword(PASSWORD, { email: 'admin@pelda.hu', displayName: 'Kitalált Admin' });
  await firstAdmin(t.store, { email: 'admin@pelda.hu', displayName: 'Kitalált Admin', passwordHash, branch: t.branch, newId: () => 'e-first' });
  const doc = JSON.parse(gh.tree().get('content/editors.json'));
  assert.equal(doc.editors.length, 1);
  assert.deepEqual(
    { id: doc.editors[0].id, role: doc.editors[0].role, status: doc.editors[0].status, kind: doc.editors[0].kind },
    { id: 'e-first', role: 'admin', status: 'active', kind: 'human' },
  );
  const editors = createEditorStore(gitStore(gh).store);
  const r = await jelszavasBelepes(
    { email: 'admin@pelda.hu', jelszo: PASSWORD },
    {
      editors,
      throttle: createThrottle({ mode: 'off', limit: 0, windowSeconds: 0 }),
      sessionSecret: 'kitalalt-session-titok-a-tesztre-0123456789',
      publicOrigin: 'https://studio.pelda.hu',
      sendMagicLink: async () => {},
    },
  );
  assert.equal(r.ok, true, JSON.stringify(r));
});

test('an editor list that exists is refused (4), naming the password command; nothing changes', async () => {
  const list = '{"schema":1,"editors":[]}\n';
  const gh = fakeGitHub({ files: { 'content/editors.json': list } });
  const t = gitStore(gh);
  await assert.rejects(
    firstAdmin(t.store, { email: 'a@pelda.hu', displayName: 'A', passwordHash: 'x', branch: t.branch }),
    (e) => refused(EXIT.REFUSED)(e) && /npm run studio:admin -- jelszo/.test(e.message),
  );
  assert.equal(gh.state.commits, 0);
  assert.equal(gh.tree().get('content/editors.json'), list);
});

test('an editor list written between the read and the write is a refusal, never an overwrite', async () => {
  const gh = fakeGitHub();
  const t = gitStore(gh);
  const other = '{"schema":1,"editors":[{"id":"masik"}]}\n';
  gh.state.beforeCommit = () => gh.writeAside('content/editors.json', other);
  await assert.rejects(firstAdmin(t.store, { email: 'a@pelda.hu', displayName: 'A', passwordHash: 'x', branch: t.branch }), refused(EXIT.REFUSED));
  assert.equal(gh.tree().get('content/editors.json'), other);
});

test('the languages: --locales first, else berlo.json; none is a usage error (2)', async () => {
  const dir = makeTmpDir('locales-');
  writeFileSync(join(dir, 'berlo.json'), JSON.stringify({ locales: ['hu', 'en'] }));
  assert.deepEqual(await resolveLocales({ option: 'hu', berloJsonPath: join(dir, 'berlo.json') }), ['hu']);
  assert.deepEqual(await resolveLocales({ option: '', berloJsonPath: join(dir, 'berlo.json') }), ['hu', 'en']);
  await assert.rejects(resolveLocales({ option: '', berloJsonPath: join(dir, 'nincs.json') }), refused(EXIT.USAGE));
  await assert.rejects(resolveLocales({ option: 'HU;x', berloJsonPath: null }), refused(EXIT.USAGE));
});

test('storeFromEnv: missing coordinates or an unknown backend is a usage error naming variables, never a value', () => {
  for (const env of [{}, { STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_GITHUB_TOKEN: PAT }, { STUDIO_CONTENT_BACKEND: 'file' }]) {
    assert.throws(() => storeFromEnv(env), (e) => refused(EXIT.USAGE)(e) && !e.message.includes(PAT));
  }
  assert.equal(gitStore(fakeGitHub()).authKind, 'pat');
});

// ── C6 rules 5–8 on the env file ─────────────────────────────────────────────────────────────

const tmp = () => makeTmpDir('envfile-');

test('rule 5: a checked read trims, re-tightens a widened file and reports the old mode', () => {
  const d = tmp();
  const f = join(d, 's.env');
  writeFileSync(f, `STUDIO_CONTENT_GITHUB_TOKEN=  ${PAT}  \n# comment\n\nSTUDIO_CONTENT_DIR=\n`, { mode: 0o644 });
  chmodSync(f, 0o644);
  const r = readEnvFile(f);
  assert.deepEqual(r.env, { STUDIO_CONTENT_GITHUB_TOKEN: PAT }, 'trimmed; blank is absent');
  assert.deepEqual(r.warning, { code: 'widened', oldMode: '0644' });
  assert.equal(statSync(f).mode & 0o777, 0o600);
  assert.equal(readEnvFile(f).warning, null);
});

test('rule 5: a symbolic link is refused, never followed; an absent file is named', () => {
  const d = tmp();
  writeFileSync(join(d, 'real.env'), `STUDIO_CONTENT_BACKEND=git\n`, { mode: 0o600 });
  symlinkSync(join(d, 'real.env'), join(d, 'link.env'));
  assert.throws(() => readEnvFile(join(d, 'link.env')), (e) => e instanceof IntakeRefused && e.reason === 'symlink');
  assert.throws(() => readEnvFile(join(d, 'nincs.env')), (e) => e instanceof IntakeRefused && e.reason === 'absent');
  mkdirSync(join(d, 'dir.env'));
  assert.throws(() => checkedRead(join(d, 'dir.env')), (e) => e instanceof IntakeRefused && e.reason === 'not-a-file');
});

test('rule 6: a placeholder token is refused; a malformed line is refused by number, never echoed', () => {
  const d = tmp();
  const f = join(d, 'p.env');
  writeFileSync(f, 'STUDIO_CONTENT_GITHUB_TOKEN=change-me\n', { mode: 0o600 });
  assert.throws(() => readEnvFile(f), (e) => e instanceof IntakeRefused && e.reason === 'placeholder' && !e.message.includes('change-me'));
  writeFileSync(f, `${PAT}\n`, { mode: 0o600 });
  assert.throws(() => readEnvFile(f), (e) => e instanceof IntakeRefused && e.reason === 'shape' && !e.message.includes(PAT));
});

test('rule 6 and 7: the family placeholder and argv vectors', () => {
  for (const v of ['change-me', 'CHANGE_ME', 'your-key-here', 'xxxxxxxx', '<your key>', '...', 'sk-...']) assert.equal(isPlaceholder(v), true, v);
  assert.equal(isPlaceholder('k7Qx9Lm2Pv8Rk4Tz6Wn3Yb5Hc1Jd0Fg'), false);
  assert.equal(secretFlagIn(['x', '--TOKEN=abc'], ['--token']), '--token');
  assert.equal(secretFlagIn(['x', '--token-file', '/run/k'], ['--token']), null);
});

test('rule 7: scrubbing removes every value the env file held, then patterns', () => {
  const out = scrubWith([PAT], `request failed: Bearer ${PAT} for ${encodeURIComponent(PAT)}`);
  assert.ok(!out.includes(PAT));
  assert.ok(!out.includes(encodeURIComponent(PAT)));
});

// ── the CLI end to end on the file backend ─────────────────────────────────────────────────

function cli(args, { input = '', env } = {}) {
  const d = tmp();
  const extra = [];
  if (env) {
    const f = join(d, 'store.env');
    writeFileSync(f, Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n') + '\n', { mode: 0o600 });
    extra.push('--env-file', f);
  }
  const r = spawnSync(process.execPath, ['--experimental-strip-types', SCRIPT, ...args, ...extra], {
    cwd: ROOT,
    input,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'test' },
  });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

test('CLI: seed-content then first-admin on a file store; a second run of each is refused (4)', () => {
  const dir = tmp();
  const env = { STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: dir };
  const s1 = cli(['seed-content', '--locales', 'hu'], { env });
  assert.equal(s1.status, 0, s1.out);
  assert.match(s1.out, /feltöltöttem a tartalom-tárat/);
  assert.ok(existsSync(join(dir, 'pages', 'landing.hu.json')));
  assert.equal(cli(['seed-content', '--locales', 'hu'], { env }).status, 4);

  const a1 = cli(['first-admin', '--email', 'admin@pelda.hu', '--name', 'Kitalált Admin'], { env, input: `${PASSWORD}\n` });
  assert.equal(a1.status, 0, a1.out);
  assert.ok(!a1.out.includes(PASSWORD));
  const doc = JSON.parse(readFileSync(join(dir, 'editors.json'), 'utf8'));
  assert.ok(!a1.out.includes(doc.editors[0].passwordHash));
  assert.equal(doc.editors[0].status, 'active');
  const a2 = cli(['first-admin', '--email', 'masik@pelda.hu', '--name', 'Másik'], { env, input: `${PASSWORD}\n` });
  assert.equal(a2.status, 4, a2.out);
  assert.match(a2.out, /jelszo --env-file/);
});

test('CLI: usage errors are 2, a secret flag is refused without echoing it, no env prefix is read', () => {
  assert.equal(cli([]).status, 2);
  assert.equal(cli(['first-admin', '--email', 'a@pelda.hu', '--name', 'A']).status, 2, 'no --env-file');
  const dir = tmp();
  assert.equal(cli(['first-admin', '--email', 'a@pelda.hu'], { env: { STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: dir } }).status, 2, 'no --name');
  const t = cli(['seed-content', `--token=${PAT}`]);
  assert.equal(t.status, 2);
  assert.ok(!t.out.includes(PAT));
  assert.match(t.out, /parancssorban/);
  const weak = cli(['first-admin', '--email', 'a@pelda.hu', '--name', 'A'], { env: { STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: dir }, input: 'rovid\n' });
  assert.equal(weak.status, 2);
  assert.ok(!existsSync(join(dir, 'editors.json')));
});

// ── studio-self-host-setup 4.4: first-admin --invite and --store-env ───────────────────────────

const NOW = new Date('2026-11-20T10:00:00.000Z');
const sha256 = (t) => createHash('sha256').update(t).digest('hex');

test('invite on an empty store: one invited admin, the store holds only the hash, the token redeems', async () => {
  const gh = fakeGitHub();
  const t = gitStore(gh);
  const r = await inviteFirstAdmin(t.store, { email: 'admin@pelda.hu', displayName: 'Kitalált Admin', now: NOW, branch: t.branch, newId: () => 'e-first' });
  assert.equal(r.reissued, false);
  assert.match(r.token, /^[A-Za-z0-9_-]{43}$/, '32 random bytes in base64url');
  const text = gh.tree().get('content/editors.json');
  assert.ok(!text.includes(r.token), 'never the token');
  const doc = JSON.parse(text);
  assert.equal(doc.editors.length, 1);
  const e = doc.editors[0];
  assert.deepEqual({ id: e.id, role: e.role, status: e.status, kind: e.kind }, { id: 'e-first', role: 'admin', status: 'invited', kind: 'human' });
  assert.equal(e.passwordHash, undefined);
  assert.deepEqual(e.invite, { hash: sha256(r.token), expiresAt: new Date(NOW.getTime() + INVITE_DAYS * 86_400_000).toISOString() });
  const editors = await createEditorStore(gitStore(gh).store).list();
  assert.equal(meghivotKeres(editors, r.token, NOW).ok, true);
  assert.equal(meghivotKeres(editors, r.token, new Date(NOW.getTime() + 8 * 86_400_000)).ok, false, 'expires');
  assert.equal(inviteLink('studio.pelda.test', 'abc'), 'https://studio.pelda.test/studio/meghivo/?token=abc');
});

test('a re-issue writes a new hash and expiry, and the old link fails', async () => {
  const gh = fakeGitHub();
  const t = gitStore(gh);
  const first = await inviteFirstAdmin(t.store, { email: 'admin@pelda.hu', displayName: 'Kitalált Admin', now: NOW, branch: t.branch });
  const later = new Date(NOW.getTime() + 86_400_000);
  const again = await inviteFirstAdmin(t.store, { email: 'ADMIN@pelda.hu', displayName: 'Más Név', now: later, branch: t.branch });
  assert.equal(again.reissued, true);
  assert.equal(again.id, first.id);
  assert.equal(gh.state.commits, 2);
  const editors = await createEditorStore(gitStore(gh).store).list();
  assert.equal(editors.length, 1);
  assert.equal(editors[0].displayName, 'Kitalált Admin', 'the invited admin is kept');
  assert.equal(editors[0].invite.hash, sha256(again.token));
  assert.equal(meghivotKeres(editors, first.token, later).ok, false, 'the old link fails');
  assert.equal(meghivotKeres(editors, again.token, later).ok, true);
});

test('any other list is refused (4) and left as it was', async () => {
  const lists = {
    active: { schema: 1, editors: [{ id: 'a', kind: 'human', email: 'a@pelda.hu', displayName: 'A', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] }] },
    two: {
      schema: 1,
      editors: [
        { id: 'a', kind: 'human', email: 'a@pelda.hu', displayName: 'A', role: 'admin', status: 'invited', tokenVersion: 1, secrets: [], invite: { hash: 'a'.repeat(64), expiresAt: '2026-11-27T10:00:00.000Z' } },
        { id: 'b', kind: 'human', email: 'b@pelda.hu', displayName: 'B', role: 'szerkeszto', status: 'active', tokenVersion: 1, secrets: [] },
      ],
    },
    empty: { schema: 1, editors: [] },
  };
  for (const [name, doc] of Object.entries(lists)) {
    const text = `${JSON.stringify(doc)}\n`;
    const gh = fakeGitHub({ files: { 'content/editors.json': text } });
    const t = gitStore(gh);
    await assert.rejects(inviteFirstAdmin(t.store, { email: 'a@pelda.hu', displayName: 'A', branch: t.branch }), refused(EXIT.REFUSED), name);
    assert.equal(gh.tree().get('content/editors.json'), text, name);
    assert.equal(gh.state.commits, 0, name);
  }
  const gh = fakeGitHub();
  const t = gitStore(gh);
  await inviteFirstAdmin(t.store, { email: 'a@pelda.hu', displayName: 'A', branch: t.branch });
  await assert.rejects(inviteFirstAdmin(t.store, { email: 'masik@pelda.hu', displayName: 'M', branch: t.branch }), (e) => refused(EXIT.REFUSED)(e) && !e.message.includes('masik@'));
});

test('a re-issue is a conditional write: a list changed between the read and the write is a refusal', async () => {
  const gh = fakeGitHub();
  const t = gitStore(gh);
  await inviteFirstAdmin(t.store, { email: 'a@pelda.hu', displayName: 'A', branch: t.branch });
  const other = '{"schema":1,"editors":[]}\n';
  gh.state.beforeCommit = () => gh.writeAside('content/editors.json', other);
  await assert.rejects(inviteFirstAdmin(t.store, { email: 'a@pelda.hu', displayName: 'A', branch: t.branch }), refused(EXIT.REFUSED));
  assert.equal(gh.tree().get('content/editors.json'), other);
});

test('the Studio host is a bare host name', () => {
  assert.equal(studioHostOrNull('Pelda-Web-Git-Dev-Pelda.vercel.app'), 'pelda-web-git-dev-pelda.vercel.app');
  for (const bad of ['https://studio.pelda.hu', 'studio.pelda.hu/x', 'localhost', 'a b.hu', '', 'studio.pelda.hu?x=1', 'x@studio.pelda.hu']) assert.equal(studioHostOrNull(bad), null, bad);
});

test('--store-env intake: read once, deleted from the environment, a placeholder refused; a token-shaped argument is found', () => {
  const env = { STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_REPO: 'pelda/tartalom', STUDIO_CONTENT_BRANCH: 'main', STUDIO_CONTENT_GITHUB_TOKEN: ` ${PAT} `, PATH: '/bin' };
  assert.deepEqual(takeStoreEnv(env), { STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_REPO: 'pelda/tartalom', STUDIO_CONTENT_BRANCH: 'main', STUDIO_CONTENT_GITHUB_TOKEN: PAT });
  assert.deepEqual(env, { PATH: '/bin' }, 'every store value is gone from the environment');
  assert.throws(() => takeStoreEnv({ STUDIO_CONTENT_GITHUB_TOKEN: 'change-me' }), (e) => e instanceof IntakeRefused && e.reason === 'placeholder');
  assert.deepEqual([...STORE_ENV_NAMES].sort(), [...STORE_ENV].sort(), 'the walk passes what studio:admin reads');
  assert.equal(tokenShapedArg(['first-admin', '--name', PAT]), 3);
  assert.equal(tokenShapedArg(['x', ['ghp', 'INVENTED0123456789abcdefghij'].join('_')]), 2);
  assert.equal(tokenShapedArg(['first-admin', '--email', 'a@pelda.hu']), 0);
});

/** A fake opener on PATH that records its argument in a file and exits with `code`. */
function fakeOpener(code) {
  const bin = tmp();
  const seen = join(bin, 'seen.txt');
  for (const name of ['xdg-open', 'open']) {
    writeFileSync(join(bin, name), `#!/bin/sh\nprintf '%s\\n' "$1" >> ${JSON.stringify(seen)}\necho "$1"\necho "$1" >&2\nexit ${code}\n`);
    chmodSync(join(bin, name), 0o755);
  }
  return { bin, seen: () => (existsSync(seen) ? readFileSync(seen, 'utf8').trim().split('\n') : []) };
}

/** The CLI with `--store-env`, its environment built the way the walk builds it (`childEnv('studioAdmin')`). */
function cliStore(args, store, { input = '', bin } = {}) {
  const env = childEnv('studioAdmin', { parent: { PATH: bin ? `${bin}:${process.env.PATH}` : process.env.PATH, HOME: process.env.HOME }, extra: store, platform: process.platform });
  const r = spawnSync(process.execPath, ['--experimental-strip-types', SCRIPT, ...args, '--store-env'], { cwd: ROOT, input, encoding: 'utf8', env: { ...env, NODE_ENV: 'test' } });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

const posixOnly = { skip: process.platform === 'win32' };

test('CLI --store-env: every command takes the store from the environment, and the token appears in no output', posixOnly, () => {
  const dir = tmp();
  const store = { STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: dir, STUDIO_CONTENT_GITHUB_TOKEN: PAT };
  const runs = [];
  const seed = cliStore(['seed-content', '--locales', 'hu'], store);
  runs.push(seed);
  assert.equal(seed.status, 0, seed.out);
  const admin = cliStore(['first-admin', '--email', 'admin@pelda.hu', '--name', 'Kitalált Admin'], store, { input: `${PASSWORD}\n` });
  runs.push(admin);
  assert.equal(admin.status, 0, admin.out);
  const pw = cliStore(['jelszo', '--email', 'admin@pelda.hu'], store, { input: `Masik-hosszu-kitalalt-jelmondat-99\n` });
  runs.push(pw);
  assert.equal(pw.status, 0, pw.out);
  const key = cliStore(['kulcs', '--email', 'admin@pelda.hu', '--nap', '1'], store);
  runs.push(key);
  assert.equal(key.status, 0, key.out);
  const back = cliStore(['kulcs-vissza', '--email', 'admin@pelda.hu'], store);
  runs.push(back);
  assert.equal(back.status, 0, back.out);
  for (const r of runs) assert.ok(!r.out.includes(PAT) && !r.out.includes('INVENTED'), r.out);
});

test('CLI --store-env refusals: with --env-file, a placeholder token, a token-shaped argument for every command', posixOnly, () => {
  const dir = tmp();
  const store = { STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: dir, STUDIO_CONTENT_GITHUB_TOKEN: PAT };
  const envDir = tmp();
  writeFileSync(join(envDir, 'x.env'), `STUDIO_CONTENT_BACKEND=file\nSTUDIO_CONTENT_DIR=${dir}\n`, { mode: 0o600 });
  const both = cliStore(['seed-content', '--env-file', join(envDir, 'x.env')], store);
  assert.equal(both.status, 2);
  assert.match(both.out, /--store-env és az --env-file/);
  const ph = cliStore(['seed-content'], { ...store, STUDIO_CONTENT_GITHUB_TOKEN: 'change-me' });
  assert.equal(ph.status, 2);
  assert.ok(!ph.out.includes('change-me'));
  const commands = [
    ['first-admin', '--email', 'a@pelda.hu', '--name', PAT],
    ['seed-content', '--locales', PAT],
    ['jelszo', '--email', PAT],
    ['kulcs', '--email', 'a@pelda.hu', '--nap', '1', PAT],
    ['kulcs-vissza', '--email', 'a@pelda.hu', '--id', PAT],
  ];
  for (const args of commands) {
    const r = cliStore(args, store);
    assert.equal(r.status, 2, args[0]);
    assert.ok(!r.out.includes(PAT) && !r.out.includes('INVENTED'), args[0]);
    assert.match(r.out, /parancssor/, args[0]);
  }
  assert.ok(!existsSync(join(dir, 'editors.json')) && readdirSync(dir).length === 0, 'nothing written');
});

test('CLI first-admin --invite: the link goes to the opener only; a re-run re-issues and the old link fails', posixOnly, async () => {
  const dir = tmp();
  const store = { STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: dir, STUDIO_CONTENT_GITHUB_TOKEN: PAT };
  assert.equal(cliStore(['seed-content', '--locales', 'hu'], store).status, 0);
  const opener = fakeOpener(0);
  const args = ['first-admin', '--invite', '--studio-host', 'studio.pelda.test', '--email', 'admin@pelda.hu', '--name', 'Kitalált Admin'];
  const a1 = cliStore(args, store, { bin: opener.bin });
  assert.equal(a1.status, 0, a1.out);
  const [link1] = opener.seen();
  assert.match(link1, /^https:\/\/studio\.pelda\.test\/studio\/meghivo\/\?token=[A-Za-z0-9_-]{43}$/);
  const token1 = new URL(link1).searchParams.get('token');
  assert.ok(!a1.out.includes(token1) && !a1.out.includes('meghivo/?'), 'the link appears in no output');
  const text1 = readFileSync(join(dir, 'editors.json'), 'utf8');
  assert.ok(!text1.includes(token1));
  assert.equal(JSON.parse(text1).editors[0].invite.hash, sha256(token1), 'the store holds only the hash');

  const a2 = cliStore(args, store, { bin: opener.bin });
  assert.equal(a2.status, 0, a2.out);
  const token2 = new URL(opener.seen()[1]).searchParams.get('token');
  assert.notEqual(token2, token1);
  assert.ok(!a2.out.includes(token2));
  const editors = await createEditorStore(storeFromEnv({ STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: dir }).store).list();
  assert.equal(editors.length, 1);
  assert.equal(meghivotKeres(editors, token1, new Date()).ok, false, 'the old link fails');
  assert.equal(meghivotKeres(editors, token2, new Date()).ok, true);
});

test('CLI first-admin --invite: a failing opener stops with exit 1 and its way out, never the link', posixOnly, () => {
  const dir = tmp();
  const store = { STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: dir };
  assert.equal(cliStore(['seed-content', '--locales', 'hu'], store).status, 0);
  const opener = fakeOpener(1);
  const r = cliStore(['first-admin', '--invite', '--studio-host', 'studio.pelda.test', '--email', 'admin@pelda.hu', '--name', 'A'], store, { bin: opener.bin });
  assert.equal(r.status, EXIT.FAILED, r.out);
  const token = new URL(opener.seen()[0]).searchParams.get('token');
  assert.ok(!r.out.includes(token) && !r.out.includes('meghivo/?'));
  assert.match(r.out, /Claude Desktop/);
  const bad = cliStore(['first-admin', '--invite', '--studio-host', 'https://x.pelda.test/', '--email', 'a@pelda.hu', '--name', 'A'], store);
  assert.equal(bad.status, 2);
  assert.equal(cliStore(['first-admin', '--invite', '--email', 'a@pelda.hu', '--name', 'A'], store).status, 2, 'no --studio-host');
  assert.equal(cliStore(['seed-content', '--invite'], store).status, 2);
});

// ── invite-editor, revoke-editor, restore-editor ───────────────────────────

const INV = { hash: 'a'.repeat(64), expiresAt: '2030-01-01T00:00:00.000Z' };
const ed = (id, email, role, status, extra = {}) => ({ id, kind: 'human', email, displayName: id, role, status, tokenVersion: 3, secrets: [], ...extra });

test('editor access: invite adds an invited editor, re-issues an invited one, refuses an active or revoked one', () => {
  const list = [ed('a1', 'admin@pelda.hu', 'admin', 'active')];
  const r = inviteInList(list, { email: ' Uj@pelda.hu ', displayName: ' Új ', role: DEFAULT_ROLE, id: 'n1', invite: INV });
  assert.equal(r.reissued, false);
  assert.deepEqual(r.list[1], { id: 'n1', kind: 'human', email: 'Uj@pelda.hu', displayName: 'Új', role: 'szerkeszto', status: 'invited', tokenVersion: 1, secrets: [], invite: INV });
  const inv2 = { ...INV, hash: 'b'.repeat(64) };
  const r2 = inviteInList(r.list, { email: 'uj@pelda.hu', displayName: 'x', role: 'admin', id: 'n2', invite: inv2 });
  assert.equal(r2.reissued, true);
  assert.equal(r2.list.length, 2);
  assert.deepEqual(r2.editor.invite, inv2);
  assert.equal(r2.editor.role, 'szerkeszto', 'a re-issue keeps the role it was invited with');
  for (const status of ['active', 'revoked']) {
    assert.throws(() => inviteInList([ed('x', 'x@pelda.hu', 'olvaso', status)], { email: 'X@pelda.hu', displayName: 'x', role: 'olvaso', id: 'n', invite: INV }),
      (e) => e instanceof AdminError && e.code === EXIT.REFUSED);
  }
  assert.equal(roleOrRefuse(''), 'szerkeszto');
  assert.equal(roleOrRefuse('publikalo'), 'publikalo');
  assert.throws(() => roleOrRefuse('root'), (e) => e instanceof AdminError && e.code === EXIT.USAGE);
});

test('editor access: revoke ends sessions and keys, keeps the record, refuses the last active admin', () => {
  const now = new Date('2026-11-21T10:00:00Z');
  const s1 = { id: 'k1', hash: 'h', createdAt: 'c', expiresAt: 'e' };
  const s2 = { ...s1, id: 'k2', revokedAt: 'earlier' };
  const list = [ed('a1', 'admin@pelda.hu', 'admin', 'active'), ed('e1', 'e@pelda.hu', 'szerkeszto', 'active', { secrets: [s1, s2], invite: INV })];
  const r = revokeInList(list, 'E@pelda.hu', now);
  assert.equal(r.already, false);
  assert.equal(r.editor.status, 'revoked');
  assert.equal(r.editor.tokenVersion, 4);
  assert.equal(r.editor.secrets[0].revokedAt, now.toISOString());
  assert.equal(r.editor.secrets[1].revokedAt, 'earlier', 'an earlier stamp stays');
  assert.ok(!('invite' in r.editor), 'an open invitation is dropped');
  assert.equal(r.list.length, 2);
  assert.equal(revokeInList(r.list, 'e@pelda.hu', now).already, true);
  assert.equal(revokeInList(list, 'nincs@pelda.hu', now).editor, undefined);
  assert.throws(() => revokeInList(list, 'admin@pelda.hu', now), (e) => e instanceof AdminError && e.code === EXIT.REFUSED);
  const two = [...list, ed('a2', 'a2@pelda.hu', 'admin', 'active')];
  assert.equal(revokeInList(two, 'admin@pelda.hu', now).editor.status, 'revoked', 'with a second active admin it goes');
});

test('editor access: restore turns a revoked editor into an invited one with no old password', () => {
  const list = [ed('e1', 'e@pelda.hu', 'publikalo', 'revoked', { passwordHash: 'scrypt$x', passwordSetAt: '2026-01-01T00:00:00Z' })];
  const r = restoreInList(list, 'e@pelda.hu', INV);
  assert.equal(r.editor.status, 'invited');
  assert.equal(r.editor.passwordHash, null);
  assert.equal(r.editor.passwordSetAt, null);
  assert.equal(r.editor.tokenVersion, 4);
  assert.equal(r.editor.role, 'publikalo');
  assert.deepEqual(r.editor.invite, INV);
  assert.equal(restoreInList(list, 'x@pelda.hu', INV).editor, undefined);
  assert.throws(() => restoreInList([ed('e1', 'e@pelda.hu', 'olvaso', 'active')], 'e@pelda.hu', INV), (e) => e instanceof AdminError && e.code === EXIT.REFUSED);
});

test('CLI invite-editor, revoke-editor, restore-editor: the link only to the opener, the last admin kept, a restored link redeemable', posixOnly, async () => {
  const dir = tmp();
  const store = { STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: dir, STUDIO_CONTENT_GITHUB_TOKEN: PAT };
  assert.equal(cliStore(['seed-content', '--locales', 'hu'], store).status, 0);
  assert.equal(cliStore(['first-admin', '--email', 'admin@pelda.hu', '--name', 'Kitalált Admin'], store, { input: `${PASSWORD}\n` }).status, 0);
  const list = async () => createEditorStore(storeFromEnv({ STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: dir }).store).list();
  const opener = fakeOpener(0);
  const host = ['--studio-host', 'studio.pelda.test'];

  const inv = cliStore(['invite-editor', '--email', 'uj@pelda.hu', '--name', 'Új Szerkesztő', '--role', 'publikalo', ...host], store, { bin: opener.bin });
  assert.equal(inv.status, 0, inv.out);
  const t1 = new URL(opener.seen()[0]).searchParams.get('token');
  assert.ok(!inv.out.includes(t1) && !inv.out.includes('meghivo/?') && !inv.out.includes(PAT), 'no link, no token in the output');
  assert.match(inv.out, /editor\.invite editor\//);
  let eds = await list();
  assert.equal(eds.find((e) => e.email === 'uj@pelda.hu').role, 'publikalo');
  assert.equal(meghivotKeres(eds, t1, new Date()).ok, true);

  assert.equal(cliStore(['invite-editor', '--email', 'admin@pelda.hu', '--name', 'x', ...host], store, { bin: opener.bin }).status, EXIT.REFUSED, 'an active address');
  assert.equal(cliStore(['invite-editor', '--email', 'b@pelda.hu', '--name', 'x', '--role', 'root', ...host], store).status, EXIT.USAGE);
  assert.equal(cliStore(['invite-editor', '--email', 'b@pelda.hu', '--name', 'x'], store).status, EXIT.USAGE, 'no --studio-host');
  assert.equal(cliStore(['revoke-editor', '--email', 'b@pelda.hu', '--role', 'admin'], store).status, EXIT.USAGE, '--role on another command');
  assert.equal(cliStore(['revoke-editor', '--email', 'admin@pelda.hu'], store).status, EXIT.REFUSED, 'the last active admin');

  const rv = cliStore(['revoke-editor', '--email', 'uj@pelda.hu'], store);
  assert.equal(rv.status, 0, rv.out);
  eds = await list();
  assert.equal(eds.find((e) => e.email === 'uj@pelda.hu').status, 'revoked');
  assert.equal(meghivotKeres(eds, t1, new Date()).ok, false, 'the revoked invitation no longer works');
  assert.equal(cliStore(['revoke-editor', '--email', 'uj@pelda.hu'], store).status, 0, 'revoking again is a no-op');
  assert.equal(cliStore(['jelszo', '--email', 'uj@pelda.hu'], store, { input: `${PASSWORD}\n` }).status, EXIT.REFUSED);
  assert.equal(cliStore(['restore-editor', '--email', 'admin@pelda.hu', ...host], store, { bin: opener.bin }).status, EXIT.REFUSED, 'not revoked');

  const rs = cliStore(['restore-editor', '--email', 'uj@pelda.hu', ...host], store, { bin: opener.bin });
  assert.equal(rs.status, 0, rs.out);
  const t2 = new URL(opener.seen().at(-1)).searchParams.get('token');
  assert.ok(!rs.out.includes(t2));
  eds = await list();
  const back = eds.find((e) => e.email === 'uj@pelda.hu');
  assert.equal(back.status, 'invited');
  assert.equal(back.passwordHash ?? null, null);
  assert.equal(meghivotKeres(eds, t2, new Date()).ok, true);
  assert.equal(eds.length, 2, 'no record was deleted or duplicated');
});

test('SEED-RULES the seed carries the rule set and the shared-plugin marker: the first article does not stop', async () => {
  const { seedWrites } = await import('./seed.mjs');
  const { createFileStore } = await import('../../src/lib/content-store/store-file.ts');
  const { readTenantKit } = await import('../../src/lib/studio/tenant-kit.ts');
  const { startingRuleDocuments } = await import('../../src/lib/studio/rules-seed.ts');
  const writes = await seedWrites(SEED, ['hu', 'en']);
  const byPath = new Map(writes.map((w) => [w.path, new TextDecoder().decode(w.bytes)]));
  // One source: the same four documents the Studio's own-line fallback writes (`rules-seed.ts`).
  for (const [key, text] of startingRuleDocuments()) assert.equal(byPath.get(key), text, key);
  assert.deepEqual(JSON.parse(byPath.get('studio/plugin.json')), { path: 'shared' });
  const dir = makeTmpDir('seed-rules-');
  try {
    const store = createFileStore(dir);
    await store.commit(writes, { message: 'seed' });
    // `selfHosted: false`: the kit is right even where the own-line detection does not fire (the VPS proof's symptom).
    const kit = await readTenantKit(store, false);
    assert.deepEqual(kit.lists, { nevesitettUgyfelek: [], jovahagyottReferenciak: [], tiltottFordulatok: [] });
    assert.equal(kit.path, 'shared');
    assert.deepEqual(kit.warnings, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('SEED-RULES a seed folder that brings its own rules document keeps it', async () => {
  const { seedWrites } = await import('./seed.mjs');
  const dir = makeTmpDir('seed-own-rules-');
  mkdirSync(join(dir, 'pages'));
  mkdirSync(join(dir, 'szabalyok'));
  writeFileSync(join(dir, 'pages', 'landing.hu.json'), '{"path":"landing"}\n');
  const own = '{"lista":"tiltott-fordulatok","bejegyzesek":[]}\n';
  writeFileSync(join(dir, 'szabalyok', 'tiltott-fordulatok.json'), own);
  const writes = await seedWrites(dir, ['hu']);
  const same = writes.filter((w) => w.path === 'szabalyok/tiltott-fordulatok.json');
  assert.equal(same.length, 1, 'one write per path');
  assert.equal(new TextDecoder().decode(same[0].bytes), own);
});

// selfhost-github-app-setup merge review C1: on the App branch `studio:admin` writes, so it asks GitHub for a write token
test('storeFromEnv on the App branch mints a contents write token for the content repo only', async () => {
  const { generateKeyPairSync } = await import('node:crypto');
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
  const saved = globalThis.fetch;
  const mints = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/installation')) return new Response(JSON.stringify({ id: 777 }), { status: 200 });
    if (url.endsWith('/access_tokens')) {
      mints.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ token: 'ghs_teszt', expires_at: new Date(Date.now() + 3_600_000).toISOString() }), { status: 201 });
    }
    return new Response(JSON.stringify({ data: { repository: { ref: { target: { oid: 'a'.repeat(40), tree: { oid: 'b'.repeat(40) } } } } } }), { status: 200 });
  };
  try {
    const env = { STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_REPO: 'minta-ceg/minta-tartalom', STUDIO_CONTENT_BRANCH: 'main', STUDIO_CONTENT_GITHUB_APP_ID: '9001', STUDIO_CONTENT_GITHUB_APP_KEY: pem };
    const s = storeFromEnv(env);
    assert.equal(s.authKind, 'app');
    await s.store.head();
    assert.deepEqual(mints, [{ repositories: ['minta-tartalom'], permissions: { contents: 'write', metadata: 'read' } }]);
  } finally {
    globalThis.fetch = saved;
  }
});

// The server's first deploy seeds with `--if-empty`.
test('seed --if-empty: seeds an empty repo, leaves a repo that holds any document alone, refuses one with no commit', async () => {
  const ask = (t) => seedContent(t.store, { seedDir: SEED, locales: ['hu'], branch: t.branch, ifEmpty: true });
  assert.ok((await ask(gitStore(fakeGitHub()))).count > 0);
  for (const path of ['content/oldal.json', 'content/pages/home.hu.json', 'content/articles/a.json', 'content/ceg.json']) {
    const gh = fakeGitHub({ files: { 'README.md': '#', [path]: '{}' } });
    assert.deepEqual(await ask(gitStore(gh)), { skipped: true }, path);
    assert.equal(gh.state.commits, 0);
  }
  await assert.rejects(ask(gitStore(fakeGitHub({ empty: true }))), refused(EXIT.REFUSED));
});
