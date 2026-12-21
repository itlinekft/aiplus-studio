import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { resolveCopy } from '../copy-resolver.ts';
import { AGENT_PANE_ORDER, AGENT_PANEL_TABOK, LAP_TABOK, STUDIO_TABOK, TAB_LABEL_KEY, agentBelepok, agentPaneCurrent, agentPaneEntries, agentPanelTab, aktivTab, postArchiveUrl, tervNelkuliUrl } from './studio-tab.ts';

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

test('tervNelkuliUrl drops the menu plan and keeps the open page', () => {
  assert.equal(
    tervNelkuliUrl('https://x.hu/studio/?lap=rolunk&tab=menu&mod=agent&menuTerv=abc'),
    'https://x.hu/studio/?lap=rolunk&tab=menu&mod=agent',
  );
});

test('studio-agent-pane-layout D1: the agent tab row lists the overview, then Tartalmak and the person steps', () => {
  const e = agentPaneEntries('https://x.hu/');
  assert.deepEqual(e.map((x) => x.id), ['attekintes', 'cikkek', 'menu', 'kozossegi', 'ceg', 'keret']);
  assert.deepEqual(e.map((x) => resolveCopy(x.labelKey, {}, 'hu')), ['Áttekintés', 'Tartalmak', 'Menü', 'Közösségi', 'Cégadatok', 'Keret']);
  assert.deepEqual(e.map((x) => resolveCopy(x.labelKey, {}, 'en')), ['Overview', 'Contents', 'Menu', 'Social', 'Company details', 'Frame']);
  assert.equal(e[0]?.href, 'https://x.hu/studio/?mod=agent');
  for (const x of e.slice(1)) {
    assert.equal(x.href, `https://x.hu/studio/?tab=${x.id}&mod=agent`);
    assert.equal(agentPanelTab(new URL(x.href).searchParams.get('tab')), x.id, 'the page renders it as a panel');
  }
  assert.deepEqual([...AGENT_PANE_ORDER].sort(), [...AGENT_PANEL_TABOK].sort(), 'the row and the panels are the same set');
  assert.equal(agentPaneEntries('/en')[0]?.href, '/en/studio/?mod=agent');
  assert.equal((STUDIO_TABOK as readonly string[]).includes('attekintes'), false, 'the full view never gets the overview tab');
});

test('studio-agent-pane-layout D1: the current entry', () => {
  assert.equal(agentPaneCurrent(null, null, null), 'attekintes');
  assert.equal(agentPaneCurrent('menu', null, null), 'menu');
  assert.equal(agentPaneCurrent(null, 'rolunk', null), 'cikkek', 'an open page belongs to Tartalmak, also with ?tab=menu');
  assert.equal(agentPaneCurrent(null, null, 'hir'), 'cikkek', 'an open article belongs to Tartalmak');
});

test('the tab and view switches write the address with a null state, so the router follows', () => {
  const root = join(import.meta.dirname, '..', '..', 'components');
  for (const name of ['studio-tabok.tsx', 'lap-szerkeszto.tsx']) {
    assert.ok(readFileSync(join(root, 'studio', name), 'utf8').includes('replaceState(null,'), name);
  }
  for (const file of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    assert.ok(!readFileSync(join(file.parentPath, file.name), 'utf8').includes('replaceState(window.history.state'), file.name);
  }
});
