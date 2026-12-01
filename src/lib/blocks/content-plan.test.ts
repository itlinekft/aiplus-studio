import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { BlockInstance } from './block-model.ts';
import type { ContentBodyItem, ContentTone } from './content-blocks.ts';
import { LAST_SECTION_PAD, TONE_CLASS, bodyMargins, planContentSections } from './content-plan.ts';

// SELFTEST — `content-page-blocks` 1.4.
//
// ⚠ A MÉRCE A HÉT LAP MIGRÁCIÓ ELŐTTI `page.tsx`-E (2026-09-25, `dev` `97a6fc5`), nem az,
// amit a szabálytól várnánk. Minden várt érték ott volt kiírva a JSX-ben; ha a szabály egy
// lapon elcsúszik, itt bukik előbb, mint a HTML-összevetésen.

const blk = (type: string, i: number): BlockInstance => ({ id: `b${i}`, type, props: {} });
const plan = (...types: string[]) =>
  planContentSections(types.map(blk)).map((p) => [p.alt ? 'alt' : '-', p.pad ?? '', p.span ? 'span' : '']);

const S = 'content-section';
const P = LAST_SECTION_PAD;

test('1.4 a hét lap mért szakasz-sorozata', () => {
  // oktatas: különbség · amit nem · irányok (kártyák) · ahol beszéltünk
  assert.deepEqual(plan(S, S, 'content-cards', S), [
    ['alt', '', ''], ['-', '', ''], ['alt', '', ''], ['-', P, ''],
  ]);
  // oktatas/kepzesek: miért nem egy · közönségek (tételek) · metodológia · formátum
  assert.deepEqual(plan(S, 'content-items', S, S), [
    ['alt', '', ''], ['-', '', ''], ['alt', '', ''], ['-', P, ''],
  ]);
  // oktatas/tanacsadas és oktatas/palyazatok: két szakasz
  assert.deepEqual(plan(S, S), [['alt', '', ''], ['-', P, '']]);
  // open-source és kutatas-fejlesztes: három szakasz, az utolsó `alt` ÉS levegős
  assert.deepEqual(plan(S, S, 'content-cards'), [['alt', '', ''], ['-', '', ''], ['alt', P, '']]);
  assert.deepEqual(plan(S, S, S), [['alt', '', ''], ['-', '', ''], ['alt', P, '']]);
  // open-source/eszkozok: a táblázat `alt span`, a záró szakasz sima és levegős
  assert.deepEqual(plan('content-table', S), [['alt', '', 'span'], ['-', P, '']]);
});

const p = (tone: ContentTone): ContentBodyItem => ({ key: 'k', kind: 'p', tone, text: 'x' });
const chain: ContentBodyItem = { key: 'c', kind: 'chain', steps: ['a'] };
const cta: ContentBodyItem = { key: 'cta', kind: 'cta', label: 'x' };
const link: ContentBodyItem = { key: 'l', kind: 'link', label: 'x', href: '/' };

test('1.4 a törzs-margók a mért JSX szerint', () => {
  // oktatas „Ahol eddig beszéltünk": claim · claim · aside
  assert.deepEqual(bodyMargins([p('claim'), p('claim'), p('aside')], 'b'), [
    'mt-6 lg:mt-0', 'mt-4', 'mt-6',
  ]);
  // kepzesek „metodológia": lede · lánc · törzs — a lánc UTÁNI bekezdés `mt-6`
  assert.deepEqual(bodyMargins([p('body'), chain, p('body')], 'b'), ['mt-6 lg:mt-0', 'mt-6', 'mt-6']);
  // kepzesek „formátum", tanacsadas, palyazatok, kutatas „ahol ez számít": … · CTA
  assert.deepEqual(bodyMargins([p('body'), cta], 'b'), ['mt-6 lg:mt-0', 'mt-10']);
  assert.deepEqual(bodyMargins([p('lead'), p('body')], 'b'), ['mt-6 lg:mt-0', 'mt-4']);
  // kutatas „ami ma fut", eszkozok „amit eladunk": … · kereszthivatkozás
  assert.deepEqual(bodyMargins([p('muted-lead'), link], 'b'), ['mt-6 lg:mt-0', 'mt-8']);
});

test('D4 a mért kivétel CSAK az első elemet írja át', () => {
  // open-source „Miért", kutatas „A háttér": `mt-6`, `mt-4`, `mt-4`
  assert.deepEqual(bodyMargins([p('body'), p('body'), p('body')], 'b', 'mt-6'), ['mt-6', 'mt-4', 'mt-4']);
});

