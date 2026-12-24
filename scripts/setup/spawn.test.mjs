// studio-self-host-setup 4.1: the setup's child processes (design D1). Fixtures only, in temp dirs; no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SpawnRefused,
  checkSpawn,
  childEnv,
  coreScript,
  npmCommand,
  openUrl,
  openerArgs,
  openerFailed,
  openerName,
  readVercelLock,
  readVercelPin,
  resolveOnPath,
  run,
  runWithStdin,
  stageVercelLock,
  toolCommand,
  vercelCommand,
  vercelInstallCommand,
} from './spawn.mjs';

const SPAWN = fileURLToPath(new URL('./spawn.mjs', import.meta.url));
const posix = process.platform !== 'win32';
const tmp = () => mkdtempSync(join(tmpdir(), 'setup-spawn-'));
const URL_SECRET = 'https://studio.pelda.test/studio/meghivo/?token=INVENTEDtoken0123456789abcdefghijklmnopqrs';

function fakeTool(dir, name, body) {
  const f = join(dir, name);
  writeFileSync(f, `#!/bin/sh\n${body}\n`);
  chmodSync(f, 0o755);
  return f;
}

test('resolveOnPath: PATH only, absolute, never the current directory', { skip: !posix }, () => {
  const a = tmp();
  const b = tmp();
  fakeTool(b, 'gh', 'exit 0');
  writeFileSync(join(a, 'gh'), 'not executable');
  assert.equal(resolveOnPath('gh', { env: { PATH: `.::relative/bin:${a}:${b}` }, platform: 'linux' }), join(b, 'gh'));
  // a `gh` in the current directory is never picked, even with `.` or an empty entry on PATH
  const cwdGh = fakeTool(tmp(), 'gh', 'exit 0');
  assert.equal(resolveOnPath('gh', { env: { PATH: '.:' }, platform: 'linux' }), null, cwdGh);
  assert.equal(resolveOnPath('nincs-ilyen', { env: { PATH: b }, platform: 'linux' }), null);
});

test('resolveOnPath on a Windows path fixture: `.exe`, `;`-separated, drive-absolute entries only', () => {
  const have = new Set(['C:\\Program Files\\GitHub CLI\\gh.exe', 'C:\\Windows\\System32\\rundll32.exe', 'C:\\Program Files\\Git\\cmd\\git.exe']);
  const isExecutable = (f) => have.has(f);
  const env = { Path: '.;relative\\bin;;"C:\\Program Files\\GitHub CLI";C:\\Program Files\\Git\\cmd;C:\\Windows\\System32' };
  assert.equal(resolveOnPath('gh', { env, platform: 'win32', isExecutable }), 'C:\\Program Files\\GitHub CLI\\gh.exe');
  assert.equal(resolveOnPath('git', { env, platform: 'win32', isExecutable }), 'C:\\Program Files\\Git\\cmd\\git.exe');
  assert.equal(resolveOnPath(openerName('win32'), { env, platform: 'win32', isExecutable }), 'C:\\Windows\\System32\\rundll32.exe');
  assert.equal(resolveOnPath('gh', { env: { PATH: '.;relative' }, platform: 'win32', isExecutable: () => true }), null);
});

test('the opener per platform', () => {
  assert.equal(openerName('linux'), 'xdg-open');
  assert.equal(openerName('darwin'), 'open');
  // not explorer.exe: it drops a URL with a query (`?token=`) silently (measured on Windows 11, the 9.6 walk)
  assert.equal(openerName('win32'), 'rundll32.exe');
  assert.deepEqual(openerArgs('https://h/studio/meghivo/?token=x', 'win32'), ['url.dll,FileProtocolHandler', 'https://h/studio/meghivo/?token=x']);
  assert.deepEqual(openerArgs('https://h/?token=x', 'linux'), ['https://h/?token=x']);
  assert.equal(openerFailed({ platform: 'win32', code: 1 }), false, 'on win32 the exit code says nothing');
  assert.equal(openerFailed({ platform: 'win32', spawnError: true }), true);
  assert.equal(openerFailed({ platform: 'linux', code: 1 }), true);
  assert.equal(openerFailed({ platform: 'darwin', code: 0 }), false);
});

