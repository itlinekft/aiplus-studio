/**
 * A page's or an article's go-live on a site that is still being built: the answer, which both the
 * pane and the door's caller get, must not say that visitors see it. They get the „Épül” page until the site's own
 * go-live. Invented data only.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import { figyelmeztetes } from './ajto-terv.ts';
import { elerhetosegUtoirat } from './elerhetoseg.ts';
import { goLiveMessage, publicState, scheduledMessage } from './golive-message.ts';

const roots: string[] = [];
after(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
});

function store(oldal: string | null) {
  const root = mkdtempSync(join(tmpdir(), 'golive-building-'));
  roots.push(root);
  if (oldal !== null) writeFileSync(join(root, 'oldal.json'), oldal);
  return createFileStore(root);
}

const KEYS = ['studio.save.goliveDone', 'studio.save.publishedAndLive', 'studio.articleLifecycle.shown', 'studio.articleLifecycle.publishedAndShown'];
const LIVE = JSON.stringify({ v: 1, allapot: 'elo', elesitve: '2026-01-01T00:00:00.000Z' });
const BUILDING = JSON.stringify({ v: 1, allapot: 'epul' });

test('GLB-01 on a building site no go-live sentence says the visitor sees it, and it names the „Épül” page', async () => {
  for (const oldal of [BUILDING, null]) {
    for (const key of KEYS) {
      const hu = await goLiveMessage(store(oldal), key, { nyelvek: 'hu' }, 'hu');
      assert.doesNotMatch(hu, /elérhető a látogatónak|sitemap/, key);
      assert.match(hu, /az oldal még épül/, key);
      assert.match(hu, /„Épül” oldalt/, key);
      assert.match(hu, /élesítve/i, key);
      const en = await goLiveMessage(store(oldal), key, { nyelvek: 'en' }, 'en');
      assert.doesNotMatch(en, /available to visitors|sitemap/i, key);
      assert.match(en, /still being built/, key);
    }
  }
});

const AT = '2099-03-01T09:00:00.000Z';
const SCHEDULED = ['studio.save.scheduledDone', 'studio.articleLifecycle.scheduled'];

test('GLB-03 on a building site no scheduled go-live sentence says the visitor sees it at that time', async () => {
  for (const key of SCHEDULED) {
    for (const oldal of [BUILDING, null, '{ not json']) {
      const hu = await scheduledMessage(store(oldal), key, { nyelvek: 'hu', ido: AT }, 'hu');
      assert.doesNotMatch(hu, /láthatóvá a látogatónak/, key);
      assert.match(hu, /Időzítve/, key);
      assert.ok(hu.includes(AT), key);
      const en = await scheduledMessage(store(oldal), key, { nyelvek: 'en', ido: AT }, 'en');
      assert.doesNotMatch(en, /visible to visitors/i, key);
      assert.ok(en.includes(AT), key);
    }
    assert.match(await scheduledMessage(store(BUILDING), key, { nyelvek: 'hu', ido: AT }, 'hu'), /az időpont után is az „Épül” oldalt látja/);
    assert.match(await scheduledMessage(store(BUILDING), key, { nyelvek: 'en', ido: AT }, 'en'), /still being built/);
    assert.match(await scheduledMessage(store(LIVE), key, { nyelvek: 'hu', ido: AT }, 'hu'), /láthatóvá a látogatónak/);
  }
});

test('GLB-02 on a live site the sentence is unchanged', async () => {
  const hu = await goLiveMessage(store(LIVE), 'studio.save.goliveDone', { nyelvek: 'hu' }, 'hu');
  assert.equal(hu, 'Élesítve (hu). A lap mostantól elérhető a látogatónak, és bekerült a sitemapbe.');
});

test('GLB-04 the go-live PLAN of a building site says so before it speaks of visitors; a hide says nothing of it', () => {
  const scope = { locales: ['hu'], menuEntries: [], site: 'building' as const };
  const cel = { tipus: 'lap', ut: 'proba' } as const;
  for (const fajta of ['lathatova', 'kozzetetel-elesites'] as const) {
    assert.match(figyelmeztetes({ fajta, cel }, scope, 'hu'), /^⚠ Az oldal még épül/);
    assert.match(figyelmeztetes({ fajta, cel }, scope, 'en'), /^⚠ The site is still being built/);
    assert.doesNotMatch(figyelmeztetes({ fajta, cel }, { ...scope, site: 'live' as const }, 'hu'), /még épül/);
  }
  assert.doesNotMatch(figyelmeztetes({ fajta: 'visszavonas', cel }, scope, 'hu'), /még épül/);
});

// ── the three site states, one helper ────────────────────────────────────────

const UNREADABLE = '{ not json';
/** What promises a visitor something on a site whose own go-live is not known to have happened. */
const PROMISE = { hu: /elérhető a látogatónak|a látogató csak az URL|sitemapbe\./, en: /available to visitors|visitors reach it/i };

