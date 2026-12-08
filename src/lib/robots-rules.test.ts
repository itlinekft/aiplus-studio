import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { crawlRules } from './robots-rules.ts';

// The site's pictures are served at `/api/assets/…`, and robots.txt disallowed `/api/`
// for every named crawler, so no search engine or assistant could fetch them. The longer `Allow` wins over the shorter
// `Disallow` (RFC 9309 §2.2.2), so the pictures open and every other API route stays closed.

/** The rule of RFC 9309 §2.2.2: the longest matching path decides, `Allow` on a tie. */
const allowed = (rule: { allow: readonly string[]; disallow: readonly string[] }, path: string): boolean => {
  const longest = (list: readonly string[]) => Math.max(-1, ...list.filter((p) => path.startsWith(p)).map((p) => p.length));
  return longest(rule.allow) >= longest(rule.disallow);
};

test('ROBOTS-ASSETS every named crawler may fetch a stored picture, and no other API route', () => {
  const rules = crawlRules();
  assert.equal(rules[0]!.userAgent, '*');
  assert.ok(rules.some((r) => r.userAgent === 'Googlebot') && rules.some((r) => r.userAgent === 'Claude-User'));
  for (const rule of rules) {
    assert.equal(allowed(rule, '/api/assets/abc.jpg?w=640'), true, rule.userAgent);
    for (const closed of ['/api/mcp', '/api/studio/social-kep', '/api/urlap', '/api/cms/x', '/demo/']) {
      assert.equal(allowed(rule, closed), false, `${rule.userAgent} ${closed}`);
    }
    assert.equal(allowed(rule, '/impresszum'), true);
  }
});

test('ROBOTS-WIRED robots.txt takes its rules from here', () => {
  assert.match(readFileSync(new URL('../app/robots.ts', import.meta.url), 'utf8'), /rules: crawlRules\(\),/);
});
