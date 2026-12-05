import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { deriveBlocks, imageCount, writeBlock, type ArticleBlock } from './blocks.ts';
import { tesztCikkek } from './teszt-cikkek.ts';

/**
 * SELFTEST — a cikk blokk-modellje, `studio-native-articles` 1.2–1.7.
 *
 * ⚠ A tárgy két dolog, és a második a drága: (a) hogy a bontás a MAI hat cikken helyes,
 * (b) hogy a HOLNAPI cikken se romoljon el némán. A (b) miatt van a kerítés-ág, amit a
 * mai adat NEM feszít ki — l. lent.
 */

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const ARTICLES = join(ROOT, 'content', 'articles');

/**
 * A hat cikk törzse — A TÁROLT DOKUMENTUMOKBÓL.
 *
 * ⚠ 2026-09-25-ig ezek `content/articles/<slug>.md` másolatok voltak; a 2.x migrációval a
 * tár-dokumentum (`<slug>.json`) lett a repóbeli igazság, és a `.md` másolatok kiestek. A
 * teszt ezért AZT méri, ami tényleg kimegy — nem egy mellette élő második alakot.
 */
function forrasok(): { slug: string; body: string }[] {
  // the tenant's articles, or the seed's sample when it has none (`teszt-cikkek.ts`)
  return tesztCikkek<{ slug: string; body: string }>(ROOT).map((doc) => ({ slug: doc.slug, body: doc.body }));
}

const ids = (blokkok: ArticleBlock[]) => blokkok.map((b) => b.id);

// ── 1.2: típusok és származtatott azonosítók ────────────────────────────────

test('1.2 — a négy típus felismerése', () => {
  const body = [
    '## Why I am writing this',
    '',
    'Egy bekezdés.',
    '',
    '> Egy idézet.',
    '',
    '![alt](/articles/figures/x/hero.png)',
  ].join('\n');
  const b = deriveBlocks(body);
  assert.deepEqual(
    b.map((x) => x.type),
    ['heading', 'paragraph', 'quote', 'image'],
  );
  assert.equal(b[0].level, 2);
  // ⚠ 1.7 párja: a címsor SZÖVEGE jön vissza, a `##` jelölő nélkül.
  assert.equal(b[0].text, 'Why I am writing this');
});

test('1.2 — a címsor azonosítója a szövegének slugja', () => {
  const b = deriveBlocks('## Why I am writing this\n\nSzöveg.\n');
  assert.equal(b[0].id, 'why-i-am-writing-this');
  assert.equal(b[1].id, 'p2');
});

test('1.2 — ÜTKÖZÉSNÉL -2, -3 (és a pozicionálissal is ütközhet)', () => {
  const b = deriveBlocks('## Mérés\n\nA.\n\n## Mérés\n\nB.\n\n## Mérés\n');
  assert.deepEqual(ids(b), ['meres', 'p2', 'meres-2', 'p4', 'meres-3']);

  /*
   * ⚠ A POZICIONÁLISSAL VALÓ ÜTKÖZÉS SEM ELMÉLETI, de szűkebb, mint elsőre látszik — és
   * ezt a teszt MÉRTE ki: egy „p2" szövegű címsor, ami HISZEN a második blokk, nem ütközik
   * semmivel, mert a `p2` nevet épp ő viszi el (pozicionális azonosítót csak nem-címsor
   * kap). Az ütközés akkor áll elő, ha a címsor slugja egy KÉSŐBBI blokk sorszámára esik:
   * itt a „p3" című címsor az első blokk, a harmadik blokk pedig `p3` volna.
   * Két azonos azonosító mellett az írás a MÁSIKAT találná el — némán.
   */
  const utkozo = deriveBlocks('## p3\n\nA.\n\nB.\n');
  assert.deepEqual(ids(utkozo), ['p3', 'p2', 'p3-2']);
});

test('1.2 — nyers <img> és a BUILD-IDEJŰ JELÖLŐK is kép-blokkok', () => {
  const b = deriveBlocks(
    '<img src="figures/x/hero.png" class="hero-image" />\n\n<!-- HERO -->\n\n<!-- FIGURE: 2 -->\n',
  );
  assert.deepEqual(
    b.map((x) => x.type),
    ['image', 'image', 'image'],
  );
});

