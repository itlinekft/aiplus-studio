// studio-self-host-setup 4.3: the deny-rule merge (design D1). Runs in a temp dir on a neutrally named file, never on
// a `.claude/` folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DenyMergeError, denyRules, mergeDenyRules, undoDenyRules } from './deny-merge.mjs';
import { readState } from './state.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'setup-deny-'));
const NOW = new Date('2026-11-20T10:00:00.000Z');
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));

test('the shipped deny list covers design D1', () => {
  const rules = denyRules();
  for (const r of ['Bash(vercel:*)', 'Bash(npx vercel:*)', 'Bash(node .studio-setup/vercel-cli:*)', 'Bash(gh auth token:*)', 'Bash(gh auth git-credential:*)', 'Bash(gh auth status -t:*)', 'Bash(gh auth status --show-token:*)', 'Bash(git credential fill:*)', 'Read(~/.config/gh/hosts.yml)']) {
    assert.ok(rules.includes(r), r);
  }
  assert.ok(rules.some((r) => r.startsWith('Read(') && r.includes('com.vercel.cli')));
  assert.equal(new Set(rules).size, rules.length);
});

test('a new file gets every rule; the added entries are recorded in the state', () => {
  const root = tmp();
  const f = join(root, 'neutral-settings.json');
  const r = mergeDenyRules({ root, settingsPath: f, rules: ['Bash(a:*)', 'Bash(b:*)'], now: NOW });
  assert.deepEqual(r, { added: ['Bash(a:*)', 'Bash(b:*)'], backup: null });
  assert.deepEqual(read(f), { permissions: { deny: ['Bash(a:*)', 'Bash(b:*)'] } });
  assert.deepEqual(readState(root).denyAdded, { settingsPath: f, rules: ['Bash(a:*)', 'Bash(b:*)'] });
});

test('existing entries and settings are kept, a timestamped backup is written, a re-run adds nothing', () => {
  const root = tmp();
  const f = join(root, 'neutral-settings.json');
  const before = { model: 'x', permissions: { allow: ['Bash(ls:*)'], deny: ['Bash(b:*)', 'Bash(mine:*)'] } };
  writeFileSync(f, JSON.stringify(before));
  const r = mergeDenyRules({ root, settingsPath: f, rules: ['Bash(a:*)', 'Bash(b:*)'], now: NOW });
  assert.deepEqual(r.added, ['Bash(a:*)']);
  assert.equal(r.backup, join(root, '.studio-setup', 'neutral-settings.json.bak-2026-11-20T10-00-00-000Z'), 'under .studio-setup/');
  assert.ok(!readdirSync(root).some((n) => n.includes('.bak-')), 'no backup next to the settings file');
  assert.equal(statSync(join(root, '.studio-setup')).mode & 0o777, 0o700);
  assert.deepEqual(read(r.backup), before);
  assert.deepEqual(read(f), { model: 'x', permissions: { allow: ['Bash(ls:*)'], deny: ['Bash(b:*)', 'Bash(mine:*)', 'Bash(a:*)'] } });
  assert.deepEqual(readState(root).denyAdded.rules, ['Bash(a:*)'], 'only what it added');
  assert.deepEqual(mergeDenyRules({ root, settingsPath: f, rules: ['Bash(a:*)', 'Bash(b:*)'], now: NOW }), { added: [], backup: null });
  assert.deepEqual(readState(root).denyAdded.rules, ['Bash(a:*)']);
  assert.ok(!readdirSync(root).some((n) => n.endsWith('.tmp')), 'no temp file left');
});

test('15.4: only the newest settings backup is kept under .studio-setup/', () => {
  const root = tmp();
  const f = join(root, 'neutral-settings.json');
  const dir = join(root, '.studio-setup');
  writeFileSync(f, JSON.stringify({ permissions: { deny: [] } }));
  const first = mergeDenyRules({ root, settingsPath: f, rules: ['Bash(a:*)'], now: NOW });
  const second = mergeDenyRules({ root, settingsPath: f, rules: ['Bash(a:*)', 'Bash(b:*)'], now: new Date('2026-11-21T10:00:00.000Z') });
  const third = undoDenyRules({ root, now: new Date('2026-11-22T10:00:00.000Z') });
  const backups = readdirSync(dir).filter((n) => n.includes('.bak-'));
  assert.deepEqual(backups, ['neutral-settings.json.bak-2026-11-22T10-00-00-000Z'], 'the newest only');
  assert.ok(!existsSync(first.backup) && !existsSync(second.backup));
  assert.deepEqual(read(third.backup).permissions.deny, ['Bash(a:*)', 'Bash(b:*)'], 'it holds the file as it was just before');
  // another file's backups and the state are not touched
  writeFileSync(join(dir, 'other.json.bak-2026-01-01T00-00-00-000Z'), '{}');
  writeFileSync(f, JSON.stringify({ permissions: { deny: [] } }));
  mergeDenyRules({ root, settingsPath: f, rules: ['Bash(c:*)'], now: new Date('2026-11-23T10:00:00.000Z') });
  assert.deepEqual(readdirSync(dir).filter((n) => n.includes('.bak-')).sort(), ['neutral-settings.json.bak-2026-11-23T10-00-00-000Z', 'other.json.bak-2026-01-01T00-00-00-000Z']);
  assert.ok(existsSync(join(dir, 'state.json')));
});

