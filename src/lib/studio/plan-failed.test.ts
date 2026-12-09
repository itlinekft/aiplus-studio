import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { resolveCopy } from '../copy-resolver.ts';
import { planFailedVars } from './plan-failed.ts';

const compose = (error: string, lang: 'hu' | 'en') => resolveCopy('studio.deleteDialog.planFailed', planFailedVars(error, 'Restore'), lang);

test('PF-01 the refused restore sentence is joined with one full stop', () => {
  for (const lang of ['hu', 'en'] as const) {
    const refusal = resolveCopy('studio.archive.restoreBlocked', { lap: 'adatkezeles', nyelv: 'hu' }, lang);
    const text = compose(refusal, lang);
    assert.ok(text.includes(`${refusal} `), `${lang}: the refusal is not followed by the next sentence`);
    assert.doesNotMatch(text, /\.\./);
  }
});

test('PF-02 an error without its own full stop gets one', () => {
  assert.match(compose('timeout', 'hu'), /: timeout\. /);
  assert.match(compose('timeout', 'en'), /: timeout\. /);
  assert.match(compose('Still there?', 'en'), /: Still there\? /);
});

test('PF-03 the dialog composes the sentence through this rule', () => {
  const source = readFileSync(join(import.meta.dirname, '..', '..', 'components', 'studio', 'torles-parbeszed.tsx'), 'utf8');
  assert.match(source, /t\('studio\.deleteDialog\.planFailed', planFailedVars\(/);
});
