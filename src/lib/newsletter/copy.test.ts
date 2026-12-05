import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resolveCopy } from '../copy-resolver.ts';
import { studioTools } from '../studio/tool-katalogus.ts';

// SELFTEST — `newsletter-cold-read-fold` (tasks 1.2–1.4): the newsletter's person-facing and AI-surface sentences
// claim only what the code measures. Each case is a mislead or a slow-down the first cold read named (2026-12-05).

const both = (key: string, vars: Record<string, string> = {}) => (['hu', 'en'] as const).map((l) => resolveCopy(key, vars, l));

test('NC-01 „ready” says what was checked, not that the newsletter works (1.2)', () => {
  const [panelHu, panelEn] = both('studio.measurement.newsletterReady');
  assert.doesNotMatch(panelHu!, /működik/, 'the panel reads only the settings and the key');
  assert.match(panelHu!, /beállítások és a kulcs megvannak/);
  assert.doesNotMatch(panelEn!, /works/);
  const [nextHu, nextEn] = both('mcp.next.newsletter.ready');
  assert.doesNotMatch(nextHu!, /működik/);
  assert.match(nextHu!, /elfogadta a kulcsot/, 'the status tool did call the provider');
  assert.match(nextHu!, /nem próbál ki/, 'no subscription or confirmation mail was tried');
  assert.doesNotMatch(nextEn!, /works/);
});

test('NC-02 removal says blocked account-wide, nothing deleted, and where a deletion is done (1.3)', () => {
  const [planHu, planEn] = both('mcp.next.newsletter.removePlan', { list: 'Hírlevél', planId: 'p1', minutes: '15' });
  assert.match(planHu!, /egész szolgáltatói fiókjából/);
  assert.match(planHu!, /nem törli/);
  assert.match(planHu!, /szolgáltató saját felületén/);
  assert.doesNotMatch(planHu!, /törölhető-e/);
  assert.match(planEn!, /does not delete/);
  const [capHu] = both('mcp.newsletter.removeCapability');
  assert.doesNotMatch(capHu!, /törlése/);
  const tool = studioTools('hu').find((t) => t.name === 'studio_remove_newsletter_subscriber')!;
  assert.doesNotMatch(tool.description, /más listáról nem vesz le/, 'no second, contradicting effect');
  assert.match(tool.description, /Semmit nem töröl/);
  const [failedHu, failedEn] = both('mcp.newsletter.providerFailed');
  assert.match(failedHu!, /letiltása nem biztos/);
  assert.doesNotMatch(failedHu!, /törlése/);
  assert.match(failedEn!, /blocked/);
  const [liveHu] = both('mcp.guide.newsletter.live');
  assert.match(liveHu!, /letiltása a szolgáltatónál/);
  assert.doesNotMatch(liveHu!, /levétele/);
  const title = resolveCopy('mcp.tools.studio_remove_newsletter_subscriber.title', {}, 'hu');
  assert.doesNotMatch(title, /levétele/);
});

test('NC-03 the list question carries where the list name is; the integration tools name the newsletter (1.4)', () => {
  const [qHu, qEn] = both('studio.integrations.newsletter.questionOn', { listId: '7' });
  assert.match(qHu!, /7 azonosítójú listájára\? A lista nevét/);
  assert.match(qEn!, /list with id 7/);
  for (const name of ['set_integration', 'get_integrations']) {
    for (const lang of ['hu', 'en'] as const) {
      const t = studioTools(lang).find((x) => x.name === name)!;
      assert.match(t.description, lang === 'hu' ? /hírlev/ : /newsletter/, `${name} (${lang}) names the newsletter module`);
    }
  }
});

test('NC-04 the publish refusals say what to ask Claude, and keep the tool and key names the spec requires (1.4)', () => {
  const [offHu, offEn] = both('studio.publishGate.newsletterOff');
  assert.match(offHu!, /Kérd meg a Claude-odat/);
  assert.match(offHu!, /set_integration/);
  assert.match(offEn!, /Ask your Claude/);
  const [notReadyHu, notReadyEn] = both('studio.publishGate.newsletterNotReady', { missing: 'STUDIO_NEWSLETTER_API_KEY' });
  assert.match(notReadyHu!, /Kérd meg a Claude-odat/);
  assert.match(notReadyHu!, /STUDIO_NEWSLETTER_API_KEY néven/);
  assert.match(notReadyHu!, /nem a chatbe/);
  assert.match(notReadyEn!, /Ask your Claude/);
});
