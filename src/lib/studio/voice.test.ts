import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkVoice, kifejezesMinta, type VoiceLista } from './voice.ts';
import { parseVoiceLista, readVoiceListak, voiceDir } from './voice-lista.ts';
import { auditArticle } from './cikk-audit.ts';

/**
 * SELFTEST — A HANGNEM-KAPU — `studio-native-articles` 4.1–4.3, 4.5.
 *
 * ## ⚠⚠ A TESZT KITALÁLT SZAVAKKAL MÉR
 *
 * A motor-tesztek egyetlen VALÓDI tiltott fordulatot sem használnak: `zorpli`,
 * `glumfax`. Ez nem játék. Ha a tesztek az igazi listával mérnének, egy beégetett
 * szólista ugyanúgy zöld lenne — a teszt pont azt nem venné észre, amiért a 4.2
 * létezik. A valódi listákat KÜLÖN, a végén nézzük meg, és ott sem a tartalmukat
 * állítjuk, hanem azt, hogy OLVASHATÓK.
 */

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));

/** A forrás KOMMENT NÉLKÜL — egy tagadó állítás különben a saját magyarázatára illeszkedik. */
function kod(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const lista = (kategoria: string, ...kifejezesek: string[]): VoiceLista => ({ kategoria, kifejezesek });

/** Eldobható munkamappa — a 4.3-at csak így lehet ŐSZINTÉN mérni. */
function ideiglenesMappa(fajlok: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'voice-'));
  for (const [nev, tartalom] of Object.entries(fajlok)) writeFileSync(join(dir, nev), tartalom);
  return dir;
}

// ── A MOTOR ─────────────────────────────────────────────────────────────────

test('4.1 — a listán szereplő fordulat FENNAKAD, és a hely meg van nevezve', () => {
  const body = '## Cím\n\nEz a bekezdés zorpli módon indul.\n';
  const f = checkVoice(body, [lista('proba', 'zorpli')]);
  assert.equal(f.length, 1);
  assert.equal(f[0].kategoria, 'proba');
  assert.equal(f[0].kifejezes, 'zorpli');
  assert.equal(f[0].where.line, 3, 'a sor nem a fordulat sora');
  assert.ok(f[0].where.blockId !== undefined, 'nincs blokk-azonosító — így nem lehet javítani');
});

test('⚠ a KÓDKERÍTÉSBEN álló fordulat NEM akad fenn', () => {
  /*
   * A `TODO` egy kódrészletben a példa része, nem a cikk hiánya. A kerítést nem itt
   * ismerjük fel újra: a `deriveBlocks` bontója adja (0.3 / 1.3, 14 kerítés a hat cikkben).
   */
  const backtick = '## Cím\n\n```python\n# zorpli\nx = 1\n```\n';
  assert.deepEqual(checkVoice(backtick, [lista('proba', 'zorpli')]), []);

  /*
   * ⚠ A HULLÁMVONALAS KERÍTÉS KÜLÖN ESET, és ezt MUTÁCIÓ mutatta meg: a backtickes
   * kerítést a sorközi-kód maszkolás amúgy is elfedi (``` … ``` egy backtick-pár), tehát
   * a kerítés-ág kivétele attól még ZÖLD maradt. A `~~~`-en nincs mi elfedje — ezt az
   * esetet EGYEDÜL a kerítés-ág tartja.
   */
  const tilde = '## Cím\n\n~~~\nzorpli\n~~~\n';
  assert.deepEqual(checkVoice(tilde, [lista('proba', 'zorpli')]), [], 'a `~~~` kerítés tartalma fennakadt');
});

test('⚠ a SORKÖZI KÓD és a LINK-CÉL sem akad fenn — de a link SZÖVEGE igen', () => {
  const kodban = checkVoice('Itt `zorpli` áll.\n', [lista('proba', 'zorpli')]);
  assert.deepEqual(kodban, [], 'a sorközi kód tartalma fennakadt');

  const linkCel = checkVoice('Lásd [a mérést](https://zorpli.example/x).\n', [lista('proba', 'zorpli')]);
  assert.deepEqual(linkCel, [], 'a link CÍME fennakadt — az nem mondat');

  const linkSzoveg = checkVoice('Lásd [a zorpli mérést](/x).\n', [lista('proba', 'zorpli')]);
  assert.equal(linkSzoveg.length, 1, 'a link SZÖVEGE nem akadt fenn — pedig az mondat');
});

