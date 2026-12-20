import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// SELFTEST — `studio-ui` 3.1, 3.2.
//
// ⚠ EZ A FÁJL A KERET SAJÁT FORRÁSÁT OLVASSA, és ez szándékos. A mért állítás
// szerkezeti — „a panel-nézet a keretet REJTI, nem unmountolja" —, és a megszegése
// a FELÜLETEN NEM LÁTSZIK: a mező-fa panel eltűnne, az ajtó `nincs_szerkeszto`-t
// adna, és a hiba csak az agentnél jelenne meg, olyan hibakóddal, ami azt sugallja,
// hogy a lap nem töltött be.
//
// A projekt máshol is így mér szerkezetet (a kapu forrásának nyelvkód-mentessége,
// `studio-ui` 1.3). Egy böngésző-szintű mérés a 6. csoporté; ez a gate-ben MINDEN
// futáson lemegy, az pedig nem.

const forras = (p: string): string =>
  readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), 'utf8');

const KERET = 'components/studio/studio-keret.tsx';

test('⚠ a keret a REJTÉST használja, nem feltételes renderelést', () => {
  const s = forras(KERET);
  assert.ok(s.includes('hidden={'), 'nincs `hidden` a keretben — mivel rejtene?');
});

test('⚠⚠ a mező-fa NINCS mód-feltétel mögött', () => {
  const s = forras(KERET);

  // A `mezoFa` pontosan egyszer, feltétel nélkül renderelődik.
  const rendereles = s.match(/\{mezoFa\}/g) ?? [];
  assert.equal(rendereles.length, 1, `a mezoFa ${rendereles.length}-szor renderelődik, nem egyszer`);

  // ⚠ És nem áll logikai kapu vagy ternáris mögött. Ezek azok az alakok, amikkel egy
  // „optimalizálás" unmountolná: `{panel && <…mezoFa…>}`, `{panel ? … : …}`.
  for (const tiltott of [/&&\s*\{?\s*mezoFa/, /\?\s*\{?\s*mezoFa/, /mezoFa\s*:\s*null/]) {
    assert.equal(tiltott.test(s), false, `a mezoFa feltétel mögé került: ${tiltott}`);
  }
});

test('a keret KIMONDJA, miért CSS a rejtés', () => {
  // A fejléc az egyetlen, ami a következő szerkesztőnek elmagyarázza, miért nem
  // szabad feltételes rendereléssé alakítani. Ha eltűnik, a szabály indoka vész el.
  const s = forras(KERET);
  assert.match(s, /REJTÉS CSS, NEM FELTÉTELES RENDERELÉS/);
});

test('⚠ a szerkesztő az ajtót EGY effektben telepíti és takarítja', () => {
  const s = forras('components/studio/lap-szerkeszto.tsx');
  assert.ok(s.includes('regisztralAjto('), 'a szerkesztő nem regisztrál kezelőt');
  assert.ok(s.includes('telepitAjto(window'), 'a szerkesztő nem telepíti az ajtót');
  // Mindkettőnek van takarítása — különben a lap-váltás után két ajtó élne.
  assert.ok(s.includes('leAjto()') && s.includes('leKezelo()'), 'hiányzik a takarítás');
});

test('⚠ a LAP-ÁLLAPOT nincs React-state-ben — a tár az egyetlen forrása', () => {
  const s = forras('components/studio/lap-szerkeszto.tsx');
  assert.ok(s.includes('useSyncExternalStore('), 'a szerkesztő nem a tárra iratkozik fel');

  /*
   * ⚠ A `useState` NEM tiltott általában — a felületnek van saját, LAP-FÜGGETLEN
   * állapota (a draft-ajánlat, a tárolás működése). Ami tilos, az a LAP dokumentumának
   * párhuzamos képe: abból lett a referencián a 85 mezős veszteség.
   *
   * Mivel a szándékot forrásból nem lehet megkülönböztetni, ENGEDÉLYLISTÁT mérünk: új
   * React-state felvétele ehhez a komponenshez legyen KIMONDOTT lépés, ami ezt a listát
   * is bővíti — és akkor a bővítőnek szembe kell néznie ezzel a fejléccel.
   */
  // `torlendo` (studio-editor-fields 6.4): a megerősítésre VÁRÓ blokk-törlés id-je. Nem a
  // lap képe — a törlés maga a tár `blokkTorol`-ján megy, a state csak a kérdést tartja nyitva.
  // `nyitva` (studio-preview-editing 3.2): az agent-nézet felső sávja le van-e nyitva — elrendezés.
  // `nezet` (studio-menu-structure D2): a teljes mód aktív lap-nézete a fül-sorból — elrendezés, nem lap-állapot.
  // `buildCount` (the one-snapshot store, `pane-snapshot.ts`): a counter that builds the store from the snapshot in a
  // ref (a committed prop or a re-read answer); the page's state stays in the store.
  // `ujraolvasottDraft` (page-version-history 5.2): which locales hold a draft, as the last in-place re-read measured it,
  // until the next server render; the bar's „Publikálás…” reads it. Not the page's content, which stays in the store.
  // `storedDraft` (studio-ui-gaps-minors 3.1): whether a local draft is stored in this browser for this page and
  // language, so the restore guard does not read `localStorage` in render. A yes/no about the browser, not the page.
  // `whyRow` (studio-ui-gaps-minors 6.1): which refused „Beljebb" / „Feljebb" was tapped or focused last, so only its
  // reason line shows. It lives in the menu editor (`nav-szerkeszto.tsx`); it is a pointer at a row, not the menu.
  const ENGEDETT = ['tarolasMukodik', 'draftAjanlat', 'torlendo', 'nyitva', 'nezet', 'buildCount', 'ujraolvasottDraft', 'storedDraft', 'whyRow'];
  const talalt = [...s.matchAll(/const \[(\w+),/g)].map((m) => m[1]);
  const useStateValtozok = talalt.filter((v) => {
    const sor = s.slice(s.indexOf(`const [${v},`));
    return /^const \[\w+, \w+\] = useState/.test(sor);
  });
  for (const v of useStateValtozok) {
    assert.ok(ENGEDETT.includes(v), `új React-state a szerkesztőben: ${v} — lap-állapot?`);
  }
});

test('the menu editor shows a refused move\'s reason only for the touched row (studio-ui-gaps-minors 6.1)', () => {
  const s = forras('components/studio/nav-szerkeszto.tsx');
  // one state names the touched row and move; nothing shows at rest
  assert.match(s, /const \[whyRow, setWhyRow\] = useState<\{ readonly key: string; readonly move: 'in' \| 'out' \} \| null>\(null\);/);
  // the move buttons stay reachable: aria-disabled, and no `disabled` attribute
  for (const marker of ['data-menu-beljebb', 'data-menu-feljebb']) {
    const tag = new RegExp(`<button[^>]*${marker}[^>]*`).exec(s)?.[0] ?? '';
    assert.match(tag, /aria-disabled=\{moves\.(indent|outdent) \? undefined : true\}/, marker);
    assert.doesNotMatch(tag, /\sdisabled=/, marker);
    assert.match(tag, /aria-describedby=\{show(In|Out)Reason \? (in|out)ReasonId : undefined\}/, marker);
  }
  // the reason block is conditional on the row state, never on the reason alone
  assert.match(s, /\{showOutReason \|\| showInReason \? \(/);
  assert.doesNotMatch(s, /\{outReason !== null \|\| inReason !== null \? \(/);
  // set on a tap or a focus of a refused button, cleared when focus leaves the row or another row is touched
  assert.match(s, /onFocus=\{\(\) => \{ if \(!moves\.indent\) setWhyRow\(\{ key: k, move: 'in' \}\); \}\}/);
  assert.match(s, /onFocus=\{\(\) => \{ if \(!moves\.outdent\) setWhyRow\(\{ key: k, move: 'out' \}\); \}\}/);
  assert.match(s, /if \(whyRow\?\.key === k && !ev\.currentTarget\.contains\(ev\.relatedTarget\)\) setWhyRow\(null\);/);
  assert.match(s, /if \(whyRow !== null && whyRow\.key !== k\) setWhyRow\(null\);/);
});
