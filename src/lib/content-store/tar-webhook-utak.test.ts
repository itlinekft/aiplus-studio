import assert from 'node:assert/strict';
import { test } from 'node:test';

import { pushUtak } from './tar-webhook.ts';

// SELFTEST — `store-page-catch-all` 4.1: a push-payload → a frissítendő utak.

const push = (...commits: Partial<Record<'added' | 'modified' | 'removed', string[]>>[]) => ({
  commits: commits.map((c) => ({ added: [], modified: [], removed: [], ...c })),
});

test('⚠ a LAP-fájl változása MINDENT frissít — a menü-tagság a láthatóságon múlik (2026-10-04)', () => {
  // A fejléc a tár-lapra mutató menüpontot csak publikált lapra rendereli, és a fejléc minden
  // statikus lapon ott van. Mérve: az `ai-fejlesztes` közzététele után egyetlen menüben sem látszott.
  for (const f of ['content/pages/oktatas__kepzesek.en.json', 'content/pages/landing.hu.json', 'content/pages/mcp.hu.json']) {
    assert.deepEqual(pushUtak(push({ modified: [f] })), { minden: true }, `LAP-NEM-MINDEN ${f}`);
  }
  assert.deepEqual(pushUtak(push({ added: ['content/pages/uj.hu.json'] })), { minden: true }, 'LAP-NEM-MINDEN új lap');
  assert.deepEqual(pushUtak(push({ removed: ['content/pages/regi.hu.json'] })), { minden: true }, 'LAP-NEM-MINDEN törölt lap');
});

test('a cikk a .html útját adja; a törölt fájl is frissít', () => {
  const r = pushUtak(push({ removed: ['content/articles/ai-slop.json'] }));
  assert.deepEqual(r, { minden: false, utak: ['/articles/ai-slop.html', '/llms.txt', '/sitemap.xml'] });
});

test('⚠ a menü-változás és az értelmezhetetlen payload MINDENT frissít — nem néma kihagyás', () => {
  assert.deepEqual(pushUtak(push({ modified: ['content/nav.hu.json'] })), { minden: true });
  assert.deepEqual(pushUtak({}), { minden: true });
  assert.deepEqual(pushUtak(null), { minden: true });
  assert.deepEqual(pushUtak({ commits: [{ added: 'x' }] }), { minden: true });
  assert.deepEqual(pushUtak(push({ added: ['content/valami-uj.json'] })), { minden: true });
});

test('a szerkesztő-tár, a draft és a tartalom-gyökéren kívüli fájl nem frissít semmit', () => {
  assert.deepEqual(
    pushUtak(push({ modified: ['content/editors.json', 'content/pages-draft/oktatas.hu.json', 'README.md'] })),
    { minden: false, utak: [] },
  );
});

test('studio-auto-connect D4: a push that touches only the auto-connect setting refreshes nothing', () => {
  assert.deepEqual(pushUtak(push({ modified: ['content/studio/auto-connect.json'] })), { minden: false, utak: [] });
  assert.deepEqual(pushUtak(push({ modified: ['content/studio/auto-connect.json', 'content/pages/a.hu.json'] })), { minden: true });
});

test('article-lifecycle D3: a cikk-draft és a cikk-archívum NEM ad teljes frissítést; az archiválás az élő úton frissít', () => {
  // ⚠ Nélküle minden cikk-mentés `minden: true`-t adna — a teljes oldal-cache minden gépelésre.
  assert.deepEqual(pushUtak(push({ modified: ['content/articles-draft/x.json'] })), { minden: false, utak: [] });
  // Az archiválás: az élő fájl törlődik (az frissít), az archív példány létrejön (az nem).
  assert.deepEqual(pushUtak(push({ removed: ['content/articles/x.json'], added: ['content/articles-archive/x.json'] })), {
    minden: false,
    utak: ['/articles/x.html', '/llms.txt', '/sitemap.xml'],
  });
});

test('social-drafts D1: a social post draft write refreshes nothing on the public site', () => {
  assert.deepEqual(pushUtak(push({ added: ['content/social-posztok/facebook-20261107-ab12cd.json'] })), { minden: false, utak: [] });
  assert.deepEqual(pushUtak(push({ modified: ['content/social-posztok/instagram-20261107-ab12cd.json'] })), { minden: false, utak: [] });
});

test('ceg-javaslat D1: a company-details proposal write or removal refreshes nothing; ceg.json itself still refreshes all', () => {
  assert.deepEqual(pushUtak(push({ added: ['content/ceg-javaslat.json'] })), { minden: false, utak: [] });
  assert.deepEqual(pushUtak(push({ removed: ['content/ceg-javaslat.json'] })), { minden: false, utak: [] });
  assert.deepEqual(pushUtak(push({ modified: ['content/ceg.json'], removed: ['content/ceg-javaslat.json'] })), { minden: true });
});

test('port-integrations: integrations.json refreshes EVERYTHING (GA sits in the root layout)', () => {
  assert.deepEqual(pushUtak({ commits: [{ added: [], modified: ['content/integrations.json'], removed: [] }] }), { minden: true });
});
