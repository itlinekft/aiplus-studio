// The own-line env-list check (studio-self-host-mode 2.3, design D5, D6). Invented env lists only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ROOT } from './env-leltar.mjs';
import { EXIT, FINDINGS, main, readEnvList } from './selfhost-check.mjs';

const SECRETS = new Set([
  'STUDIO_SESSION_SECRET',
  'STUDIO_OAUTH_SIGNING_SECRET',
  'STUDIO_CONTENT_GITHUB_TOKEN',
  'STUDIO_TAR_WEBHOOK_SECRET',
  'BLOB_READ_WRITE_TOKEN',
]);
const PREVIEW = ['STUDIO_ENABLED', 'STUDIO_SESSION_SECRET', 'STUDIO_OAUTH_SIGNING_SECRET', 'STUDIO_OAUTH_CLIENTS'];
const BOTH = ['STUDIO_CONTENT_BACKEND', 'STUDIO_CONTENT_REPO', 'STUDIO_CONTENT_BRANCH', 'STUDIO_CONTENT_GITHUB_TOKEN', 'STUDIO_TAR_WEBHOOK_SECRET', 'BLOB_READ_WRITE_TOKEN'];
// Token-shaped values are built at run time, so no token shape sits in the source file.
const VALUE = ['ghp', 'INVENTEDVALUE0123456789abcdefABCDEF'].join('_');
const PASTED_TOKEN = ['ghp', 'pastedTokenAsName123'].join('_');
const row = (key, target, extra = {}) => ({
  key,
  target,
  type: SECRETS.has(key) ? 'sensitive' : 'plain',
  value: VALUE,
  id: 'invented-id',
  ...(target.includes('preview') ? { gitBranch: 'dev' } : {}),
  ...extra,
});
/** A complete own-line list, each `mind` row set as two Vercel rows (Production; Preview on dev). */
const complete = () => [
  ...PREVIEW.map((k) => row(k, ['preview'])),
  ...BOTH.flatMap((k) => [row(k, ['production']), row(k, ['preview'])]),
  { key: 'VERCEL_GIT_COMMIT_SHA', target: ['production'], type: 'system' },
];
const run = (rows, ...args) => main([...args, 'x.json'], { readInput: () => JSON.stringify(rows) });
const json = (rows, target) => JSON.parse(run(rows, '--target', target, '--json').out);
const codes = (r) => r.findings.map((f) => `${f.code}:${f.name}`);

test('a complete own-line list passes for both targets, in both input shapes', () => {
  for (const t of ['preview', 'production']) {
    assert.deepEqual(json(complete(), t), { target: t, complete: true, findings: [] });
    const r = main(['--target', t, 'x.json'], { readInput: () => JSON.stringify({ envs: complete(), pagination: {} }) });
    assert.equal(r.code, EXIT.OK, r.out);
  }
});

test('target as a string is read like an array', () => {
  const rows = complete().map((r) => ({ ...r, target: r.target.length === 1 ? r.target[0] : r.target }));
  assert.equal(run(rows, '--target', 'preview').code, EXIT.OK);
});

test('missing: a required own-line row absent', () => {
  const r = json(complete().filter((x) => x.key !== 'STUDIO_SESSION_SECRET'), 'preview');
  assert.equal(r.complete, false);
  assert.deepEqual(codes(r), ['missing:STUDIO_SESSION_SECRET']);
  assert.equal(run(complete().filter((x) => x.key !== 'STUDIO_SESSION_SECRET'), '--target', 'preview').code, EXIT.FAILED);
});

test('operator_row: an operator-only row set (spec scenario)', () => {
  const r = json([...complete(), row('STUDIO_CONTENT_TOKEN_SERVICE_URL', ['preview'])], 'preview');
  assert.ok(codes(r).includes('operator_row:STUDIO_CONTENT_TOKEN_SERVICE_URL'));
  assert.match(r.findings.find((f) => f.code === 'operator_row').fix, /Remove STUDIO_CONTENT_TOKEN_SERVICE_URL/);
});

test('group_none and group_many: the content-auth group', () => {
  const none = json(complete().filter((x) => x.key !== 'STUDIO_CONTENT_GITHUB_TOKEN'), 'production');
  assert.deepEqual(codes(none), ['group_none:null']);
  const many = json([...complete(), row('STUDIO_CONTENT_GITHUB_APP_ID', ['production']), row('STUDIO_CONTENT_GITHUB_APP_KEY', ['production'], { type: 'sensitive' })], 'production');
  assert.ok(codes(many).includes('group_many:null'));
  // selfhost-github-app-setup D8: the App pair is on every line now, so it is no operator row
  assert.ok(!codes(many).some((c) => c.startsWith('operator_row:STUDIO_CONTENT_GITHUB_APP')), codes(many).join());
});

