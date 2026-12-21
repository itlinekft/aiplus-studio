import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// SELFTEST — `studio-ui` 4.1, 4.2 · D7.
//
// ⚠ SZERKEZETI MÉRÉS a sáv forrásán, ugyanazzal az indokkal, mint a `panel-nezet.test.ts`:
// a `npm run check` minden futáson lemegy, a Playwright nem. Amit itt mérünk, az nem a
// megjelenés, hanem a VESZÉLYES ÉS AZ ÁRTALMATLAN MŰVELET SZÉTVÁLASZTÁSA — ha az
// összecsúszik, a felület egy kattintásra leveszi a lapot a nyilvános oldalról.

const forras = (p: string): string =>
  readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');

/**
 * ⚠ A KÓD, MEGJEGYZÉSEK NÉLKÜL. Ez nem kényelmi lépés: a „nem tartalmazhatja"
 * jellegű állítások MEGBUKTAK a saját magyarázatukon — a fejléc, ami elmagyarázza,
 * miért nem használunk `window.confirm`-ot, tartalmazza a `window.confirm` szót.
 * Mérve kétszer ebben a change-ben.
 */
const kod = (nyers: string): string =>
  nyers.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');

/**
 * The bar's person-facing text lives in the catalogue now (`studio.actionBar.*`). The structural checks below measure
 * what the person READS, so each `t('studio.actionBar.<key>')` in the source is replaced by its Hungarian message
 * (`={t('k')}` becomes `="text"`, as the label attributes were before the move).
 */
const HU_KATALOGUS: Record<string, unknown> = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../messages/mag/hu.json', import.meta.url)), 'utf8'),
);
const huUzenet = (kulcs: string): string => {
  const keres = (gyoker: unknown): unknown => {
    let v = gyoker;
    for (const resz of kulcs.split('.')) v = (v as Record<string, unknown> | undefined)?.[resz];
    return v;
  };
  const v = keres(HU_KATALOGUS);
  assert.equal(typeof v, 'string', `nincs hu üzenet: ${kulcs}`);
  return (v as string).replace(/''/g, "'");
};
const katalogusbol = (nyers: string): string =>
  nyers
    .replace(/=\{t\('(studio\.[\w.]+)'(?:,\s*\{[^}]*\})?\)\}/g, (_m, k: string) => `="${huUzenet(k)}"`)
    .replace(/\{t\('(studio\.[\w.]+)'(?:,\s*\{[^}]*\})?\)\}/g, (_m, k: string) => huUzenet(k))
    .replace(/t\('(studio\.[\w.]+)'(?:,\s*\{[^}]*\})?\)/g, (_m, k: string) => huUzenet(k));

const SAV_NYERS = forras('components/studio/muvelet-sav.tsx');
const SAV = katalogusbol(kod(SAV_NYERS));

/** Egy JSX-ág a `nyitott === '<ag>'` feltételtől a KÖVETKEZŐ ágig, vagy a gomb-sorig. */
const ag = (nev: string): string => {
  const eleje = SAV.indexOf(`nyitott === '${nev}'`);
  assert.ok(eleje >= 0, `nincs '${nev}' ág a sávon`);
  const vegek = [SAV.indexOf('nyitott === ', eleje + 1), SAV.indexOf('flex flex-wrap items-center gap-2 p-3', eleje)].filter((i) => i > 0);
  return SAV.slice(eleje, Math.min(...vegek));
};

test('a sáv a három DOKUMENTUM-műveletet és a két lap-állapot műveletet kínálja', () => {
  for (const felirat of ['Mentés', 'Publikálás…', 'Elvetés…', 'Élesítés', 'Elrejtés…']) {
    assert.ok(SAV.includes(felirat), `hiányzik a sávról: ${felirat}`);
  }
});