test('a failing opener that prints its argument reaches no output, and fails on POSIX', { skip: !posix }, () => {
  const bin = tmp();
  fakeTool(bin, 'xdg-open', 'echo "$1"; echo "$1" >&2; exit 3');
  fakeTool(bin, 'open', 'echo "$1"; echo "$1" >&2; exit 3');
  const script = `import { openUrl } from ${JSON.stringify(SPAWN)};
const r = await openUrl(${JSON.stringify(URL_SECRET)}, { env: { PATH: ${JSON.stringify(bin)} } });
console.log(JSON.stringify(r));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!`${r.stdout}${r.stderr}`.includes('INVENTEDtoken'), 'the URL never reaches an output');
  assert.deepEqual(JSON.parse(r.stdout.trim()), { ok: false, key: 'setup.openerFailed' });
});

test('on win32 an opener that exits 1 after success is not a failure; a spawn error is', { skip: !posix }, async () => {
  const bin = tmp();
  const marker = join(bin, 'opened');
  const opener = fakeTool(bin, 'rundll32.exe', `printf '%s|%s' "$1" "$2" > ${JSON.stringify(marker)}; exit 1`);
  const ok = await openUrl(URL_SECRET, { platform: 'win32', env: { PATH: bin }, resolve: () => opener });
  assert.deepEqual(ok, { ok: true, key: 'setup.openerOk' });
  assert.equal(readFileSync(marker, 'utf8'), `url.dll,FileProtocolHandler|${URL_SECRET}`, 'the URL is the handler argument');
  const gone = await openUrl(URL_SECRET, { platform: 'win32', env: { PATH: bin }, resolve: () => join(bin, 'missing.exe') });
  assert.deepEqual(gone, { ok: false, key: 'setup.openerFailed' });
  assert.deepEqual(await openUrl(URL_SECRET, { platform: 'linux', env: { PATH: '' } }), { ok: false, key: 'setup.openerMissing' });
});

test('npm per layout: Windows npm-cli.js, Homebrew and nvm from PATH', () => {
  const win = npmCommand({
    platform: 'win32',
    execPath: 'C:\\Program Files\\nodejs\\node.exe',
    isExecutable: (f) => f === 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js',
  });
  assert.deepEqual(win, { file: 'C:\\Program Files\\nodejs\\node.exe', prefixArgs: ['C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js'] });
  const brew = npmCommand({ platform: 'darwin', env: { PATH: '/usr/bin:/opt/homebrew/bin' }, isExecutable: (f) => f === '/opt/homebrew/bin/npm' });
  assert.deepEqual(brew, { file: '/opt/homebrew/bin/npm', prefixArgs: [] });
  const nvm = '/home/user/.nvm/versions/node/v24.11.0/bin';
  assert.deepEqual(npmCommand({ platform: 'linux', env: { PATH: `${nvm}:/usr/bin` }, isExecutable: (f) => f.startsWith(nvm) }), { file: `${nvm}/npm`, prefixArgs: [] });
  assert.equal(npmCommand({ platform: 'win32', execPath: 'C:\\n\\node.exe', isExecutable: () => false }).file, null);
});

test('child environment per tool: allow-listed, fixed values set', () => {
  const parent = {
    PATH: '/bin', HOME: '/home/user', LANG: 'hu_HU.UTF-8', HTTPS_PROXY: 'http://proxy.test:3128',
    XDG_CONFIG_HOME: '/home/user/.config', GH_CONFIG_DIR: '/tmp/gh', DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/bus', XDG_RUNTIME_DIR: '/run/user/1',
    DISPLAY: ':0', WAYLAND_DISPLAY: 'wayland-0', GH_TOKEN: 'ghp_INVENTED', GITHUB_TOKEN: 'ghp_INVENTED2', VERCEL_TOKEN: 'INVENTED',
    NODE_OPTIONS: '--require /tmp/x.js', STUDIO_CONTENT_GITHUB_TOKEN: 'github_pat_INVENTED', SECRET_X: 'x',
  };
  const keys = (tool, extra) => Object.keys(childEnv(tool, { parent, extra, platform: 'linux' })).sort();
  const base = ['HOME', 'HTTPS_PROXY', 'LANG', 'PATH'];
  assert.deepEqual(keys('gh'), [...base, 'DBUS_SESSION_BUS_ADDRESS', 'GH_CONFIG_DIR', 'GH_NO_UPDATE_NOTIFIER', 'XDG_CONFIG_HOME', 'XDG_RUNTIME_DIR'].sort());
  assert.deepEqual(keys('git'), keys('gh'));
  assert.equal(childEnv('gh', { parent, platform: 'linux' }).GH_NO_UPDATE_NOTIFIER, '1');
  assert.deepEqual(keys('opener'), [...base, 'DBUS_SESSION_BUS_ADDRESS', 'DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR'].sort());
  assert.deepEqual(keys('npm'), base);
  assert.deepEqual(keys('core'), base);
  assert.deepEqual(keys('vercel'), [...base, 'DBUS_SESSION_BUS_ADDRESS', 'VERCEL_TELEMETRY_DISABLED', 'XDG_RUNTIME_DIR'].sort());
  assert.equal(childEnv('vercel', { parent, platform: 'linux' }).VERCEL_TELEMETRY_DISABLED, '1');
  // studio:admin takes the store settings from the walk's memory (`extra`), never the parent's token
  const store = { STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_REPO: 'pelda/tartalom', STUDIO_CONTENT_BRANCH: 'main', STUDIO_CONTENT_GITHUB_TOKEN: 'github_pat_FROMWALK', OTHER: 'x' };
  const admin = childEnv('studioAdmin', { parent: { PATH: '/bin', DISPLAY: ':0', GH_TOKEN: 'x' }, extra: store, platform: 'linux' });
  assert.deepEqual(Object.keys(admin).sort(), ['DISPLAY', 'PATH', 'STUDIO_CONTENT_BACKEND', 'STUDIO_CONTENT_BRANCH', 'STUDIO_CONTENT_GITHUB_TOKEN', 'STUDIO_CONTENT_REPO']);
  assert.equal(admin.STUDIO_CONTENT_GITHUB_TOKEN, 'github_pat_FROMWALK');
  const inherited = childEnv('studioAdmin', { parent: { PATH: '/bin', STUDIO_CONTENT_GITHUB_TOKEN: 'github_pat_PARENT', STUDIO_CONTENT_BACKEND: 'git' }, platform: 'linux' });
  assert.deepEqual(Object.keys(inherited), ['PATH'], 'the store settings never come from the parent');
  for (const tool of ['gh', 'git', 'opener', 'npm', 'vercel', 'core']) {
    const e = childEnv(tool, { parent, platform: 'linux' });
    for (const k of ['GH_TOKEN', 'GITHUB_TOKEN', 'VERCEL_TOKEN', 'NODE_OPTIONS', 'STUDIO_CONTENT_GITHUB_TOKEN', 'SECRET_X']) assert.ok(!(k in e), `${tool}: ${k}`);
  }
  assert.throws(() => childEnv('shell', { parent }), SpawnRefused);
});

test('child environment on win32 matches names case-insensitively', () => {
  const e = childEnv('gh', { parent: { Path: 'C:\\x', SYSTEMROOT: 'C:\\Windows', userprofile: 'C:\\Users\\P', GH_TOKEN: 'x' }, platform: 'win32' });
  assert.deepEqual(Object.keys(e).sort(), ['GH_NO_UPDATE_NOTIFIER', 'PATH', 'SystemRoot', 'USERPROFILE']);
});

test('gh and git commands carry their own environment and an absolute file', { skip: !posix }, () => {
  const bin = tmp();
  fakeTool(bin, 'gh', 'exit 0');
  const c = toolCommand('gh', ['auth', 'status'], { env: { PATH: bin, GH_TOKEN: 'x' }, platform: 'linux' });
  assert.equal(c.file, join(bin, 'gh'));
  assert.deepEqual(c.env, { PATH: bin, GH_NO_UPDATE_NOTIFIER: '1' });
  assert.throws(() => toolCommand('vercel', []), SpawnRefused);
});

test('no shell, no .cmd, no relative file', () => {
  assert.throws(() => checkSpawn('npm', []), (e) => e.key === 'setup.spawnNotAbsolute');
  assert.throws(() => checkSpawn('C:\\Program Files\\nodejs\\npm.cmd', []), (e) => e.key === 'setup.spawnShim');
  assert.throws(() => checkSpawn('/usr/bin/x.BAT', []), (e) => e.key === 'setup.spawnShim');
});

test('the stdin-body helper: the body on stdin, never in argv', async () => {
  const secret = 'INVENTED-webhook-secret-0123456789';
  const echo = ['-e', 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>process.stdout.write(String(s.length)))'];
  const r = await runWithStdin(process.execPath, echo, JSON.stringify({ value: secret }));
  assert.equal(r.code, 0);
  assert.equal(r.stdout, String(JSON.stringify({ value: secret }).length));
  await assert.rejects(runWithStdin(process.execPath, [...echo, secret], secret), (e) => e.key === 'setup.secretInArgv');
  await assert.rejects(runWithStdin(process.execPath, [...echo, `--value=${secret}`], `{"v":"${secret}"}\n`, { secrets: [secret] }), (e) => e.key === 'setup.secretInArgv');
});

test('run: a spawn error names its code only', async () => {
  await assert.rejects(run(join(tmp(), 'nincs'), []), (e) => e instanceof SpawnRefused && e.key === 'setup.spawnFailed');
});

test('the Vercel CLI: the pin from the pin file, installed with --ignore-scripts, run as node plus its bin entry', () => {
  const root = tmp();
  assert.deepEqual(readVercelPin(root), { ok: false, key: 'setup.vercelPinMissing' });
  assert.deepEqual(vercelInstallCommand(root), { ok: false, key: 'setup.vercelPinMissing' });
  mkdirSync(join(root, 'scripts', 'setup'), { recursive: true });
  writeFileSync(join(root, 'scripts', 'setup', 'vercel-cli.json'), '{"version":"latest"}');
  assert.deepEqual(readVercelPin(root), { ok: false, key: 'setup.vercelPinInvalid' });
  writeFileSync(join(root, 'scripts', 'setup', 'vercel-cli.json'), JSON.stringify({ version: '48.1.0', source: 'npm registry, invented fixture' }));
  assert.deepEqual(readVercelPin(root), { ok: true, version: '48.1.0' });
  // 13.6: no lock, no install
  const linux = { platform: 'linux', env: { PATH: '/usr/local/bin' }, isExecutable: (f) => f === '/usr/local/bin/npm' };
  assert.deepEqual(vercelInstallCommand(root, linux), { ok: false, key: 'setup.vercelLockMissing' });
  const lockDir = join(root, 'scripts', 'setup', 'vercel-cli');
  mkdirSync(lockDir);
  const writeLock = (v) => {
    writeFileSync(join(lockDir, 'package.json'), JSON.stringify({ name: 'fixture', private: true, dependencies: { vercel: v } }));
    writeFileSync(join(lockDir, 'package-lock.json'), JSON.stringify({ lockfileVersion: 3, packages: { '': { dependencies: { vercel: v } }, 'node_modules/vercel': { version: v, integrity: 'sha512-INVENTED' } } }));
  };
  writeLock('48.0.9');
  assert.deepEqual(vercelInstallCommand(root, linux), { ok: false, key: 'setup.vercelPinInvalid' }, 'a lock that is not the pin');
  writeLock('48.1.0');
  assert.deepEqual(readVercelLock(root), { ok: true, version: '48.1.0' });

  const win = vercelInstallCommand(root, { platform: 'win32', execPath: 'C:\\n\\node.exe', isExecutable: () => true });
  assert.equal(win.file, 'C:\\n\\node.exe');
  assert.deepEqual(win.args.slice(1, 3), ['ci', '--prefix']);
  assert.ok(win.args.includes('--ignore-scripts'));
  assert.ok(!win.args.includes('install') && !win.args.some((a) => a.startsWith('vercel@')), 'never npm install, never a bare version');
  assert.ok(win.args[3].endsWith(join('.studio-setup', 'vercel-cli')));
  const nix = vercelInstallCommand(root, linux);
  assert.equal(nix.file, '/usr/local/bin/npm');
  assert.deepEqual(nix.args, ['ci', '--prefix', join(root, '.studio-setup', 'vercel-cli'), '--ignore-scripts', '--no-audit', '--no-fund']);
  stageVercelLock(root);
  for (const f of ['package.json', 'package-lock.json']) {
    assert.equal(readFileSync(join(root, '.studio-setup', 'vercel-cli', f), 'utf8'), readFileSync(join(lockDir, f), 'utf8'), `${f} copied`);
  }
  if (posix) assert.equal(statSync(join(root, '.studio-setup')).mode & 0o777, 0o700);

  assert.deepEqual(vercelCommand(root), { ok: false, key: 'setup.vercelCliMissing' });
  const pkgDir = join(root, '.studio-setup', 'vercel-cli', 'node_modules', 'vercel');
  mkdirSync(join(pkgDir, 'dist'), { recursive: true });
  writeFileSync(join(pkgDir, 'dist', 'vc.js'), '');
  writeFileSync(join(pkgDir, 'package.json'), JSON.stringify({ version: '48.1.0', bin: { vercel: './dist/vc.js', vc: './dist/vc.js' } }));
  const v = vercelCommand(root, { execPath: '/opt/node/bin/node' });
  assert.deepEqual(v, { ok: true, file: '/opt/node/bin/node', prefixArgs: [join(pkgDir, 'dist', 'vc.js')], version: '48.1.0' });
  writeFileSync(join(pkgDir, 'package.json'), JSON.stringify({ bin: '../../../../../escape.js' }));
  assert.deepEqual(vercelCommand(root), { ok: false, key: 'setup.vercelCliMissing' });
});

test('core scripts run as node plus the file', () => {
  assert.deepEqual(coreScript('/r', 'scripts/selfhost-check.mjs', { execPath: '/n/node' }), { file: '/n/node', prefixArgs: ['/r/scripts/selfhost-check.mjs'] });
});

test('the committed lock pins the same vercel as the pin file, with integrity hashes', () => {
  const here = import.meta.dirname;
  const pin = JSON.parse(readFileSync(join(here, 'vercel-cli.json'), 'utf8')).version;
  const lock = JSON.parse(readFileSync(join(here, 'vercel-cli', 'package-lock.json'), 'utf8'));
  const pkg = JSON.parse(readFileSync(join(here, 'vercel-cli', 'package.json'), 'utf8'));
  assert.equal(lock.packages['node_modules/vercel'].version, pin);
  assert.equal(pkg.dependencies.vercel, pin);
  const deps = Object.entries(lock.packages).filter(([k]) => k.startsWith('node_modules/'));
  assert.ok(deps.length > 100, 'the whole tree is locked');
  for (const [k, v] of deps) assert.ok(v.link === true || /^sha(512|1)-/.test(v.integrity ?? ''), `${k} has an integrity hash`);
});

test('the proxy variables in both spellings and a CA bundle reach every child', () => {
  const parent = { PATH: '/bin', http_proxy: 'http://p.test:3128', https_proxy: 'http://p.test:3128', no_proxy: 'localhost', HTTP_PROXY: 'http://p.test:3128', ALL_PROXY: 'socks5://p.test:1080', all_proxy: 'socks5://p.test:1080', NODE_EXTRA_CA_CERTS: '/etc/ssl/corp.pem' };
  for (const tool of ['gh', 'git', 'opener', 'npm', 'vercel', 'core', 'studioAdmin']) {
    const e = childEnv(tool, { parent, platform: 'linux' });
    for (const k of Object.keys(parent)) assert.equal(e[k], parent[k], `${tool}: ${k}`);
  }
});

// site-second-language-guided D5 (C6 child-env): the store reaches an npm child only when the walk hands it over
test('childEnv npm: the store settings and the store path come from the walk\'s extra only, never from the parent\'s environment', async () => {
  const { NPM_GATE_ENV, STORE_ENV } = await import('./spawn.mjs');
  assert.deepEqual([...NPM_GATE_ENV], [...STORE_ENV, 'STUDIO_CONTENT_STORE_PATH']);
  const parent = { PATH: '/usr/bin', HOME: '/home/x', GH_CONFIG_DIR: '/home/x/gh', DBUS_SESSION_BUS_ADDRESS: 'unix:x', STUDIO_SESSION_SECRET: 'never' };
  for (const k of NPM_GATE_ENV) parent[k] = `parent-${k}`;
  // an ordinary npm child (every other gate, every generator): nothing of the store, nothing of gh
  assert.deepEqual(childEnv('npm', { parent, platform: 'linux' }), { PATH: '/usr/bin', HOME: '/home/x' });
  // the locale gate's child: exactly what the walk passed
  const settings = { STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_REPO: 'pelda/tartalom', STUDIO_CONTENT_BRANCH: 'main', STUDIO_CONTENT_GITHUB_TOKEN: 't' };
  assert.deepEqual(childEnv('npm', { parent, extra: settings, platform: 'linux' }), { PATH: '/usr/bin', HOME: '/home/x', ...settings });
  assert.deepEqual(childEnv('npm', { parent, extra: { STUDIO_CONTENT_STORE_PATH: '/clone' }, platform: 'linux' }), { PATH: '/usr/bin', HOME: '/home/x', STUDIO_CONTENT_STORE_PATH: '/clone' });
  // a name outside the list is not taken from extra either
  assert.deepEqual(childEnv('npm', { parent, extra: { STUDIO_SESSION_SECRET: 'x', GH_TOKEN: 'y' }, platform: 'linux' }), { PATH: '/usr/bin', HOME: '/home/x' });
});