test('own_line_unmarked: the person\'s own App pair passes with the marker, and fails without it (D8)', () => {
  const apps = (target, marker) => [
    ...complete().filter((x) => x.key !== 'STUDIO_CONTENT_GITHUB_TOKEN'),
    row('STUDIO_CONTENT_GITHUB_APP_ID', [target]),
    row('STUDIO_CONTENT_GITHUB_APP_KEY', [target], { type: 'sensitive' }),
    ...(marker ? [row('STUDIO_OWN_LINE', [target], { value: 'true' })] : []),
  ];
  for (const t of ['production', 'preview']) {
    assert.deepEqual(json(apps(t, true), t).findings, [], t);
    const r = json(apps(t, false), t);
    assert.deepEqual(codes(r), ['own_line_unmarked:STUDIO_OWN_LINE'], t);
    assert.equal(r.complete, false);
    assert.match(r.findings[0].fix, /STUDIO_OWN_LINE=true/);
  }
  const none = json(complete().filter((x) => x.key !== 'STUDIO_CONTENT_GITHUB_TOKEN'), 'production');
  assert.match(none.findings[0].fix, /app step writes the App rows/);
});

test('pair_alone: the write pair blocks, the mail pair warns', () => {
  const w = json([...complete(), row('STUDIO_WRITE_TOKEN', ['preview'], { type: 'sensitive' })], 'preview');
  assert.deepEqual(w.findings.map((f) => [f.code, f.name, f.level]), [['pair_alone', 'STUDIO_WRITE_TOKEN', 'error']]);
  const m = json([...complete(), row('STUDIO_RESEND_KEY', ['preview'], { type: 'sensitive' })], 'preview');
  assert.deepEqual(m.findings.map((f) => [f.code, f.level]), [['pair_alone', 'warning']]);
  assert.equal(m.complete, true);
});

test('studio_on_production (spec scenario)', () => {
  const r = json([...complete(), row('STUDIO_ENABLED', ['production'])], 'production');
  assert.deepEqual(codes(r), ['studio_on_production:STUDIO_ENABLED']);
  assert.match(r.findings[0].fix, /public host/);
});

test('preview_all_branches: a secret mind row set once for both targets, and STUDIO_ENABLED on every branch', () => {
  const rows = complete()
    .filter((x) => x.key !== 'STUDIO_CONTENT_GITHUB_TOKEN' && x.key !== 'STUDIO_ENABLED')
    .concat([
      { key: 'STUDIO_CONTENT_GITHUB_TOKEN', target: ['production', 'preview'], type: 'sensitive' },
      { key: 'STUDIO_ENABLED', target: ['preview'], type: 'plain', gitBranch: 'feature-x' },
    ]);
  const r = json(rows, 'preview');
  assert.ok(codes(r).includes('preview_all_branches:STUDIO_CONTENT_GITHUB_TOKEN'));
  assert.ok(codes(r).includes('preview_all_branches:STUDIO_ENABLED'));
  // a non-secret mind row on every branch is fine
  const ok = complete().filter((x) => !(x.key === 'STUDIO_CONTENT_REPO')).concat([{ key: 'STUDIO_CONTENT_REPO', target: ['production', 'preview'], type: 'plain' }]);
  assert.deepEqual(json(ok, 'preview').findings, []);
});

test('secret_not_sensitive: a readable, missing or unknown type (spec scenario); the Blob binding needs sensitive too', () => {
  for (const type of ['encrypted', 'plain', undefined, 'weird']) {
    const rows = complete().map((x) => (x.key === 'STUDIO_SESSION_SECRET' ? { ...x, type } : x));
    assert.deepEqual(codes(json(rows, 'preview')), ['secret_not_sensitive:STUDIO_SESSION_SECRET'], String(type));
  }
  const blob = complete().map((x) => (x.key === 'BLOB_READ_WRITE_TOKEN' ? { ...x, type: 'encrypted' } : x));
  assert.deepEqual(codes(json(blob, 'production')), ['secret_not_sensitive:BLOB_READ_WRITE_TOKEN']);
  // a missing row is reported only as missing
  assert.deepEqual(codes(json(complete().filter((x) => x.key !== 'STUDIO_TAR_WEBHOOK_SECRET'), 'production')), ['missing:STUDIO_TAR_WEBHOOK_SECRET']);
});

test('the Blob store binding row, as measured: one sensitive row for Production and every Preview branch passes both targets', () => {
  const rows = complete()
    .filter((x) => x.key !== 'BLOB_READ_WRITE_TOKEN')
    .concat([
      { key: 'BLOB_READ_WRITE_TOKEN', target: ['production', 'preview'], type: 'sensitive', gitBranch: null },
      { key: 'BLOB_STORE_ID', target: ['production', 'preview'], type: 'plain', gitBranch: null },
      { key: 'BLOB_WEBHOOK_PUBLIC_KEY', target: ['production', 'preview'], type: 'plain', gitBranch: null },
    ]);
  assert.deepEqual(json(rows, 'preview').findings, []);
  assert.deepEqual(json(rows, 'production').findings, []);
  // another secret set the same way is still flagged
  const pat = rows.filter((x) => x.key !== 'STUDIO_CONTENT_GITHUB_TOKEN').concat([row('STUDIO_CONTENT_GITHUB_TOKEN', ['production', 'preview'], { gitBranch: null })]);
  assert.deepEqual(codes(json(pat, 'preview')), ['preview_all_branches:STUDIO_CONTENT_GITHUB_TOKEN']);
});

