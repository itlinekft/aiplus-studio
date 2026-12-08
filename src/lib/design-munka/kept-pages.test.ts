/**
 * The pages whose draft the design install kept (`design-job-names-kept-pages`). Id: `KP-xx`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { createTranslator } from 'use-intl/core';

import { atmenet, keptPageOf, knowsKeptPages, munkaJson, munkaOlvas, ujMunka, type DesignMunka } from './munka.ts';
import { munkaValaszKi } from './mcp.ts';

const NOW = new Date('2026-12-08T12:00:00.000Z');
const ID = 'dm-20261208-aaaaaa';
const preview = (extra: Partial<DesignMunka> = {}): DesignMunka =>
  atmenet(atmenet(ujMunka({ id: ID, verzio: 8, kerte: 'e1', most: NOW }), 'fut', NOW), 'elonezeten', NOW, { elonezet: 'https://studio.example.test/', futas: 'run-1', ...extra });
const stored = (m: unknown) => munkaOlvas(ID, JSON.parse(JSON.stringify(m)));

test('KP-01 the record: the list survives a read and a later move; a record without it is read, with none kept', () => {
  const m = preview({ keptPages: [{ path: 'kapcsolat', lang: 'hu' }] });
  assert.deepEqual(munkaOlvas(ID, JSON.parse(munkaJson(m)))?.keptPages, [{ path: 'kapcsolat', lang: 'hu' }]);
  assert.deepEqual(atmenet(stored(m)!, 'elesites-kerve', NOW).keptPages, [{ path: 'kapcsolat', lang: 'hu' }]);
  const old = stored(preview());
  assert.ok(old);
  assert.equal(old.keptPages, undefined);
  assert.ok(!('keptPages' in old), 'an absent field is not written back');
});

test('KP-02 the record stays closed: another shape of the list reads as absent', () => {
  for (const bad of ['kapcsolat', [{ path: 'kapcsolat' }], [{ path: 'kapcsolat', lang: 'hu', why: 'x' }], [{ path: '../x', lang: 'hu' }], [{ path: 'kapcsolat', lang: 'magyar' }], null])
    assert.equal(stored({ ...preview(), keptPages: bad }), null, JSON.stringify(bad));
});

test('KP-03 a kept path is named only when it is a page draft', () => {
  assert.deepEqual(keptPageOf('content/pages-draft/kapcsolat.hu.json'), { path: 'kapcsolat', lang: 'hu' });
  assert.deepEqual(keptPageOf('content/pages-draft/szolgaltatasok__kert.en.json'), { path: 'szolgaltatasok/kert', lang: 'en' });
  for (const other of ['content/oldal-keret-draft.hu.json', 'content/design/menu-javaslat.hu.json', 'content/pages/kapcsolat.hu.json', 'content/pages-draft/a b.hu.json'])
    assert.equal(keptPageOf(other), null, other);
});

test('KP-04 a reader knows the field only when its field list holds it', () => {
  assert.ok(knowsKeptPages(readFileSync(new URL('./munka.ts', import.meta.url), 'utf8')), "this core's own reader");
  assert.ok(!knowsKeptPages("export const MUNKA_MEZOK = ['v', 'id', 'elesitve'] as const;\n// keptPages comes later\n"));
});

test('KP-05 get_design_job names each kept page, why, and the way to have it redone', () => {
  const m = preview({ keptPages: [{ path: 'kapcsolat', lang: 'hu' }, { path: 'rolunk', lang: 'en' }] });
  const v = munkaValaszKi(m, 'https://studio.example.test', NOW);
  assert.deepEqual(v.keptPages, m.keptPages);
  const step = String(v.nextStep);
  for (const part of ['kapcsolat (hu)', 'rolunk (en)', 'nem a telepítés', '„Elvetés…”', 'elvesz', 'új munká']) assert.ok(step.includes(part), `${part} :: ${step}`);
  const asked = atmenet(m, 'elesites-kerve', NOW);
  for (const later of [asked, atmenet(asked, 'elesitve', NOW)]) {
    const answer = munkaValaszKi(later, 'https://studio.example.test', NOW);
    assert.deepEqual(answer.keptPages, m.keptPages, later.allapot);
    assert.match(String(answer.nextStep), /kapcsolat \(hu\)/, later.allapot);
    assert.match(String(answer.nextStep), /nem a telepítés.*nem írta felül/, `why it was kept: ${later.allapot}`);
  }
  assert.doesNotMatch(String(munkaValaszKi(atmenet(asked, 'elesitve', NOW), 'https://studio.example.test', NOW).nextStep), /az előnézet/, 'after the go-live no preview is spoken of');
  // no preview left: nothing to name, or the advice would throw the person's draft away for nothing
  const discarding = atmenet(m, 'elvetes-kerve', NOW);
  for (const gone of [discarding, atmenet(discarding, 'elvetve', NOW), atmenet(m, 'lecserelve', NOW), atmenet(asked, 'hiba', NOW, { hiba: { kod: 'elesites_bukott' } })]) {
    const answer = munkaValaszKi(gone, 'https://studio.example.test', NOW);
    assert.ok(!('keptPages' in answer), gone.allapot);
    assert.doesNotMatch(String(answer.nextStep), /kapcsolat \(hu\)/, gone.allapot);
  }
  const none = munkaValaszKi(preview(), 'https://studio.example.test', NOW);
  assert.ok(!('keptPages' in none));
  assert.doesNotMatch(String(none.nextStep), /Elvetés…/);
});

for (const locale of ['hu', 'en'] as const) {
  test(`KP-06 the panel's sentences (${locale})`, () => {
    const messages = JSON.parse(readFileSync(new URL(`../../../messages/mag/${locale}.json`, import.meta.url), 'utf8'));
    const make = createTranslator as unknown as (c: { locale: string; messages: unknown; onError: (e: Error) => void }) => (key: string) => string;
    const t = make({ locale, messages, onError: (e) => assert.fail(e.message) });
    assert.ok(t('studio.appearance.keptTitle').length > 20);
    const redo = t('studio.appearance.keptRedo');
    assert.ok(redo.includes(t('studio.actionBar.discardEllipsis')), redo);
  });
}

test('KP-08 a refused discard tells the person what they can do themselves, in get_design_job', () => {
  const m = preview({ hiba: { kod: 'elvetes_bukott', leletek: 4 } });
  const v = munkaValaszKi(m, 'https://studio.example.test', NOW);
  assert.match(String(v.nextStep), /kérj a Claude-odtól új kinézetet/);
  assert.match(String((v.hiba as { nextStep: string }).nextStep), /kérj a Claude-odtól új kinézetet/);
});

test('KP-07 the Kinézet panel lists them', () => {
  const panel = readFileSync(new URL('../../components/studio/kinezet-panel.tsx', import.meta.url), 'utf8');
  for (const part of ['keptPagesShown(m)', "t('studio.appearance.keptTitle')", "t('studio.appearance.keptRedo')", 'data-kinezet-kept']) assert.ok(panel.includes(part), part);
});