test('⚠ a kihagyás INDEX-HŰ: a kerítés utáni találat sora helyes marad', () => {
  // Ha a kihagyás törölne (nem szóközre cserélne), minden utána következő sorszám
  // elcsúszna — és a `where` épp azért van, hogy a szerző odataláljon.
  const body = '## Cím\n\n```\nsemmi\n```\n\nItt jön a zorpli.\n';
  const f = checkVoice(body, [lista('proba', 'zorpli')]);
  assert.equal(f.length, 1);
  assert.equal(f[0].where.line, 7);
});

test('⚠ SZÓHATÁR — magyar ékezetes szóvégen is (a `\\b` itt hibázna)', () => {
  assert.equal(checkVoice('A piacvezető cég.\n', [lista('p', 'piacvezető')]).length, 1);
  assert.deepEqual(
    checkVoice('A piacvezetők jönnek.\n', [lista('p', 'piacvezető')]),
    [],
    'a rag utáni szóhatár nem tartott — az ASCII `\\b` pont itt bukik',
  );
  assert.deepEqual(checkVoice('tbdfoo\n', [lista('p', 'tbd')]), []);
  assert.equal(checkVoice('tbd\n', [lista('p', 'tbd')]).length, 1);
});

test('⚠ a határ CSAK ott áll, ahol a kifejezés széle betű vagy szám', () => {
  /*
   * A „100% uptime" SZÁMMAL kezdődik, tehát bal oldalon KELL a határ (különben a
   * „5100% uptime" is illeszkedne), a `%`-ra végződő kifejezésen viszont nincs mit
   * határolni — egy vak `\b` ott sosem illeszkedne.
   */
  assert.equal(checkVoice('Vállalunk 100% uptime-ot.\n', [lista('p', '100% uptime')]).length, 1);
  assert.ok(kifejezesMinta('100% uptime').source.startsWith('(?<!'), 'a számjegy-kezdet határolatlan');
  assert.deepEqual(checkVoice('5100% uptime\n', [lista('p', '100% uptime')]), []);

  const zarojeles = kifejezesMinta('(tbd)');
  assert.ok(!zarojeles.source.startsWith('(?<!'), 'a `(` elé határ került — az sosem illeszkedne');
  assert.ok(!zarojeles.source.endsWith(']))'), 'a `)` után határ került');
  assert.equal(checkVoice('A dátum (tbd).\n', [lista('p', '(tbd)')]).length, 1);
});

test('⚠ a TÖRDELT fordulat is fennakad — a markdown sort tör', () => {
  const body = 'Ez egy hosszabb mondat, ami zorpli\nglumfax alakban folytatódik.\n';
  assert.equal(checkVoice(body, [lista('p', 'zorpli glumfax')]).length, 1);
});

test('kis-nagybetű nem számít', () => {
  assert.equal(checkVoice('ZORPLI és Zorpli.\n', [lista('p', 'zorpli')]).length, 1);
});

test('⚠ egy fordulatról EGY megállapítás születik, az ELSŐ helyével és a darabszámmal', () => {
  const body = 'zorpli egy.\n\nzorpli kettő.\n\nzorpli három.\n';
  const f = checkVoice(body, [lista('p', 'zorpli')]);
  assert.equal(f.length, 1, 'előfordulásonként egy sor olvashatatlanná tenné a jelentést');
  assert.equal(f[0].elofordulas, 3);
  assert.equal(f[0].where.line, 1);
});

test('⚠⚠ DETERMINISZTIKUS: a kimenet a TÖRZSBELI HELY szerint áll, nem a listák sorrendje szerint', () => {
  const body = 'Előbb glumfax, aztán zorpli.\n';
  const a = checkVoice(body, [lista('egy', 'zorpli'), lista('ketto', 'glumfax')]);
  const b = checkVoice(body, [lista('ketto', 'glumfax'), lista('egy', 'zorpli')]);
  assert.deepEqual(a, b, 'a könyvtár-bejárás sorrendje átszivárgott az eredménybe');
  assert.deepEqual(a.map((f) => f.kifejezes), ['glumfax', 'zorpli']);
});

test('⚠ ÜRES listára üres eredmény — a motor nem TALÁLGAT alapértelmezést', () => {
  // Az „üres halmaz nem zöld" itt az OLVASÓ dolga: a `readVoiceListak()` DOB.
  assert.deepEqual(checkVoice('Bármi zorpli.\n', []), []);
});

