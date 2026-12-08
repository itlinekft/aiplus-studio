import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  iro,
  leirasSzoveg,
  katalogusIndex,
  leltar,
  olvaso,
  readOnlyNames,
  STUDIO_TOOLS,
  TOOL_PART_KEYS,
  type ToolLeirat,
} from './tool-katalogus.ts';

/** A forrás KOMMENT NÉLKÜL — különben egy tagadó állítás a saját magyarázatára illeszkedik. */
function kod(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const MEZOK = ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint'] as const;

/** Attrapp-sor a szerkezeti tesztekhez — a `sor()` szándékosan privát. */
const probaSor = (name: string, annotations: ReturnType<typeof olvaso>): ToolLeirat => ({
  name,
  readOnly: annotations.readOnlyHint,
  summary: { hu: 'x', en: 'x' },
  leiras: { visszaad: 'v', mikor: 'm', nemTud: 'n', utana: 'u' },
  description: 'v\n\nm\n\nn\n\nu',
  atfedes: [],
  annotations,
});

test('⚠ MIND A NÉGY annotáció jelen van MINDEN soron (2.3)', () => {
  assert.ok(STUDIO_TOOLS.length > 0, 'üres katalóguson ez a teszt semmit nem bizonyítana');
  for (const t of STUDIO_TOOLS) {
    for (const m of MEZOK) {
      assert.equal(typeof t.annotations[m], 'boolean', `${t.name}: a(z) ${m} hiányzik vagy nem boolean`);
    }
  }
});

test('⚠⚠ a readOnly SZÁRMAZTATOTT — nem tud ellentmondani az annotációnak (2.4)', () => {
  for (const t of STUDIO_TOOLS) {
    assert.equal(t.readOnly, t.annotations.readOnlyHint, `${t.name}: a két mező szétcsúszott`);
  }
});

test('⚠ a forrásban NINCS mód a readOnly külön megadására', () => {
  // Ha valaki felvesz egy `readOnly:` paramétert a `sor()`-ba, a szétcsúszás lehetősége
  // visszatér — és a fenti teszt ezt csak akkor venné észre, ha valaki ki is használja.
  const forras = kod('./tool-katalogus.ts');
  const sorFn = forras.slice(forras.indexOf('function sor('));
  const body = sorFn.slice(0, sorFn.indexOf('\n}'));
  assert.ok(
    !/readOnly\s*:\s*(true|false)/.test(body),
    'a sor() literálisan állítja a readOnly-t — akkor nem származtatott',
  );
  assert.ok(body.includes('annotations.readOnlyHint'), 'a readOnly nem az annotációból jön');
});

test('minden név EGYEDI — a kulcs ezen áll vagy bukik', () => {
  const nevek = STUDIO_TOOLS.map((t) => t.name);
  assert.equal(new Set(nevek).size, nevek.length, `duplikált tool-név: ${nevek.join(', ')}`);
});

test('minden sornak van MINDKÉT nyelvű összefoglalója, és egyik sem üres', () => {
  for (const t of STUDIO_TOOLS) {
    assert.ok(t.summary.hu.trim().length > 0, `${t.name}: hiányzó HU összefoglaló`);
    assert.ok(t.summary.en.trim().length > 0, `${t.name}: hiányzó EN összefoglaló`);
  }
});

test('az olvaso() és az iro() ellentétes readOnlyHintet ad', () => {
  assert.equal(olvaso().readOnlyHint, true);
  assert.equal(iro({}).readOnlyHint, false);
});

test('⚠ az iro() alapértelmezései a LEGÓVATOSABBAK — nem idempotens, nem destruktív', () => {
  // Egy „biztosan idempotens" alapértelmezés azt jelentené, hogy aki elfelejti megadni,
  // erősebbet állít a tooljáról, mint amit tud.
  const a = iro({});
  assert.equal(a.idempotentHint, false, 'az alapértelmezés nem lehet idempotens');
  assert.equal(a.destructiveHint, false);
  assert.equal(a.openWorldHint, false);
});

test('readOnlyNames CSAK az olvasókat adja', () => {
  const minta: ToolLeirat[] = [probaSor('a', olvaso()), probaSor('b', iro({}))];
  const nevek = readOnlyNames(minta);
  assert.ok(nevek.has('a'));
  assert.ok(!nevek.has('b'), '⚠⚠ egy ÍRÓ tool került a nem-naplózandók közé');
});

test('katalogusIndex név szerint indexel', () => {
  const idx = katalogusIndex(STUDIO_TOOLS);
  for (const t of STUDIO_TOOLS) assert.equal(idx.get(t.name)?.name, t.name);
  assert.equal(idx.get('nincs-ilyen'), undefined);
});

test('a leltár a kért nyelven ad, és NEM ad darabszámot', () => {
  const hu = leltar(STUDIO_TOOLS, 'hu');
  assert.equal(hu.length, STUDIO_TOOLS.length);
  assert.equal(hu[0]!.summary, STUDIO_TOOLS[0]!.summary.hu);
  assert.equal(leltar(STUDIO_TOOLS, 'en')[0]!.summary, STUDIO_TOOLS[0]!.summary.en);
  // A visszatérés tömb: a darabszám a HÍVÁS helyén számolódik, nem a modulban rögzül.
  assert.ok(Array.isArray(hu));
});

test('⚠ a modul forrása nem ír le tool-darabszámot', () => {
  // A prózába írt szám pontosan az a sodródás, ami miatt a check:mcp-leltar létezik.
  const forras = kod('./tool-katalogus.ts');
  assert.ok(!/\b\d+\s*(db\s*)?tool\b/i.test(forras), 'darabszám került a forrásba');
});

// ── A LEÍRÁS ALAKJA (5.1) és az ÁTFEDÉS (5.2) ───────────────────────────────

test('5.1 — MINDEN sor mind a NÉGY leírás-elemet hordozza, és egyik sem üres', () => {
  assert.ok(STUDIO_TOOLS.length > 0, 'üres katalóguson ez semmit nem bizonyítana');
  for (const t of STUDIO_TOOLS) {
    for (const k of ['visszaad', 'mikor', 'nemTud', 'utana'] as const) {
      assert.ok(t.leiras[k].trim().length > 0, `${t.name}: üres ${k}`);
    }
  }
});

test('⚠⚠ 5.1 — a DÖNTŐ mondat ELÖL: a description a `visszaad`-dal KEZDŐDIK', () => {
  // A követelmény indoka az, hogy a kliens CSONKOLHAT — a maradék az, amit a hívó
  // elolvas. Ha a sorrend elcsúszik, a csonkolás a rossz felét hagyja meg.
  for (const t of STUDIO_TOOLS) {
    assert.ok(t.description.startsWith(t.leiras.visszaad), `${t.name}: nem a visszaad áll elöl`);
  }
});

test('5.1 — a négy elem a KÖTÖTT sorrendben követi egymást', () => {
  for (const t of STUDIO_TOOLS) {
    const helyek = [t.leiras.visszaad, t.leiras.mikor, t.leiras.nemTud, t.leiras.utana].map((r) =>
      t.description.indexOf(r),
    );
    assert.ok(helyek.every((h) => h >= 0), `${t.name}: valamelyik elem nincs a leírásban`);
    assert.deepEqual(helyek, [...helyek].sort((a, b) => a - b), `${t.name}: felcserélt sorrend`);
  }
});

test('⚠ a description SZÁRMAZTATOTT — a forrásban nincs mód kézzel megadni', () => {
  // Ha valaki felvesz egy `description:` paramétert a `sor()`-ba, az 5.1 szerkezeti
  // garanciája elveszett: a négy elem ott maradna, de nem az menne ki a kliensnek.
  const forras = kod('./tool-katalogus.ts');
  const sorFn = forras.slice(forras.indexOf('function sor('));
  const fej = sorFn.slice(0, sorFn.indexOf('): ToolLeirat'));
  assert.ok(!/description\s*:/.test(fej), 'a sor() kézzel írt description-t fogad');
  const body = sorFn.slice(0, sorFn.indexOf('\n}'));
  assert.ok(body.includes('leirasSzoveg('), 'a description nem az építőből jön');
});

test('⚠⚠ 5.2 — az ÁTFEDÉS SZIMMETRIKUS: ha A megnevezi B-t, B is megnevezi A-t', () => {
  // ⚠ Ma minden `atfedes` üres, tehát ez vákuumban igaz — és pont ezért van MOST
  // megírva: a szabály akkor kötelez, amikor a második tool megérkezik, nem utólag,
  // amikor már egy féloldalas említés áll a fán.
  const nevek = new Set(STUDIO_TOOLS.map((t) => t.name));
  for (const t of STUDIO_TOOLS) {
    for (const masik of t.atfedes) {
      assert.ok(masik !== t.name, `${t.name}: önmagára hivatkozik átfedésként`);
      assert.ok(nevek.has(masik), `${t.name}: nem létező toolra hivatkozik (${masik})`);
      const parja = STUDIO_TOOLS.find((x) => x.name === masik)!;
      assert.ok(
        parja.atfedes.includes(t.name),
        `féloldalas átfedés: ${t.name} megnevezi ${masik}-t, de ${masik} nem nevezi meg ${t.name}-t`,
      );
    }
  }
});

test('⚠ 5.2 — ahol VAN átfedés, a leírás KI IS MONDJA a másik nevét', () => {
  // Az átfedés-mondatot az építő fűzi hozzá, nem a szerző — ez a teszt azt méri, hogy
  // tényleg kimegy a kliensnek, nem csak a katalógusban áll.
  for (const t of STUDIO_TOOLS) {
    for (const masik of t.atfedes) {
      assert.ok(t.description.includes(masik), `${t.name}: a leírás nem nevezi meg ${masik}-t`);
    }
  }
});

test('⚠ az átfedés-mondat SZÁRMAZTATOTT — az építő fűzi hozzá', () => {
  const forras = kod('./tool-katalogus.ts');
  const fn = forras.slice(forras.indexOf('function leirasSzoveg('));
  const body = fn.slice(0, fn.indexOf('\n}'));
  assert.ok(body.includes('atfedes'), 'az átfedés nem az építőn megy át');
});

test('⚠⚠ 5.2 — az építő KIÍRJA az átfedést (közvetlenül mérve, mert a katalógusban ma vákuum)', () => {
  const l = { visszaad: 'V.', mikor: 'M.', nemTud: 'N.', utana: 'U.' };
  const nelkul = leirasSzoveg(l, []);
  const vele = leirasSzoveg(l, ['lap_olvas', 'lap_lista']);
  assert.ok(!nelkul.includes('Átfedés'), 'átfedés nélkül is átfedés-mondatot fűz hozzá');
  assert.ok(vele.includes('lap_olvas') && vele.includes('lap_lista'), 'az átfedő nevek nem mennek ki');
  // ⚠ És a négy elem ETTŐL SEM csúszik el: az átfedés a VÉGÉRE kerül, nem a döntő mondat elé.
  assert.ok(vele.startsWith('V.'), 'az átfedés-mondat a döntő mondat elé került');
  assert.ok(vele.indexOf('Átfedés') > vele.indexOf('U.'), 'az átfedés nem a négy elem UTÁN áll');
});

test('studio-i18n-en D6 — every row has its four parts in the catalogue, and the description is built from them', () => {
  // The text lives in `messages/mag/{hu,en}.json` `mcp.tools.<name>.{returns,when,cannot,next}` (and the `title`, 6.2); the type and the
  // order stay the builder's. Read from the catalogue file itself, not from the `.ts` source.
  for (const nyelv of ['hu', 'en']) {
    const kat = JSON.parse(readFileSync(new URL(`../../../messages/mag/${nyelv}.json`, import.meta.url), 'utf8')) as {
      mcp: { tools: Record<string, Record<string, string>> };
    };
    for (const t of STUDIO_TOOLS) {
      const r = kat.mcp.tools[t.name];
      assert.ok(r, `${nyelv}: ${t.name} has no mcp.tools entry`);
      assert.deepEqual(Object.keys(r).sort(), [...Object.values(TOOL_PART_KEYS), 'title'].sort(), `${nyelv}: ${t.name}`);
    }
  }
  const forras = kod('./tool-katalogus.ts');
  assert.ok(!/visszaad:\s*['"`][^'"`]*[áéíóöőúüű]/.test(forras), 'a description part is written inline again instead of in the catalogue');
});

test('the supplement writer\'s description names the one exception to the publish right: the guide\'s switch (guided-next-step D6)', () => {
  for (const nyelv of ['hu', 'en']) {
    const kat = JSON.parse(readFileSync(new URL(`../../../messages/mag/${nyelv}.json`, import.meta.url), 'utf8')) as {
      mcp: { tools: Record<string, Record<string, string>> };
    };
    const r = kat.mcp.tools.studio_set_skill_supplement!;
    assert.match(r.cannot!, /Publikálói jog kell|publisher right/, `${nyelv}: the rule itself stays`);
    assert.match(r.cannot!, /kivéve|except/, `${nyelv}: cannot names the exception`);
    assert.match(r.cannot!, /`site-guide`/, nyelv);
    assert.match(r.cannot!, /`next-step-offers: off`/, nyelv);
    assert.match(r.cannot!, /bármelyik szerkesztő|any editor/, nyelv);
    assert.match(r.next!, /következő lépés ajánlását|next-step offers/, `${nyelv}: next says how a switch-only plan is shown`);
    assert.match(r.next!, /`warning`/, nyelv);
    assert.match(r.next!, /`nextStep`/, nyelv);
  }
  const t = STUDIO_TOOLS.find((x) => x.name === 'studio_set_skill_supplement');
  assert.ok(t?.description.includes('`next-step-offers: off`'), 'the built description carries the exception');
  // `kod()` strips comments, so the raw file is read: the comment beside the row must not go on saying "publisher only".
  const raw = readFileSync(new URL('./tool-katalogus.ts', import.meta.url), 'utf8');
  assert.match(raw, /guided-next-step` D6\): a change of the `site-guide` supplement/, 'the comment beside the row names the exception');
});

test('the two rule writers are destructive, so a client that prompts only on destructive tools asks the person', () => {
  for (const name of ['studio_set_skill_supplement', 'studio_add_rule_entry']) {
    const t = STUDIO_TOOLS.find((x) => x.name === name);
    assert.ok(t, name);
    assert.deepEqual(t.annotations, { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false }, name);
  }
});