test('⚠⚠ az Elvetés és a Visszavonás MEGERŐSÍTÉST kér; a Mentés és a Láthatóvá tétel NEM', () => {
  // A romboló gombok a megerősítés-állapotot kapcsolják, nem a műveletet indítják.
  assert.match(SAV, /onClick=\{\(\) => setNyitott\('elvetes'\)\}/);
  assert.match(SAV, /onClick=\{\(\) => setNyitott\('visszavonas'\)\}/);
  // A két ártalmatlan KÖZVETLENÜL fut — egy mindenre rákérdező felület átkattintásra tanít.
  assert.match(SAV, /onClick=\{\(\) => futtat\(ment, 'save'\)\}/);
  // `publish-menu-placement` D5: az Élesítés az `elesit` burkon át fut — az a `lathatova`-t KÖZVETLENÜL
  // hívja, megerősítés nélkül, és csak `menu_hely_kell`-re vált a Menü panelre.
  assert.match(SAV, /onClick=\{\(\) => futtat\(elesit, 'goLive'\)\}/);
  assert.match(SAV, /const elesit = async \(\): Promise<MentesValasz> => \{\n\s+const v = await lathatova\(\);/);
  // ⚠ A romboló művelet CSAK a saját megerősítő ágából fut, egy helyről.
  for (const [fn, agNev] of [['elvet', 'elvetes'], ['visszavon', 'visszavonas']] as const) {
    assert.equal((SAV.match(new RegExp(`futtat\\(${fn}[,)]`, 'g')) ?? []).length, 1, `a(z) ${fn} több helyről indítható`);
    assert.ok(ag(agNev).includes(`futtat(${fn},`), `a(z) ${fn} nem a megerősítés ágából fut`);
  }
});

test('⚠⚠ a Közzététel a VÁLTOZÁSLISTÁT nyitja; közzétenni csak a lista ágából lehet, lista nélkül tiltva', () => {
  assert.match(SAV, /onClick=\{kozzetetelNyit\}/);
  assert.equal((SAV.match(/futtat\(kozzetesz[,)]/g) ?? []).length, 1, 'a közzététel több helyről indítható');
  const lista = ag('kozzetetel');
  assert.ok(lista.includes('futtat(kozzetesz,'), 'a közzététel nem a változáslista ágából fut');
  assert.match(lista, /disabled=\{fut \|\| mentetlen \|\| lista === null \|\| !lista\.ok\}/, 'a közzététel betöltetlen vagy hibás listával is indítható');
  assert.match(lista, /<DiffSorNezet/);
  assert.match(lista, /Nincs különbség/);
});

test('⚠ a megerősítések KIMONDJÁK, mi vész el és mi áll vissza', () => {
  // ⚠ A RENDERELT szövegen mérünk (megjegyzés nélküli forrás), hogy a magyarázat
  // ne tudja teljesíteni a követelményt a felület helyett.
  const elvetes = ag('elvetes');
  assert.match(elvetes, /ELVESZNEK/);
  assert.match(elvetes, /PUBLIKÁLT változat áll vissza/);
  const visszavonas = ag('visszavonas');
  assert.match(visszavonas, /ELTŰNIK a nyilvános oldalról/);
  assert.match(visszavonas, /NEM vész el/);
  assert.match(visszavonas, /Élesítéssel visszahozható/);
});

test('⚠ a megerősítés a LAPON van, nem natív dialógusban', () => {
  // A natív `confirm()` nem tud mondatot formálni arról, mi vész el, és a beágyazott
  // böngészők (Cowork) a blokkoló dialógust nem mindig mutatják meg.
  for (const natív of ['window.confirm', 'confirm(', 'alert(', 'prompt(']) {
    assert.equal(SAV.includes(natív), false, `natív dialógus a sávon: ${natív}`);
  }
});

test('⚠ a két tengely nem keveredik: a lap-állapot gombjai külön csoportban, a sáv másik végén', () => {
  const csoport = SAV.slice(SAV.indexOf('data-lap-allapot-muveletek'));
  assert.match(SAV, /ml-auto flex items-center gap-2" data-lap-allapot-muveletek/);
  assert.ok(csoport.includes('Elrejtés…') && csoport.includes('Élesítés'));
  assert.equal(csoport.includes('Publikálás'), false, 'a lap-állapot csoportban „Publikálás" felirat áll');
  // ⚠ A régi, félrevezető feliratok (2026-09-26 előtt) NEM térhetnek vissza a sávra.
  for (const regi of ['Közzététel', 'Láthatóvá tétel', 'Visszavonás…']) {
    assert.equal(SAV.includes(regi), false, `a régi felirat visszakerült a sávra: ${regi}`);
  }
  // Az Elvetés piros: a romboló dokumentum-művelet vizuálisan elkülönül.
  assert.match(SAV, /border-red-500\/70 text-red-300[^}]*\}\s*onClick=\{\(\) => setNyitott\('elvetes'\)\}/);
});

test('⚠ a sáv a PANELEN KÍVÜL tapad, és tiszteli a telefon alsó sávját', () => {
  assert.match(SAV, /sticky bottom-0/, 'a sáv elgörgethető a mező-fával');
  assert.match(SAV, /env\(safe-area-inset-bottom/, 'telefonon a rendszer-sáv alá kerülne');
});

test('futás közben minden műveleti gomb tiltva — a dupla kattintás nem ad két commitot', () => {
  /*
   * ⚠⚠ NEM DARABSZÁM. Az első változat `=== 6`-ot állított, és a hetedik gomb felvételekor
   * (Archiválás…, `studio-destructive-ops` 6.2) PIROSRA vitte a láncot — miközben az új gomb
   * TILTOTT volt, tehát a mért TULAJDONSÁG nem sérült. Egy darabszám azt méri, hány gomb van,
   * nem azt, hogy mindegyik tiltott: hamis pirosat ad a bővítésre, és hamis zöldet arra, ha egy
   * gomb tiltása egy ÚJRA cserélődik ki.
   *
   * Ezért MINDEN `SavGomb`-ot felsorolunk, és mindegyikről külön mérjük a tiltást.
   */
  // ⚠ A záró `/>`-nak SOR ELEJÉN kell állnia: az `ikon={<MentesIkon />}` belső `/>`-ja
  // különben az első gombot egy sorra rövidítené, és a minta a tiltást nem találná meg.
  const gombok = [...SAV.matchAll(/<SavGomb\b([\s\S]*?)\n\s*\/>/g)].map((m) => m[1]);
  assert.ok(gombok.length >= 6, `csak ${gombok.length} SavGomb — a minta elavult, nem a sáv hibás`);
  for (const g of gombok) {
    const nev = /szoveg="([^"]+)"/.exec(g)?.[1] ?? '(névtelen)';
    assert.match(g, /disabled=\{fut( \|\|[^}]*)?\}/, `a(z) „${nev}" gomb NEM tiltott futás közben`);
  }
  // A párbeszédek megerősítő gombjai is: a Publikálom és az „Igen, archiválom" kettős kattintása
  // két commitot adna.
  assert.match(SAV, /disabled=\{fut \|\| mentetlen \|\| lista === null \|\| !lista\.ok\}/, 'a Publikálom nem tiltott');
});

