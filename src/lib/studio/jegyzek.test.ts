import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import { jegyzekSorok, lapCim, nezetFeloldas, type CikkForras, type LapForras } from './jegyzek.ts';
import { azonossag } from '../../tenant/identity.ts';

// SELFTEST — `studio-menu-structure` 2.1.

const dok = (seo?: string, fej?: string, blokk = 2): PageDocument =>
  ({
    path: 'x',
    template: 't',
    allow: [],
    blocks: Array.from({ length: blokk }, (_, i) => ({ id: `b${i}`, type: 't', props: {} })),
    ...(seo === undefined ? {} : { seo: { title: seo } }),
    ...(fej === undefined ? {} : { header: { title: fej } }),
  }) as unknown as PageDocument;

const lap = (kulcs: string, d: PageDocument | null, elo = true): LapForras => ({ kulcs, dok: d, elo, url: `/${kulcs}/` });
const cikk = (slug: string, frissitve: string | null): CikkForras => ({ slug, cim: slug, frissitve, allapot: 'kozzeteve', url: `/articles/${slug}.html` });

test('⚠ lapok ELŐBB kulcs szerint (a családok egymás mellett), cikkek UTÁNA dátum szerint csökkenően', () => {
  const sorok = jegyzekSorok(
    [lap('oktatas', dok('O')), lap('megoldasok/gyartoszoftver', dok('Gy')), lap('megoldasok', dok('M')), lap('oktatas/kepzesek', dok('K'))],
    [cikk('regi', '2026-01-01'), cikk('uj', '2026-09-01'), cikk('datum-nelkul', null)],
  );
  assert.deepEqual(
    sorok.map((s) => (s.tipus === 'lap' ? s.kulcs : `cikk:${s.slug}`)),
    ['megoldasok', 'megoldasok/gyartoszoftver', 'oktatas', 'oktatas/kepzesek', 'cikk:uj', 'cikk:regi', 'cikk:datum-nelkul'],
  );
});

test('a lap-sor: típus, cím (vagy kulcs), blokkszám, nyelvi jelenlét, élő-állapot', () => {
  const [a, b] = jegyzekSorok([lap('a', dok('A lap', undefined, 3), false), lap('b', null, false)], []);
  assert.deepEqual(a, { tipus: 'lap', kulcs: 'a', cim: 'A lap', blokkDb: 3, vanNyelven: true, elo: false, url: '/a/', allapot: 'nem-el', draftVan: false, draftUnreadable: false });
  assert.equal(b.tipus === 'lap' && b.cim, 'b', 'a hiányzó dokumentum a kulcsát mutatja');
  assert.equal(b.tipus === 'lap' && b.vanNyelven, false);
});

test('az elrendezés: ismert érték nyer, minden más → lista', () => {
  for (const n of ['lista', 'kartyak', 'tablazat'] as const) assert.equal(nezetFeloldas(n), n);
  for (const n of [null, undefined, '', 'grid', 'Lista']) assert.equal(nezetFeloldas(n), 'lista');
});

test('page-draft-layer 3.2 a jegyzék-sor a lap-állapotot ÉS a draft létét külön viszi', () => {
  const [sor] = jegyzekSorok([{ ...lap('a', dok('A', undefined, 1)), allapot: 'el', draftVan: true }], []);
  assert.equal(sor.tipus === 'lap' && sor.allapot, 'el');
  assert.equal(sor.tipus === 'lap' && sor.draftVan, true);
});

// ── A LISTA FELIRATAI — tulajdonosi döntés 2026-09-26/27 ─────────────────────
// A cikk és a lap UGYANAZT a szókészletet kapja: élő · ütemezett. A „közzétéve" a „Publikálás"
// és az „Élesítés" közti különbséget mosná el — a lapoknál ezért tűnt el, itt sem térhet vissza.
test('a Tartalmak lista cikk-címkéje: élő / ütemezett — nem „közzétéve"', async () => {
  const { readFileSync } = await import('node:fs');
  const forras = readFileSync(new URL('../../components/studio/tartalom-jegyzek.tsx', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');
  assert.equal(forras.includes("'közzétéve'"), false, 'a régi „közzétéve" címke visszakerült');
  const katalogus = JSON.parse(readFileSync(new URL('../../../messages/mag/hu.json', import.meta.url), 'utf8')) as {
    studio: { contents: Record<string, string> };
  };
  assert.equal(Object.values(katalogus.studio.contents).includes('közzétéve'), false, 'a régi „közzétéve" címke visszakerült');
  assert.equal(katalogus.studio.contents.statusLive, 'élő');
  assert.equal(katalogus.studio.contents.statusScheduled, 'ütemezett');
  assert.match(forras, /sor\.allapot === 'kozzeteve'\s*\?\s*\[t\('studio\.contents\.statusLive'\)/);
  assert.equal(
    (forras.match(/\[t\('studio\.contents\.statusScheduled'\)/g) ?? []).length,
    2,
    'a lap és a cikk ütemezett-címkéje eltér',
  );
  assert.match(
    forras,
    /sor\.tipus === 'lap' \? sor\.allapot === 'el' : sor\.allapot === 'kozzeteve'/,
    'BH-20: Megnyitás link must only render for live pages and published articles (avoiding 404s on hidden/draft items)',
  );
});