test('a malformed file is refused and left as it was', () => {
  for (const text of ['{not json', '[]', '{"permissions": []}', '{"permissions": {"deny": "Bash(x)"}}', '{"permissions": {"deny": [1]}}']) {
    const root = tmp();
    const f = join(root, 'neutral-settings.json');
    writeFileSync(f, text);
    assert.throws(() => mergeDenyRules({ root, settingsPath: f, rules: ['Bash(a:*)'] }), (e) => e instanceof DenyMergeError && e.key === 'setup.settingsMalformed', text);
    assert.equal(readFileSync(f, 'utf8'), text);
    assert.ok(!existsSync(join(root, '.studio-setup', 'state.json')));
  }
});

test('undo removes exactly the entries the merge added, keeping the person\'s own and later ones', () => {
  const root = tmp();
  const f = join(root, 'neutral-settings.json');
  writeFileSync(f, JSON.stringify({ permissions: { deny: ['Bash(mine:*)'] } }));
  mergeDenyRules({ root, settingsPath: f, rules: ['Bash(a:*)', 'Bash(mine:*)', 'Bash(c:*)'], now: NOW });
  const later = read(f);
  later.permissions.deny.push('Bash(later:*)');
  writeFileSync(f, JSON.stringify(later));
  const u = undoDenyRules({ root, now: new Date('2026-11-21T10:00:00Z') });
  assert.deepEqual(u.removed, ['Bash(a:*)', 'Bash(c:*)']);
  assert.ok(existsSync(u.backup));
  assert.equal(u.backup.startsWith(join(root, '.studio-setup') + '/'), true, 'the undo backup lands under .studio-setup/ too');
  assert.deepEqual(read(f).permissions.deny, ['Bash(mine:*)', 'Bash(later:*)']);
  assert.equal(readState(root).denyAdded, undefined);
  assert.deepEqual(undoDenyRules({ root }), { removed: [], backup: null });
});

// studio-self-host-setup 6.2: on Windows the Code tab runs commands with the PowerShell tool, which `Bash(…)` rules do
// not match (5.1), so every command rule ships in both forms; the `Read(…)` rules stay single.
test('each Bash(…) command rule has its PowerShell(…) twin, and the reverse', () => {
  const rules = denyRules();
  const inner = (prefix) => rules.filter((r) => r.startsWith(`${prefix}(`) && r.endsWith(')')).map((r) => r.slice(prefix.length + 1, -1));
  const bash = inner('Bash');
  const ps = inner('PowerShell');
  assert.ok(bash.length > 0);
  assert.deepEqual([...ps].sort(), [...bash].sort());
  for (const p of bash) assert.ok(rules.indexOf(`PowerShell(${p})`) === rules.indexOf(`Bash(${p})`) + 1, `twin next to Bash(${p})`);
  assert.ok(rules.every((r) => /^(Bash|PowerShell|Read|Edit|Write)\(.+\)$/.test(r)), 'only command, Read, Edit and Write rules');
  assert.ok(!rules.some((r) => r.startsWith('PowerShell(') && r.slice(11).startsWith('~')), 'no Read path got a command twin');
  assert.ok(rules.includes('PowerShell(npx vercel:*)'), '5.1: the rule that did not stop `npx vercel --version`');
});

test('the merge adds both forms of every command rule and the undo removes both', () => {
  const root = tmp();
  const f = join(root, 'neutral-settings.json');
  writeFileSync(f, JSON.stringify({ permissions: { deny: ['Bash(mine:*)'] } }));
  const rules = denyRules();
  const r = mergeDenyRules({ root, settingsPath: f, now: NOW });
  assert.deepEqual(r.added, rules);
  const merged = read(f).permissions.deny;
  for (const rule of rules.filter((x) => x.startsWith('Bash('))) {
    assert.ok(merged.includes(rule), rule);
    assert.ok(merged.includes(`PowerShell(${rule.slice(5)}`), `PowerShell twin of ${rule}`);
  }
  const u = undoDenyRules({ root, now: new Date('2026-11-21T10:00:00Z') });
  assert.deepEqual(u.removed, rules);
  assert.deepEqual(read(f).permissions.deny, ['Bash(mine:*)']);
  assert.ok(!read(f).permissions.deny.some((x) => x.startsWith('PowerShell(')));
});