test('per-target rows with different values are allowed (a read-only PAT on Production)', () => {
  const rows = [...complete(), row('STUDIO_CONTENT_GITHUB_TOKEN', ['production'], { value: 'other' })];
  assert.equal(json(rows, 'production').complete, true);
});

test('unknown_name: a warning; a token-shaped name is never printed (spec scenario)', () => {
  const rows = [...complete(), row('MY_OWN_FLAG', ['preview']), { key: PASTED_TOKEN, target: ['preview'], type: 'plain', gitBranch: 'dev' }];
  const r = json(rows, 'preview');
  assert.equal(r.complete, true);
  assert.deepEqual(r.findings.map((f) => [f.code, f.name, f.level]), [
    ['unknown_name', 'MY_OWN_FLAG', 'warning'],
    ['unknown_name', null, 'warning'],
  ]);
  const text = run(rows, '--target', 'preview').out;
  assert.ok(!text.includes(PASTED_TOKEN));
  assert.match(text, /One name that is not a variable name is set/);
});

test('values in the input never appear in stdout, stderr or a thrown message', () => {
  const rows = [...complete().filter((x) => x.key !== 'STUDIO_SESSION_SECRET'), row('STUDIO_CONTENT_TOKEN_SECRET', ['preview'])];
  for (const args of [['--target', 'preview'], ['--target', 'preview', '--json'], ['--target', 'production']]) {
    const r = run(rows, ...args);
    assert.ok(!(r.out + r.err).includes(VALUE));
    assert.ok(!(r.out + r.err).includes('invented-id'));
  }
  const bad = main(['--target', 'preview', 'x.json'], { readInput: () => `{"key":"${VALUE}"` });
  assert.equal(bad.code, EXIT.USAGE);
  assert.ok(!bad.err.includes(VALUE));
  assert.throws(() => readEnvList({ nope: VALUE }), (e) => !String(e.message).includes(VALUE));
});

test('VERCEL_* rows are ignored', () => {
  assert.deepEqual(json([...complete(), { key: 'VERCEL_URL', target: ['preview'], type: 'system' }], 'preview').findings, []);
});

test('usage: unknown target, unknown option, no file, unreadable file → 2', () => {
  assert.equal(main(['--target', 'staging', 'x.json'], { readInput: () => '[]' }).code, EXIT.USAGE);
  assert.equal(main(['--target', 'preview', '--frob', 'x.json'], { readInput: () => '[]' }).code, EXIT.USAGE);
  assert.equal(main(['--target', 'preview'], { readInput: () => '[]' }).code, EXIT.USAGE);
  assert.equal(main(['--target', 'preview', 'x.json'], { readInput: () => { throw new Error(VALUE); } }).code, EXIT.USAGE);
  assert.equal(main(['--target', 'preview', 'x.json'], { readInput: () => '{"a":1}' }).code, EXIT.USAGE);
});

test('the --json shape is pinned, and every code is from the closed set', () => {
  const r = json([...complete().filter((x) => x.key !== 'STUDIO_ENABLED'), row('MY_OWN_FLAG', ['preview'])], 'preview');
  assert.deepEqual(Object.keys(r), ['target', 'complete', 'findings']);
  for (const f of r.findings) {
    assert.deepEqual(Object.keys(f), ['code', 'level', 'name', 'fix']);
    assert.ok(f.code in FINDINGS);
    assert.ok(['error', 'warning'].includes(f.level));
  }
  assert.deepEqual(Object.keys(FINDINGS).sort(), [
    'group_many', 'group_none', 'missing', 'operator_row', 'own_line_unmarked', 'pair_alone', 'preview_all_branches', 'secret_not_sensitive', 'studio_on_production', 'unknown_name',
  ]);
});

test('the CLI end to end through npm script entry: exit codes 0, 1, 2', () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfhost-'));
  try {
    const f = join(dir, 'envs.json');
    const go = (rows, ...a) => {
      writeFileSync(f, JSON.stringify(rows), { mode: 0o600 });
      try {
        execFileSync('node', ['scripts/selfhost-check.mjs', ...a, f], { cwd: ROOT, stdio: 'pipe' });
        return 0;
      } catch (e) {
        return e.status;
      }
    };
    assert.equal(go(complete(), '--target', 'preview'), 0);
    assert.equal(go([], '--target', 'preview'), 1);
    assert.equal(go([], '--target', 'nowhere'), 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('selfhost-install-path: --help prints the usage, exits 0 and reads no input', () => {
  for (const argv of [['--help'], ['-h'], ['--target', 'production', '--help']]) {
    const r = main(argv, { readInput: () => assert.fail('no input read on --help') });
    assert.equal(r.code, EXIT.OK);
    assert.match(r.out, /^usage: npm run selfhost:check/);
    assert.equal(r.err, '');
  }
});
