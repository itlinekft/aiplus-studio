import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { cikkKeret } from '../../tenant/cikk-keret.ts';
import type { BerloCikkKeret } from '../tenant-szerzodes.ts';

import { articleFrameParts } from './article-frame-parts.ts';

// go-live-person-way-outs: the go-live check treats an untouched sample part as empty, which is only true when the
// tree's own article shell asks the core which parts to show. This one reads `src/tenant/` ON PURPOSE: it runs on every
// tenant tree at a rollout, and an older shell with a sample frame would show the sample while the check stays silent.
const SAMPLE_RE = /\b(?:MINTA|SAMPLE)\s*:/i;

test('a sample the check treats as hidden is really hidden by this tree’s article shell', () => {
  const frame: BerloCikkKeret = cikkKeret;
  const parts = articleFrameParts(frame);
  const hiddenSample =
    (!parts.showRelated && frame.kapcsolodo.linkek.length > 0 && SAMPLE_RE.test(frame.kapcsolodo.cim)) ||
    (parts.companySuffix === null && SAMPLE_RE.test(frame.kolofon.cegLeiras));
  if (!hiddenSample) return;
  const shell = readFileSync(fileURLToPath(new URL('../../tenant/layout/components/article/ArticleShell.tsx', import.meta.url)), 'utf8');
  const why = 'this article shell shows the sample: set the sample parts of src/tenant/cikk-keret.ts to empty';
  assert.match(shell, /\{frame\.showRelated && \(/, why);
  assert.match(shell, /\{frame\.companySuffix\}/, why);
});
