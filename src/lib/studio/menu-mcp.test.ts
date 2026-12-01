import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { MenuMuveletSchema, menuKovetkezoLepes, studioMcpLeiras } from './menu-mcp.ts';

// SELFTEST — `site-structure-and-menu` 3.1–3.2.

const ROUTE = readFileSync(new URL('../../app/api/studio/[transport]/route.ts', import.meta.url), 'utf8');

test('MCP-SEMA az ADPS-eset lista átmegy; ismeretlen fajta és hiányzó szülő-mező elutasítva', () => {
  const adps = [{ fajta: 'beszur', szulo: '/megoldasok', href: '/megoldasok/adps', label: { hu: 'ADPS', en: 'ADPS' } }];
  assert.equal(MenuMuveletSchema.array().safeParse(adps).success, true);
  assert.equal(MenuMuveletSchema.safeParse({ fajta: 'publikal', cel: '/x' }).success, false);
  assert.equal(MenuMuveletSchema.safeParse({ fajta: 'beszur', label: 'X' }).success, false, 'a szulo (null is) kötelező');
  assert.equal(MenuMuveletSchema.safeParse({ fajta: 'beszur', szulo: null, label: 'X', planned: true }).success, true);
});

test('MCP-KIUT minden kimenetnek van következő lépése — a terv az igent, az elutasítás a kiutat mondja', () => {
  const terv = menuKovetkezoLepes({ ok: true, fazis: 'terv', terv: { nyelvek: [], sorok: [], figyelmeztetes: '' }, tervAzonosito: 't' });
  assert.match(terv, /SEMMI nem íródott/);
  // a named question, an explicit yes, then the same plan id; the pre-filled link stays as the editor's option.
  assert.match(terv, /Írd: igen/);
  assert.match(terv, /kifejezett igen után hívd újra/);
  assert.match(terv, /mod=agent/);
  assert.match(menuKovetkezoLepes({ ok: false, kod: 'elavult-terv', hiba: 'x' }), /ÚJ tervet/);
  assert.match(menuKovetkezoLepes({ ok: false, kod: 'gyerekes-torles', hiba: 'x' }), /gyerekeit/);
  assert.match(menuKovetkezoLepes({ ok: false, kod: 'nincs-cel', hiba: 'x' }), /get_site_structure/);
});

test('MCP-LEIRAS a szerver-leírás a valóságot mondja — a régi hamis állítás nem térhet vissza', () => {
  const l = studioMcpLeiras('Az Alfa');
  assert.match(l, /get_site_structure/);
  assert.match(l, /edit_menu/);
  // two phases, a named question, an explicit yes, the same plan id; buttons stay.
  assert.match(l, /KÉT FÁZISÚ/);
  assert.match(l, /Írd: igen/);
  assert.match(l, /UGYANAZZAL a tervAzonosito-val/);
  assert.match(l, /nem ellenőrzi/);
  assert.doesNotMatch(l, /szemely_teszi_elesre/);
  // ⚠ 2026-09-28-ig ez állt itt, és HAMIS volt: az ajtó 1.6.0 óta tervvel és igennel élesít.
  assert.doesNotMatch(l, /sem kap publikálási jogot/);
  assert.doesNotMatch(ROUTE, /gép-alany a feloldásban sem kap/, 'a route még a régi, hamis szöveget viszi');
  assert.match(ROUTE, /instructions: STUDIO_MCP_LEIRAS/, 'a route nem a közös leírást adja');
});

test('MCP-REG a get_site_structure és az edit_menu regisztrálva, a menü-író a közös sorosítón megy ki', () => {
  const HIVAS = `server.register${'Tool('}`;
  for (const nev of ['get_site_structure', 'edit_menu']) {
    assert.ok(ROUTE.includes(`${HIVAS}\n      '${nev}'`), `${nev} nincs regisztrálva`);
  }
  const kezdet = ROUTE.indexOf(`${HIVAS}\n      'edit_menu'`);
  const szakasz = ROUTE.slice(kezdet, ROUTE.indexOf(HIVAS, kezdet + 10) === -1 ? undefined : ROUTE.indexOf(HIVAS, kezdet + 10));
  assert.ok(szakasz.includes('menuSzerkeszt('), 'az edit_menu nem a közös magot hívja');
});

test('MM-EN menuKovetkezoLepes: English with lang=en, Hungarian unchanged with default', () => {
  // English branch: no accented Hungarian characters
  const enSaved = menuKovetkezoLepes({ ok: true, fazis: 'alkalmazva', terv: { nyelvek: [], sorok: [], figyelmeztetes: '' }, tervAzonosito: 't', verzio: null, uzenet: '' }, undefined, 'en');
  assert.doesNotMatch(enSaved, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/);
  assert.match(enSaved, /Menu saved/);
  const enStalePlan = menuKovetkezoLepes({ ok: false, kod: 'elavult-terv', hiba: 'x' }, undefined, 'en');
  assert.doesNotMatch(enStalePlan, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/);
  assert.match(enStalePlan, /NEW plan/);
  // Hungarian unchanged (default lang='hu')
  const huSaved = menuKovetkezoLepes({ ok: true, fazis: 'alkalmazva', terv: { nyelvek: [], sorok: [], figyelmeztetes: '' }, tervAzonosito: 't', verzio: null, uzenet: '' });
  assert.equal(huSaved, 'A menü mentve, a látogató már az új menüt látja. Ellenőrzésre: `get_site_structure` `parts: ["menu.tree"]`.');
  const huStalePlan = menuKovetkezoLepes({ ok: false, kod: 'elavult-terv', hiba: 'x' });
  assert.equal(huStalePlan, 'A menü közben változott: mutasd meg az ÚJ tervet (`terv.figyelmeztetes`), és az ÚJ `tervAzonosito`-val erősíts meg — igen után.');
});

test('MCP-AJTO az ajtó server action-je UGYANAZT a magot hívja, mint az MCP — és a kiutat is ugyanonnan adja', () => {
  const A = readFileSync(new URL('../../app/[locale]/(studio)/studio/actions.ts', import.meta.url), 'utf8');
  const kezdet = A.indexOf('export async function menuSzerkesztAjtonAction(');
  assert.ok(kezdet > 0, 'nincs menuSzerkesztAjtonAction');
  const szakasz = A.slice(kezdet, A.indexOf('\nexport async function', kezdet + 10));
  assert.ok(szakasz.includes('await menuSzerkeszt(f,'), 'az ajtó nem a közös magot hívja');
  assert.ok(szakasz.includes('menuKovetkezoLepes(e,'), 'az ajtó nem a közös kiutat adja');
});