test('a változáslista `git diff` módjára: a törölt márkapiros `−`, a bekerült zöld `+`, a változott szó kiemelve', () => {
  assert.match(SAV, /const TOROLT = '[^']*text-accent'/);
  assert.match(SAV, /const BEKERULT = '[^']*text-success'/);
  // A mező-sor MINDKÉT oldalt mutatja, a különbség <del>/<ins> — a szín mellett jel is (színtévesztő).
  const mezo = SAV.slice(SAV.indexOf("case 'mezo':"), SAV.indexOf("case 'blokk-torolt':"));
  assert.match(mezo, /jel="−" osztaly=\{TOROLT\}[\s\S]*<del[\s\S]*jel="\+" osztaly=\{BEKERULT\}[\s\S]*<ins/);
  assert.match(SAV, /case 'blokk-torolt':\s*torzs = <Sor jel="−" osztaly=\{TOROLT\}>/);
});

test('a Közzététel ZÖLD, ha van mit közzétenni; futás közben a gomb pörög ÉS a sáv kimondja, mi fut', () => {
  assert.match(SAV, /draftVan \? 'border-success bg-success\/15[^']*' : /, 'a Közzététel draft mellett nem zöld');
  assert.match(SAV, /<Porgo \/> \{szoveg\}/, 'a futó gomb nem pörög');
  // A pörgés sosem egyedül: szöveg áll mellette (és a csökkentett mozgásnál csak az marad).
  assert.match(SAV, /data-muvelet-fut>\s*<Porgo \/> \{action\} folyamatban…/);
});

// ── NINCS ELTOLÓDÁS — szabály 2026-09-27 ──────────────────────────
// A szöveg és a figyelmeztetés nem mozdíthatja el a felületet. A mentetlen-munka mondata
// saját sort kapott a sávban, és a gombokat felfelé tolta; ugyanígy az üzenet, a futás-jelzés és
// a három megerősítés. Ma mind a sáv FÖLÉ lebeg, a gombok sora nem mozdul.

