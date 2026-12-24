// site-second-language-guided D7: the language skill (`.claude/skills/studio-language/SKILL.md`) against the script it
// drives. Its exit-code table holds the codes `site-language.mjs` can return, every `setup.*` key it names has its
// text in both languages, every command it gives exists, it never has Claude hand-edit the two files or run
// `tenant:init`, and the ownership file ships it beside `studio-update`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { EXIT } from '../studio-admin/exit.mjs';
import { COMMANDS } from './site-language.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..');
const SKILL = readFileSync(join(ROOT, '.claude', 'skills', 'studio-language', 'SKILL.md'), 'utf8');
const catalogue = (lang) => JSON.parse(readFileSync(join(ROOT, 'messages', 'mag', `${lang}.json`), 'utf8')).setup;

function section(title) {
  const start = SKILL.indexOf(`\n## ${title}\n`);
  assert.ok(start >= 0, `SKILL.md has no "## ${title}" section`);
  const end = SKILL.indexOf('\n## ', start + 4);
  return SKILL.slice(start, end < 0 ? undefined : end);
}

test('the frontmatter names the skill and says when to use it', () => {
  assert.match(SKILL, /^---\nname: studio-language\ndescription: .+\n---\n/);
});

test('the exit-code table holds exactly the codes of EXIT', () => {
  const codes = [...section('Exit codes').matchAll(/^\| (\d+) \|/gm)].map((m) => Number(m[1]));
  assert.deepEqual([...codes].sort((a, b) => a - b), [...Object.values(EXIT)].sort((a, b) => a - b));
});

test('every setup key the skill names has its text in hu and en', () => {
  const keys = new Set([...SKILL.matchAll(/`setup\.([A-Za-z]+)`/g)].map((m) => m[1]));
  assert.ok(keys.size > 5);
  for (const lang of ['hu', 'en']) {
    for (const key of keys) assert.ok(catalogue(lang)[key], `setup.${key} has no ${lang} text`);
  }
});

test('every site:language command the skill names exists', () => {
  const named = [...SKILL.matchAll(/site:language -- (\w+)/g)].map((m) => m[1]);
  assert.ok(named.length >= 3);
  for (const c of named) assert.ok(COMMANDS.includes(c), `${c} is not a command`);
  for (const c of COMMANDS) assert.ok(named.includes(c), `${c} is never named`);
});

test('the skill never hand-edits the two files, runs tenant:init, or adds everything', () => {
  assert.match(SKILL, /never edit `src\/tenant\/nyelvek\.ts` or `berlo\.json` by hand/i);
  assert.match(SKILL, /never run `tenant:init`/i);
  assert.doesNotMatch(SKILL, /git add (\.|-A)/);
  assert.doesNotMatch(SKILL, /--force|push -f/);
});

test('ownership.json ships the skill beside studio-update', () => {
  const own = JSON.parse(readFileSync(join(ROOT, 'ownership.json'), 'utf8'));
  const core = own.coreOther;
  assert.ok(core.includes('.claude/skills/studio-update/**'));
  assert.ok(core.includes('.claude/skills/studio-language/**'));
});
