import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resolveCopy } from '../copy-resolver.ts';
import { AGENT_PANEL_TABOK, LAP_TABOK, STUDIO_TABOK, TAB_LABEL_KEY, agentBelepok, agentPanelTab, aktivTab, postArchiveUrl } from './studio-tab.ts';

// SELFTEST — `studio-menu-structure` 1.1.

test('a sorrend a referenciáé, Agent nélkül', () => {
  assert.deepEqual([...STUDIO_TABOK], ['elonezet', 'menu', 'cikkek', 'lapok', 'seo', 'indulas', 'ceg', 'keret', 'kozossegi']);
  for (const t of STUDIO_TABOK) {
    for (const lang of ['hu', 'en'] as const) assert.doesNotMatch(resolveCopy(TAB_LABEL_KEY[t], {}, lang), /^\[/, `nincs felirat: ${t} ${lang}`);
  }
});

test('az ismert fül nyer — lappal minden fül', () => {
  for (const t of STUDIO_TABOK) assert.equal(aktivTab(t, true), t);
});

test('⚠ lap-fül lap NÉLKÜL nem nyer — üres panel helyett a Tartalmak', () => {
  for (const t of LAP_TABOK) assert.equal(aktivTab(t, false), 'cikkek', t);
  assert.equal(aktivTab('menu', false), 'menu');
});

test('ismeretlen vagy hiányzó fül → az alapértelmezés', () => {
  for (const kert of [null, undefined, '', 'agent', 'Menu', 'xyz']) {
    assert.equal(aktivTab(kert, true), 'elonezet', String(kert));
    assert.equal(aktivTab(kert, false), 'cikkek', String(kert));
  }
});

test('the agent overview links every person-step panel in the agent view', () => {
  const b = agentBelepok('https://x.hu/');
  assert.deepEqual(b.map((e) => e.tab), [...AGENT_PANEL_TABOK]);
  assert.deepEqual(b.map((e) => resolveCopy(e.cimkeKod, {}, 'hu')), ['Menü', 'Közösségi', 'Cégadatok', 'Keret', 'Tartalmak']);
  for (const e of b) {
    assert.equal(e.href, `https://x.hu/studio/?tab=${e.tab}&mod=agent`);
    assert.equal(agentPanelTab(new URL(e.href).searchParams.get('tab')), e.tab, 'the page renders it as a panel');
  }
  assert.equal(agentBelepok('')[0]?.href, '/studio/?tab=menu&mod=agent');
});

test('BH-15: postArchiveUrl leaves the archived page/article and preserves view mode', () => {
  assert.equal(
    postArchiveUrl('https://x.hu/studio/?lap=szolgaltatasok/minta#top', 'szerkeszto'),
    'https://x.hu/studio/?mod=teljes&tab=cikkek',
  );
  assert.equal(
    postArchiveUrl('https://x.hu/studio/?cikk=teszt-cikk', 'szerkeszto'),
    'https://x.hu/studio/?mod=teljes&tab=cikkek',
  );
  assert.equal(
    postArchiveUrl('https://x.hu/studio/?lap=szolgaltatasok/minta&mod=agent', 'agent'),
    'https://x.hu/studio/?mod=agent',
  );
  assert.equal(
    postArchiveUrl('https://x.hu/en/studio/?lap=about&tab=elonezet', 'szerkeszto'),
    'https://x.hu/en/studio/?mod=teljes&tab=cikkek',
  );
});