test('⚠⚠ a FIGURE-jelölőt az írás ELUTASÍTJA — különben némán kiesne az ábra', () => {
  /*
   * Mérve 2026-09-24: a `claude-4-7-vs-4-6-orchestration` és a `spec-to-merged-anatomy`
   * 2-2 `<!-- FIGURE: N -->` jelölőt visz, és az upstream build ezekből ágrajzot ágyaz be.
   * Ha a jelölő `paragraph` volna, egy agent átírhatná szöveggé — és az ábra eltűnne úgy,
   * hogy a szöveg megvan, az URL jó, és egyetlen kapu sem szól.
   */
  const body = 'Bevezető.\n\n<!-- FIGURE: 1 -->\n\nZáró.\n';
  const kep = deriveBlocks(body).find((b) => b.type === 'image');
  assert.ok(kep !== undefined, 'a FIGURE-jelölő nem kép-blokk lett');
  const r = writeBlock(body, kep.id, 'Egy ábra helyett szöveg.');
  assert.equal(r.ok === false && r.error, 'image_block');
});

// ── 1.3: KERÍTÉS- és TÁBLÁZAT-tudat ─────────────────────────────────────────

test('⚠⚠ 1.3 — az ÜRES SORT tartalmazó kód-kerítés EGY blokk marad', () => {
  /*
   * ⚠ EZT A FIXTÚRÁT A MAI ADAT NEM ADJA MEG, és ez a mérés lényeges része.
   * Mérve 2026-09-24 a hat forráson: 14 kerítés-jel (7 kerítés), és egyikben SINCS üres
   * sor. Vagyis egy naiv, üres sor mentén vágó bontó MA zöldet kapna a valódi cikkeken —
   * a hiba az első olyan kódrészletnél jelenne meg, amiben van üres sor, és onnantól
   * minden későbbi pozicionális azonosító elcsúszna. A szintetikus fixtúra tehát nem
   * „kitalált eset", hanem a holnapi cikk.
   */
  const body = [
    '## Kód',
    '',
    '```python',
    'def a():',
    '    pass',
    '',
    'def b():',
    '    pass',
    '```',
    '',
    'Az utolsó bekezdés.',
  ].join('\n');

  const b = deriveBlocks(body);
  assert.deepEqual(
    b.map((x) => x.type),
    ['heading', 'paragraph', 'paragraph'],
  );
  // A kerítés EGYBEN maradt: mindkét jel ugyanabban a blokkban áll.
  assert.equal(b[1].text.split('```').length - 1, 2);
  assert.ok(b[1].text.includes('def b():'), 'a kerítés második fele külön blokkba esett');

  // ⚠ ÉS A LÉNYEG: a KÉSŐBBI azonosító nem csúszott el. Naiv bontással a záró bekezdés
  // `p4` lenne (mert a kerítés kettéhasadna), nem `p3`.
  assert.equal(b[2].id, 'p3');
  assert.equal(b[2].text, 'Az utolsó bekezdés.');
});

test('⚠ 1.3 — a kerítésen BELÜLI `#` sor NEM címsor (0.4 hamis pozitívja)', () => {
  // A `claude-4-7-vs-4-6-orchestration.md:282` pontosan ilyen: python-kerítésen belüli
  // megjegyzés. Egy soralapú bontó itt címsort látna, és elvágná a kódot.
  const body = ['```python', '# subprocess_utils.py + bin/set-common.sh', 'x = 1', '```'].join('\n');
  const b = deriveBlocks(body);
  assert.equal(b.length, 1);
  assert.equal(b[0].type, 'paragraph');
});

test('1.3 — a táblázat EGY blokk marad, nyers sorokkal', () => {
  const body = ['| a | b |', '| --- | --- |', '| 1 | 2 |', '| 3 | 4 |'].join('\n');
  const b = deriveBlocks(body);
  assert.equal(b.length, 1);
  assert.equal(b[0].text.split('\n').length, 4);
});

test('⚠ a záró kerítés HOSSZABB jellel is zár, rövidebbel NEM', () => {
  // CommonMark: a záró jel legalább olyan hosszú, mint a nyitó. Egy „bármelyik ``` zár"
  // egyszerűsítés a négyjeles kerítésben álló háromjeles példát zárásnak hinné.
  const b = deriveBlocks('````\n```\nbelső\n```\n````\n');
  assert.equal(b.length, 1);
});

test('⚠ a hat valódi cikken MINDEN azonosító egyedi', () => {
  for (const { slug, body } of forrasok()) {
    const lista = ids(deriveBlocks(body));
    assert.equal(new Set(lista).size, lista.length, `${slug}: ütköző blokk-azonosító`);
  }
});

// ── 1.5: a csere BÁJTAZONOS mindenhol máshol ────────────────────────────────