// studio-self-host-setup 13.5: the spellings the merge review got past the prefix rules. A small matcher of the
// permission syntax: `prefix:*` matches the command line's start, any other `*` matches any run of characters
// (spaces too), and the rest is literal; a file rule's `**` matches any path below.
function matches(rule, tool, subject) {
  const m = /^(\w+)\((.*)\)$/.exec(rule);
  if (!m || m[1] !== tool) return false;
  const pattern = m[2].endsWith(':*') ? `${m[2].slice(0, -2)}*` : m[2];
  const re = new RegExp(`^${pattern.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
  return re.test(subject);
}
const denied = (tool, subject) => denyRules().some((r) => matches(r, tool, subject));

test('the matcher itself: a prefix rule matches the start, a wildcard any run, nothing else', () => {
  assert.ok(matches('Bash(gh auth token:*)', 'Bash', 'gh auth token --hostname github.com'));
  assert.ok(!matches('Bash(gh auth token:*)', 'Bash', 'echo gh auth token'));
  assert.ok(!matches('Bash(gh auth token:*)', 'PowerShell', 'gh auth token'));
  assert.ok(matches('Bash(*credential fill*)', 'Bash', 'printf x | git -c a=b credential fill'));
  assert.ok(!denied('Bash', 'git status'), 'an everyday command passes');
  assert.ok(!denied('Bash', 'npm run check:mag'));
});

test('every spelling the review named is denied, in Bash and in PowerShell', () => {
  const forms = [
    'git -C . credential fill',
    'git -C /home/someone/site credential approve',
    'printf "protocol=https\\nhost=github.com\\n" | git credential fill',
    'git -c credential.helper= credential fill',
    'git credential-manager get',
    'echo x | git-credential-manager get',
    'gh auth status --hostname github.com --show-token',
    'gh auth status -h github.com -t',
    'gh auth status --show-token',
    'node .studio-setup/vercel-cli/node_modules/.bin/vercel whoami',
    '.studio-setup/vercel-cli/node_modules/.bin/vercel env ls',
    'npm x --prefix .studio-setup/vercel-cli vercel api /v2/user',
    'npm exec --prefix .studio-setup/vercel-cli -- vercel whoami',
    'node .studio-setup\\vercel-cli\\node_modules\\vercel\\dist\\index.js whoami',
    'npx -y vercel whoami',
    'npm x vercel whoami',
    'secret-tool lookup service gh:github.com',
    'security find-generic-password -s gh:github.com -w',
    'cmdkey /list',
  ];
  for (const f of forms) {
    assert.ok(denied('Bash', f), `Bash: ${f}`);
    assert.ok(denied('PowerShell', f), `PowerShell: ${f}`);
  }
  for (const tool of ['Edit', 'Write']) {
    assert.ok(denied(tool, '.studio-setup/state.json'), `${tool} of the state`);
    assert.ok(denied(tool, '.studio-setup/vercel-cli/package.json'), `${tool} under the CLI folder`);
  }
});

// studio-self-host-setup 15.3: the spellings round 2 of the merge review got past the rules.
test('15.3: a combined short flag holding t, the CLI under any vercel-cli/node_modules, and the other runners are denied', () => {
  const forms = [
    'gh auth status -at',
    'gh auth status -aat',
    'gh auth status -h github.com -at',
    'gh auth status -ath github.com',
    'node ../site/.studio-setup/vercel-cli/node_modules/vercel/dist/index.js whoami',
    'cd .studio-setup && node vercel-cli/node_modules/.bin/vercel whoami',
    'vercel-cli/node_modules/.bin/vercel env pull',
    'node vercel-cli\\node_modules\\vercel\\dist\\index.js whoami',
    'npx -p vercel vercel whoami',
    'npx -y -p vercel@latest vercel env ls',
    'npx --package vercel vercel whoami',
    'npx --package=vercel vercel whoami',
    'pnpm dlx vercel whoami',
    'pnpm --silent dlx vercel env ls',
    'bunx vercel whoami',
    'bunx --bun vercel whoami',
  ];
  for (const f of forms) {
    assert.ok(denied('Bash', f), `Bash: ${f}`);
    assert.ok(denied('PowerShell', f), `PowerShell: ${f}`);
  }
  for (const f of ['gh auth status', 'gh auth status -h github.com', 'npx playwright test', 'pnpm dlx prettier --check .', 'bunx tsc --noEmit']) {
    assert.ok(!denied('Bash', f), `still allowed: ${f}`);
  }
});

test('the deny list says it makes the common forms harder, not that it keeps the agent out', () => {
  const about = JSON.parse(readFileSync(join(import.meta.dirname, 'claude-deny.json'), 'utf8')).about;
  assert.match(about, /makes? the common forms harder/);
  assert.doesNotMatch(about, /keeps? the agent from/);
});
