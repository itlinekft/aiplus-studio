// studio-self-host-setup 7.1: the setup skill (`.claude/skills/studio-setup/SKILL.md`) against the scripts it drives.
// Its exit-code table holds exactly the codes of `EXIT`, every `setup.*` key it names has its text in both languages,
// it walks the steps in the scripts' order, and every flag it tells the agent to pass is one `check-step.mjs` takes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { EXIT } from '../studio-admin/exit.mjs';
import { StepError, parseArgs } from './check-step.mjs';
import { STEPS } from './state.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..');
const SKILL = readFileSync(join(ROOT, '.claude', 'skills', 'studio-setup', 'SKILL.md'), 'utf8');
const catalogue = (lang) => JSON.parse(readFileSync(join(ROOT, 'messages', 'mag', `${lang}.json`), 'utf8')).setup;

/** The text of the section under `## <title>`, up to the next `## ` heading. */
function section(title) {
  const start = SKILL.indexOf(`\n## ${title}\n`);
  assert.ok(start >= 0, `SKILL.md has no "## ${title}" section`);
  const end = SKILL.indexOf('\n## ', start + 4);
  return SKILL.slice(start, end < 0 ? undefined : end);
}

test('the exit-code table holds exactly the codes of EXIT', () => {
  const codes = [...section('Exit codes').matchAll(/^\| (\d+) \|/gm)].map((m) => Number(m[1]));
  // 3 and 6 are `site:language`'s alone (C11 `cli`): the script this skill drives never returns them
  const walk = Object.values(EXIT).filter((c) => c !== EXIT.UNAVAILABLE && c !== EXIT.SIGN_IN_REQUIRED);
  assert.deepEqual([...codes].sort((a, b) => a - b), walk.sort((a, b) => a - b));
});

test('every setup key the skill names has its text in hu and en', () => {
  const hu = catalogue('hu');
  const en = catalogue('en');
  const keys = [...new Set([...SKILL.matchAll(/`setup\.([A-Za-z]+)`/g)].map((m) => m[1]))];
  assert.ok(keys.length >= 10, `only ${keys.length} setup keys named`);
  for (const k of keys) {
    assert.equal(typeof hu[k], 'string', `hu setup.${k}`);
    assert.equal(typeof en[k], 'string', `en setup.${k}`);
  }
});

test('both paths of the walk end on the sentence that starts the guide', () => {
  assert.match(section('The steps, in order'), /`setup\.nextStepAfterGolive`/, 'the Vercel ending');
  assert.match(section('Own server (VPS) instead of Vercel'), /`setup\.nextStepAfterGolive`/, 'the own-server path');
  for (const lang of ['hu', 'en']) {
    assert.match(catalogue(lang).nextStepAfterGolive, /„mi jön most\?”/, lang);
    assert.match(catalogue(lang).nextStepAfterGolive, /Cowork/, lang);
  }
});

test('the skill walks the steps in the scripts order', () => {
  const named = [...section('The steps, in order').matchAll(/^\d+\. \*\*`([a-z]+)`\.\*\*/gm)].map((m) => m[1]);
  assert.deepEqual(named, [...STEPS]);
});

test('every flag the skill passes is one check-step.mjs takes', () => {
  // `--web` belongs to the gh login the person runs; `--version` to the shell check and the winget flags to the runtime
  // install before the walk (selfhost-install-path D2); `--propose-accept` and `--accept` belong to the visual-diff tool of
  // the skill's site-switch step (`scripts/operator/visual-diff.mjs`); none of them is the setup script's
  const notOurs = new Set(['--web', '--version', '--id', '--source', '--accept-package-agreements', '--accept-source-agreements', '--propose-accept', '--accept']);
  // the fenced block holds the Linux install lines the person runs (apt, wget, dpkg flags), never the script's
  const prose = SKILL.replace(/```[\s\S]*?```/g, '');
  const flags = [...new Set([...prose.matchAll(/(?<![\w-])(--[a-z][a-z-]*)/g)].map((m) => m[1]))].filter((f) => !notOurs.has(f));
  assert.ok(flags.includes('--protection-off') && flags.includes('--plan'), 'the answer flags are named');
  for (const f of flags) {
    if (f === '--check') continue;
    try {
      parseArgs(['prereq', f, 'x']);
    } catch (e) {
      assert.ok(e instanceof StepError, `${f}: ${e}`);
      assert.notEqual(e.key, 'setup.flagUnknown', `the skill names ${f}, which check-step.mjs does not take`);
    }
  }
});