test('1.4 a hat hang a mért osztályokat adja', () => {
  // A betűre egyező osztály-sorrend állítás: a HTML-összevetés a `class` attribútumot
  // szövegként hasonlítja.
  assert.equal(`mt-6 lg:mt-0 ${TONE_CLASS['claim-lead']}`, 'mt-6 lg:mt-0 border-l-2 border-accent pl-4 text-lg leading-relaxed');
  assert.equal(`mt-4 ${TONE_CLASS.claim}`, 'mt-4 border-l-2 border-accent pl-4 leading-relaxed');
  assert.equal(`mt-6 ${TONE_CLASS.aside}`, 'mt-6 text-sm text-text-secondary leading-relaxed');
  assert.equal(`mt-6 lg:mt-0 ${TONE_CLASS['muted-lead']}`, 'mt-6 lg:mt-0 text-lg text-text-secondary leading-relaxed');
  assert.equal(TONE_CLASS.lead, 'text-lg leading-relaxed');
  assert.equal(TONE_CLASS.body, 'text-text-secondary leading-relaxed');
});

test('2.3 ismeretlen elem-fajta és hang HANGOSAN bukik, a blokk-azonosítóval', () => {
  const rossz = { key: 'x', kind: 'quote', text: 'y' } as unknown as ContentBodyItem;
  assert.throws(() => bodyMargins([p('body'), rossz], 'sec-3'), /ismeretlen törzs-elem.*"quote".*sec-3.*2\. elem/);
  const rosszHang = { key: 'x', kind: 'p', tone: 'loud', text: 'y' } as unknown as ContentBodyItem;
  assert.throws(() => bodyMargins([rosszHang], 'sec-4'), /ismeretlen bekezdés-hang.*"loud".*sec-4/);
});

// ── `content-pages-wave2` — a négy 2. hullámos lap mért sorozatai (a régi `page.tsx`-ekből) ──

const it = (kind: string, extra: Record<string, unknown> = {}) =>
  ({ key: kind, kind, ...extra }) as unknown as ContentBodyItem;

test('wave2 a törzs-margók: blokk-szerű elem után mt-10, a note mt-6, szakasz-első blokk margó nélkül', () => {
  // hogyan-dolgozunk „steps": bevezető · lépések · záró bekezdés · link
  assert.deepEqual(bodyMargins([p('body'), it('numbered'), p('body'), it('link')], 'steps'), [
    'mt-6 lg:mt-0',
    'mt-10',
    'mt-10',
    'mt-8',
  ]);
  // hogyan-dolgozunk „misunderstanding": öt bekezdés, a záró megjegyzés `mt-6`
  assert.deepEqual(bodyMargins([p('body'), p('body'), p('plain'), p('note')], 'm').slice(1), ['mt-4', 'mt-4', 'mt-6']);
  // hogyan-dolgozunk „gaps": tételek után a note `mt-10`
  assert.deepEqual(bodyMargins([p('body'), it('items'), p('note'), it('link')], 'gaps'), [
    'mt-6 lg:mt-0',
    'mt-10',
    'mt-10',
    'mt-8',
  ]);
  // folytonossag „artifacts": az ábra a szakasz első eleme, a mért `gap` felülír
  assert.deepEqual(bodyMargins([it('figure'), it('items', { gap: 'mt-12' })], 'a'), ['', 'mt-12']);
});

test('wave2 a szakasz-terv: a `layout` felülír, a saját keretű blokk nem számít a váltakozásba', () => {
  const blocks: BlockInstance[] = [
    { id: 'a', type: S, props: {} },
    { id: 'b', type: S, props: {} },
    { id: 'd', type: 'content-difference', props: {} },
  ];
  const plans = planContentSections(blocks);
  assert.deepEqual(
    plans.map((x) => [x.alt, x.pad ?? '', x.ownFrame ?? false]),
    [
      [true, '', false],
      [false, P, false],
      [false, '', true],
    ],
  );
  // kinek-nem-valo első szakasza: nem alt, `pb-8`, span, ember-felület, varrattal
  const [k] = planContentSections([
    { id: 'k', type: S, props: {}, layout: { alt: false, pad: 'pb-8', span: true, surface: 'human', seam: true } },
  ]);
  assert.deepEqual([k.alt, k.pad, k.span, k.surface, k.seam], [false, 'pb-8', true, 'human', true]);
});