test('1.5 — az írás pontosan EGY blokkot cserél, a többi BÁJTAZONOS', () => {
  const { body } = forrasok()[0];
  const elotte = deriveBlocks(body);
  const cel = elotte.find((b) => b.type === 'paragraph')!;

  const r = writeBlock(body, cel.id, 'Kicserélt bekezdés.');
  assert.ok(r.ok, 'az írás elbukott');

  const utana = deriveBlocks(r.body);
  assert.equal(utana.length, elotte.length, 'a blokkok SZÁMA változott');
  for (const [i, b] of elotte.entries()) {
    if (b.id === cel.id) {
      assert.equal(utana[i].text, 'Kicserélt bekezdés.');
    } else {
      assert.equal(utana[i].text, b.text, `${b.id}: a szomszéd blokk megváltozott`);
    }
  }
  // ⚠ A LEGERŐSEBB ÁLLÍTÁS: a törzs a cserén KÍVÜL bájtra ugyanaz.
  assert.equal(r.body.slice(0, cel.start), body.slice(0, cel.start));
  assert.equal(r.body.slice(cel.start + 'Kicserélt bekezdés.'.length), body.slice(cel.end));
});

test('1.7 — a címsor MEGTARTJA a szintjét, a hívó nem ad `###`-et', () => {
  const body = '### Harmadik szint\n\nSzöveg.\n';
  const r = writeBlock(body, 'harmadik-szint', 'Új cím');
  assert.ok(r.ok);
  assert.equal(r.body, '### Új cím\n\nSzöveg.\n');
  assert.equal(r.blocks[0].level, 3);
});

test('1.4 — a válasz a FRISSEN származtatott teljes listát hozza, új azonosítóval', () => {
  const body = '## Régi cím\n\nSzöveg.\n';
  const r = writeBlock(body, 'regi-cim', 'Új cím');
  assert.ok(r.ok);
  // ⚠ A SPEC SZCENÁRIÓJA: a címsor átírása megváltoztatja a SAJÁT azonosítóját, és a
  // hívó a következő híváson ezzel címezheti ugyanazt a blokkot.
  assert.deepEqual(ids(r.blocks), ['uj-cim', 'p2']);
  const masodik = writeBlock(r.body, 'uj-cim', 'Harmadik cím');
  assert.ok(masodik.ok, 'a friss azonosítóval nem lehetett újra címezni');
});

// ── 1.6: az elutasítások, MIND külön kóddal és kilábalással ─────────────────

const BODY = '## Cím\n\nEgy bekezdés.\n\n![alt](/x.png)\n';

test('1.6 — blank_line: az üres sor kettévágná a blokkot', () => {
  const r = writeBlock(BODY, 'p2', 'Első fele.\n\nMásodik fele.');
  assert.equal(r.ok, false);
  assert.equal(r.ok === false && r.error, 'blank_line');
  assert.match(r.ok === false ? r.message : '', /kettévágna/);
  assert.match(r.ok === false ? r.nextStep : '', /egy blokk/i);
});

test('1.6 — empty_text: az üres szöveg NEM törli a blokkot', () => {
  for (const ures of ['', '   ', '\n\t ']) {
    const r = writeBlock(BODY, 'p2', ures);
    assert.equal(r.ok === false && r.error, 'empty_text', `nem utasította el: ${JSON.stringify(ures)}`);
  }
  // ⚠ A szcenárió MÁSIK fele: a blokk továbbra is LÉTEZIK.
  assert.ok(deriveBlocks(BODY).some((b) => b.id === 'p2'));
});

test('1.6 — image_block: a kép nem írható át szövegesen', () => {
  const kep = deriveBlocks(BODY).find((b) => b.type === 'image')!;
  const r = writeBlock(BODY, kep.id, 'Valami szöveg');
  assert.equal(r.ok === false && r.error, 'image_block');
  // The way out is the image door, with the image block in its replace field.
  assert.match(r.ok === false ? r.nextStep : '', /add_article_image.*replace/u);
});

test('1.6 — unknown_block: az elutasítás VIGYE a létező azonosítókat', () => {
  const r = writeBlock(BODY, 'nincs-ilyen', 'Szöveg');
  assert.equal(r.ok === false && r.error, 'unknown_block');
  // ⚠ A szerver ismeri a sikerhez vezető értékeket — az elutasítás adja oda, hogy ne
  // kelljen egy második kör.
  assert.match(r.ok === false ? r.nextStep : '', /p2/);
});

test('⚠ MINDEN elutasítás D6-alakú, és a cikk VÁLTOZATLAN', () => {
  const kep = deriveBlocks(BODY).find((b) => b.type === 'image')!;
  for (const [id, text] of [
    ['p2', 'a\n\nb'],
    ['p2', ''],
    [kep.id, 'szöveg'],
    ['nincs-ilyen', 'szöveg'],
  ] as const) {
    const r = writeBlock(BODY, id, text);
    assert.equal(r.ok, false);
    if (r.ok === false) {
      for (const mezo of ['error', 'message', 'nextStep'] as const) {
        assert.ok(r[mezo].length > 0, `hiányzó ${mezo}`);
      }
    }
  }
  // A törzs a bemenet volt — az elutasítás nem ír, tehát nincs mit visszaellenőrizni
  // rajta kívül: a függvény tiszta, és a hívó ugyanazt a stringet tartja.
  assert.equal(BODY, '## Cím\n\nEgy bekezdés.\n\n![alt](/x.png)\n');
});