test('GLB-05 the one helper answers live, building or unknown', async () => {
  assert.equal(await publicState(store(LIVE)), 'live');
  assert.equal(await publicState(store(BUILDING)), 'building');
  assert.equal(await publicState(store(null)), 'building');
  assert.equal(await publicState(store(UNREADABLE)), 'unknown');
});

test('GLB-06 an unreadable state: the success sentence says the Studio, and that the visitor depends on the site\'s go-live', async () => {
  for (const key of KEYS) {
    assert.match(await goLiveMessage(store(UNREADABLE), key, { nyelvek: 'hu' }, 'hu'), /Studióban már élő.*saját élesítésétől függ/, key);
    assert.match(await goLiveMessage(store(UNREADABLE), key, { nyelvek: 'en' }, 'en'), /live in the Studio.*own go-live/, key);
  }
  for (const key of SCHEDULED) assert.match(await scheduledMessage(store(UNREADABLE), key, { nyelvek: 'hu', ido: AT }, 'hu'), /saját élesítésétől függ/, key);
});

test('GLB-07 the plan on an unreadable or unstated site says so before it speaks of visitors', () => {
  const cel = { tipus: 'lap', ut: 'proba' } as const;
  const elerhetoseg = { forrasok: [], javaslat: [] };
  for (const fajta of ['lathatova', 'kozzetetel-elesites', 'kozzetetel', 'menu-kivetel'] as const) {
    for (const site of ['unknown', undefined] as const) {
      const scope = { locales: ['hu'], menuEntries: [], elerhetoseg, site };
      for (const idopont of [undefined, AT]) {
        assert.match(figyelmeztetes({ fajta, cel, idopont }, scope, 'hu'), /^⚠ Most nem sikerült megnézni/, fajta);
        assert.match(figyelmeztetes({ fajta, cel, idopont }, scope, 'en'), /^⚠ It could not be checked/, fajta);
        assert.doesNotMatch(figyelmeztetes({ fajta, cel, idopont }, scope, 'hu'), /a látogató csak az URL ismeretében/, fajta);
      }
    }
    assert.doesNotMatch(figyelmeztetes({ fajta, cel }, { locales: ['hu'], menuEntries: [], elerhetoseg, site: 'building' }, 'en'), /visitors reach it only if they know/);
  }
  assert.match(figyelmeztetes({ fajta: 'lathatova', cel }, { locales: ['hu'], menuEntries: [], elerhetoseg, site: 'live' }, 'hu'), /a látogató csak az URL ismeretében/);
});

test('GLB-08 the reachability postscript promises no visitor unless the site is live', async () => {
  for (const tipus of ['lap', 'cikk'] as const) {
    for (const oldal of [BUILDING, UNREADABLE]) {
      const saidHu = await elerhetosegUtoirat(store(oldal), { tipus, ut: 'proba' }, 'hu');
      assert.match(saidHu, /ELÉRHETŐSÉG/);
      assert.doesNotMatch(saidHu, PROMISE.hu);
      const saidEn = await elerhetosegUtoirat(store(oldal), { tipus, ut: 'proba' }, 'en');
      assert.match(saidEn, /REACHABILITY/);
      assert.doesNotMatch(saidEn, PROMISE.en);
    }
    assert.match(await elerhetosegUtoirat(store(LIVE), { tipus, ut: 'proba' }, 'hu'), /a látogató csak az URL/);
    assert.match(await elerhetosegUtoirat(store(LIVE), { tipus, ut: 'proba' }, 'en'), PROMISE.en);
  }
});

test('GLB-09 no source reads the site state as a raw boolean', () => {
  const root = new URL('../../', import.meta.url);
  const bad: string[] = [];
  for (const f of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!/\.tsx?$/.test(f) || /\.test\./.test(f)) continue;
    // `siteBuilding` is also a catalogue key (`studio.home.siteBuilding`), so only a call counts.
    if (/siteBuilding\(|publicState\([^;]*\)\)?\s*(===|!==)\s*(true|false)/.test(readFileSync(new URL(f, root), 'utf8'))) bad.push(f);
  }
  assert.deepEqual(bad, []);
});
