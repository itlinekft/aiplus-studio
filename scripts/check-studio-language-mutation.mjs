/**
 * THE MUTATION PROOF OF `check:studio-language` — `studio-i18n-en` 1.3, design D4.
 *
 *   node scripts/check-studio-language-mutation.mjs
 *
 * Each case of D4 is applied to its target, and the red is tied to the specific `ERROR SL<n> …` line, not to the exit
 * code (`.claude/rules/mutation-proof.md`):
 * - a Hungarian JSX text on its own line in a stage-1 component;
 * - a Hungarian JSX attribute;
 * - a key present in only one language (`studio.golive.x` in `hu.json`).
 * Every mutation is restored, and a final green run proves the tree is back.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const COMPONENT = 'src/components/studio/ui-language-switch.tsx';
const ANCHOR = '      ))}\n    </div>';

const CASES = [
  {
    name: 'Hungarian JSX text on its own line',
    file: COMPONENT,
    old: ANCHOR,
    new: '      ))}\n      Közzététel\n    </div>',
    expect: `ERROR SL1 ${COMPONENT}: 1 Hungarian string(s), baseline 0 (+1)`,
  },
  {
    name: 'a Hungarian JSX attribute',
    file: COMPONENT,
    old: ANCHOR,
    new: '      ))}\n      <span title="Nyelvváltás" />\n    </div>',
    expect: `ERROR SL1 ${COMPONENT}: 1 Hungarian string(s), baseline 0 (+1)`,
  },
  {
    name: 'a key only in Hungarian',
    file: 'messages/mag/hu.json',
    old: '"golive": {\n',
    new: '"golive": {\n      "x": "Csak magyarul",\n',
    expect: 'ERROR SL2 studio.golive.x: only in hu',
  },
];

function check() {
  try {
    return { code: 0, out: execFileSync('node', ['scripts/check-studio-language.mjs'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (e) {
    return { code: e.status ?? 1, out: `${e.stdout ?? ''}${e.stderr ?? ''}` };
  }
}

let failed = 0;
for (const c of CASES) {
  const path = join(ROOT, c.file);
  const orig = readFileSync(path, 'utf8');
  if (!orig.includes(c.old)) {
    console.error(`FAIL ${c.name}: the anchor is not in ${c.file}`);
    failed++;
    continue;
  }
  try {
    writeFileSync(path, orig.replace(c.old, c.new));
    const r = check();
    if (r.code !== 0 && r.out.includes(c.expect)) console.log(`ok   ${c.name}: ${c.expect}`);
    else {
      console.error(`FAIL ${c.name}: expected red with "${c.expect}", got exit ${r.code}:\n${r.out}`);
      failed++;
    }
  } finally {
    writeFileSync(path, orig);
  }
}

const green = check();
if (green.code !== 0) {
  console.error(`FAIL the restored tree is not green:\n${green.out}`);
  failed++;
} else console.log('ok   the restored tree is green');

process.exit(failed === 0 ? 0 : 1);