test('⚠ a bontás KONVERGÁL: ugyanaz a törzs ugyanazt a listát adja (3.5 előfeltétele)', () => {
  for (const { body } of forrasok()) {
    assert.deepEqual(deriveBlocks(body), deriveBlocks(body));
  }
});

// ── CÍMSOR-SZINT VÁLTÁSA — éjszakai E2E, 2026-09-27 ─────────────────────────
// A `cikk_audit` `h1_in_body`-t jelzett, de a szint nem volt írható: a `## Szöveg` a H1 SZÖVEGÉBE
// került. A tanács így javíthatatlan volt.
test('SZINT a `##` előtag a címsor SZINTJÉT váltja; a `#` elutasítás; előtag nélkül a szint marad', () => {
  const body = '# Rossz szint\n\nBekezdés.\n\n## Marad\n\nMásik.';
  const h1 = deriveBlocks(body).find((b) => b.type === 'heading' && b.level === 1)!;
  const r = writeBlock(body, h1.id, '## Jó szint');
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.ok(r.body.startsWith('## Jó szint\n\nBekezdés.'), r.body);
  const uj = r.blocks.find((b) => b.type === 'heading' && b.text === 'Jó szint');
  assert.equal(uj?.level, 2, 'a szint nem váltott');
  assert.equal(r.blocks.some((b) => b.type === 'heading' && b.text.startsWith('#')), false, 'a `#` a szövegbe került');
  const h1Ujra = writeBlock(body, h1.id, '# Még mindig H1');
  assert.equal(h1Ujra.ok === false && h1Ujra.error, 'h1_heading');
  const marad = deriveBlocks(body).find((b) => b.type === 'heading' && b.level === 2)!;
  const r2 = writeBlock(body, marad.id, 'Új cím szint nélkül');
  assert.equal(r2.ok && r2.blocks.find((b) => b.text === 'Új cím szint nélkül')?.level, 2);
});

test('KEP-RES bekezdésből szöveg-írással NEM lesz kép — külső, kitalált vagy jelölő; a bekezdés marad, sima szöveg átmegy', () => {
  // MÉRVE 2026-09-29 (`studio-images` D11): ez előtt mind a négy ÁTMENT, és a blokk kép-blokká vált —
  // ellenőrizetlen `src`-vel, és utána az `image_block` szabály már a javítást is tiltotta.
  const body = 'Első bekezdés.\n\nMásodik bekezdés.\n';
  const cel = deriveBlocks(body)[1].id;
  for (const t of [
    '<img src="https://tamado.example/x.png" alt="x">',
    '![x](https://tamado.example/x.png)',
    '<!-- HERO -->',
    '![x](/article-images/nincs-ilyen.png)',
    '  <img src="/api/assets/x.png" alt="x">  ',
  ]) {
    const v = writeBlock(body, cel, t);
    assert.equal(v.ok, false, `átment: ${t}`);
    assert.equal(!v.ok && v.error, 'image_text', t);
  }
  const jo = writeBlock(body, cel, 'Új bekezdés, egy ![nem kép](x) említéssel a sor közepén.');
  assert.ok(jo.ok);
  assert.equal(jo.ok && jo.blocks[1].type, 'paragraph');
});

test('an image line with a caption under it counts as an image, as the page renders it, and a block write cannot make one', () => {
  // The renderer reads a block's first line: `<img>` + a caption line is a paragraph to the block list and an image on the page.
  const captioned = '<img src="https://tamado.example/x.png" alt="x">\nFelirat.';
  assert.equal(deriveBlocks(captioned)[0].type, 'paragraph');
  assert.equal(imageCount(captioned), 1);
  assert.equal(imageCount('<!-- HERO -->\nFelirat.'), 1);
  assert.equal(imageCount('<!-- FIGURE: 2 -->\nFelirat.'), 1);
  assert.equal(imageCount('```\n<img src="x">\n```'), 0);
  assert.equal(imageCount('Szöveg <img src="x"> a sor közepén.'), 0);

  const body = 'Első bekezdés.\n\nMásodik bekezdés.\n';
  const v = writeBlock(body, deriveBlocks(body)[1].id, captioned);
  assert.equal(!v.ok && v.error, 'image_text');
  // An article that already holds one keeps it, and its other blocks stay writable.
  const held = `Első bekezdés.\n\n${captioned}\n`;
  assert.ok(writeBlock(held, deriveBlocks(held)[0].id, 'Új első bekezdés.').ok);
});
