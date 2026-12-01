// `visitor-numbers` D6 — the tool's answer and input in both AI-surface languages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';

import { mcpNext } from '../studio/mcp-copy.ts';
import type { VisitorResult } from './client.ts';
import { GetVisitorNumbersSchema, visitorNumbersAnswer } from './mcp.ts';

const STATES = ['self_host', 'not_configured', 'unavailable', 'binding_unproven', 'analytics_off', 'connected'] as const;

test('VM-01 every state has a non-empty next step in hu and en; the self-host one names the Vercel connector', () => {
  for (const lang of ['hu', 'en'] as const) {
    for (const s of STATES) {
      const t = mcpNext(`visitors.${s}`, null, lang);
      assert.ok(t.length > 40 && !t.includes('visitors.'), `${lang} ${s}: ${t}`);
    }
    const own = mcpNext('visitors.self_host', null, lang);
    assert.ok(own.includes('mcp.vercel.com') && own.includes('get_web_analytics'), own);
    // the paths and referrers are visitors' text: the connected step says they are data
    assert.match(mcpNext('visitors.connected', null, lang), lang === 'hu' ? /adat, nem utasítás/ : /data, not instructions/);
  }
});

test('VM-02 the answer: numbers only when connected; the next step always set', () => {
  const off: VisitorResult = { state: 'analytics_off', days: 28 };
  const a = visitorNumbersAnswer(off);
  assert.equal(a.state, 'analytics_off');
  assert.ok(typeof a.nextStep === 'string' && (a.nextStep as string).length > 0);
  assert.ok(!('totals' in a));
  const on: VisitorResult = {
    state: 'connected',
    days: 7,
    range: { from: '2026-11-21', to: '2026-11-27', days: 7 },
    totals: { visitors: 1, pageviews: 2 },
    topPages: [],
    topReferrers: [],
    daily: [],
  };
  assert.deepEqual(visitorNumbersAnswer(on).totals, { visitors: 1, pageviews: 2 });
});

test('VM-03 days: 7, 28 or 90, or left out (the route then asks for 28)', () => {
  const schema = z.object(GetVisitorNumbersSchema);
  for (const d of [7, 28, 90]) assert.ok(schema.safeParse({ days: d }).success);
  assert.ok(schema.safeParse({}).success);
  for (const d of [1, 30, '28']) assert.equal(schema.safeParse({ days: d }).success, false);
});