// ── A MOTOR ÜRESSÉGE — a 4.2 szerkezeti állítása ────────────────────────────

test('⚠⚠ 4.2 — a MOTOR forrásában egyetlen VALÓDI tiltott fordulat sincs', () => {
  /*
   * Ez a teszt az, ami a beégetést megfogja. A fenti motor-tesztek kitalált szavakkal
   * mérnek, tehát egy beégetett, bérlő-specifikus lista mellett is zöldek maradnának.
   *
   * ⚠ A KOMMENTEK LE VANNAK VÁGVA: a fejléc jogosan EMLÍT fordulatokat (példaként). Egy
   * magyarázatra illeszkedő tagadó állítás hamis pirosat adna, és a következő szerző a
   * magyarázatot törölné, nem a hibát.
   */
  const forras = kod('./voice.ts') + kod('./voice-lista.ts');
  for (const l of readVoiceListak()) {
    for (const kif of l.kifejezesek) {
      assert.ok(
        !forras.toLowerCase().includes(kif),
        `a(z) „${kif}" fordulat BE VAN ÉGETVE a motorba (${l.kategoria}) — a 4.2 szerint adat`,
      );
    }
  }
});

// ── AZ OLVASÓ ───────────────────────────────────────────────────────────────

test('4.2 — a `#`-os sor MEGJEGYZÉS, az üres sor kimarad, az ismétlődés kiesik', () => {
  const l = parseVoiceLista('proba', '# indoklás\n\nZorpli\nzorpli\n  glumfax  \n');
  assert.deepEqual(l.kifejezesek, ['zorpli', 'glumfax']);
  assert.equal(l.kategoria, 'proba');
});

test('⚠⚠ a HIÁNYZÓ könyvtár DOB — nem üres listát ad', () => {
  // Ugyanaz az elv, mint a nav-dokumentumnál: egy üres lista CSENDBEN zöld kaput adna, és
  // kívülről a „nincs kifogásolható" és a „nem mértünk" pontosan egyformán néz ki.
  assert.throws(() => readVoiceListak(join(tmpdir(), 'nincs-ilyen-voice-mappa-42')), /cannot be read/);
});

