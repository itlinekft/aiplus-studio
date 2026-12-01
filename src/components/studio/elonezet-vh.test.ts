import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { type DeklaracioLike, type SzabalyLike, VH_VALTOZO, stilusLapokAtir, vhAtir } from './elonezet-vh.ts';

// SELFTEST — az előnézet vh-rögzítése (mérve élőn 2026-09-29: a landing hőse 39 833 px).

const V = `var(${VH_VALTOZO})`;

/** Egy CSSStyleDeclaration annyija, amennyit az átírás használ. */
function deklaracio(props: Record<string, string>, fontos: string[] = []): DeklaracioLike & { props: Record<string, string>; prio: Record<string, string> } {
  const prio: Record<string, string> = Object.fromEntries(fontos.map((p) => [p, 'important']));
  const d = {
    props,
    prio,
    get length() {
      return Object.keys(props).length;
    },
    item: (i: number) => Object.keys(props)[i],
    getPropertyValue: (p: string) => props[p] ?? '',
    getPropertyPriority: (p: string) => prio[p] ?? '',
    setProperty: (p: string, v: string, pr = '') => {
      props[p] = v;
      prio[p] = pr;
    },
  };
  return d;
}

test('VH-ATIR a vh és változatai a rögzített változóra; a vmax max(); a vw és a vmin érintetlen', () => {
  assert.equal(vhAtir('78vh'), `calc(78 * ${V})`);
  assert.equal(vhAtir('calc(100vh - 4rem)'), `calc(calc(100 * ${V}) - 4rem)`);
  assert.equal(vhAtir('100dvh'), `calc(100 * ${V})`);
  assert.equal(vhAtir('50svh'), `calc(50 * ${V})`);
  assert.equal(vhAtir('.5LVH'), `calc(.5 * ${V})`);
  assert.equal(vhAtir('10vmax'), `max(10vw, calc(10 * ${V}))`);
  assert.equal(vhAtir('100vw'), null);
  assert.equal(vhAtir('10vmin'), null);
  assert.equal(vhAtir('4rem'), null);
  // Többszöri hívás: az átírt értékben nincs vh, tehát nem ír újra.
  assert.equal(vhAtir(vhAtir('78vh') ?? ''), null);
});

test('VH-HELYBEN a szabályfa bejárva (@media, @layer), helyben írva, a prioritás megtartva', () => {
  const alap = deklaracio({ 'min-height': '78vh', color: 'red' });
  const media = deklaracio({ 'min-height': '88vh' }, ['min-height']);
  const vw = deklaracio({ width: '100vw' });
  const lap: { cssRules: SzabalyLike[] } = {
    cssRules: [{ cssRules: [{ style: alap }, { cssRules: [{ style: media }] }] }, { style: vw }],
  };
  const e = stilusLapokAtir([lap]);
  assert.deepEqual(e, { atirt: 2, olvashatatlan: 0 });
  assert.equal(alap.props['min-height'], `calc(78 * ${V})`);
  assert.equal(alap.props.color, 'red');
  assert.equal(media.props['min-height'], `calc(88 * ${V})`);
  assert.equal(media.prio['min-height'], 'important', 'az !important elveszett');
  assert.equal(vw.props.width, '100vw');
});

test('VH-IDEGEN a nem olvasható (más eredetű) stíluslap nem állítja meg a többit, és megszámolva', () => {
  const d = deklaracio({ height: '15vh' });
  const idegen = {
    get cssRules(): SzabalyLike[] {
      throw new Error('SecurityError');
    },
  };
  assert.deepEqual(stilusLapokAtir([idegen, { cssRules: [{ style: d }] }]), { atirt: 1, olvashatatlan: 1 });
  assert.equal(d.props.height, `calc(15 * ${V})`);
});

test('VH-KERET az előnézet MÉRÉS ELŐTT rögzít — különben a mért magasság a saját vh-ját növeli', () => {
  const E = readFileSync(new URL('./elonezet.tsx', import.meta.url), 'utf8');
  const rogzit = E.indexOf('rogzitVh(doc)');
  const meres = E.indexOf('const m = doc?.documentElement?.scrollHeight');
  assert.ok(rogzit > 0, 'az előnézet nem hívja a rogzitVh-t');
  assert.ok(meres > rogzit, 'a rögzítés a mérés UTÁN fut — az első mérés már a felfújt magasságot látja');
});