test('⚠ NINCS ELTOLÓDÁS: üzenet, futás-jelzés, megerősítések és a mentetlen-mondat a LEBEGŐ rétegben', () => {
  const eleje = SAV.indexOf('data-lebego-reteg');
  assert.ok(eleje > 0, 'nincs lebegő réteg');
  // ⚠ A réteg SAJÁT záró `</div>`-jéig — a beágyazott `<div>`-eket számolva, nem a gomb-sorig:
  // egy a réteg UTÁN, de a gombok ELŐTT álló elem ugyanúgy eltolná a gombokat (mérve: N4).
  let melyseg = 1;
  let vege = -1;
  const cimke = /<div\b[^>]*?(\/)?>|<\/div>/g;
  cimke.lastIndex = eleje;
  for (let m = cimke.exec(SAV); m !== null; m = cimke.exec(SAV)) {
    if (m[0] === '</div>') melyseg -= 1;
    else if (m[1] === undefined) melyseg += 1;
    if (melyseg === 0) {
      vege = m.index;
      break;
    }
  }
  assert.ok(vege > eleje, 'a lebegő réteg nem zárul');
  assert.match(SAV, /absolute inset-x-0 bottom-full[^"]*" data-lebego-reteg/, 'a réteg nem a sáv fölé lebeg');
  const reteg = SAV.slice(eleje, vege);
  for (const [mi, jel] of [
    ['futás-jelzés', 'data-muvelet-fut'],
    ['üzenet', 'role="status"'],
    ['változáslista', 'data-valtozaslista'],
    ['elvetés', 'data-elvetes-megerosites'],
    ['elrejtés', "nyitott === 'visszavonas'"],
    ['mentetlen-mondat', '{mentetlenUzenet}'],
    // `reachability-notice` 3.2: a Menü-link az üzenet-buborékon BELÜL — nem új sor.
    ['menü-javaslat', 'data-menu-javaslat'],
  ] as const) {
    assert.ok(reteg.includes(jel), `a(z) ${mi} nem a lebegő rétegben áll — eltolja a gombokat`);
  }
  // A mentetlen-mondat SEHOL máshol nem renderelődik.
  assert.equal(SAV.split('{mentetlenUzenet}').length - 1, 1, 'a mentetlen-mondat saját sorban is megjelenik');
  // Az állapot-sor nem törhet új sorba.
  assert.match(SAV, /whitespace-nowrap[^"]*" data-muvelet-allapot/, 'az állapot-sor törhet, és letolja a gombokat');
  // A mentetlen munka jele a Mentés gombon: abszolút pötty, helyet nem foglal.
  assert.match(SAV, /data-mentes-potty="" className="absolute /);
});

// ── `studio-agent-view-light` D5: the agent arrangement ─────────────────────────────────────────────────────────

function agentSav(): string {
  const eleje = SAV.indexOf('data-agent-sav=""');
  const vege = SAV.indexOf('flex flex-wrap items-center gap-2 p-3', eleje);
  assert.ok(eleje > 0 && vege > eleje, 'no agent arrangement before the full one');
  return SAV.slice(eleje, vege);
}

test('AGENT-SAV-01: one primary step, chosen by elsodlegesMuvelet, the rest quiet', () => {
  assert.match(SAV, /const elso = agent \? elsodlegesMuvelet\(\{ mentetlen, draftVan, lapAllapot, mentesVan \}\) : null;/);
  const a = agentSav();
  for (const m of ['ment', 'kozzetesz', 'lathatova']) {
    assert.ok(a.includes(`className={agentOsztaly('${m}')}`), `${m}: not styled by agentOsztaly`);
    assert.ok(a.includes(`data-elsodleges={elso === '${m}' ? '' : undefined}`), `${m}: no data-elsodleges`);
  }
  // No green tint on a non-primary Publikálás in the agent view: one green per bar.
  assert.equal(a.includes('bg-success/15'), false);
});

test('AGENT-SAV-02: Elvetés…, Elrejtés… and Archiválás… sit in the „Továbbiak” popover, hidden, never unmounted', () => {
  const a = agentSav();
  const lista = a.slice(a.indexOf('data-tovabbiak-lista'));
  assert.match(a, /hidden=\{!tovabbiNyitva\}/);
  for (const felirat of ['Elvetés…', 'Elrejtés…', 'Archiválás…']) {
    assert.ok(lista.includes(`szoveg="${felirat}"`), `${felirat} is not in the popover`);
    assert.equal(a.slice(0, a.indexOf('data-tovabbiak-lista')).includes(`szoveg="${felirat}"`), false, `${felirat} is in the main row`);
  }
  assert.match(a, /aria-label="Továbbiak"/);
  // It closes when a confirmation opens.
  assert.match(SAV, /if \(nyitott !== null\) setTovabbiNyitva\(false\);/);
});

test('AGENT-SAV-03: only one arrangement is mounted, and Mentés only where saving is offered', () => {
  // (`kod()` strips comments, so the arrangement's comment is gone here.)
  assert.match(SAV, /\{agent \? \(\s*<div className="flex flex-wrap items-center gap-2 px-3 pb-3 pt-2" data-agent-sav="">/);
  assert.match(agentSav(), /\{mentesVan \? \(\s*<SavGomb\s+szoveg="Mentés"/);
});

test('AGENT-SAV-04: the article bar offers no Mentés, the page editor\'s does (review 6.4)', () => {
  // An article saves through Publikálás…: its bar must say so, and the page editor must not lean on the default.
  const sav = (f: string) => /<MuveletSav\b[\s\S]*?\/>/.exec(kod(forras(f)))?.[0] ?? '';
  assert.match(sav('components/studio/cikk-nezet.tsx'), /\bmentesVan=\{false\}/);
  assert.match(sav('components/studio/lap-szerkeszto.tsx'), /\bmentesVan\b(?!=\{false\})/);
});

test('AGENT-SAV-05 scheduled-publish: a scheduled item offers Elrejtés… in both arrangements, and its confirmation says only the time goes', () => {
  // Measured in the Cowork run of 2026-11-28 (scheduled-publish proof, gap 1): the bar showed Átütemezés…
  // but no way to cancel, while the schedule dialog itself named „Elrejtés”.
  const a = agentSav();
  const lista = a.slice(a.indexOf('data-tovabbiak-lista'));
  assert.match(lista, /lapAllapot === 'el' \|\| lapAllapot === 'utemezett' \? \(\s*<SavGomb\s+szoveg="Elrejtés…"/);
  assert.match(SAV, /\{lapAllapot === 'utemezett' \? \(\s*<SavGomb\s+szoveg="Elrejtés…"[\s\S]*?data-idozites-visszavonas=""/);
  assert.match(SAV, /lapAllapot === 'utemezett' \? \(\s*<li>\{?"?A lap még nincs kint/);
});

// The lost update's review (round 3, W3): publishing rebuilds the pane from a re-read, so unsaved field edits would be
// dropped, and they are not in the draft the publish dialog lists. Both publish buttons refuse while work is unsaved.
test('SAV-PUBLISH-UNSAVED: both „Publikálás…” buttons are disabled with unsaved work, and say why', () => {
  const src = kod(forras('components/studio/muvelet-sav.tsx'));
  const disabled = src.match(/disabled=\{fut \|\| jogNelkul \|\| !draftVan \|\| mentetlen\}/g) ?? [];
  assert.equal(disabled.length, 2);
  const why = src.match(/mentetlen \? t\('studio\.actionBar\.unsavedPublishTitle'\)/g) ?? [];
  assert.equal(why.length, 2);
  // the list popover floats: an edit made while it is open also stops its confirm button
  assert.match(src, /disabled=\{fut \|\| mentetlen \|\| lista === null \|\| !lista\.ok\}/);
  assert.equal(typeof (HU_KATALOGUS as { studio: { actionBar: Record<string, unknown> } }).studio.actionBar.unsavedPublishTitle, 'string');
});

// The v0.13.12 Cowork check (drafts-10): a szerkesztő was offered „Publikálás…” and the refusal read
// „nincs_jogosultsag — [studio] hiányzó képesség: content.publish”. The bar now holds every publish-class button for an
// editor without `content.publish` and says who can do it; the server check stays the decision.
test('SAV-PUBLISH-RIGHT: without the publish right every publish-class button is held with the sentence, Mentés is not', () => {
  const src = kod(forras('components/studio/muvelet-sav.tsx'));
  const gombok = src.match(/<SavGomb\n[\s\S]*?\n\s*\/>\n/g) ?? [];
  const publikalo = /onClick=\{(?:kozzetetelNyit|idozitesNyit|torlesNyit|\(\) => futtat\(elesit, 'goLive'\)|\(\) => setNyitott\('(?:elvetes|visszavonas)'\))\}/;
  const tartott = gombok.filter((g) => publikalo.test(g));
  assert.equal(tartott.length, 13, 'publish, go-live, schedule, discard, hide and archive in both arrangements');
  for (const g of tartott) {
    assert.match(g, /disabled=\{fut \|\| jogNelkul\b/, g.slice(0, 120));
    assert.match(g, /title=\{jogCim\b/, g.slice(0, 120));
  }
  for (const g of gombok.filter((g) => g.includes("futtat(ment, 'save')"))) assert.doesNotMatch(g, /jogNelkul/);
  assert.match(src, /const jogCim = jogNelkul \? t\('studio\.actionBar\.needsPublishRight'\)/);
  // no blanket sentence for `nincs_jogosultsag`: the same code answers an expired session and the override refusal,
  // each with its own sentence (the review of 12364b60), so the held buttons are the fix, not a remap of the code
  assert.doesNotMatch(src, /hiba === 'nincs_jogosultsag'/);
  // both bars get the signed-in editor's right from the Studio page
  const oldal = forras('app/[locale]/(studio)/studio/page.tsx');
  assert.equal((oldal.match(/publikalhat=\{can\(subject, 'content\.publish'\)\}/g) ?? []).length >= 2, true);
  for (const f of ['components/studio/lap-szerkeszto.tsx', 'components/studio/cikk-nezet.tsx']) {
    assert.match(forras(f), /publikalhat=\{publikalhat\}/, f);
  }
  const bar = (HU_KATALOGUS as { studio: { actionBar: Record<string, unknown> } }).studio.actionBar;
  assert.equal(typeof bar.needsPublishRight, 'string');
});

// `golive-waits-for-draft`: Élesítés shows the published document, so with a draft waiting both
// arrangements hold Élesítés and Időzítve… and say why; Publikálás… is the step the bar leads to.
test('SAV-GOLIVE-DRAFT: with a waiting draft, Élesítés and Időzítve… are held in both arrangements, with the reason', () => {
  const src = kod(forras('components/studio/muvelet-sav.tsx'));
  const gombok = (src.match(/<SavGomb\n[\s\S]*?\n\s*\/>\n/g) ?? []).filter(
    (g) => g.includes("futtat(elesit, 'goLive')") || g.includes('onClick={idozitesNyit}'),
  );
  assert.equal(gombok.length, 4);
  for (const g of gombok) {
    assert.match(g, /disabled=\{fut \|\| jogNelkul \|\| draftVan\}/, g.slice(0, 120));
    assert.match(g, /title=\{jogCim \?\? goLiveTitle\}/, g.slice(0, 120));
  }
  assert.match(src, /const goLiveTitle = draftVan \? t\('studio\.actionBar\.draftWaitsTitle'\)/);
});

// Measured in a Cowork run: the person read „nem_tamogatott — Ez a lap…”. A refusal shows its sentence,
// which names the way out; the code is for the programs (principle 6).
test('SAV-NO-CODE: a refusal line on the page and archive surfaces shows the sentence, not the code', () => {
  for (const lang of ['hu', 'en']) {
    const studio = (JSON.parse(forras(`../messages/mag/${lang}.json`)) as { studio: Record<string, Record<string, string>> }).studio;
    for (const [ns, key] of [['actionBar', 'errorLine'], ['actionBar', 'changesFailed'], ['deleteDialog', 'planError']] as const) {
      assert.ok(studio[ns]![key]!.includes('{message}'), `${lang} ${ns}.${key}`);
      assert.ok(!studio[ns]![key]!.includes('{error}'), `${lang} ${ns}.${key} prints the code`);
    }
  }
  for (const file of ['components/studio/lap-keszlet-panel.tsx', 'components/studio/archivum-lista.tsx']) {
    assert.doesNotMatch(kod(forras(file)), /hiba\} — /, file);
  }
});

// ── `studio-ui-gaps` D4: the page history entry ─────────────────────────────────────────────────────────────────

test('HISTORY-01: „Korábbi változatok…” is the first entry of „Továbbiak”, above Elvetés…, and only with `history`', () => {
  const a = agentSav();
  const lista = a.slice(a.indexOf('data-tovabbiak-lista'));
  const elso = lista.indexOf('szoveg="Korábbi változatok…"');
  assert.ok(elso > 0, 'the entry is not in the popover');
  assert.ok(elso < lista.indexOf('szoveg="Elvetés…"'), 'the entry is not above Elvetés…');
  // nothing else is placed before it in the popover list: it is the first button
  const kezdet = lista.indexOf('<div className="flex flex-col items-stretch gap-1.5">');
  assert.ok(lista.slice(kezdet, elso).split('<SavGomb').length - 1 <= 1, 'another button sits before the history entry');
  // absent `history` → no entry, in either arrangement
  assert.equal((SAV.match(/history === undefined \? null : \(/g) ?? []).length, 2);
  assert.match(SAV, /\{nyitott === 'valtozatok' && history !== undefined \? \(/);
  // the full view: a quiet button after Elvetés…, before the page-state group
  const teljes = SAV.slice(SAV.indexOf('flex flex-wrap items-center gap-2 p-3'));
  assert.ok(teljes.indexOf('szoveg="Korábbi változatok…"') > teljes.indexOf('szoveg="Elvetés…"'));
  assert.ok(teljes.indexOf('szoveg="Korábbi változatok…"') < teljes.indexOf('data-lap-allapot-muveletek'));
  // the article view passes no history
  assert.doesNotMatch(kod(forras('components/studio/cikk-nezet.tsx')), /\bhistory=/);
});

test('HISTORY-02: the restore button is held with `restoreBlocked`, and the editor passes the reload guard’s condition', () => {
  const dialog = kod(forras('components/studio/page-history-dialog.tsx'));
  assert.match(dialog, /disabled=\{restoreBlocked\}\s+title=\{restoreBlocked \? t\('studio\.pageHistory\.restoreBlockedTitle'\)/);
  const editor = kod(forras('components/studio/lap-szerkeszto.tsx'));
  assert.match(editor, /restoreBlocked=\{/);
  assert.match(editor, /restoreAnswerToSaveAnswer\(await restorePageVersionAction\(/);
});

test('SM-7: „Továbbiak” opened by keyboard focuses its first enabled action; Escape and Tab-out hand focus back / close; arrows move', () => {
  const a = kod(forras('components/studio/muvelet-sav.tsx'));
  // only a click with no pointer (`detail === 0`: Enter, Space) moves focus
  assert.match(a, /tovabbiByKeyboard\.current = e\.detail === 0;/);
  // the effect on opening: first enabled button of the list, then the flag is cleared
  assert.match(a, /button:not\(\[disabled\]\):not\(\[aria-disabled="true"\]\)/);
  assert.match(
    a,
    /if \(!tovabbiNyitva \|\| !tovabbiByKeyboard\.current\) return;\s+tovabbiByKeyboard\.current = false;\s+tovabbiGombok\(\)\[0\]\?\.focus\(\);\s+\}, \[tovabbiNyitva\]\);/,
  );
  // Escape: focus back on the trigger when it was inside the wrapper
  assert.match(a, /e\.key !== 'Escape'\) return;\s+[\s\S]*?tovabbiRef\.current\?\.contains\(document\.activeElement\)\) tovabbiGombRef\.current\?\.focus\(\);/);
  assert.match(a, /ref=\{tovabbiGombRef\}[\s\S]*?data-tovabbiak=""/);
  // focusout: the list closes when focus leaves the wrapper for an element outside it
  assert.match(a, /onBlur=\{\(e\) => \{[\s\S]*?e\.relatedTarget instanceof Node && !e\.currentTarget\.contains\(e\.relatedTarget\)\) setTovabbiNyitva\(false\);/);
  // PL-1: after a Tab (also past the pane's last element, null relatedTarget) the list closes once focus is gone.
  assert.match(a, /if \(e\.key !== 'Tab'\) return;[\s\S]*?window\.setTimeout\(\(\) => \{\s*if \(!wrapper\.contains\(document\.activeElement\)\) setTovabbiNyitva\(false\);/);
  // arrow keys, Home and End
  for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) assert.ok(a.includes(`'${key}'`), `${key} is handled`);
  assert.match(a, /ref=\{tovabbiListaRef\}/);
  // the handler ignores the button-look radios in the same group
  assert.match(a, /if \(!\(e\.target instanceof HTMLButtonElement\)\) return;\s+if \(e\.key !== 'ArrowDown'/);
});

test('PL-7: a Tab out of the „Továbbiak” list\'s last stop (the button-look radios) lands on the trigger', () => {
  const a = kod(forras('components/studio/muvelet-sav.tsx'));
  // the wrapper's handler: Tab guard, then the radio branch, before the PL-1 timeout
  const tab = a.indexOf("if (e.key !== 'Tab') return;");
  assert.ok(tab > 0, 'the wrapper has no Tab guard');
  const timeout = a.indexOf('window.setTimeout', tab);
  assert.ok(timeout > tab, 'no PL-1 timeout after the Tab guard');
  const ag = a.slice(tab, timeout);
  for (const part of [
    '!e.shiftKey',
    '!e.ctrlKey',
    '!e.altKey',
    '!e.metaKey',
    'e.target instanceof HTMLInputElement',
    "e.target.type === 'radio'",
    'tovabbiListaRef.current?.contains(e.target)',
    'e.preventDefault()',
    'setTovabbiNyitva(false)',
    'tovabbiGombRef.current?.focus()',
  ]) {
    assert.ok(ag.includes(part), `the Tab-out branch lacks ${part}`);
  }
  // in that order
  const order = ['!e.shiftKey', '!e.metaKey', 'HTMLInputElement', "type === 'radio'", 'contains(e.target)', 'e.preventDefault()', 'setTovabbiNyitva(false)', 'tovabbiGombRef.current?.focus()'];
  const pos = order.map((p) => ag.indexOf(p));
  assert.deepEqual([...pos].sort((x, y) => x - y), pos, 'the Tab-out branch is out of order');
  assert.ok(pos.every((p) => p >= 0));

  // the button-look group is the list's last child: nothing focusable after it
  const s = agentSav();
  const lista = s.indexOf('data-tovabbiak-lista');
  assert.ok(lista > 0);
  const csoport = s.indexOf('data-gomb-beallitas=""', lista);
  assert.ok(csoport > lista, 'the button-look group is not in the list');
  const utana = s.slice(csoport);
  assert.equal(utana.includes('<SavGomb'), false, 'a SavGomb follows the button-look group');
  assert.equal(utana.includes('<button'), false, 'a button follows the button-look group');
  assert.equal(utana.split('<input').length - 1, 1, 'an input other than the radio follows the group');
  assert.ok(utana.indexOf('<input') > utana.indexOf('GOMB_MEGJELENESEK.map'), 'the input is not inside the GOMB_MEGJELENESEK.map');

  // the list stays after its trigger in the source (no reorder), and nothing sets a tabindex
  assert.ok(SAV.indexOf('data-tovabbiak-lista') > SAV.indexOf('data-tovabbiak=""'));
  assert.equal(/tabIndex/i.test(SAV), false, 'a tabIndex is set');
});

test('HISTORY-FOCUS: the dialog takes focus on its title on open and gives it back on close, with no aria-modal', () => {
  const dialog = kod(forras('components/studio/page-history-dialog.tsx'));
  assert.doesNotMatch(dialog, /aria-modal/);
  // the title: a ref and `tabIndex={-1}`
  assert.match(dialog, /const titleRef = useRef<HTMLParagraphElement>\(null\)/);
  assert.match(dialog, /<p ref=\{titleRef\} tabIndex=\{-1\}/);
  // the effect: focus the title on open; the cleanup (close) focuses the trigger
  assert.match(dialog, /titleRef\.current\?\.focus\(\)/);
  assert.match(dialog, /return \(\) => \{[\s\S]*?\[data-valtozatok-gomb\][\s\S]*?target\?\.focus\(\)/);
});

test('HISTORY-ACTION: the „Művelet” cell shows the person-worded action, never the commit message', () => {
  const dialog = kod(forras('components/studio/page-history-dialog.tsx'));
  assert.match(dialog, /dynamicText\(`studio\.pageHistory\.\$\{row\.action\}`\)/);
  assert.doesNotMatch(dialog, /row\.message/);
});

test('SNAPSHOT-LABEL: a plan line shows the document label, never the content key, and the page passes the language count', () => {
  const panel = kod(forras('components/studio/site-snapshots-panel.tsx'));
  assert.match(panel, /documentLabelText\(documentLabel\(c, multiLocale\), dynamicText\)/);
  assert.doesNotMatch(panel, />\{c\.key\}</);
  assert.match(kod(forras('app/[locale]/(studio)/studio/page.tsx')), /<SiteSnapshotsPanel[\s\S]*?multiLocale=\{routing\.locales\.length > 1\}/);
});

test('PREVIEW-UNPUBLISHED: the bar has a third source with its own sentence, and the page preview picks it from the published read', async () => {
  const bar = kod(forras('components/studio/elonezet-sav.tsx'));
  assert.match(bar, /unpublished: 'studio\.previewBar\.unpublished'/);
  for (const lang of ['hu', 'en']) {
    const sentences = (JSON.parse(forras(`../messages/mag/${lang}.json`)) as { studio: { previewBar: Record<string, string> } }).studio.previewBar;
    assert.equal(typeof sentences.unpublished, 'string', lang);
    assert.doesNotMatch(sentences.unpublished, /publikált változat|published version/, `${lang}: a never-published page has no published version`);
    assert.match(sentences.unpublished, /Publikálás…|Publish…/, `${lang}: the next step`);
  }
  // „piszkozat”, not „draft”, in every Hungarian sentence of the bar.
  const hu = (JSON.parse(forras('../messages/mag/hu.json')) as { studio: { previewBar: Record<string, string> } }).studio.previewBar;
  for (const [key, text] of Object.entries(hu)) {
    assert.doesNotMatch(text, /draft/i, key);
    assert.match(text, /piszkozat/i, key);
  }

  // The page preview: one extra published read, through the helper that owns the fallback.
  const page = kod(forras('app/[locale]/(studio)/studio/elonezet/[...ut]/page.tsx'));
  assert.match(page, /const forras = await previewSource\(lap\.source, async \(\) => lapAllapot\(await readDocument\(path, locale\)\)\)/);
  assert.match(page, /<ElonezetSav forras=\{forras\} \/>/);
  // The article preview is out of this change: it keeps its two sources.
  assert.doesNotMatch(kod(forras('app/[locale]/(studio)/studio/elonezet-cikk/[slug]/page.tsx')), /previewSource|unpublished/);

  // The behaviour is pinned in `preview-source.test.ts`.
  assert.match(kod(forras('lib/studio/preview-source.ts')), /try \{[\s\S]*?\} catch \{\s*return source;/);
});

test('MENU-REASON: a Beljebb / Feljebb that cannot act is aria-disabled, and shows its reason only when tapped or focused', () => {
  const nav = kod(forras('components/studio/nav-szerkeszto.tsx'));
  assert.match(nav, /rowMoveReasons\(docs, exact\)/);
  // Reachable by touch and keyboard: `aria-disabled`, never the `disabled` attribute, on both move buttons.
  assert.match(nav, /data-menu-beljebb[^>]*aria-disabled=\{moves\.indent \? undefined : true\} aria-describedby=\{showInReason \? inReasonId : undefined\}/);
  assert.match(nav, /data-menu-feljebb[^>]*aria-disabled=\{moves\.outdent \? undefined : true\} aria-describedby=\{showOutReason \? outReasonId : undefined\}/);
  assert.doesNotMatch(nav, /data-menu-(beljebb|feljebb)[^>]*\sdisabled=/);
  // A refused button's click only shows its reason; an enabled one runs the move as before.
  assert.match(nav, /onClick=\{\(\) => \(moves\.outdent \? muvelet\(\(d\) => outdentEntry\(d, exact\), k\) : setWhyRow\(\{ key: k, move: 'out' \}\)\)\}/);
  assert.match(nav, /onClick=\{\(\) => \(moves\.indent \? muvelet\(\(d\) => indentEntry\(d, exact\), k\) : setWhyRow\(\{ key: k, move: 'in' \}\)\)\}/);
  // The sentence is rendered as text with the id the button points at, and only for the touched row and move.
  assert.match(nav, /const showOutReason = outReason !== null && whyRow\?\.key === k && whyRow\.move === 'out';/);
  assert.match(nav, /const showInReason = inReason !== null && whyRow\?\.key === k && whyRow\.move === 'in';/);
  assert.match(nav, /\{showOutReason \|\| showInReason \? \(\s*<div[^>]*data-menu-why=\{k\}>/);
  assert.match(nav, /\{showOutReason \? <p id=\{outReasonId\}>\{outReason\}<\/p> : null\}/);
  assert.match(nav, /\{showInReason \? <p id=\{inReasonId\}>\{inReason\}<\/p> : null\}/);
  // The up / down buttons are unchanged: plainly disabled at the ends.
  assert.match(nav, /title=\{names\.up\} disabled=\{!moves\.up\}/);
  assert.match(nav, /title=\{names\.down\} disabled=\{!moves\.down\}/);
  // Lift-then-delete is the one-step helper, not two calls with the interim seat check.
  assert.match(nav, /liftChildrenAndRemove\(d, exact\)/);
  assert.doesNotMatch(nav, /removeEntry\(liftChildren\(/);
});

// ── studio-ui-gaps-minors group 6: the fixes of the win-test round 1 ─────────────────────────────────────────────────

test('MENU-REFUSAL (SM-1): a refused move or lift shows next to its row as well as in the save bar', () => {
  const nav = kod(forras('components/studio/nav-szerkeszto.tsx'));
  // one state carries the sentence and the row it is about
  assert.match(nav, /setUzenet\(\{ ok: false, copy: err\.copy, text: sajat, \.\.\.\(rowKey === undefined \? \{\} : \{ row: rowKey \}\) \}\)/);
  assert.match(nav, /const refusal = uzenet !== null && !uzenet\.ok && uzenet\.row === k \? statusLine\(uzenet, resolveReason\) : null;/);
  assert.match(nav, /<p[^>]*data-menu-refusal=\{k\}>\s*\{refusal\}\s*<\/p>/);
  assert.match(nav, /muvelet\(\(d\) => liftChildrenAndRemove\(d, exact\), k\)/);
  // the save bar still says it
  assert.match(nav, /<p role="status"[^>]*>\s*\{statusText\}\s*<\/p>/);
});

test('MENU-SAVE-BAR (SM-5): the form above the sticky save bar keeps the bar\'s height free under it', () => {
  const nav = kod(forras('components/studio/nav-szerkeszto.tsx'));
  assert.match(nav, /const SAVE_BAR_CLEARANCE = 'pb-16';/);
  assert.match(nav, /<fieldset data-menu-new-item className=\{`[^`]*\$\{SAVE_BAR_CLEARANCE\}[^`]*`\}>/);
  // the bar follows the form in the flow, sticky at the bottom, with no margin of its own on top of the clearance
  const form = nav.indexOf('data-menu-new-item');
  const bar = nav.indexOf('data-menu-save-bar');
  assert.ok(form > 0 && bar > form, 'the save bar stands after the form');
  assert.match(nav, /<div data-menu-save-bar className="sticky bottom-0 flex /);
});

test('PREVIEW-BAR-SIZE (SM-2): the bar\'s text is text-sm, wraps, and is sized against the scale of the Studio frame', () => {
  const bar = kod(forras('components/studio/elonezet-sav.tsx'));
  const className = /className=\{`([^`]*)`\}/.exec(bar)?.[1] ?? '';
  assert.match(className, /(^| )text-sm( |$)/);
  assert.doesNotMatch(className, /text-xs|truncate|whitespace-nowrap|line-clamp|overflow-hidden/);
  assert.match(className, /whitespace-normal/);
  assert.match(bar, /style=\{\{ fontSize: PREVIEW_BAR_FONT_SIZE \}\}/);
  // the Studio hands its scale to the frame before it measures the page, and again when the pane's width changes
  const frame = forras('components/studio/elonezet.tsx');
  const scaled = frame.indexOf('applyPreviewScale(doc, scaleRef.current)');
  assert.ok(scaled > 0 && scaled < frame.indexOf('const m = doc?.documentElement?.scrollHeight'), 'the scale is written before the measurement');
  assert.match(kod(frame), /if \(doc && scaledDoc\.current === doc\) applyPreviewScale\(doc, skala\);\s*\}, \[skala\]\);/);
});

test('NO-DRAFT-WORD (SM-3): the Hungarian Studio copy the person reads says „piszkozat”, never „draft”', () => {
  const studio = (HU_KATALOGUS as { studio: Record<string, unknown> }).studio;
  const flat = (node: unknown, path: string, out: [string, string][]): [string, string][] => {
    if (typeof node === 'string') out.push([path, node]);
    else if (node !== null && typeof node === 'object') for (const [k, v] of Object.entries(node)) flat(v, `${path}.${k}`, out);
    return out;
  };
  const all = flat(studio, 'studio', []);
  const text = (key: string): string => all.find(([k]) => k === key)?.[1] ?? assert.fail(`no hu message: ${key}`);
  // the two sentences the round-1 proof saw
  assert.equal(text('studio.actionBar.draftLanguages'), ' · piszkozat: {languages}');
  assert.doesNotMatch(text('studio.actionBar.noDifference'), /draft/i);
  assert.match(text('studio.actionBar.noDifference'), /csak a piszkozatot szünteti meg/);

  /*
   * The rest of `studio.*`: a key outside this list may not carry the English word. The list is the text an AGENT reads
   * (the door's plans and refusals, the structure notes), where `draft` is also the name of a field or a state.
   */
  // Agent-only text (tool notes and door errors the agent reads); the door's plan sentences are shown to the
  // editor unchanged (mcp.instructions), so they are NOT exempt.
  const AGENT_FACING = [
    /^studio\.doorState\.draftWrongPage$/,
    /^studio\.siteStructure\.(menuPlanNote|articleNote|scheduleNote)$/,
    /^studio\.editor\.articleNotSupported$/,
  ];
  const offenders = all.filter(([key, value]) => /\bdraft/i.test(value) && !AGENT_FACING.some((re) => re.test(key))).map(([key]) => key);
  assert.deepEqual(offenders, [], 'person-facing Hungarian copy with the word „draft”');
});