test('⚠ az ÜRES listák is DOBNAK — a fájl megléte nem mérés', () => {
  const dir = ideiglenesMappa({ 'ures.txt': '# csak megjegyzés\n\n' });
  try {
    assert.throws(() => readVoiceListak(dir), /EMPTY/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('⚠⚠ 4.3 — A SZÓLISTA BŐVÍTÉSE NEM IGÉNYEL KÓD-VÁLTOZÁST', () => {
  /*
   * A követelmény MÉRT indoka: a referencia-plugin auditján egy skillbe írt SZÁM egy
   * adat-frissítést kiadássá tett. Ez a teszt azt méri, hogy nálunk nem az: ugyanaz a
   * lefordított motor mér mást, mert a MUNKAMAPPA változott.
   */
  const dir = ideiglenesMappa({ 'proba.txt': '# lista\nzorpli\n' });
  try {
    const body = 'Itt zorpli, ott glumfax, amott frobnitz.\n';

    const elso = checkVoice(body, readVoiceListak(dir));
    assert.deepEqual(elso.map((f) => f.kifejezes), ['zorpli']);

    // (1) BŐVÍTÉS — egy sor a meglévő fájlba.
    writeFileSync(join(dir, 'proba.txt'), '# lista\nzorpli\nglumfax\n');
    const masodik = checkVoice(body, readVoiceListak(dir));
    assert.deepEqual(masodik.map((f) => f.kifejezes), ['zorpli', 'glumfax']);

    // (2) ÚJ KATEGÓRIA — egy új fájl. ⚠ A kategóriák is adatok: nincs beégetett
    // kategória-felsorolás, amit ilyenkor bővíteni kellene.
    writeFileSync(join(dir, 'masik.txt'), 'frobnitz\n');
    const harmadik = checkVoice(body, readVoiceListak(dir));
    assert.deepEqual(
      harmadik.map((f) => `${f.kategoria}:${f.kifejezes}`),
      ['proba:zorpli', 'proba:glumfax', 'masik:frobnitz'],
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ── A VALÓDI MUNKAMAPPA ─────────────────────────────────────────────────────

test('4.2 — a repó `voice/` mappája olvasható, és az öt kategória megvan', () => {
  const listak = readVoiceListak();
  const nevek = listak.map((l) => l.kategoria).sort();
  assert.deepEqual(nevek, ['ai-slop', 'helykitolto', 'igeret', 'onhivatkozas', 'szuperlativusz']);
  for (const l of listak) {
    assert.ok(l.kifejezesek.length > 0, `${l.kategoria}: üres lista`);
  }
});

test('⚠ a munkamappa útja FELÜLÍRHATÓ — enélkül a kapu a cwd-hez volna kötve', () => {
  const elotte = process.env.STUDIO_VOICE_PATH;
  process.env.STUDIO_VOICE_PATH = '/tmp/valami-mas';
  try {
    assert.equal(voiceDir(), '/tmp/valami-mas');
  } finally {
    if (elotte === undefined) delete process.env.STUDIO_VOICE_PATH;
    else process.env.STUDIO_VOICE_PATH = elotte;
  }
});

test('⚠⚠ a `voice/` BENNE VAN a Next fájl-követésében — enélkül élesben DOBNA', () => {
  /*
   * A `cikk_audit` FUTÁSIDŐBEN olvassa a munkamappát. A fordító a dinamikus utat nem
   * látja, tehát a könyvtár e config-sor nélkül nem kerül a függvény-csomagba: lokálisan
   * zöld, élesben dobás. Ugyanaz a hibafajta, ami a tárba írt cikkeknél 25 percnyi
   * 404-et okozott — ott is a BUILD ideje volt a különbség.
   */
  const config = readFileSync(join(ROOT, 'next.config.ts'), 'utf8');
  assert.match(config, /outputFileTracingIncludes/, 'nincs fájl-követés a configban');
  assert.match(config, /'\/api\/studio\/\[transport\]':\s*\['\.\/voice\/\*\*'\]/);
});

// ── AZ AUDITBA KÖTVE (4.5) ──────────────────────────────────────────────────

test('4.5 — a hangnem-megállapítás az audit EREDMÉNYÉBE kerül, saját kóddal', () => {
  const body = '## Cím\n\nEz a szakasz 3 mérést zorpli módon közöl.\n';
  const r = auditArticle({ body, title: 'Cím', hangnem: [lista('proba', 'zorpli')] });
  const v = r.findings.filter((f) => f.code.startsWith('voice_'));
  assert.equal(v.length, 1);
  assert.equal(v[0].code, 'voice_proba', 'a kód nem a kategóriából származik — új kategória kódot kívánna');
  assert.equal(v[0].severity, 'figyelmeztetes');
});

test('⚠ a hangnem SZÁMÍT a pontszámba — de nem nullázza, és nem blokkol', () => {
  const body = '## Cím\n\nEz a szakasz 3 mérést zorpli módon közöl.\n';
  const listak = [lista('proba', 'zorpli')];
  const nelkule = auditArticle({ body, title: 'Cím' });
  const vele = auditArticle({ body, title: 'Cím', hangnem: listak });

  assert.ok(vele.pontszam < nelkule.pontszam, 'a hangnem-megállapítás nyomtalan maradt a pontszámon');
  assert.ok(vele.pontszam > 0, 'egyetlen stílus-jelzés nem nullázhatja a pontot');
  // ⚠ Az „nem blokkol" azért NEM ITT mérhető: ez a függvény nem MENT. Amit itt állítani
  // lehet: az eredmény TÁJÉKOZTAT — nincs benne se `blocked`, se `ok` mező.
  assert.deepEqual(Object.keys(vele).sort(), ['findings', 'metrics', 'pontszam']);
});

test('⚠ lista NÉLKÜL az audit ugyanazt adja, mint korábban — a hangnem OPCIONÁLIS bemenet', () => {
  const body = '## Cím\n\nEz a szakasz 3 mérést zorpli módon közöl.\n';
  const r = auditArticle({ body, title: 'Cím' });
  assert.deepEqual(r.findings.filter((f) => f.code.startsWith('voice_')), []);
});

test('⚠ DETERMINIZMUS az auditon át is: kétszer ugyanaz', () => {
  const body = '## Cím\n\nzorpli és glumfax egy sorban.\n\n## Másik\n\nMég egy zorpli.\n';
  const listak = [lista('egy', 'zorpli', 'glumfax')];
  const a = auditArticle({ body, title: 'Cím', hangnem: listak });
  const b = auditArticle({ body, title: 'Cím', hangnem: listak });
  assert.deepEqual(a, b);
});
