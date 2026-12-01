import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CIKK_SZERZODES, szerzodesSzoveg } from './cikk-szerzodes.ts';
import { auditArticle } from './cikk-audit.ts';
import { STUDIO_TOOLS } from './tool-katalogus.ts';

/**
 * SELFTEST — A CIKK-SZERKEZETI SZERZŐDÉS — `studio-native-articles` 4.4.
 *
 * A követelmény két dolgot kér, és mindkettő MÉRHETŐ:
 *   (a) a szerződés a tool LEÍRÁSÁBAN áll (nem külön dokumentumban),
 *   (b) EGY forrásból — ha itt változik, a leírás vele változik, külön szerkesztés nélkül.
 */

const SRC = fileURLToPath(new URL('../..', import.meta.url));

test('4.4 — minden szerződés-elem hordoz SZABÁLYT és INDOKOT', () => {
  assert.ok(CIKK_SZERZODES.length > 0, 'üres szerződésen ez a teszt semmit nem bizonyítana');
  for (const e of CIKK_SZERZODES) {
    assert.ok(e.szabaly.trim().length > 20, `túl rövid szabály: ${e.szabaly}`);
    assert.ok(
      e.indok.trim().length > 20,
      `indok nélküli szabály: „${e.szabaly}" — a hívó a találgatásnak nézi, és felülbírálja`,
    );
  }
});

test('⚠⚠ 4.4 — a szerződés a `cikk_` toolok LEÍRÁSÁBAN áll, nem külön dokumentumban', () => {
  /*
   * ⚠ Ez a teszt a JÖVŐBELI toolokra is köt: az 5.1 cikk-író, amikor megérkezik,
   * `cikk_` néven jön, és ezen a ponton bukna el, ha a szerződés kimaradna a leírásából.
   * Ma egyetlen `cikk_` tool van; a szabály akkor kötelez, amikor a második megjelenik,
   * nem utólag.
   */
  const cikkToolok = STUDIO_TOOLS.filter((t) => t.name.startsWith('cikk_'));
  assert.ok(cikkToolok.length > 0, 'nincs cikk-tool — ez a teszt vákuumban volna igaz');
  for (const t of cikkToolok) {
    assert.ok(
      t.description.includes(szerzodesSzoveg()),
      `${t.name}: a leírás nem hordozza a szerkezeti szerződést`,
    );
  }
});

test('⚠ 4.4 — a leírás a SZERZŐDÉS FORRÁSÁBÓL áll elő: minden elem szövege ott van', () => {
  // Ha a szerződés nem interpolálódna, hanem kézzel volna a leírásba másolva, ez a
  // teszt akkor is zöld lenne — EZÉRT áll mellette a lenti „egy forrás" állítás.
  const leiras = STUDIO_TOOLS.find((t) => t.name === 'cikk_audit')!.description;
  for (const e of CIKK_SZERZODES) {
    assert.ok(leiras.includes(e.szabaly), `a leírásból hiányzik: ${e.szabaly}`);
    assert.ok(leiras.includes(e.indok), `a leírásból hiányzik az indok: ${e.indok}`);
  }
});

test('⚠⚠ 4.4 — EGY FORRÁS: a szerződés szövege sehol máshol nem áll a `src/`-ben', () => {
  /*
   * A követelmény második szcenáriója („a tool-leírás vele változik, külön szerkesztés
   * nélkül") csak akkor teljesül, ha nincs MÁSODIK példány. Egy bemásolt szerződés
   * ugyanúgy megjelenne a leírásban — és a következő módosításnál csendben szétcsúszna.
   */
  const jelzo = CIKK_SZERZODES[0].szabaly;
  const talalatok: string[] = [];
  for (const f of readdirSync(SRC, { recursive: true, encoding: 'utf8' })) {
    if (!f.endsWith('.ts') && !f.endsWith('.tsx')) continue;
    if (f.endsWith('cikk-szerzodes.ts') || f.endsWith('cikk-szerzodes.test.ts')) continue;
    if (readFileSync(join(SRC, f), 'utf8').includes(jelzo)) talalatok.push(f);
  }
  assert.deepEqual(talalatok, [], `a szerződés MÁSODIK példánya: ${talalatok.join(', ')}`);
});

test('⚠⚠ 4.4 — minden szerződés-elemet MÉR egy audit-kód, és a kód VALÓBAN előáll', () => {
  /*
   * Egy szerződés-elem, amit semmi nem mér, kívánság. Ez a teszt nem a táblázatot nézi
   * meg, hanem ELŐÁLLÍTJA a sértést: ez a törzs mind a négy elemet megsérti egyszerre —
   * `#` címsor, bevezető nyitás, listával nyitó szekció, szám nélkül.
   */
  const serto = [
    '# Cím a törzsben',
    '',
    'In this article we look at the way teams work.',
    '',
    '## Egy szakasz',
    '',
    '- csak egy felsorolás',
    '- semmi bekezdés',
    '',
  ].join('\n');

  const kodok = new Set(auditArticle({ body: serto, title: 'Cím' }).findings.map((f) => f.code));
  for (const e of CIKK_SZERZODES) {
    if (e.auditKod === null) continue;
    assert.ok(
      kodok.has(e.auditKod),
      `a(z) „${e.szabaly}" elemet a megnevezett ${e.auditKod} kód NEM mérte meg — ` +
        `a szerződés és a mérés szétcsúszott (kapott kódok: ${[...kodok].join(', ')})`,
    );
  }
});

test('⚠ a szerződés-szöveg KIMONDJA, hogy a pontszám nem blokkol (4.5)', () => {
  // Enélkül a hívó a mérést kapunak nézné, és a „gyenge pont" miatt nem mentene — épp
  // az ellenkezője annak, amit a követelmény kér.
  assert.match(szerzodesSzoveg(), /nem blokkolja a mentést/);
});
