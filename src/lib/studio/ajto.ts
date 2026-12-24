/**
 * A STUDIO AJTAJA — nevesített, verziózott felület a lap-szerkesztő állapotához.
 *
 * `studio-ui` 2.1, 2.2, 2.7 · D1, D3.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * MIÉRT VAN, ÉS MI HELYETT
 * ══════════════════════════════════════════════════════════════════════════
 * A böngésző-sávban futó agent úgy vezérelje a Studiót, „mintha a szerkesztő
 * nyomogatná, csak kódból". A kézenfekvő két út rossz, és ezt ki kell mondani:
 *
 * 1. **DOM-írás** — a szerkesztő React: amit a DOM-ba írsz, azt a következő
 *    render FELÜLÍRJA. A szöveg egy pillanatra megjelenik, tehát MŰKÖDŐNEK
 *    LÁTSZIK, közben az állapotba semmi nem került. Látszólagos siker, néma
 *    veszteség.
 * 2. **Gombnyomás-koreográfia** — minden felület-változásnál eltörik, és
 *    szerkezetileg NEM különböztethető meg az emberi kattintástól.
 *
 * A második érv a döntő, és nem az ergonómiáról szól: a `studio-editor-identity`
 * D3-a szerint az eredet a BELÉPÉSI PONTBÓL származik. Ha a gép kattintásként
 * jelenne meg a felületen, az az egész eredet-származtatást értelmetlenné tenné,
 * és az audit-napló HAZUDNA. Az ajtó tehát nem kényelmi felület — az eredet
 * megállapíthatóságának a feltétele.
 *
 * Ezért állapotot írunk, nevesített műveleteken át. A látvány KÖVETKEZMÉNY:
 *
 *     window.itStudio.mezoIr(...)  →  a szerkesztő SZINKRON állapota
 *                                  →  a React újrarenderel
 *                                  →  a DOM magától helyes lesz
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ AMIT AZ AJTÓ NEM VÁLTOZTAT MEG — a jogosultság
 * ══════════════════════════════════════════════════════════════════════════
 * Az ajtó nem ad új jogot: pontosan azt teszi lehetővé, amit a BELÉPETT
 * szerkesztő a felületen amúgy is megtehet. A mentés ugyanazon a szerver-oldali
 * kapun megy át, a `content.write` hatóköre ugyanaz (`content-scope.ts`), és
 * kikapcsolt flag mellett az egész Studio-fa 404 (`gate.ts`).
 *
 * Amit az ajtó megváltoztat, az a KATTINTÁS KÖTELME — ezért naplózzuk az eredetet.
 */
import type { NextStepOffer } from './mcp-register/step-hint.ts';
import type { ShownAs } from '../blocks/shown-as.ts';
import type { SubjectOrigin } from './types.ts';
import type { Elerhetoseg, Elhelyezes } from './elerhetoseg.ts';
import type { MenuEredmeny } from './menu-muvelet.ts';
import type { AjtoLapSzerkezet } from './lap-olvasas.ts';
import type { LapLetrehozasEredmeny, MezoErtek } from './lap-letrehozas.ts';
import type { NyelviValtozatEredmeny } from './nyelvi-valtozat.ts';
import type { BlokkFelvetel, SablonEredmeny } from './sablon-muvelet.ts';
import type { KotegesFajta } from './lap-mentes.ts';
import type { KotegesTerv } from './ajto-terv.ts';
import type { AJTO_HIBA_KODOK } from './error-codes.ts';

/**
 * A felület verziója. EMELD, ha egy művelet alakja változik.
 *
 * ⚠ A verzió nem dekoráció: az ajtó-drift kaput a tulajdonos 2026-09-24-én a
 * PLUGINBA tette (`editor-workbench-plugin` 0.5), az a change viszont a lánc
 * VÉGÉN áll. Addig a verzió emelkedik, de nincs mihez mérni — ezért a történet
 * ITT, a kódban áll, és az `allapot().verzio` gépileg lekérdezhető (2.7). Ha a
 * verzió nem lekérdezhető és a történet nem követhető, a kapu első futása
 * triviálisan zöld lesz, és pont azt a sodródást nem fogja meg, amiért megépült.
 *
 * Történet:
 *   1.0.0 — 2026-09-24, `studio-ui` 2. csoport: `allapot` · `mezoIr` ·
 *           `blokkMozgat` · `blokkFelvesz` · `blokkTorol` · `ment` · `sugo`.
 *   1.1.0 — 2026-09-25, `studio-editor-fields` 2. csoport: `allapot` · `mezoIr` ·
 *           `blokkMozgat` · `blokkFelvesz` · `blokkTorol` · `elemFelvesz` · `elemTorol` ·
 *           `elemMozgat` · `ment` · `sugo`. ÚJ a három elem-művelet; az állapot blokkjai a
 *           tömbjeiket is sorolják, és van szerkezeti-zár hibakód. Additív: az 1.0.0 minden
 *           metódusa változatlan alakkal marad.
 *   1.2.0 — 2026-09-25, `page-draft-layer`: `allapot` · `mezoIr` · `blokkMozgat` ·
 *           `blokkFelvesz` · `blokkTorol` · `elemFelvesz` · `elemTorol` · `elemMozgat` · `ment` ·
 *           `sugo`. A `ment` a DRAFTBA ír, és a válasza `draft: true`-t visz; az `allapot` a
 *           draftot mutatja, ha van. Új hibakód: `nincs_draft`. Közzétevő metódus SZÁNDÉKOSAN
 *           nincs (a közzététel emberi művelet). A készlet változatlan — a JELENTÉS változott.
 *   1.3.0 — 2026-09-25, `studio-page-create`: `allapot` · `mezoIr` · `blokkMozgat` ·
 *           `blokkFelvesz` · `blokkTorol` · `elemFelvesz` · `elemTorol` · `elemMozgat` · `ment` ·
 *           `lapKlonoz` · `sugo`. ÚJ a `lapKlonoz(ut)`: a megnyitott lapból NEM PUBLIKÁLT új lapot
 *           hoz létre (tulajdonosi döntés: az agent létrehozhat; a láthatóvá tétel, a közzététel és
 *           a törlés emberi gomb marad, az ajtón nincs rájuk metódus). Új hibakód: `ervenytelen_ut`.
 *           Additív: az 1.2.0 minden metódusa változatlan alakkal marad.
 *   1.4.0 — 2026-09-26: `allapot` · `mezoIr` · `seoIr` · `blokkMozgat` · `blokkFelvesz` ·
 *           `blokkTorol` · `elemFelvesz` · `elemTorol` · `elemMozgat` · `ment` · `lapKlonoz` ·
 *           `sugo`. ÚJ a `seoIr(mezo, ertek)`. ⚠ MÉRT HIÁNY volt, nem bővítés: a `seoIr` a
 *           tárban (`ajto-allapot.ts`) RÉGÓTA megvan és tesztelt, csak a FELÜLETRE nem volt
 *           kivezetve — a SEO-t az ember szerkeszthette, az agent nem. A `lapKlonoz` a klónt
 *           szándékosan `seo` NÉLKÜL hozza létre, a láthatóvá tétel viszont követeli
 *           (`3c43ffb`), tehát az agent úgy tudott lapot létrehozni, hogy azt befejezni már
 *           nem — a torlasz a szerkesztőnél jött elő. A referencia-implementáció ugyanezt az
 *           EGÉSZ dokumentum írásával oldja meg (`lap-iro.ts` a `seo`-t átviszi); itt a
 *           mező-orientált ajtó idiómája a külön metódus. Additív: az 1.3.0 minden metódusa
 *           változatlan alakkal marad. Új hibakód NINCS (`rossz_argumentum`, `ismeretlen_mezo`).
 *   1.5.0 — 2026-09-26: `allapot` · `mezoIr` · `seoIr` · `fejIr` · `blokkMozgat` · `blokkFelvesz` ·
 *           `blokkTorol` · `elemFelvesz` · `elemTorol` · `elemMozgat` · `ment` · `lapKlonoz` ·
 *           `sugo`. ÚJ a `fejIr(mezo, ertek)` és az `allapot().fej`. ⚠ MÉRT HIBA volt: a lap
 *           FŐCÍME (a hero nagy sora, `header.title`) dokumentum-szintű mező, nem blokk-prop,
 *           ezért sem az `allapot()`, sem a `mezoIr`, sem a Studio nem érte el. A `lapKlonoz`
 *           a szövegét hűen másolja — tehát minden klón a forrás főcímével született, és azt
 *           senki nem tudta átírni (`megoldasok/becsles`, a Studio megoldás-lapja,
 *           `esettanulmanyok/berszamfejtes-gyarto`). Additív: az 1.4.0 minden metódusa
 *           változatlan alakkal marad. Új hibakód NINCS.
 *   1.6.0 — 2026-09-26, `studio-destructive-ops`: `allapot` · `mezoIr` · `seoIr` · `fejIr` ·
 *           `blokkMozgat` · `blokkFelvesz` · `blokkTorol` · `elemFelvesz` · `elemTorol` ·
 *           `elemMozgat` · `ment` · `lapKlonoz` · `lapArchival` · `lathatova` · `kozzetetel` ·
 *           `visszavonas` · `sugo`. ÚJ a négy DESTRUKTÍV művelet, mind KÉTFÁZISÚ: terv-azonosító
 *           nélkül TERVET adnak és a tárat NEM írják; a terv `figyelmeztetes` mezője a SZERVER
 *           szövege, a hatókörrel. ⚠ Ez a bejegyzés FELÜLÍR egy kimondott korábbi döntést: az
 *           1.2.0 és az 1.3.0 azt rögzítette, hogy „a közzététel emberi művelet, az ajtón nincs
 *           rá metódus". A felülírás oka MÉRT, nem elvi: a megbízók többsége Claude Coworkből
 *           dolgozik, ahol az AJTÓ az elsődleges felület — egy csak gombbal elérhető művelet ott
 *           gyakorlatilag nem létezik; és az agent lapot létrehozni tudott, befejezni nem
 *           (`megoldasok/becsles`, `esettanulmanyok/berszamfejtes-gyarto`). A korlát nem szűnt
 *           meg, hanem HELYET VÁLTOTT: a képesség-táblából a műveletre, ahol a megerősítés
 *           bizonyítéka a terv-azonosító. ⚠ A „törlés" VALÓDI ARCHIVÁLÁS: a dokumentumok a
 *           `pages-archive/` alá költöznek, és visszaállíthatók. Additív: az 1.5.0 minden
 *           metódusa változatlan alakkal marad. Új hibakód NINCS.
 *   1.7.0 — 2026-09-27, `studio-door-1-7`: `allapot` · `mezoIr` · `seoIr` · `fejIr` ·
 *           `blokkMozgat` · `blokkFelvesz` · `blokkTorol` · `elemFelvesz` · `elemTorol` ·
 *           `elemMozgat` · `ment` · `lapKlonoz` · `lapArchival` · `lathatova` · `kozzetetel` ·
 *           `visszavonas` · `kozzetetelEsElesites` · `lapVisszaallit` · `archivum` · `sugo`.
 *           ÚJ: a VISSZAÁLLÍTÁS (`lapVisszaallit(ut, tervAzonosito?)`, kétfázisú) — ⚠ az ÚTTAL, nem a
 *           megnyitott lapra, mert archivált lap nem nyitható meg; az `archivum()` sorolja, mi
 *           állítható vissza. ÚJ: az egyesített `kozzetetelEsElesites` — egy terv, egy igen, egy
 *           commit; a különálló Élesítés-terv a Publikálás után mindig elavult, és „publikáld és
 *           élesítsd" három kört kért (mérve 2026-09-27, szimulált Cowork-agent). ÚJ: VÁLASZTHATÓ
 *           mezők — az `allapot()` mezője `ertekek` listát kaphat (első kör: az eset `status`-a),
 *           és a `mezoIr` csak ezek egyikét fogadja el. Additív: az 1.6.0 minden metódusa
 *           változatlan alakkal marad. Új hibakód NINCS.
 *   1.8.0 — 2026-09-27, `article-lifecycle`: `allapot` · `mezoIr` · `seoIr` · `fejIr` ·
 *           `blokkMozgat` · `blokkFelvesz` · `blokkTorol` · `elemFelvesz` · `elemTorol` ·
 *           `elemMozgat` · `ment` · `lapKlonoz` · `lapArchival` · `lathatova` · `kozzetetel` ·
 *           `visszavonas` · `kozzetetelEsElesites` · `lapVisszaallit` · `archivum` · `sugo`.
 *           ÚJ: az ajtó a Studio
 *           CIKK-NÉZETÉN (`/studio?cikk=<szlug>`) is áll — ott az `allapot()` `tipus: 'cikk'`-et és
 *           egy `cikk` összefoglalót ad (cím, összefoglaló, láthatóság, van-e draft), a kétfázisú
 *           műveletek (`kozzetetel`, `lathatova`, `visszavonas`, `kozzetetelEsElesites`,
 *           `lapArchival`) a MEGNYITOTT cikkre hatnak, a szöveg-írók (`mezoIr`, `seoIr`, `fejIr`,
 *           blokk- és elem-műveletek, `ment`, `lapKlonoz`) pedig `nem_tamogatott`-at adnak — a cikk
 *           törzsét a `cikk_blokk_ir` MCP-tool írja, a DRAFTBA. A `lapVisszaallit` az
 *           `articles/<szlug>` utat cikknek ismeri fel, és az `archivum()` a cikkeket is sorolja.
 *           Additív: a lap-nézet alakja változatlan. Új hibakód NINCS.
 *   1.9.0 — 2026-09-28, `adps-hero-cta`: `allapot` · `mezoIr` · `seoIr` · `fejIr` ·
 *           `blokkMozgat` · `blokkFelvesz` · `blokkTorol` · `elemFelvesz` · `elemTorol` ·
 *           `elemMozgat` · `ment` · `lapKlonoz` · `lapArchival` · `lathatova` · `kozzetetel` ·
 *           `visszavonas` · `kozzetetelEsElesites` · `lapVisszaallit` · `archivum` · `sugo`.
 *           ÚJ: a `fejIr` a megoldás-lapok új `cta` fejléc-mezőjét is írja (a hero felhívása,
 *           `SolutionPage.tsx`). Additív: új művelet NINCS, új hibakód NINCS; a „csak meglévő
 *           mezőt ír" szabály áll — a `cta`-t a lap-dokumentum veszi fel.
 *   1.10.0 — 2026-09-28, `reachability-notice`: `allapot` · `mezoIr` · `seoIr` · `fejIr` ·
 *           `blokkMozgat` · `blokkFelvesz` · `blokkTorol` · `elemFelvesz` · `elemTorol` ·
 *           `elemMozgat` · `ment` · `lapKlonoz` · `lapArchival` · `lathatova` · `kozzetetel` ·
 *           `visszavonas` · `kozzetetelEsElesites` · `lapVisszaallit` · `archivum` · `sugo`.
 *           ÚJ: a terv `elerhetoseg` mezője — az élesítő műveleteknél (`lathatova`,
 *           `kozzetetelEsElesites`, lapra és cikkre) sorolja, honnan érhető el a cél, máshol
 *           `null`. Üres forrás-listánál a `figyelmeztetes` kimondja, hogy semmi nem hivatkozik rá
 *           (mérve 2026-09-28: egy élesített lapot a szerkesztő nem talált). Tájékoztatás, nem kapu:
 *           az igen ugyanúgy alkalmaz. Additív: új metódus NINCS, új hibakód NINCS.
 *   1.11.0 — 2026-09-29, `site-structure-and-menu`: `allapot` · `mezoIr` · `seoIr` · `fejIr` ·
 *           `blokkMozgat` · `blokkFelvesz` · `blokkTorol` · `elemFelvesz` · `elemTorol` ·
 *           `elemMozgat` · `ment` · `lapKlonoz` · `lapArchival` · `lathatova` · `kozzetetel` ·
 *           `visszavonas` · `kozzetetelEsElesites` · `lapVisszaallit` · `archivum` · `menuSzerkeszt` ·
 *           `sugo`. ÚJ: `menuSzerkeszt(muveletek, {tervAzonosito?})` — a MENÜ írása műveletlistával
 *           (`beszur` · `atnevez` · `mozgat` · `torol`), KÉTFÁZISÚ, a referencia-Studio 1.7.0 szókincsével és
 *           címzésével; UGYANAZ a mag, mint a Studio MCP `edit_menu`-jé. Mérve 2026-09-28: a
 *           portoláskor kimaradt, és egy élesített lapot a Cowork-ágens nem tudott a menübe tenni. A
 *           válasz a referencia-Studio `MenuEredmeny`-e (`kod`-dal) + `kovetkezoLepes`. Additív: a meglévő
 *           metódusok alakja nem változik; az ajtó hibakódjai (`AjtoHibaKod`) nem bővülnek — a menü
 *           elutasítás-kódjai a `MenuEredmeny` `kod` mezőjében jönnek.
 *   1.12.0 — 2026-09-29, `page-read-create`: `allapot` · `mezoIr` · `seoIr` · `fejIr` ·
 *           `blokkMozgat` · `blokkFelvesz` · `blokkTorol` · `elemFelvesz` · `elemTorol` ·
 *           `elemMozgat` · `ment` · `lapKlonoz` · `lapArchival` · `lathatova` · `kozzetetel` ·
 *           `visszavonas` · `kozzetetelEsElesites` · `lapVisszaallit` · `archivum` · `menuSzerkeszt` ·
 *           `lapSzerkezet` · `lapLetrehoz` · `nyelviValtozat` · `sablonLetrehoz` · `sugo`. ÚJ, a referencia-Studio
 *           1.8.1 nevein, UGYANAZON a magon, mint a Studio MCP `get_page_layout` / `create_page` /
 *           `create_language_variant` / `create_page_template`-je: `lapSzerkezet(ut, nyelv?)` — bármely lap
 *           blokkjai NAVIGÁLÁS nélkül (a navigálás elvitte a szerkesztő nézetét); `lapLetrehoz(forras, ujUt,
 *           opciok?)` — rejtett új lap minden nyelven, alapból ÜRES szöveggel, előtöltéssel, és a menüpont
 *           TERVÉVEL (nem írja); `nyelviValtozat(utak, {nyelvek, tervAzonosito?})` — kétfázisú (tulajdonosi
 *           döntés 2026-09-29); `sablonLetrehoz(forras, ujUt, sablon, opciok?)` — kompozíció-változat LÉTEZŐ
 *           sablonon. Additív: a `lapKlonoz` marad (a megnyitott lap, szöveggel); az `AjtoHibaKod` nem bővül.
 *   1.13.0 — 2026-09-29, `batch-lifecycle-mezomutat`: `allapot` · `mezoIr` · `seoIr` · `fejIr` ·
 *           `blokkMozgat` · `blokkFelvesz` · `blokkTorol` · `elemFelvesz` · `elemTorol` · `elemMozgat` · `ment` ·
 *           `lapKlonoz` · `lapArchival` · `lathatova` · `kozzetetel` · `visszavonas` · `kozzetetelEsElesites` ·
 *           `lapVisszaallit` · `archivum` · `menuSzerkeszt` · `lapSzerkezet` · `lapLetrehoz` · `nyelviValtozat` ·
 *           `sablonLetrehoz` · `sugo` változatlanul. ÚJ, a referencia-Studio nevein: `lapLathatova` · `lapVisszavon` · `draftPublikal` · `draftPublikalEsElesit` ·
 *           `lapokArchival` — mind `(utak, {tervAzonosito?})`, KÖTEGES életciklus: explicit út-lista, EGY terv, EGY
 *           igen, EGY commit, részleges siker nélkül, lapnként egy napló-sor (MCP-n NEM — a 2026-09-27-i döntés
 *           áll); `mezoMutat` (`blokkId, ut, hol?`) — a mező megmutatása MÉRT eredménnyel (`{ szerkeszto, elonezet }`).
 *           Additív: az `AjtoHibaKod` nem bővül.
 *   1.14.0 — 2026-09-29, `studio-images`: `allapot` · `mezoIr` · `seoIr` · `fejIr` · `blokkMozgat` ·
 *           `blokkFelvesz` · `blokkTorol` · `elemFelvesz` · `elemTorol` · `elemMozgat` · `ment` · `lapKlonoz` ·
 *           `lapArchival` · `lathatova` · `kozzetetel` · `visszavonas` · `kozzetetelEsElesites` · `lapVisszaallit` ·
 *           `archivum` · `menuSzerkeszt` · `lapSzerkezet` · `lapLetrehoz` · `nyelviValtozat` · `sablonLetrehoz` ·
 *           `lapLathatova` · `lapVisszavon` · `draftPublikal` · `draftPublikalEsElesit` · `lapokArchival` ·
 *           `mezoMutat` · `sugo` változatlanul. ÚJ: `kepBeallit` (`blokkId, ut, assetUrl, alt`) — kép a megnyitott
 *           lap egy kép-slotjába, a szerver által a BÁJTOKBÓL mért mérettel, a szerkesztő tárába (a mentés a
 *           `ment()`, a kép-őrrel). A referencia-ajtón nincs kép-metódus; a név ezért helyi. Az `allapot()`
 *           blokkjai `kepek`-et kapnak (a slotok). Additív: az `AjtoHibaKod` nem bővül.
 *   1.15.0 — 2026-09-30, `sarokkartya`: `allapot` · `mezoIr` · `seoIr` · `fejIr` · `blokkMozgat` · `blokkFelvesz` ·
 *           `blokkTorol` · `elemFelvesz` · `elemTorol` · `elemMozgat` · `ment` · `lapKlonoz` · `lapArchival` · `lathatova` ·
 *           `kozzetetel` · `visszavonas` · `kozzetetelEsElesites` · `lapVisszaallit` · `archivum` · `menuSzerkeszt` ·
 *           `lapSzerkezet` · `lapLetrehoz` · `nyelviValtozat` · `sablonLetrehoz` ·
 *           `lapLathatova` · `lapVisszavon` · `draftPublikal` · `draftPublikalEsElesit` · `lapokArchival` ·
 *           `mezoMutat` · `kepBeallit` · `sugo` változatlanul. ÚJ: `sarokkartyaBeallit` (`kartya`) — a megnyitott lap
 *           SAROKKÁRTYÁJA: kulcs, `"none"` (nincs) vagy `"default"` (az oldal-alapértelmezés). NYELVENKÉNT (a lap
 *           dokumentuma), szerkezeti zár nélkül; a választás a vázlat-úton a DRAFTBA megy (mint a szerkezeti
 *           műveletek), nem publikál. Az `allapot()` `sarokkartya`-t kap: a választás, a feloldott kulcs, a
 *           forrása, és ha nem jelenik meg, miért. Az `AjtoHibaKod` EGY kóddal bővül: `ismeretlen_kartya` (a
 *           spec nevesíti; a mag és az MCP ugyanezt adja).
 *   1.16.0 — 2026-10-04, `publish-menu-placement`: `allapot` · `mezoIr` · `seoIr` · `fejIr` · `blokkMozgat` ·
 *           `blokkFelvesz` · `blokkTorol` · `elemFelvesz` · `elemTorol` · `elemMozgat` · `ment` · `lapKlonoz` ·
 *           `lapArchival` · `lathatova` · `kozzetetel` · `visszavonas` · `kozzetetelEsElesites` · `lapVisszaallit` ·
 *           `archivum` · `menuSzerkeszt` · `lapSzerkezet` · `lapLetrehoz` · `nyelviValtozat` · `sablonLetrehoz` ·
 *           `lapLathatova` · `lapVisszavon` · `draftPublikal` · `draftPublikalEsElesit` · `lapokArchival` ·
 *           `mezoMutat` · `kepBeallit` · `sarokkartyaBeallit` · `sugo` változatlan alakkal. ÚJ:
 *           `menuKivetel` és `menuKivetelVissza` (`tervAzonosito`) — a megnyitott lap „menü nélkül: kampány-lap"
 *           kivétele, kétfázisú. VÁLTOZOTT VISELKEDÉS: a lap élesítése (`lathatova`, `kozzetetelEsElesites`,
 *           `lapLathatova`, `draftPublikalEsElesit`) MENÜ-KAPUT kap — elhelyezetlen lapnál a terv `elhelyezes`
 *           mezője nem `null` (a választható szülők + a kivétel), az alkalmazás pedig `menu_hely_kell`. A köteg
 *           tervének lapjai is viszik az `elhelyezes`-t. Az `AjtoHibaKod` EGY kóddal bővül: `menu_hely_kell`.
 *   1.17.0 — 2026-10-05, `hosted-tenants` 6.9: `allapot` · `archivum` · `blokkFelvesz` · `blokkMozgat` ·
 *           `blokkTorol` · `draftPublikal` · `draftPublikalEsElesit` · `elemFelvesz` · `elemMozgat` ·
 *           `elemTorol` · `fejIr` · `kepBeallit` · `kozzetetel` · `kozzetetelEsElesites` · `lapArchival` ·
 *           `lapKlonoz` · `lapLathatova` · `lapLetrehoz` · `lapSzerkezet` · `lapVisszaallit` · `lapVisszavon` ·
 *           `lapokArchival` · `lathatova` · `ment` · `menuKivetel` · `menuKivetelVissza` · `menuSzerkeszt` ·
 *           `mezoIr` · `mezoMutat` · `nyelviValtozat` · `sablonLetrehoz` · `sarokkartyaBeallit` · `seoIr` ·
 *           `sugo` · `visszavonas` változatlan alakkal. Az `AjtoHibaKod` EGY
 *           kóddal bővül: `elofizetes_lejart` — lejárt előfizetésnél minden író művelet ezzel bukik, az olvasás megy.
 *   1.18.0 — 2026-10-17, `publish-via-studio-link`: `allapot` · `archivum` · `blokkFelvesz` ·
 *           `blokkMozgat` · `blokkTorol` · `draftPublikal` · `draftPublikalEsElesit` · `elemFelvesz` · `elemMozgat` ·
 *           `elemTorol` · `fejIr` · `kepBeallit` · `kozzetetel` · `kozzetetelEsElesites` · `lapArchival` ·
 *           `lapKlonoz` · `lapLathatova` · `lapLetrehoz` · `lapSzerkezet` · `lapVisszaallit` · `lapVisszavon` ·
 *           `lapokArchival` · `lathatova` · `ment` · `menuKivetel` · `menuKivetelVissza` · `menuSzerkeszt` ·
 *           `mezoIr` · `mezoMutat` · `nyelviValtozat` · `sablonLetrehoz` · `sarokkartyaBeallit` · `seoIr` ·
 *           `sugo` · `visszavonas` változatlan alakkal. VÁLTOZOTT VISELKEDÉS: az élesre ható műveletek (`lapArchival` · `lathatova` · `kozzetetel` ·
 *           `visszavonas` · `kozzetetelEsElesites` · `lapVisszaallit` · `menuKivetel` · `menuKivetelVissza` ·
 *           `lapLathatova` · `lapVisszavon` · `draftPublikal` · `draftPublikalEsElesit` · `lapokArchival` ·
 *           `menuSzerkeszt`) a TERVET továbbra is adják, az ALKALMAZÓ fázist (`tervAzonosito`-val) viszont az ajtó
 *           elutasítja, a kezelő hívása nélkül: élesre a szerkesztő teszi a Studio gombjával. Az `AjtoHibaKod` EGY
 *           kóddal bővül: `szemely_teszi_elesre`.
 *   1.19.0 — 2026-11-10, `agent-publish-chat-confirm`: `allapot` · `archivum` · `blokkFelvesz` ·
 *           `blokkMozgat` · `blokkTorol` · `draftPublikal` · `draftPublikalEsElesit` · `elemFelvesz` · `elemMozgat` ·
 *           `elemTorol` · `fejIr` · `kepBeallit` · `kozzetetel` · `kozzetetelEsElesites` · `lapArchival` ·
 *           `lapKlonoz` · `lapLathatova` · `lapLetrehoz` · `lapSzerkezet` · `lapVisszaallit` · `lapVisszavon` ·
 *           `lapokArchival` · `lathatova` · `ment` · `menuKivetel` · `menuKivetelVissza` · `menuSzerkeszt` ·
 *           `mezoIr` · `mezoMutat` · `nyelviValtozat` · `sablonLetrehoz` · `sarokkartyaBeallit` · `seoIr` ·
 *           `sugo` · `visszavonas` változatlan alakkal. VÁLTOZOTT VISELKEDÉS: the live-affecting methods apply their
 *           plan again when called with its id, after the editor's explicit yes in the chat;
 *           the door no longer returns `szemely_teszi_elesre` (the code stays in `AjtoHibaKod` for other surfaces).
 *   1.20.0 — 2026-11-14, `door-reload-after-conflict`: `allapot` · `archivum` · `blokkFelvesz` ·
 *           `blokkMozgat` · `blokkTorol` · `draftPublikal` · `draftPublikalEsElesit` · `elemFelvesz` · `elemMozgat` ·
 *           `elemTorol` · `fejIr` · `kepBeallit` · `kozzetetel` · `kozzetetelEsElesites` · `lapArchival` ·
 *           `lapKlonoz` · `lapLathatova` · `lapLetrehoz` · `lapSzerkezet` · `lapVisszaallit` · `lapVisszavon` ·
 *           `lapokArchival` · `lathatova` · `ment` · `menuKivetel` · `menuKivetelVissza` · `menuSzerkeszt` ·
 *           `mezoIr` · `mezoMutat` · `nyelviValtozat` · `reloadDraft` · `sablonLetrehoz` · `sarokkartyaBeallit` ·
 *           `seoIr` · `sugo` · `visszavonas`. NEW: `reloadDraft` (with `{ discard: true }`) re-reads the open page and the
 *           save anchor from the server (after an MCP write moved it); a `konfliktus` answer of `ment()` names it.
 *   1.21.0 — 2026-11-20, `studio-i18n-en` (D3): `allapot` · `archivum` · `blokkFelvesz` · `blokkMozgat` · `blokkTorol` ·
 *           `draftPublikal` · `draftPublikalEsElesit` · `elemFelvesz` · `elemMozgat` · `elemTorol` · `fejIr` · `kepBeallit` ·
 *           `kozzetetel` · `kozzetetelEsElesites` · `lapArchival` · `lapKlonoz` · `lapLathatova` · `lapLetrehoz` ·
 *           `lapSzerkezet` · `lapVisszaallit` · `lapVisszavon` · `lapokArchival` · `lathatova` · `ment` · `menuKivetel` ·
 *           `menuKivetelVissza` · `menuSzerkeszt` · `mezoIr` · `mezoMutat` · `nyelviValtozat` · `reloadDraft` ·
 *           `sablonLetrehoz` · `sarokkartyaBeallit` · `seoIr` · `sugo` · `visszavonas`, unchanged shapes. NEW: a plan's
 *           `figyelmeztetesReszek`, the warning as ordered `{ kod, vars }` parts for the pane's archive and restore dialog
 *           (resolved in the editor's UI language). CHANGED: `figyelmeztetes` is composed in the site's AI-surface
 *           language (`aiSurfaceLanguage`; `both` → Hungarian), still to be shown unchanged.
 *   1.22.0 — 2026-11-27, `scheduled-publish`: `allapot` · `archivum` · `blokkFelvesz` · `blokkMozgat` · `blokkTorol` ·
 *           `draftPublikal` · `draftPublikalEsElesit` · `elemFelvesz` · `elemMozgat` · `elemTorol` · `fejIr` · `kepBeallit` ·
 *           `kozzetetel` · `kozzetetelEsElesites` · `lapArchival` · `lapKlonoz` · `lapLathatova` · `lapLetrehoz` ·
 *           `lapSzerkezet` · `lapVisszaallit` · `lapVisszavon` · `lapokArchival` · `ment` · `menuKivetel` ·
 *           `menuKivetelVissza` · `menuSzerkeszt` · `mezoIr` · `mezoMutat` · `nyelviValtozat` · `reloadDraft` ·
 *           `sablonLetrehoz` · `sarokkartyaBeallit` · `seoIr` · `sugo` · `visszavonas`, unchanged shapes. CHANGED:
 *           `lathatova` takes an optional second argument; `lathatova(tervAzonosito, { idopont })` schedules the go-live (an ISO time with a zone, 1 minute to 366 days
 *           ahead); the plan's new `idopont` field and its warning name the time; the time is part of the plan, so the
 *           apply call repeats it. The `AjtoHibaKod` gains `idopont_mult` and `idopont_tul_messze`.
 *   1.23.0 — 2026-11-27, `link-target-edit`: `allapot` · `archivum` · `blokkFelvesz` · `blokkMozgat` · `blokkTorol` ·
 *           `draftPublikal` · `draftPublikalEsElesit` · `elemFelvesz` · `elemMozgat` · `elemTorol` · `fejIr` · `kepBeallit` ·
 *           `kozzetetel` · `kozzetetelEsElesites` · `lapArchival` · `lapKlonoz` · `lapLathatova` · `lapLetrehoz` ·
 *           `lapSzerkezet` · `lapVisszaallit` · `lapVisszavon` · `lapokArchival` · `lathatova` · `ment` · `menuKivetel` ·
 *           `menuKivetelVissza` · `menuSzerkeszt` · `mezoIr` · `mezoMutat` · `nyelviValtozat` · `reloadDraft` ·
 *           `sablonLetrehoz` · `sarokkartyaBeallit` · `seoIr` · `sugo` · `visszavonas`, unchanged shapes. CHANGED: `mezoIr` writes a block's `href`
 *           (a link field; until now refused as not prose) after its form check: a site path without a language
 *           prefix, a same-page `#id`, `https://`, `mailto:` or `tel:`; `allapot` lists `href` fields as editable. The
 *           page save checks every changed link's target. The `AjtoHibaKod` gains `link_ervenytelen`; a save answer may
 *           carry `linkFigyelmeztetes`.
 *   1.24.0 — 2026-11-29, `block-type-sample`: `allapot` · `archivum` · `blokkFelvesz` · `blokkMozgat` · `blokkTorol` ·
 *           `draftPublikal` · `draftPublikalEsElesit` · `elemFelvesz` · `elemMozgat` · `elemTorol` · `fejIr` · `kepBeallit` ·
 *           `kozzetetel` · `kozzetetelEsElesites` · `lapArchival` · `lapKlonoz` · `lapLathatova` · `lapLetrehoz` ·
 *           `lapSzerkezet` · `lapVisszaallit` · `lapVisszavon` · `lapokArchival` · `lathatova` · `ment` · `menuKivetel` ·
 *           `menuKivetelVissza` · `menuSzerkeszt` · `mezoIr` · `mezoMutat` · `nyelviValtozat` · `reloadDraft` ·
 *           `sablonLetrehoz` · `sarokkartyaBeallit` · `seoIr` · `sugo` · `visszavonas`, unchanged shapes. CHANGED:
 *           `blokkFelvesz` adds the sample emptied (empty texts, no picture; keys, links and closed values kept), never
 *           another page's texts; the `allapot` list of addable types also holds a lean-kit type the tenant declares with
 *           the kit renderer and no page holds yet.
 *   1.25.0 — 2026-11-30, `studio-no-licence`: `allapot` · `archivum` · `blokkFelvesz` · `blokkMozgat` · `blokkTorol` ·
 *           `draftPublikal` · `draftPublikalEsElesit` · `elemFelvesz` · `elemMozgat` · `elemTorol` · `fejIr` · `kepBeallit` ·
 *           `kozzetetel` · `kozzetetelEsElesites` · `lapArchival` · `lapKlonoz` · `lapLathatova` · `lapLetrehoz` ·
 *           `lapSzerkezet` · `lapVisszaallit` · `lapVisszavon` · `lapokArchival` · `lathatova` · `ment` · `menuKivetel` ·
 *           `menuKivetelVissza` · `menuSzerkeszt` · `mezoIr` · `mezoMutat` · `nyelviValtozat` · `reloadDraft` ·
 *           `sablonLetrehoz` · `sarokkartyaBeallit` · `seoIr` · `sugo` · `visszavonas`, unchanged shapes. The `AjtoHibaKod`
 *           loses `elofizetes_lejart` (1.17.0): the Studio carries no subscription lock, so no write is refused with it.
 *   1.26.0 — 2026-12-07, `page-opening-roles`: `allapot` · `archivum` · `blokkFelvesz` · `blokkMozgat` · `blokkTorol` ·
 *           `draftPublikal` · `draftPublikalEsElesit` · `elemFelvesz` · `elemMozgat` · `elemTorol` · `fejIr` · `kepBeallit` ·
 *           `kozzetetel` · `kozzetetelEsElesites` · `lapArchival` · `lapKlonoz` · `lapLathatova` · `lapLetrehoz` ·
 *           `lapSzerkezet` · `lapVisszaallit` · `lapVisszavon` · `lapokArchival` · `lathatova` · `ment` · `menuKivetel` ·
 *           `menuKivetelVissza` · `menuSzerkeszt` · `mezoIr` · `mezoMutat` · `nyelviValtozat` · `reloadDraft` ·
 *           `sablonLetrehoz` · `sarokkartyaBeallit` · `seoIr` · `sugo` · `visszavonas`, unchanged shapes. ADDED: a page opening's
 *           texts in the state (block fields and header fields) carry the role the visitor sees them as (shownAs: headline,
 *           eyebrow or lead), so a request for the page's title reaches the text the visitor sees as the title.
 *   1.27.0 — 2026-12-08, `next-step-server-hint`: `allapot` · `archivum` · `blokkFelvesz` · `blokkMozgat` · `blokkTorol` ·
 *           `draftPublikal` · `draftPublikalEsElesit` · `elemFelvesz` · `elemMozgat` · `elemTorol` · `fejIr` · `kepBeallit` ·
 *           `kozzetetel` · `kozzetetelEsElesites` · `lapArchival` · `lapKlonoz` · `lapLathatova` · `lapLetrehoz` ·
 *           `lapSzerkezet` · `lapVisszaallit` · `lapVisszavon` · `lapokArchival` · `lathatova` · `ment` · `menuKivetel` ·
 *           `menuKivetelVissza` · `menuSzerkeszt` · `mezoIr` · `mezoMutat` · `nyelviValtozat` · `reloadDraft` ·
 *           `sablonLetrehoz` · `sarokkartyaBeallit` · `seoIr` · `sugo` · `visszavonas`, unchanged shapes. ADDED: the applied answer of a
 *           destructive operation, single or batch, may carry nextStepOffer (while the site's next-step offers are on):
 *           the text that tells the agent to offer one next step.
 *   1.28.0 — 2026-12-09, `studio-computed-next-step`: `allapot` · `archivum` · `blokkFelvesz` · `blokkMozgat` · `blokkTorol` ·
 *           `draftPublikal` · `draftPublikalEsElesit` · `elemFelvesz` · `elemMozgat` · `elemTorol` · `fejIr` · `kepBeallit` ·
 *           `kozzetetel` · `kozzetetelEsElesites` · `lapArchival` · `lapKlonoz` · `lapLathatova` · `lapLetrehoz` ·
 *           `lapSzerkezet` · `lapVisszaallit` · `lapVisszavon` · `lapokArchival` · `lathatova` · `ment` · `menuKivetel` ·
 *           `menuKivetelVissza` · `menuSzerkeszt` · `mezoIr` · `mezoMutat` · `nyelviValtozat` · `reloadDraft` ·
 *           `sablonLetrehoz` · `sarokkartyaBeallit` · `seoIr` · `sugo` · `visszavonas`, unchanged shapes. CHANGED: the
 *           nextStepOffer of a destructive operation's applied answer is an object, no longer a text: the rule, with the
 *           computed step, the one after it and the opt-out sentence, or with the name of the tool to call. Absent when
 *           no step applies.
 *   1.28.1 — 2026-12-09, door help follows the code: `allapot` · `archivum` · `blokkFelvesz` · `blokkMozgat` · `blokkTorol` ·
 *           `draftPublikal` · `draftPublikalEsElesit` · `elemFelvesz` · `elemMozgat` · `elemTorol` · `fejIr` · `kepBeallit` ·
 *           `kozzetetel` · `kozzetetelEsElesites` · `lapArchival` · `lapKlonoz` · `lapLathatova` · `lapLetrehoz` ·
 *           `lapSzerkezet` · `lapVisszaallit` · `lapVisszavon` · `lapokArchival` · `lathatova` · `ment` · `menuKivetel` ·
 *           `menuKivetelVissza` · `menuSzerkeszt` · `mezoIr` · `mezoMutat` · `nyelviValtozat` · `reloadDraft` ·
 *           `sablonLetrehoz` · `sarokkartyaBeallit` · `seoIr` · `sugo` · `visszavonas`, unchanged shapes. CHANGED: help
 *           texts only. `menuSzerkeszt`, `lapArchival` and the five batch operations say that the second call with the
 *           plan id applies after the editor's yes, and `lapLetrehoz` says the same of the menu item and of publishing.
 */
export const AJTO_VERZIO = '1.28.1';

/** Minden válasz ilyen: JSON-ra sorosítható, és sosem dob. */
export type AjtoValasz<T = Record<string, unknown>> = ({ ok: true } & T) | AjtoHiba;

/**
 * A NÉGY DESTRUKTÍV MŰVELET NEVE — ⚠ EZ AZ EGY FORRÁS, és szándékosan az ajtóban lakik.
 *
 * A szerver-oldali burok (`ajto-terv.ts`) INNEN veszi a `DestruktivFajta` típust, nem
 * fordítva: ha két helyen állna a lista, az első új művelet az egyiket bővítené, a másikat
 * nem — és a kapu (`check:authz` 2/e) épp a TAGSZÁMBÓL derívja, hány végrehajtónak kell a
 * terv-azonosítót továbbadnia. Egy második lista ezt a számot csendben lerontaná.
 */
export const DESTRUKTIV_FAJTAK = [
  'archivalas',
  'lathatova',
  'kozzetetel',
  'visszavonas',
  'visszaallitas',
  'kozzetetel-elesites',
  // 1.16.0 (`publish-menu-placement` D4): a menü-kivétel rögzítése és visszavonása — kétfázisú, mert a
  // kivétel az élesítés kapujának kerülőútja, és a szerkesztő kimondott döntése kell hozzá.
  'menu-kivetel',
  'menu-kivetel-vissza',
] as const;
export type DestruktivFajta = (typeof DESTRUKTIV_FAJTAK)[number];

/**
 * A TERV, ahogy az ajtó adja — `studio-destructive-ops` D3.
 *
 * ⚠ A `figyelmeztetes` a SZERVER szövege, és VÁLTOZATLANUL kell megmutatni. Az agent
 * parafrazeálhat, tompíthat, fordíthat — egy „biztos?", ami nem mondja meg, MI vész el, nem
 * megerősítés, hanem beleegyezés vaktában.
 */
export type AjtoTerv = {
  tervAzonosito: string;
  fajta: DestruktivFajta;
  lap: string;
  /** The server's warning, in the site's AI-surface language (`both` → Hungarian). Shown UNCHANGED. */
  figyelmeztetes: string;
  /**
   * 1.21.0 (`studio-i18n-en` D3): the same warning as ordered `{ kod, vars }` parts, so the pane's archive and restore
   * dialog resolves them in the editor's UI language. Additive; the agent shows `figyelmeztetes`, never these. The
   * agent-addressed placement postscript is not among them.
   */
  figyelmeztetesReszek: readonly { readonly kod: string; readonly vars?: Readonly<Record<string, string | number>> }[];
  nyelvek: readonly string[];
  menupontok: readonly string[];
  erintettUtak: readonly string[];
  visszafordithato: boolean;
  /**
   * 1.10.0 (`reachability-notice`): honnan érhető el a cél — csak az élesítő műveleteknél
   * (`lathatova`, `kozzetetelEsElesites`), máshol `null`. Üres `forrasok` mellett a
   * `figyelmeztetes` kimondja, hogy semmi nem hivatkozik a célra. ⚠ Tájékoztatás, nem kapu.
   */
  elerhetoseg: Elerhetoseg | null;
  /**
   * 1.16.0 (`publish-menu-placement`): elhelyezetlen LAP élesítésekor a KÖTELEZŐ lépés — `szulok` (a
   * menü legfelső szintje + „Fő menüsor") és `kivetel: 'kampany'`. Ha nem `null`, a terv alkalmazása
   * `menu_hely_kell`. A teendő: kérdezd meg a szerkesztőt (`AskUserQuestion`), helyezd el
   * (`menuSzerkeszt` / `menuKivetel`), majd kérj ÚJ tervet.
   */
  elhelyezes: Elhelyezes | null;
  /**
   * 1.22.0 (`scheduled-publish`): the UTC time of a scheduled go-live (`lathatova` called with `{ idopont }`), or
   * `null`. The `figyelmeztetes` names the same time in Budapest time; apply with the id to schedule exactly it.
   */
  idopont: string | null;
};

/**
 * A DESTRUKTÍV MŰVELET VÁLASZA — három siker-ág és a hiba-ág.
 *
 * ⚠ A `terv` fázis NEM hiba: `ok: true`, és semmi nem történt. Ha hibának adnánk vissza, a
 * hívó „nem sikerült"-ként olvasná, és megismételné — a megerősítés-kérés pedig épp az
 * ismétlést hivatott megfogni.
 */
/** Egy archivált lap az ajtó `archivum()` válaszában — `studio-door-1-7` 2.1. */
export type AjtoArchivaltLap = { lap: string; nyelvek: readonly string[] };

export type DestruktivValasz = AjtoValasz<
  | { fazis: 'terv'; terv: AjtoTerv }
  | { fazis: 'elavult'; terv: AjtoTerv; uzenet: string }
  | { fazis: 'alkalmazva'; uzenet: string; verzio?: string; nextStepOffer?: NextStepOffer }
>;

/**
 * A hiba-ág ÖNÁLLÓ néven — mert egy hibát visszaadó segéd MINDEN `AjtoValasz<T>`-be
 * beleillik, a `T`-től függetlenül. `AjtoValasz`-ként (ami `T = Record<string, unknown>`)
 * a fordító a siker-ágat is beleértené, és a tipizált műveleteknél elhasalna.
 */
export type AjtoHiba = { ok: false; hiba: AjtoHibaKod; uzenet: string };
/**
 * 1.22.0 (`scheduled-publish`): the options of `lathatova`. `idopont` is an ISO 8601 time WITH a zone
 * (`2026-12-01T09:00:00+01:00`); the go-live then happens at that time instead of now. Send the same `idopont` with the
 * plan's id when applying: the time is part of the plan, a different one answers `elavult`.
 */
export type AjtoIdozites = { idopont?: string };

/**
 * A `menuSzerkeszt` válasza — 1.11.0 (`site-structure-and-menu`). A referencia-Studio `MenuEredmeny`-e (terv ·
 * alkalmazva · elutasítás `kod`-dal) és a `kovetkezoLepes`, ugyanaz, amit az MCP `edit_menu` ad — a két
 * belépő egy magot hív. Az ajtó saját hibái (`nincs_szerkeszto`, `rossz_argumentum`) `AjtoHiba`-ként jönnek.
 */
export type AjtoMenuValasz = (MenuEredmeny & { kovetkezoLepes: string }) | AjtoHiba;

/** 1.12.0 — `page-read-create`. A referencia-ajtó alakjai; a hibák az ajtó saját kódjaival (`AjtoHiba`). */
export type AjtoLapSzerkezetValasz = AjtoLapSzerkezet | AjtoHiba;
export type AjtoLapLetrehozOpciok = {
  /** Alapból `true`. `false`: a forrás szövegét viszi (a `lapKlonoz` viselkedése). */
  uresSzovegekkel?: boolean;
  /** `true` vagy `menuSzulo` megadása: a válasz a menüpont TERVÉT adja (a menü NEM íródik). */
  menuponttal?: boolean;
  menuSzulo?: string | null;
  menuFelirat?: string | Readonly<Record<string, string>>;
  menuPozicio?: number;
  /** `"<blockId>/<mező>"` / `"header/<mező>"` → szöveg vagy `{ hu, en }`. */
  mezok?: Readonly<Record<string, MezoErtek>>;
};
export type AjtoLapLetrehozValasz = (Extract<LapLetrehozasEredmeny, { ok: true }> & { studioUrl: string; kovetkezoLepes: string }) | AjtoHiba;
export type AjtoNyelviValtozatValasz = (NyelviValtozatEredmeny & { kovetkezoLepes: string }) | AjtoHiba;
export type AjtoSablonOpciok = {
  uresSzovegekkel?: boolean;
  /** `"<blockId>/<field>"` / `"header/<field>"` → text or `{ hu, en }`; refused ones come back in `refusedFields`. */
  fields?: Readonly<Record<string, MezoErtek>>;
  eltres?: { elhagy?: readonly string[]; sorrend?: readonly string[]; felvesz?: readonly BlokkFelvetel[] };
};
export type AjtoSablonValasz = (SablonEredmeny & { kovetkezoLepes: string }) | AjtoHiba;

/**
 * 1.13.0 — a KÖTEGES életciklus válasza (`batch-lifecycle-mezomutat`). Az egylapos `DestruktivValasz`
 * alakja, a terv lapokra bontva; a `figyelmeztetes` a szerver szövege, VÁLTOZATLANUL mutatandó.
 */
export type AjtoKotegesValasz = AjtoValasz<
  | { fazis: 'terv'; terv: KotegesTerv }
  | { fazis: 'elavult'; terv: KotegesTerv; uzenet: string }
  | { fazis: 'alkalmazva'; uzenet: string; verzio?: string; nextStepOffer?: NextStepOffer }
>;
export type AjtoKotegesOpciok = { tervAzonosito?: string };

/** A mező megmutatásának helye és eredménye (1.13.0, `mezoMutat`). `null` = nem kérték. */
export type MezoMutatHol = 'szerkeszto' | 'elonezet' | 'mindketto';
export type AjtoMezoMutatValasz = AjtoValasz<{ szerkeszto: boolean | null; elonezet: boolean | null }>;

/** The door's error codes: the list and their meanings are in `error-codes.ts` (`AJTO_HIBA_KODOK`). */
export type AjtoHibaKod = (typeof AJTO_HIBA_KODOK)[number];

/** Egy blokk az ajtó szemével — id, típus, és a szerkeszthető mezők LAPOS listája. */
export type AjtoBlokk = {
  id: string;
  tipus: string;
  /** Ember-adta név, ha a dokumentumban van. */
  nev?: string;
  mezok: AjtoMezo[];
  /**
   * A blokk SZERKESZTHETŐ TÖMBJEI — ide lehet elemet felvenni, innen törölni (1.1.0).
   *
   * ⚠ Külön lista, és nem a `mezok`-ból következtetve: azokból a tömb útja csak
   * levágással jönne ki (találgatás), az ÜRES tömb pedig egyáltalán nem látszana.
   */
  tombok: AjtoTomb[];
  /**
   * A blokk KÉP-SLOTJAI (1.14.0, `studio-images` D8) — ide tehet képet a `kepBeallit`. `van`: áll-e ma
   * érvényes kép; ha igen, a címe és az alt-ja. Kép-slot nélküli blokknál üres (vagy hiányzik).
   */
  kepek?: AjtoKep[];
};

/** Egy kép-slot a blokkon belül (1.14.0). Az `ut` a `kepBeallit` második argumentuma. */
export type AjtoKep = { ut: string; van: boolean; url?: string; alt?: string };

/** A `kepBeallit` válasza: a MÉRT méret, és hogy cserélt-e. */
export type AjtoKepValasz = AjtoValasz<{ szelesseg: number; magassag: number; csere: boolean }>;

/** Egy szerkeszthető tömb a blokk props-fájában. */
export type AjtoTomb = {
  /** A `/`-elválasztott út a tömbig — ezt add az `elemFelvesz`-nek. */
  ut: string;
  /** `lista` = szöveg-sorok (új elem: üres szöveg) · `kartyak` = objektumok (új: klón). */
  fajta: 'lista' | 'kartyak';
  darab: number;
  /** Vehető-e fel új elem MOST — a szerkezeti zár és az üres kártya-lista is tilt. */
  felveheto: boolean;
};

export type AjtoMezo = {
  /** A `/`-elválasztott út a blokk props-fájában — ezt add vissza a `mezoIr`-nak. */
  ut: string;
  ertek: string;
  /**
   * VÁLASZTHATÓ mező (1.7.0): a `mezoIr` CSAK ezek egyikét fogadja el. Hiányzik = szabad szöveg.
   * ⚠ Nyelvenként külön mező: a szerkezet-igazítás nem viszi át — MINDEN nyelven írd.
   */
  ertekek?: readonly string[];
  /** What the visitor sees an opening's text as (`blocks/shown-as.ts`); absent on every other field. */
  shownAs?: ShownAs;
};

/**
 * A LAP FEJLÉCÉNEK PRÓZA-MEZŐI — a hero szövegei, dokumentum-szinten (`header`), nem blokkban.
 *
 * ⚠ A LISTA ZÁRT, és ami kimarad, az szándékos: a `backdrop`, `surfaceStart`, `figureContinues`,
 * `titleAnimated`, `titleWrap`, `backdropAlign`, `heroPad` LAYOUT-TOKEN, nem szöveg; az `intro`
 * (lista) és a `definition` (objektum) nem egyetlen szöveg — ezek az ajtón nem írhatók.
 */
export const FEJ_SZOVEG_MEZOK = [
  'title',
  'keywordTitle',
  'eyebrow',
  'branchName',
  'lede',
  'subheading',
  'callout',
  'calloutNote',
  'backToIndex',
  'inboundLinkText',
  'cta',
] as const;
export type FejMezo = (typeof FEJ_SZOVEG_MEZOK)[number];

export type AjtoAllapot = {
  verzio: string;
  /** A megnyitott lap útvonala (`PageDocument.path`). */
  lap: string;
  /** Van-e mentetlen munka a szerkesztőben. */
  mentetlen: boolean;
  /**
   * Nyúlt-e gép ehhez a lap-állapothoz ebben a munkamenetben — a napló ezt viszi.
   *
   * ⚠ RAGADÓS, és ez szándékos: ha egy agent egyszer hozzányúlt, a belőle született
   * mentés akkor is `machine`, ha a gombot végül ember nyomta meg. A fordítottja
   * volna a hazug alak — az ember kattintása elfedné, hogy a szöveget nem ő írta.
   */
  eredet: SubjectOrigin;
  /**
   * A lap fejlécének (hero) szöveg-mezői — CSAK a lapon meglévők. A `title` a lap nagy nyitó
   * sora (a legtöbb lapon a `<h1>`). ⚠ Nem blokk: a `fejIr(mezo, ertek)` írja, nem a `mezoIr`.
   */
  fej: { mezo: FejMezo; ertek: string; shownAs?: ShownAs }[];
  blokkok: AjtoBlokk[];
  /** Mely blokktípusok vehetők fel EZEN a lapon: a lap `allow` listája ∩ amihez van minta. */
  felvehetoTipusok: string[];
  /**
   * A megnyitott tartalom fajtája (1.8.0). Hiányzik = lap (az 1.7.0 alak). A cikk-nézeten `cikk`:
   * ott a `fej`, a `blokkok` és a `felvehetoTipusok` üres, és a `cikk` mező írja le a cikket.
   */
  tipus?: 'lap' | 'cikk';
  cikk?: AjtoCikk;
  /** A lap sarokkártyája (1.15.0) — csak lap-nézeten, és ha a Studio átadta a kártya-listát. */
  sarokkartya?: AjtoSarokkartya;
};

/**
 * A lap sarokkártyája az ajtó felől (1.15.0, `sarokkartya` D7). A `valasztas` a lap SAJÁT értéke; a `kulcs` és
 * a `forras` a feloldás: mi jelenne meg, és honnan jön. Ha a `megjelenik` hamis, az `ok` mondja meg, miért.
 */
export type AjtoSarokkartya = {
  /** Kulcs, `"none"` (a lap kikapcsolta) vagy `"default"` (a mező hiányzik: az oldal-alapértelmezés). */
  valasztas: string;
  forras: 'lap' | 'alap' | 'kikapcsolva';
  kulcs: string | null;
  megjelenik: boolean;
  ok?: 'kikapcsolva' | 'nincs-alap' | 'ismeretlen-kulcs' | 'rejtett-cel' | 'sajat-cel';
  /** A `sarokkartyaBeallit` elfogadott értékei ezen a nyelven. */
  valaszthato: string[];
};

/** A cikk-nézet összefoglalója (1.8.0) — a cikk DRAFT-FIRST alakja és a láthatósága. */
export type AjtoCikk = {
  szlug: string;
  cim: string;
  osszefoglalo: string;
  /** élő · ütemezett · rejtett — a Studio szókészletével. */
  allapot: 'elo' | 'utemezett' | 'rejtett';
  /** Van-e mentett, nem publikált draft (`articles-draft/`). */
  draftVan: boolean;
  /** A nyilvános URL (`/articles/<szlug>.html`). */
  url: string;
};

/** Egy út a props-fában. A szám INDEX, a string kulcs. */
export type PropUt = readonly (string | number)[];

/**
 * Amit a lap-szerkesztő regisztrál. Az ajtó CSAK ezen át nyúl az állapothoz —
 * így a React-belső nem szivárog ki a `window`-ra.
 *
 * ⚠ Minden metódus SZINKRON az állapot felé (a `ment` kivételével, ami hálózatot lát).
 * Ez nem stílus: l. `ajto-allapot.ts` fejléc, D2.
 */
/**
 * A LAP-SZINTŰ SEO MEZŐI — az ajtó szótára, ezért itt és nem a tárban.
 *
 * ⚠ A `title` és a `description` KÖTELEZŐ a láthatóvá tételhez (`block-model.ts`
 * `seoHianyLathatohoz`); a másik kettő és a `noindex` elhagyható.
 */
export const SEO_SZOVEG_MEZOK = ['title', 'description', 'ogImage', 'canonical'] as const;
export type SeoMezo = (typeof SEO_SZOVEG_MEZOK)[number] | 'noindex';

export type AjtoKezelo = {
  lap: string;
  allapot: () => AjtoAllapot;
  mezoIr: (blokkId: string, ut: PropUt, ertek: string) => AjtoValasz;
  /** Lap-szintű SEO-mező. ⚠ Nem blokk: nincs `blokkId`. Üres szöveg / `false` TÖRLI a mezőt. */
  seoIr: (mezo: SeoMezo, ertek: string | boolean) => AjtoValasz;
  /** A lap fejlécének szöveg-mezője. ⚠ Nem blokk: nincs `blokkId`. Csak MEGLÉVŐ mezőt ír, üreset nem fogad. */
  fejIr: (mezo: FejMezo, ertek: string) => AjtoValasz;
  blokkMozgat: (blokkId: string, irany: 'fel' | 'le') => AjtoValasz;
  blokkFelvesz: (tipus: string) => AjtoValasz<{ blokkId: string }>;
  blokkTorol: (blokkId: string) => AjtoValasz;
  elemFelvesz: (blokkId: string, ut: PropUt) => AjtoValasz<{ index: number; darab: number }>;
  elemTorol: (blokkId: string, ut: PropUt, index: number) => AjtoValasz<{ darab: number }>;
  elemMozgat: (
    blokkId: string,
    ut: PropUt,
    index: number,
    irany: 'fel' | 'le',
  ) => AjtoValasz<{ index: number }>;
  ment: () => Promise<AjtoValasz<{ uzenet?: string; draft?: boolean }>>;
  /**
   * 1.20.0 — the open page and the save anchor re-read from the server (`door-reload-after-conflict`). Refuses with
   * unsaved work unless `discard: true`; writes nothing to the store.
   */
  reloadDraft: (o?: { discard?: boolean }) => Promise<AjtoValasz<{ forras: 'draft' | 'published'; uzenet: string }>>;
  /** A megnyitott lap klónja egy új útra — szerver-oldali művelet, a lap állapotát nem érinti. */
  lapKlonoz: (ut: string) => Promise<AjtoValasz<{ uzenet?: string; lap?: string }>>;
  /**
   * A NÉGY DESTRUKTÍV MŰVELET — mind a MEGNYITOTT lapra, mind KÉTFÁZISÚ.
   *
   * ⚠ MIÉRT A MEGNYITOTT LAPRA, és miért nem vesznek utat: két egymás utáni elhagyható
   * string-argumentum (`ut?`, `tervAzonosito?`) alakilag megkülönböztethetetlen, tehát egy
   * `lapArchival('abc123')` hívás vagy tervet kérne egy `abc123` nevű lapra, vagy megerősítene
   * egy tervet — és a kettő közül az egyik ARCHIVÁL. A megnyitott lapra kötve nincs ilyen ág, és
   * van egy haszna is: aki archivál, előbb LÁTTA, mit archivál.
   */
  lapArchival: (tervAzonosito?: string) => Promise<DestruktivValasz>;
  lathatova: (tervAzonosito?: string, opciok?: AjtoIdozites) => Promise<DestruktivValasz>;
  kozzetetel: (tervAzonosito?: string) => Promise<DestruktivValasz>;
  visszavonas: (tervAzonosito?: string) => Promise<DestruktivValasz>;
  /** Publikálás + Élesítés EGY tervvel, egy commitban — `studio-door-1-7` D2. */
  kozzetetelEsElesites: (tervAzonosito?: string) => Promise<DestruktivValasz>;
  /**
   * 1.16.0 (`publish-menu-placement` D4) — a MEGNYITOTT lap „menü nélkül: kampány-lap" kivétele, és a
   * visszavonása. Kétfázisú: a kivétel az élesítés menü-kapujának kerülőútja, a szerkesztő kimondott igene kell.
   */
  menuKivetel: (tervAzonosito?: string) => Promise<DestruktivValasz>;
  menuKivetelVissza: (tervAzonosito?: string) => Promise<DestruktivValasz>;
  /**
   * VISSZAÁLLÍTÁS az archívumból — ⚠ az ÚTTAL, nem a megnyitott lapra (D1): archivált lap nem
   * nyitható meg. Az `ut` KÖTELEZŐ, tehát a két string nem mosódhat össze: `lapVisszaallit()`
   * argumentum nélkül `rossz_argumentum`, nem „tervet kérek".
   */
  lapVisszaallit: (ut: string, tervAzonosito?: string) => Promise<DestruktivValasz>;
  /** Az archivált lapok (út + nyelvek). Csak olvas. */
  archivum: () => Promise<AjtoValasz<{ lapok: AjtoArchivaltLap[] }>>;
  /**
   * A MENÜ írása műveletlistával, KÉT FÁZISBAN — 1.11.0. Nem a megnyitott lapé: a menü közös, a kezelő
   * csak a belépési pont (`site-structure-and-menu` D7).
   */
  menuSzerkeszt: (muveletek: unknown, tervAzonosito?: string) => Promise<AjtoMenuValasz>;
  /** 1.12.0 — a LAP-KÉSZLET közös magjai (`page-read-create`). Nem a megnyitott lapé; a kezelő csak a belépési pont. */
  lapSzerkezet: (ut: string, nyelv?: string) => Promise<AjtoLapSzerkezetValasz>;
  lapLetrehoz: (forras: string, ujUt: string, opciok: AjtoLapLetrehozOpciok) => Promise<AjtoLapLetrehozValasz>;
  nyelviValtozat: (utak: readonly string[], nyelvek: readonly string[], tervAzonosito?: string) => Promise<AjtoNyelviValtozatValasz>;
  sablonLetrehoz: (forras: string, ujUt: string, sablon: string, opciok: AjtoSablonOpciok) => Promise<AjtoSablonValasz>;
  /** 1.13.0 — a köteges életciklus EGY belépési ponton; az ajtó öt nevet ad rá. */
  koteges: (fajta: KotegesFajta, utak: readonly string[], tervAzonosito?: string) => Promise<AjtoKotegesValasz>;
  /** 1.13.0 — a mező megmutatása. Csak olvas és görget, SOHA nem ír. */
  mezoMutat: (blokkId: string, ut: PropUt, hol: MezoMutatHol) => Promise<AjtoMezoMutatValasz>;
  /** 1.14.0 — kép a MEGNYITOTT lap egy kép-slotjába (mért mérettel), a szerkesztő tárába; a mentés a `ment()`. */
  kepBeallit: (blokkId: string, ut: PropUt, assetUrl: string, alt: string) => Promise<AjtoKepValasz>;
  /** 1.15.0 — a megnyitott lap sarokkártyája (kulcs · `"none"` · `"default"`). */
  sarokkartyaBeallit: (kartya: string) => AjtoValasz<{ sarokkartya: AjtoSarokkartya }>;
};

// ── A REGISZTER ─────────────────────────────────────────────────────────────

let kezelo: AjtoKezelo | null = null;

/** A szerkesztő mountoláskor hívja; a visszaadott függvény a leiratkozás. */
export function regisztralAjto(uj: AjtoKezelo): () => void {
  kezelo = uj;
  return () => {
    // ⚠ Csak akkor takarítunk, ha MI ülünk bent. Két szerkesztő egymás utáni
    // mountolásakor a régi leiratkozása különben az ÚJAT szedné le.
    if (kezelo === uj) kezelo = null;
  };
}

export function aktualisKezelo(): AjtoKezelo | null {
  return kezelo;
}

export const NINCS_SZERKESZTO: AjtoHiba = {
  ok: false,
  hiba: 'nincs_szerkeszto',
  uzenet:
    'Nincs megnyitott lap-szerkesztő. Nyisd meg a lapot a Studióban, és várd meg, amíg betölt.',
};

/**
 * 1.18.0 — az ÉLESRE ható ajtó-műveletek alkalmazó fázisának EGYETLEN elutasítása (`publish-via-studio-link`).
 * 1.19.0 (`agent-publish-chat-confirm`): the door no longer returns it — the agent applies the plan after the
 * editor's explicit yes in the chat. Kept exported: the brand, design and company go-live paths still use the code.
 *
 * ⚠ Rögzített mondat, a kérésből semmit nem visszhangoz (család 6. elve), és megnevezi a kiutat: a Studio gombját.
 * Amit NEM állít: hogy a szerver ellenőrzi, ki nyomta meg a gombot — azt a STB-101 zárja (C18).
 */
export const SZEMELY_TESZI_ELESRE: AjtoHiba = {
  ok: false,
  hiba: 'szemely_teszi_elesre',
  uzenet:
    'Élesre a szerkesztő teszi, a Studióban: a lap fölötti sáv gombjával (Publikálás…, Élesítés, Elrejtés…, ' +
    'Archiválás…; az oldalsó panelen az Elrejtés… és az Archiválás… a „Továbbiak” alatt van), a menüt a Menü fülön a ' +
    '„Menü mentése" gombbal. Az ajtó a TERVET adja (azonosító nélküli hívás) — ' +
    'mutasd meg a szerkesztőnek változatlanul, és kérd meg, hogy ő nyomja meg a gombot.',
};


// ── AZ ÚT ───────────────────────────────────────────────────────────────────

/**
 * A `/`-elválasztott út visszafejtése props-úttá. A tisztán számjegyből álló
 * szegmenst INDEXNEK vesszük.
 *
 * ⚠ `Number(r)` helyett szigorú számjegy-teszt. A `Number('')` 0, a `Number(' 1 ')`
 * 1, a `Number('1e3')` 1000 — mind olyan kulcs, amit egy laza teszt indexnek venne,
 * pedig a props-fában string kulcsként áll. Mérve a selftestben.
 */
export function utFeloldas(ut: string): PropUt {
  return ut
    .split('/')
    .filter((r) => r !== '')
    .map((r) => (/^\d+$/.test(r) ? Number(r) : r));
}

export function utSzoveg(ut: PropUt): string {
  return ut.join('/');
}

// ── A HÁROM SZABÁLY, SZERKEZETILEG ──────────────────────────────────────────

/**
 * A 2. szabály (JSON-szerializálható visszatérés) betartatása.
 *
 * A böngésző-sáv a visszatérést sorosítva olvassa: egy React-referencia ott `{}`-ként,
 * egy `undefined` mező pedig NÉMÁN semmiként érkezne meg. Ezért nem elég „vigyázni rá" —
 * a választ ténylegesen átengedjük JSON-on, és amit visszaadunk, az a túloldali kép.
 */
function szerializalhato<T>(ertek: T, szoveg?: Readonly<Record<string, string>>): T | AjtoHiba {
  try {
    const szoveg = JSON.stringify(ertek);
    if (szoveg === undefined) {
      return {
        ok: false,
        hiba: 'nem_szerializalhato',
        uzenet: szoveg?.['nem_szerializalhato'] ?? 'Az ajtó válasza nem sorosítható JSON-ra. Ez az ajtó hibája, nem a hívóé.',
      };
    }
    return JSON.parse(szoveg) as T;
  } catch (e) {
    return {
      ok: false,
      hiba: 'nem_szerializalhato',
      uzenet: `${szoveg?.['nem_szerializalhato_e'] ?? 'Az ajtó válasza nem sorosítható JSON-ra: '}${e instanceof Error ? e.message : String(e)}`,
    };
  }
}

/** Az 1. szabály: a kivétel NEVESÍTETT hibává szelídül. */
function kivetelbol(e: unknown, szoveg?: Readonly<Record<string, string>>): AjtoHiba {
  return {
    ok: false,
    hiba: 'nem_tamogatott',
    uzenet: `${szoveg?.['nem_tamogatott'] ?? 'A művelet váratlan hibával állt meg: '}${e instanceof Error ? e.message : String(e)}`,
  };
}

/**
 * Az 1. és 2. szabály burkolója MINDEN ajtó-metódusra — szinkronra és aszinkronra
 * egyaránt.
 *
 * ⚠ Miért burkoló és nem konvenció: a referenciában mind a két szabály FEGYELEM volt
 * (minden metódus maga vigyázott rá). Egy fegyelmi szabály az első új metódusnál
 * elromlik, és némán: a hívó `undefined`-ot lát, vagy „eltört az oldal"-t. Burkolóként
 * egy ÚJ metódus nem tud kilógni alóla.
 */
export function haromSzabaly<A extends unknown[], R>(
  fn: (...a: A) => R,
  szoveg?: Readonly<Record<string, string>>,
): (...a: A) => R extends Promise<infer P> ? Promise<P | AjtoHiba> : R | AjtoHiba {
  return ((...a: A) => {
    try {
      const eredmeny = fn(...a);
      if (eredmeny instanceof Promise) {
        return eredmeny.then((x) => szerializalhato(x, szoveg)).catch((e: unknown) => kivetelbol(e, szoveg));
      }
      return szerializalhato(eredmeny, szoveg);
    } catch (e) {
      return kivetelbol(e, szoveg);
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;
}

// ── A WINDOW-RA TELEPÍTETT ALAK ─────────────────────────────────────────────

/**
 * Amit a lap a `window`-ra tesz. A nevek MAGYARUL — ez a domain nyelve, és a Studio
 * egynyelvű belső eszköz (l. a `(studio)/studio/layout.tsx` fejlécét).
 */
export type ItStudio = {
  verzio: string;
  /** ⚠ A `haromSzabaly` alatt ez is adhat nevesített hibát — a típus ezt kimondja. */
  sugo: () => Record<string, string> | AjtoHiba;
  allapot: () => AjtoValasz<{ allapot: AjtoAllapot }>;
  mezoIr: (blokkId: string, ut: string, ertek: string) => AjtoValasz;
  seoIr: (mezo: string, ertek: string | boolean) => AjtoValasz;
  fejIr: (mezo: string, ertek: string) => AjtoValasz;
  blokkMozgat: (blokkId: string, irany: 'fel' | 'le') => AjtoValasz;
  blokkFelvesz: (tipus: string) => AjtoValasz<{ blokkId: string }>;
  blokkTorol: (blokkId: string) => AjtoValasz;
  elemFelvesz: (blokkId: string, ut: string) => AjtoValasz<{ index: number; darab: number }>;
  elemTorol: (blokkId: string, ut: string, index: number) => AjtoValasz<{ darab: number }>;
  elemMozgat: (blokkId: string, ut: string, index: number, irany: 'fel' | 'le') => AjtoValasz<{ index: number }>;
  ment: () => Promise<AjtoValasz<{ uzenet?: string; draft?: boolean }>>;
  reloadDraft: (o?: { discard?: boolean }) => Promise<AjtoValasz<{ forras: 'draft' | 'published'; uzenet: string }>>;
  lapKlonoz: (ut: string) => Promise<AjtoValasz<{ uzenet?: string; lap?: string }>>;
  lapArchival: (tervAzonosito?: string) => Promise<DestruktivValasz>;
  lathatova: (tervAzonosito?: string, opciok?: AjtoIdozites) => Promise<DestruktivValasz>;
  kozzetetel: (tervAzonosito?: string) => Promise<DestruktivValasz>;
  visszavonas: (tervAzonosito?: string) => Promise<DestruktivValasz>;
  /** Publikálás + Élesítés EGY tervvel, egy commitban — `studio-door-1-7` D2. */
  kozzetetelEsElesites: (tervAzonosito?: string) => Promise<DestruktivValasz>;
  /**
   * 1.16.0 (`publish-menu-placement` D4) — a MEGNYITOTT lap „menü nélkül: kampány-lap" kivétele, és a
   * visszavonása. Kétfázisú: a kivétel az élesítés menü-kapujának kerülőútja, a szerkesztő kimondott igene kell.
   */
  menuKivetel: (tervAzonosito?: string) => Promise<DestruktivValasz>;
  menuKivetelVissza: (tervAzonosito?: string) => Promise<DestruktivValasz>;
  /**
   * VISSZAÁLLÍTÁS az archívumból — ⚠ az ÚTTAL, nem a megnyitott lapra (D1): archivált lap nem
   * nyitható meg. Az `ut` KÖTELEZŐ, tehát a két string nem mosódhat össze: `lapVisszaallit()`
   * argumentum nélkül `rossz_argumentum`, nem „tervet kérek".
   */
  lapVisszaallit: (ut: string, tervAzonosito?: string) => Promise<DestruktivValasz>;
  /** Az archivált lapok (út + nyelvek). Csak olvas. */
  archivum: () => Promise<AjtoValasz<{ lapok: AjtoArchivaltLap[] }>>;
  /**
   * A MENÜ írása műveletlistával, KÉT FÁZISBAN — 1.11.0. Nem a megnyitott lapé: a menü közös, a kezelő
   * csak a belépési pont (`site-structure-and-menu` D7).
   */
  menuSzerkeszt: (muveletek: unknown, opciok?: { tervAzonosito?: string }) => Promise<AjtoMenuValasz>;
  /** Bármely lap blokkjai NAVIGÁLÁS nélkül — 1.12.0. Csak olvas. */
  lapSzerkezet: (ut: string, nyelv?: string) => Promise<AjtoLapSzerkezetValasz>;
  /** Új, rejtett lap egy forrásból, minden nyelven — 1.12.0. */
  lapLetrehoz: (forras: string, ujUt: string, opciok?: AjtoLapLetrehozOpciok) => Promise<AjtoLapLetrehozValasz>;
  /** Nyelvi változat, KÉT FÁZISBAN — 1.12.0. */
  nyelviValtozat: (utak: readonly string[], opciok: { nyelvek: readonly string[]; tervAzonosito?: string }) => Promise<AjtoNyelviValtozatValasz>;
  /** Kompozíció-változat LÉTEZŐ sablonon — 1.12.0. */
  sablonLetrehoz: (forras: string, ujUt: string, sablon: string, opciok?: AjtoSablonOpciok) => Promise<AjtoSablonValasz>;
  /** KÖTEGES Élesítés — explicit út-lista, EGY terv, egy commit — 1.13.0. */
  lapLathatova: (utak: readonly string[], opciok?: AjtoKotegesOpciok) => Promise<AjtoKotegesValasz>;
  /** KÖTEGES Elrejtés — 1.13.0. */
  lapVisszavon: (utak: readonly string[], opciok?: AjtoKotegesOpciok) => Promise<AjtoKotegesValasz>;
  /** KÖTEGES Publikálás (a draftok) — 1.13.0. */
  draftPublikal: (utak: readonly string[], opciok?: AjtoKotegesOpciok) => Promise<AjtoKotegesValasz>;
  /** KÖTEGES Publikálás + Élesítés — 1.13.0. */
  draftPublikalEsElesit: (utak: readonly string[], opciok?: AjtoKotegesOpciok) => Promise<AjtoKotegesValasz>;
  /** KÖTEGES Archiválás (visszaállítható, nem törlés) — 1.13.0. */
  lapokArchival: (utak: readonly string[], opciok?: AjtoKotegesOpciok) => Promise<AjtoKotegesValasz>;
  /** A mező megmutatása a szerkesztőnek — 1.13.0. `hol` alapból "mindketto". */
  mezoMutat: (blokkId: string, ut: string, hol?: MezoMutatHol) => Promise<AjtoMezoMutatValasz>;
  /** Kép egy kép-slotba — 1.14.0. Az `assetUrl` a feltöltés `asset.url`-je; az `alt` kötelező. */
  kepBeallit: (blokkId: string, ut: string, assetUrl: string, alt: string) => Promise<AjtoKepValasz>;
  /** A lap sarokkártyája — 1.15.0. Kulcs, `"none"` vagy `"default"`; a választhatókat az `allapot().sarokkartya` sorolja. */
  sarokkartyaBeallit: (kartya: string) => AjtoValasz<{ sarokkartya: AjtoSarokkartya }>;
};

/**
 * ⚠ A `window.itStudio` GLOBÁLIS deklarációja. Enélkül minden hívó `as`-szal
 * kényszerítené a `window`-t, és az első elgépelt mezőnév némán `undefined` lenne.
 */
declare global {
  interface Window {
    itStudio?: ItStudio;
  }
}

/** 1.20.0: the door's own next step after a `konfliktus` answer of `ment()` (`door-reload-after-conflict` D5). */
export const KONFLIKTUS_AJTO_LEPES =
  'Az ajtón: hívd a reloadDraft({ discard: true })-t, ez a szerver mostani változatát tölti be, aztán végezd el újra a módosítást, és ments.';

export const SUGO: Record<string, string> = {
  verzio: 'Az ajtó verziója. Minden alak-változás emeli.',
  'allapot()':
    'A megnyitott lap, a fejléc szöveg-mezői (`fej`), a blokkjai a mezőikkel, a mentetlenség és az eredet. ' +
    'A Studio CIKK-nézetén (`?cikk=<szlug>`) `tipus: "cikk"` és egy `cikk` összefoglaló (cím, összefoglaló, ' +
    'élő/ütemezett/rejtett, van-e draft): ott a kétfázisú műveletek (Publikálás…, Élesítés, Elrejtés…, ' +
    'Archiválás…) a megnyitott CIKKRE hatnak, a szöveg-írók `nem_tamogatott`-at adnak — a cikk törzsét a ' +
    '`cikk_blokk_ir` MCP-tool írja, a draftba.',
  'mezoIr(blokkId, ut, ertek)':
    'Egy szöveg-mező átírása. Az utat az `allapot()` adja. ⚠ Ha a mezőnek `ertekek` listája van (pl. egy ' +
    'eset `status`-a: "delivered" = Leszállítva, "quoted" = Ajánlatig jutott), CSAK ezek egyike írható — ' +
    'más érték `rossz_argumentum`. Ez a mező NYELVENKÉNT külön él: MINDEN nyelven írd át, a mentés nem viszi át.',
  'blokkMozgat(blokkId, irany)': 'A blokk eggyel feljebb vagy lejjebb: "fel" | "le".',
  'seoIr(mezo, ertek)':
    'A lap SEO-mezője — NEM blokk, nincs blokkId. Mezők: "title", "description", "ogImage", '
    + '"canonical" (szöveg), "noindex" (logikai). Üres szöveg vagy `false` TÖRLI a mezőt. '
    + '⚠ A `title` és a `description` KÖTELEZŐ az Élesítéshez: nélkülük a nyilvános lap '
    + 'HTTP 500-at adna, ezért a Studio vissza is utasítja. Új lap klónozása után EZT ÍRD MEG '
    + 'ELŐSZÖR — a klón szándékosan SEO nélkül születik, hogy ne örököljön idegen címet.',
  'fejIr(mezo, ertek)':
    'A lap FEJLÉCÉNEK (hero) szöveg-mezője — NEM blokk, nincs blokkId. A lap FŐCÍME a "title": ez a nagy '
    + 'nyitó sor, a legtöbb lapon a `<h1>`. ⚠ A `solution-definition` blokk `def/serviceName`-je NEM a '
    + 'főcím — az csak a JSON-LD-ben jelenik meg. Az írható mezőket az `allapot().fej` sorolja; csak '
    + 'meglévő mezőt ír, és üres szöveget nem fogad (a hero alakja nem változhat az ajtón). Klón után '
    + 'a "title"-t ÍRD ÁT: a klón a forrás főcímét örökli.',
  'blokkFelvesz(tipus)':
    'Új blokk a lap végére, üres szövegekkel és kép nélkül. Csak a `felvehetoTipusok` elemei. Élesítés előtt töltsd ki, vagy töröld.',
  'blokkTorol(blokkId)': 'A blokk eltávolítása a lapról.',
  'elemFelvesz(blokkId, ut)':
    'Új elem egy tömb végére. Az utat az `allapot()` blokkjainak `tombok` listája adja. ' +
    'Lista: üres szöveg; kártya: az első kártya üresített klónja, friss `key`-jel.',
  'elemTorol(blokkId, ut, index)':
    'Egy tömb-elem törlése. Az utolsó kártya nem törölhető. Nem-alapnyelvű lapon a blokk- és ' +
    'kártya-művelet `szerkezet_zarolva`-t ad (a `hu` mentése igazítja); a szöveg-sorok szabadok.',
  'elemMozgat(blokkId, ut, index, irany)': 'Egy tömb-elem eggyel feljebb vagy lejjebb: "fel" | "le".',

  'ment()':
    'A HÍVÁS pillanatának állapotát menti — a DRAFTBA (`draft: true`): a publikált lap és a látogató ' +
    'nem változik. A draftot a `kozzetetel` (a Studióban: Publikálás…) viszi a lapra — kétfázisúan, a ' +
    'szerkesztő kimondott igenjével. Az eredet az ajtó ténye: machine. Ha `konfliktus`-t ad (a lapot közben ' +
    'más írta, pl. egy MCP-tool), hívd a `reloadDraft({ discard: true })`-t, és végezd el újra a módosítást.',
  'reloadDraft({ discard })':
    'A megnyitott lapot és a mentés horgonyát újraolvassa a szerverről (a draftot, ha van, különben a ' +
    'publikáltat): ez kell, ha a lapot közben MCP-tool írta (`studio_set_page_fields`, `set_block_image`, `set_page_corner_card`), és a ' +
    '`ment()` `konfliktus`-t adott. Mentetlen munkával csak `{ discard: true }`-val fut, és azt a munkát eldobja: ' +
    'utána végezd el újra a módosítást, és ments. A tárba nem ír.',
  'lapKlonoz(ut)':
    'A megnyitott lapból ÚJ lapot hoz létre az `ut`-on (pl. "megoldasok/uj-lap"), a szerkezetével és a ' +
    'szövegével együtt (a fejléccel, tehát a FŐCÍMMEL is — `fejIr`), NEM PUBLIKÁLTAN: a látogató nem látja, a sitemapben nincs. Utána nyisd meg a ' +
    '`/studio/?lap=<ut>` lapot, és töltsd ki — MINDEN nyelven: a klón a forrás angol szövegét is viszi, ' +
    'és az Élesítés minden nyelvet egyszerre tesz ki. A publikálás, az élesítés és az archiválás ' +
    'kétfázisú (`kozzetetel`, `lathatova`, `lapArchival`): terv, a szerkesztő igenje, majd végrehajtás. ' +
    'Foglalt vagy kódbeli lappal ütköző útra `ervenytelen_ut`.',

  // ── A NÉGY DESTRUKTÍV MŰVELET — mind KÉTFÁZISÚ ────────────────────────────────────────
  //
  // ⚠ A súgó-szöveg MINDEGYIKNÉL kimondja a menetet, mert a hívó ezt a felületet olvassa, nem
  // a specet: azonosító nélkül TERV jön és semmi nem történik; a `figyelmeztetes`-t
  // VÁLTOZATLANUL meg kell mutatni; a második hívás a kapott azonosítóval alkalmaz.
  'lapArchival(tervAzonosito)':
    'A MEGNYITOTT lap ARCHIVÁLÁSA (a Studióban: Archiválás…, az oldalsó panelen a „Továbbiak” alatt) — kétfázisú. Azonosító NÉLKÜL hívva `fazis: "terv"`-et ad és ' +
    'SEMMIT nem ír: a `terv.figyelmeztetes` a szerver szövege, mutasd meg VÁLTOZATLANUL, és kérj ' +
    'kimondott igent. A szerkesztő igene után ugyanazzal a `tervAzonosito`-val hívva ALKALMAZZA. ⚠ Nem `delete`: a ' +
    'dokumentumok az archívumba költöznek és VISSZAÁLLÍTHATÓK (`lapVisszaallit`, a Studióban: Archívum → ' +
    'Visszaállítás…) — de az út azonnal 404, és a lap ' +
    'kiesik a sitemapből. Ha a terv közben elavult, `fazis: "elavult"` jön egy ÚJ tervvel.',
  'lathatova(tervAzonosito)':
    'A MEGNYITOTT lap ÉLESÍTÉSE (a Studióban: Élesítés) — a látogató eléri; kétfázisú, ugyanaz a menet. ⚠ Ez a VALÓDI ' +
    'publikálás: a lap bekerül a sitemapbe és az `llms.txt`-be, és a kereső indexelheti. A `seo.title` ' +
    'és a `seo.description` KÖTELEZŐ hozzá (`seoIr`) — nélkülük nevesített hibát ad. Visszafordítható: ' +
    'a `visszavonas` (Elrejtés…) elrejti. A szerkesztőnek a GOMB nevét mondd: Élesítés. Amíg piszkozat vár, elutasít: előbb `kozzetetel`, vagy egy lépésben `kozzetetelEsElesites`. ' +
    '⚠ 1.16.0 — MENÜ-KAPU: ha a lap nincs a menüben (se fejléc-menüpont, se lap-tábla-szerep, se kivétel), ' +
    'a terv `elhelyezes` mezője NEM null, és a terv így nem alkalmazható (`menu_hely_kell`). Ilyenkor kérdezd ' +
    'meg a szerkesztőt `AskUserQuestion`-nel, hová kerüljön: opciók az `elhelyezes.szulok` közül (legfeljebb 3) ' +
    'és „Menü nélkül: kampány-lap". Utána `menuSzerkeszt` (beszúrás a választott szülő alá) vagy `menuKivetel`, ' +
    'majd kérj ÚJ `lathatova` tervet. Az `elerhetoseg` mező továbbra is sorolja, honnan érhető el a lap.',
  'menuKivetel(tervAzonosito)':
    'A MEGNYITOTT lap „menü nélkül: kampány-lap" KIVÉTELE — kétfázisú, ugyanaz a menet: azonosító nélkül TERV, ' +
    'a szerkesztő kifejezett igene után te alkalmazod ugyanazzal a `tervAzonosito`-val. Külön kivétel-gomb nincs: a Menü panel „Menü nélkül élesítem (kampány-lap)” gombja egyben élesít is, ezért időzítendő lapnál ne arra küldd a szerkesztőt. A kivétel a lap minden dokumentumára íródik, ' +
    'a döntő szerkesztő azonosítójával és az időponttal, naplózva. ⚠ CSAK a szerkesztő kifejezett választására ' +
    '(„Menü nélkül: kampány-lap" az `AskUserQuestion`-ben) — sosem magadtól, hogy egy élesítés átmenjen.',
  'menuKivetelVissza(tervAzonosito)':
    'A MEGNYITOTT lap menü-kivételének VISSZAVONÁSA — kétfázisú. Az élő lapot NEM rejti el; a következő ' +
    'élesítéshez menüpont kell.',
  'menuSzerkeszt(muveletek, {tervAzonosito?})':
    'A MENÜ írása műveletlistával — KÉTFÁZISÚ, ugyanaz a mag, mint az MCP `edit_menu`-je: ' +
    "{fajta:'beszur', szulo, label, href?, pozicio?, planned?} · {fajta:'atnevez', cel, label?, allLabel?} · " +
    "{fajta:'mozgat', cel, szulo, pozicio?} · {fajta:'torol', cel, liftChildren?}. A `cel`/`szulo` href ('/megoldasok'), " +
    "teljes felirat-út ('Megoldások > Gyártószoftver') vagy {hu, en}; `szulo: null` a fejléc-sáv. A `liftChildren: true` a gyerekes menüpont almenüpontjait feljebb teszi, a helyére, aztán törli. A terv egyetlen igenje a kérdés. A `label` " +
    'string (a bérlő minden nyelvére) vagy {hu, en}, csak a bérlő nyelveivel; az `allLabel` (a lenyíló első sora, csak gyerekes menüpontnál, `null` törli) ugyanígy, és az `atnevez`-ben legalább az egyik kell. Azonosító NÉLKÜL a válasz TERV (`terv.figyelmeztetes` — mutasd ' +
    'meg VÁLTOZATLANUL), a szerkesztő igene után a `tervAzonosito`-val hívva ALKALMAZZA (ő maga a Menü fülön a „Menü mentése" gombbal is mentheti). Ha a kérés után a menü ugyanaz, mint most, a válasz már azonosító nélkül `alkalmazva`, `verzio: null`: semmi nem íródott, ne kérj igent. ⚠ A menünek ' +
    'NINCS draft-rétege: az alkalmazás után a látogató azonnal látja. A menüpont törlése LAPOT nem töröl. ' +
    'A mai menü és a címezhető szülők: a Studio MCP `get_site_structure` toolja.',
  'lapSzerkezet(ut, nyelv?)':
    'BÁRMELY lap blokkjai ({id, type, name}), sablonja és `allow`-ja — NAVIGÁLÁS NÉLKÜL, csak olvas. Draft-first: a ' +
    '`forras` megmondja, a draftot ("draft") vagy a publikáltat ("publikalt") látod. Minta-laphoz EZT hívd, ne ' +
    'navigálj: a navigálás elviszi a szerkesztő nézetét. A mezők pontos útjai: a Studio MCP `get_page_layout`-ja.',
  'lapLetrehoz(forras, ujUt, opciok?)':
    'ÚJ lap a `forras` szerkezetéből, MINDEN nyelvén, REJTETTEN (404, a sitemapben nincs) — alapból ÜRES ' +
    'szövegekkel, a főcímmel együtt. Opciók: {uresSzovegekkel?, mezok?, menuponttal?, menuSzulo?, menuFelirat?, ' +
    'menuPozicio?}. A `mezok` kulcsa "<blokkId>/<mező>" vagy "header/<mező>", az érték szöveg vagy {hu, en}; a ' +
    'rossz mező `elutasitottMezok`-ba kerül, a lap attól létrejön. Menüpontot NEM ír: a válasz `menu`-je a TERV ' +
    '(`menuSzerkeszt` első fázisa) — mutasd meg; a szerkesztő igene után a `menuSzerkeszt` a `tervAzonosito`-val teszi fel (ő maga a Menü fülön is mentheti). ' +
    'A SEO hiányzik (`seoIr`); Az új lapnak addig nincs piszkozata, amíg nem írsz bele, a `draftPublikal` pedig rejtve hagyja a lapot. Élesíteni a `draftPublikalEsElesit` tud: terv, a szerkesztő igene, majd a hívás a `tervAzonosito`-val. Eltérés a `lapKlonoz`-tól: az a MEGNYITOTT ' +
    'lapot klónozza, szöveggel.',
  'nyelviValtozat(utak, {nyelvek, tervAzonosito?})':
    'Nyelvi változat meglévő lapokhoz — KÉTFÁZISÚ, ugyanaz a menet, mint a menünél: azonosító NÉLKÜL TERV ' +
    '(`terv.figyelmeztetes` — VÁLTOZATLANUL), igen után ugyanazokkal az argumentumokkal és a `tervAzonosito`-val. ' +
    'A változat az alapnyelv szövegével, REJTETTEN jön létre; egy már létező változat az EGÉSZ kérést ' +
    'elutasítja (`foglalt-valtozat`).',
  'sablonLetrehoz(forras, ujUt, sablon, opciok?)':
    'Kompozíció-változat egy LÉTEZŐ sablonon: {uresSzovegekkel?, eltres: {elhagy?, sorrend?, felvesz?: [{type, id, ' +
    'utana?, mintaUt, mintaBlokkId}]}} — rejtetten, minden nyelven. ÚJ sablon-kulcsot nem nyit (fejlesztői munka): ' +
    '`template_create_failed`; a nem engedett blokktípus `missingBlockTypes`-szal bukik.',
  'lapLathatova(utak, {tervAzonosito?})':
    'A lapok LÁTHATÓVÁ tétele (Élesítés) KÖTEGBEN (ha bármelyiken piszkozat vár, elutasít: `draftPublikalEsElesit`) — kétfázisú: `tervAzonosito` nélkül TERV (semmi nem íródik), a terv `figyelmeztetes`-ét ' +
    'VÁLTOZATLANUL mutasd a szerkesztőnek, a szerkesztő igene után ugyanazzal a `tervAzonosito`-val hívva ALKALMAZZA. EGY commit, ' +
    'részleges siker NINCS: egy nem alkalmazható lap az egész köteget viszi. Explicit út-lista (legfeljebb 50, glob nélkül); ' +
    'cikkre nem. Egy lapra az egylapos gomb-párja is jó.',
  'lapVisszavon(utak, {tervAzonosito?})':
    'A lapok ELREJTÉSE (Elrejtés) KÖTEGBEN — kétfázisú: `tervAzonosito` nélkül TERV (semmi nem íródik), a terv `figyelmeztetes`-ét ' +
    'VÁLTOZATLANUL mutasd a szerkesztőnek, a szerkesztő igene után ugyanazzal a `tervAzonosito`-val hívva ALKALMAZZA. EGY commit, ' +
    'részleges siker NINCS: egy nem alkalmazható lap az egész köteget viszi. Explicit út-lista (legfeljebb 50, glob nélkül); ' +
    'cikkre nem. Egy lapra az egylapos gomb-párja is jó.',
  'draftPublikal(utak, {tervAzonosito?})':
    'A lapok draftjának PUBLIKÁLÁSA (Publikálás, élesítés nélkül) KÖTEGBEN — kétfázisú: `tervAzonosito` nélkül TERV (semmi nem íródik), a terv `figyelmeztetes`-ét ' +
    'VÁLTOZATLANUL mutasd a szerkesztőnek, a szerkesztő igene után ugyanazzal a `tervAzonosito`-val hívva ALKALMAZZA. EGY commit, ' +
    'részleges siker NINCS: egy nem alkalmazható lap az egész köteget viszi. Explicit út-lista (legfeljebb 50, glob nélkül); ' +
    'cikkre nem. Egy lapra az egylapos gomb-párja is jó.',
  'draftPublikalEsElesit(utak, {tervAzonosito?})':
    'A lapok draftjának PUBLIKÁLÁSA ÉS ÉLESÍTÉSE (Publikálás + Élesítés) KÖTEGBEN — kétfázisú: `tervAzonosito` nélkül TERV (semmi nem íródik), a terv `figyelmeztetes`-ét ' +
    'VÁLTOZATLANUL mutasd a szerkesztőnek, a szerkesztő igene után ugyanazzal a `tervAzonosito`-val hívva ALKALMAZZA. EGY commit, ' +
    'részleges siker NINCS: egy nem alkalmazható lap az egész köteget viszi. Explicit út-lista (legfeljebb 50, glob nélkül); ' +
    'cikkre nem. Egy lapra az egylapos gomb-párja is jó.',
  'lapokArchival(utak, {tervAzonosito?})':
    'A lapok ARCHIVÁLÁSA (visszaállítható, nem törlés) KÖTEGBEN — kétfázisú: `tervAzonosito` nélkül TERV (semmi nem íródik), a terv `figyelmeztetes`-ét ' +
    'VÁLTOZATLANUL mutasd a szerkesztőnek, a szerkesztő igene után ugyanazzal a `tervAzonosito`-val hívva ALKALMAZZA. EGY commit, ' +
    'részleges siker NINCS: egy nem alkalmazható lap az egész köteget viszi. Explicit út-lista (legfeljebb 50, glob nélkül); ' +
    'cikkre nem. Egy lapra az egylapos gomb-párja is jó.',
  'kepBeallit(blokkId, ut, assetUrl, alt)':
    'Kép a megnyitott lap egy KÉP-SLOTJÁBA (az `allapot()` blokkjainak `kepek[].ut`-ja; ma a prózai szakaszok). Az ' +
    '`assetUrl` a feltöltés `asset.url`-je (`/api/assets/<név>` — előbb `create_image_upload` + feltöltés); az `alt` ' +
    'KÖTELEZŐ, ezen a nyelven. A méretet a szerver MÉRI a bájtokból. A kép a szerkesztő tárába kerül, MENTETLENÜL — a ' +
    '`ment()` viszi a draftba; a másik nyelvre külön kell, a saját alt-jával. Nem publikál.',
  'sarokkartyaBeallit(kartya)':
    'A megnyitott lap SAROKKÁRTYÁJA: egy kártya-kulcs, "none" (ezen a lapon nincs kártya) vagy "default" (az oldal-' +
    'alapértelmezés). A választhatókat és a mai feloldást az `allapot().sarokkartya` adja (`valaszthato`, `kulcs`, ' +
    '`forras`, és ha nem jelenik meg, az `ok`: rejtett cél, saját cél-lap, nincs alap). NYELVENKÉNT: a másik nyelvre ' +
    'külön kell. Ismeretlen kulcsra `ismeretlen_kartya`, írás nélkül. A választás AZONNAL a DRAFTBA megy; a lebegő ' +
    'kártyát a Studio előnézete szándékosan nem rajzolja — amit a látogató látna, azt az `allapot().sarokkartya` ' +
    'mondja. Nem publikál, kártyát nem hoz létre.',
  'mezoMutat(blokkId, ut, hol?)':
    'A mezőt a szerkesztő elé görgeti és 4 mp-re keretezi — CSAK olvas, soha nem ír. `hol`: "szerkeszto" | "elonezet" | ' +
    '"mindketto" (alap). A válasz MÉRT: `{ szerkeszto, elonezet }` — `true`, ha a görgetés után a mező a látható sávban ' +
    'van; `false`, ha nincs ilyen horgony (NEM esik vissza a blokkra) vagy a nézet rejtett; `null`, ha nem kérted. ' +
    'Agent-nézetben a mező-fa mindig rejtett → `szerkeszto: false`. A fejléc blokkja "@fej". Az utat az `allapot()` adja.',
  'kozzetetel(tervAzonosito)':
    'PUBLIKÁLÁS (a Studióban: Publikálás…): a MEGNYITOTT lap MENTETT DRAFTJA lép a publikált szöveg ' +
    'helyére — kétfázisú, ugyanaz a menet. ' +
    '⚠ NEM tesz láthatóvá: ha a lap rejtett, a csere rejtve marad. ⚠ NEM visszafordítható a ' +
    'felületről: a draft megszűnik, és a korábbi publikált szöveget csak a tár git-története őrzi.',
  'kozzetetelEsElesites(tervAzonosito)':
    'PUBLIKÁLÁS + ÉLESÍTÉS EGY lépésben (a Studióban: Publikálás… majd Élesítés — ugyanaz, egy tervvel) — kétfázisú, ' +
    'ugyanaz a menet. A MEGNYITOTT lap mentett draftja lép a publikált szöveg helyére, ÉS a lap LÁTHATÓVÁ ' +
    'válik, egy commitban. Akkor kérd, ha a szerkesztő mindkettőt kérte („publikáld és élesítsd"): a ' +
    'különálló `kozzetetel` után a `lathatova` terve mindig ELAVULNA, és újra rá kellene kérdezni. A ' +
    '`seo.title` és a `seo.description` a DRAFTBAN kötelező. Draft nélkül nevesített hiba: ott a ' +
    '`lathatova` kell. A szöveg-csere NEM visszafordítható; a láthatóságot az Elrejtés visszaveszi.',
  'lapVisszaallit(ut, tervAzonosito)':
    'Egy ARCHIVÁLT lap VISSZAÁLLÍTÁSA (a Studióban: Archívum → Visszaállítás…) — kétfázisú, ugyanaz a menet. ' +
    '⚠ Az ÚTTAL hívd (az `archivum()` sorolja), nem a megnyitott lapra hat: archivált lapot nem lehet ' +
    'megnyitni. A lap REJTETTEN jön vissza (az útja 404, amíg nem élesítik), az archivált draft is ' +
    'visszajön, draftként (ha visszaállítható). Ha az úton időközben új lap áll, nevesített hiba — semmi nem íródik felül. Archivált CIKKET ' +
    'az `articles/<szlug>` úttal állítasz vissza (az `archivum()` így sorolja) — ugyanígy rejtetten jön vissza.',
  'archivum()':
    'Az archivált lapok és cikkek (`articles/<szlug>`) útja és nyelvei — ezek állíthatók vissza ' +
    '(`lapVisszaallit`). Csak olvas.',
  'visszavonas(tervAzonosito)':
    'A MEGNYITOTT lap ELREJTÉSE a látogató elől (a Studióban: Elrejtés…, az oldalsó panelen a „Továbbiak” alatt) — kétfázisú, ugyanaz a menet. Az út 404-et ad, a ' +
    'lap kiesik a leltárakból, átirányítás magától nem lesz (a máshonnan érkező linkek eltörnek, hacsak a régi címet a keret `redirects.list` mezőjével át nem irányítod). A tartalom ' +
    'megmarad, és a `lathatova` (Élesítés) bármikor visszahozza.',
};

/**
 * The live-affecting methods. 1.18.0 refused their apply phase; 1.19.0 (`agent-publish-chat-confirm`)
 * a sibling Studio's proven practice) applies it after the editor's explicit yes in the chat. Their help text gets the same
 * confirmation sentence from one source.
 */
/**
 * THE CONFIRMATION, one sentence for every live-affecting door method, MCP tool and skill (and the
 * named question a sibling Studio measured on 2026-10-14). The server does not check that the yes was given: it is the agent's
 * obligation, not a mechanism (STB-101 / C18 would make it one).
 */
export const MEGEROSITES_MENETE =
  'Azonosító nélkül hívva TERVET ad, és semmit nem ír. A tervet a kész-jelentéssel együtt mutasd meg a szerkesztőnek a ' +
  'chatben VÁLTOZATLANUL, és EGY kérdéssel kérj igent, ami megnevezi a műveletet, a lapo(ka)t és a nyelve(ke)t, például: ' +
  '„Publikáljam a teli-faultetes lap piszkozatát (hu)? Írd: igen”. Csak kifejezett igen után hívd újra UGYANAZZAL a ' +
  '`tervAzonosito`-val. Közzétételnél egy lépés is elég: ha a szerkesztő a kész-jelentés után kifejezetten közzétételt kér, ' +
  'és a terv pontosan a jelentésben felsorolt lapokat és nyelveket tartalmazza, ugyanabban a körben alkalmazhatod, a ' +
  'tervet utólag megmutatva. A Studio gombjai ugyanígy működnek: a szerkesztő maga is megnyomhatja őket.';

export const ELESRE_HATO_AJTO_METODUSOK = [
  'lapArchival', 'lathatova', 'kozzetetel', 'visszavonas', 'kozzetetelEsElesites', 'lapVisszaallit',
  'menuKivetel', 'menuKivetelVissza', 'lapLathatova', 'lapVisszavon', 'draftPublikal', 'draftPublikalEsElesit',
  'lapokArchival', 'menuSzerkeszt',
] as const;
for (const nev of ELESRE_HATO_AJTO_METODUSOK) {
  const kulcs = Object.keys(SUGO).find((k) => k === nev || k.startsWith(`${nev}(`));
  if (kulcs !== undefined) {
    SUGO[kulcs] +=
      ' ⚠ ' + MEGEROSITES_MENETE;
  }
}

type EgyseguesNev =
  | 'lapArchival'
  | 'lathatova'
  | 'kozzetetel'
  | 'visszavonas'
  | 'kozzetetelEsElesites'
  | 'menuKivetel'
  | 'menuKivetelVissza';

/** A négy destruktív ajtó-metódus, EGY forrásból — l. a `telepitAjto`-beli indoklást. */
function destruktivMuveletek(
  rosszArg: (uzenet: string) => AjtoHiba,
  nincs: <T,>() => AjtoValasz<T>,
  ajtoszabaly: typeof haromSzabaly,
): Pick<ItStudio, EgyseguesNev | 'lapVisszaallit'> {
  // ⚠ A `visszaallitas` NEM egységes: az ÚTTAL hívódik (D1), tehát a gyár külön ágat ad neki.
  // A lista maga egy marad (`DESTRUKTIV_FAJTAK`) — csak a metódus-alak tér el.
  const AJTO_NEV: Record<Exclude<DestruktivFajta, 'visszaallitas'>, EgyseguesNev> = {
    archivalas: 'lapArchival',
    lathatova: 'lathatova',
    kozzetetel: 'kozzetetel',
    visszavonas: 'visszavonas',
    'kozzetetel-elesites': 'kozzetetelEsElesites',
    'menu-kivetel': 'menuKivetel',
    'menu-kivetel-vissza': 'menuKivetelVissza',
  };
  const ki = {} as Pick<ItStudio, EgyseguesNev | 'lapVisszaallit'>;
  const uresAzonosito = (nev: string, tervAzonosito: unknown) =>
    tervAzonosito !== undefined && (typeof tervAzonosito !== 'string' || tervAzonosito.trim() === '')
      ? rosszArg(
          `A \`${nev}\` terv-azonosítója nem üres string, vagy hiányzik (akkor TERVET ad). ` +
            'Üres szöveggel hívva nem tudjuk megmondani, tervet kérsz-e vagy megerősítesz.',
        )
      : null;
  ki.lapVisszaallit = ajtoszabaly(async (ut: string, tervAzonosito?: string) => {
    const k = aktualisKezelo();
    if (k === null) return nincs();
    if (typeof ut !== 'string' || ut.trim() === '') {
      return rosszArg('A `lapVisszaallit` első argumentuma a visszaállítandó lap útja (nem üres string) — l. `archivum()`.');
    }
    return uresAzonosito('lapVisszaallit', tervAzonosito) ?? k.lapVisszaallit(ut, tervAzonosito);
  });
  for (const fajta of DESTRUKTIV_FAJTAK) {
    if (fajta === 'visszaallitas') continue;
    const nev = AJTO_NEV[fajta];
    ki[nev] = ajtoszabaly(async (tervAzonosito?: string, opciok?: unknown) => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      const ures = uresAzonosito(nev, tervAzonosito);
      if (ures !== null) return ures;
      if (opciok === undefined) return k[nev](tervAzonosito);
      // 1.22.0: only `lathatova` takes options, and only `{ idopont: string }`; the server checks the time itself.
      if (
        nev !== 'lathatova' ||
        typeof opciok !== 'object' ||
        opciok === null ||
        Object.keys(opciok).some((kulcs) => kulcs !== 'idopont') ||
        typeof (opciok as AjtoIdozites).idopont !== 'string'
      ) {
        // English on purpose: Claude reads it, never the person, and the Hungarian literals here only shrink (SL1).
        return rosszArg('Only `lathatova` takes options, shaped `{ idopont: "2026-12-01T09:00:00+01:00" }` (an ISO time with a zone).');
      }
      return k.lathatova(tervAzonosito, { idopont: (opciok as AjtoIdozites).idopont });
    });
  }
  return ki;
}

type KotegesNev = 'lapLathatova' | 'lapVisszavon' | 'draftPublikal' | 'draftPublikalEsElesit' | 'lapokArchival';

/** A köteges fajta → az ajtó neve (a referencia nevei; az archiválás itt visszaállítható, ezért nem `lapTorol`). */
export const KOTEGES_AJTO_NEV: Readonly<Record<KotegesFajta, KotegesNev>> = {
  lathatova: 'lapLathatova',
  visszavonas: 'lapVisszavon',
  kozzetetel: 'draftPublikal',
  'kozzetetel-elesites': 'draftPublikalEsElesit',
  archivalas: 'lapokArchival',
};

/**
 * Az ÖT köteges metódus EGY gyárból — ugyanazért, mint a destruktív gyár: kézzel írva öt majdnem-azonos
 * ágból pont az őr maradna ki. Az őr a FORMÁT nézi (nem üres út-lista, opció-objektum csak
 * `tervAzonosito`-val, üres azonosító nem); a tartalmit (plafon, glob, ismétlés) a szerver
 * (`kotegUtakHibaja`) — az ajtó böngészőben fut, szerver-kódot nem húzhat be.
 */
function kotegesMuveletek(
  rosszArg: (uzenet: string) => AjtoHiba,
  nincs: <T,>() => AjtoValasz<T>,
  ajtoszabaly: typeof haromSzabaly,
): Pick<ItStudio, KotegesNev> {
  const ki = {} as Pick<ItStudio, KotegesNev>;
  for (const [fajta, nev] of Object.entries(KOTEGES_AJTO_NEV) as [KotegesFajta, KotegesNev][]) {
    ki[nev] = ajtoszabaly(async (utak: readonly string[], opciok?: AjtoKotegesOpciok) => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      if (!Array.isArray(utak) || utak.length === 0 || utak.some((u) => typeof u !== 'string' || u.trim() === '')) {
        return rosszArg(`A \`${nev}\` első argumentuma nem üres út-lista: ["megoldasok/…", …].`);
      }
      if (opciok !== undefined && (typeof opciok !== 'object' || opciok === null || Array.isArray(opciok))) {
        return rosszArg(`A \`${nev}\` második argumentuma objektum: { tervAzonosito? }.`);
      }
      const idegen = Object.keys(opciok ?? {}).filter((x) => x !== 'tervAzonosito');
      if (idegen.length > 0) return rosszArg(`Ismeretlen opció: ${idegen.join(', ')} — csak { tervAzonosito? }.`);
      const t = opciok?.tervAzonosito;
      if (t !== undefined && (typeof t !== 'string' || t.trim() === '')) {
        return rosszArg('A `tervAzonosito` nem üres string, vagy hiányzik (akkor TERVET ad).');
      }
      return k.koteges(fajta, utak, t);
    });
  }
  return ki;
}

const MEZO_MUTAT_HOL: readonly MezoMutatHol[] = ['szerkeszto', 'elonezet', 'mindketto'];

/** Pre-resolved text maps the server passes to the door for the tenant's AI-surface language. */
export type AjtoSzoveg = {
  sugo: Record<string, string>;
  eredmeny: Record<string, string>;
};

/**
 * Az ajtó telepítése a `window`-ra. A visszaadott függvény LESZEDI.
 *
 * ⚠ A leszedés feltételes (`=== ajto`): ha közben más szerkesztő telepített, nem az
 * övét szedjük le. Ugyanaz az érv, mint a `regisztralAjto`-nál.
 *
 * ⚠ Az ajtó a REGISZTERT kérdezi minden híváskor, nem a mountoláskori kezelőt zárja
 * be. Enélkül egy lap-váltás után az ajtó a RÉGI szerkesztőbe írna — és némán, mert
 * az írás sikerülne, csak a másik lapba.
 */
export function telepitAjto(ablak: { itStudio?: ItStudio }, szoveg?: AjtoSzoveg): () => void {
  const nincs = <T,>(): AjtoValasz<T> => ({
    ok: false as const,
    hiba: 'nincs_szerkeszto' as const,
    uzenet: szoveg?.eredmeny?.['nincs_szerkeszto'] ?? NINCS_SZERKESZTO.uzenet,
  });
  const rosszArg = (uzenet: string): AjtoHiba => ({ ok: false, hiba: 'rossz_argumentum', uzenet });

  /** The rule wrapper with the door's result sentences in the AI-surface language (design D9). */
  const ajtoszabaly = (<A extends unknown[], R>(fn: (...a: A) => R) => haromSzabaly(fn, szoveg?.eredmeny)) as typeof haromSzabaly;

  const ajto: ItStudio = {
    verzio: AJTO_VERZIO,
    sugo: ajtoszabaly(() => szoveg?.sugo ?? SUGO),
    allapot: ajtoszabaly(() => {
      const k = aktualisKezelo();
      if (k === null) return nincs<{ allapot: AjtoAllapot }>();
      return { ok: true as const, allapot: k.allapot() };
    }),
    mezoIr: ajtoszabaly((blokkId: string, ut: string, ertek: string) => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      if (typeof blokkId !== 'string' || typeof ut !== 'string' || typeof ertek !== 'string') {
        return {
          ok: false as const,
          hiba: 'rossz_argumentum' as const,
          uzenet: 'A `mezoIr` három stringet vár: blokkId, ut, ertek.',
        };
      }
      return k.mezoIr(blokkId, utFeloldas(ut), ertek);
    }),
    /**
     * ⚠ AZ ARGUMENTUM-ŐR ITT SZIGORÚBB, mint a tárban, és ez szándékos: az ajtón a hívó
     * egy AGENT, aki tetszőleges mezőnevet küldhet. Az ismeretlen név nevesített hibát
     * kap (`ismeretlen_mezo`), nem néma sikert — a néma siker azt jelentené, hogy az
     * agent kiírja a SEO-t, a lap mégis láthatatlan marad, és nem tudná, miért.
     */
    seoIr: ajtoszabaly((mezo: string, ertek: string | boolean) => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      const szoveges = (SEO_SZOVEG_MEZOK as readonly string[]).includes(mezo);
      if (!szoveges && mezo !== 'noindex') {
        return {
          ok: false as const,
          hiba: 'ismeretlen_mezo' as const,
          uzenet: `Ismeretlen SEO-mező: "${mezo}". Ismert: ${[...SEO_SZOVEG_MEZOK, 'noindex'].join(', ')}.`,
        };
      }
      if (typeof ertek !== (szoveges ? 'string' : 'boolean')) {
        return rosszArg(
          `A(z) "${mezo}" mező ${szoveges ? 'szöveget' : 'logikai értéket'} vár, ez: ${typeof ertek}.`,
        );
      }
      return k.seoIr(mezo as SeoMezo, ertek);
    }),
    fejIr: ajtoszabaly((mezo: string, ertek: string) => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      if (!(FEJ_SZOVEG_MEZOK as readonly string[]).includes(mezo)) {
        return {
          ok: false as const,
          hiba: 'ismeretlen_mezo' as const,
          uzenet: `Ismeretlen fejléc-mező: "${mezo}". Ismert: ${FEJ_SZOVEG_MEZOK.join(', ')}.`,
        };
      }
      if (typeof ertek !== 'string') return rosszArg(`A(z) "${mezo}" mező szöveget vár, ez: ${typeof ertek}.`);
      return k.fejIr(mezo as FejMezo, ertek);
    }),
    blokkMozgat: ajtoszabaly((blokkId: string, irany: 'fel' | 'le') => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      if (irany !== 'fel' && irany !== 'le') {
        return {
          ok: false as const,
          hiba: 'rossz_argumentum' as const,
          uzenet: 'Az irány "fel" vagy "le" lehet.',
        };
      }
      return k.blokkMozgat(blokkId, irany);
    }),
    blokkFelvesz: ajtoszabaly((tipus: string) => {
      const k = aktualisKezelo();
      if (k === null) return nincs<{ blokkId: string }>();
      return k.blokkFelvesz(tipus);
    }),
    blokkTorol: ajtoszabaly((blokkId: string) => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      return k.blokkTorol(blokkId);
    }),
    elemFelvesz: ajtoszabaly((blokkId: string, ut: string) => {
      const k = aktualisKezelo();
      if (k === null) return nincs<{ index: number; darab: number }>();
      if (typeof blokkId !== 'string' || typeof ut !== 'string') {
        return rosszArg('Az `elemFelvesz` két stringet vár: blokkId, ut.');
      }
      return k.elemFelvesz(blokkId, utFeloldas(ut));
    }),
    elemTorol: ajtoszabaly((blokkId: string, ut: string, index: number) => {
      const k = aktualisKezelo();
      if (k === null) return nincs<{ darab: number }>();
      if (typeof blokkId !== 'string' || typeof ut !== 'string' || !Number.isInteger(index)) {
        return rosszArg('Az `elemTorol` blokkId-t, utat (string) és egész indexet vár.');
      }
      return k.elemTorol(blokkId, utFeloldas(ut), index);
    }),
    elemMozgat: ajtoszabaly((blokkId: string, ut: string, index: number, irany: 'fel' | 'le') => {
      const k = aktualisKezelo();
      if (k === null) return nincs<{ index: number }>();
      if (typeof blokkId !== 'string' || typeof ut !== 'string' || !Number.isInteger(index)) {
        return rosszArg('Az `elemMozgat` blokkId-t, utat (string), egész indexet és irányt vár.');
      }
      if (irany !== 'fel' && irany !== 'le') return rosszArg('Az irány "fel" vagy "le" lehet.');
      return k.elemMozgat(blokkId, utFeloldas(ut), index, irany);
    }),
    ment: ajtoszabaly(async () => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      const v = await k.ment();
      // 1.20.0: the server's conflict sentence is shared with MCP; the door adds its own way out
      return !v.ok && v.hiba === 'konfliktus' ? { ...v, uzenet: `${v.uzenet} ${szoveg?.eredmeny?.['konfliktus_lepes'] ?? KONFLIKTUS_AJTO_LEPES}` } : v;
    }),
    reloadDraft: ajtoszabaly(async (o?: { discard?: boolean }) => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      if (o !== undefined && (o === null || typeof o !== 'object' || (o.discard !== undefined && typeof o.discard !== 'boolean'))) {
        return rosszArg('A `reloadDraft` egy elhagyható `{ discard: true }` objektumot vár.');
      }
      return k.reloadDraft(o);
    }),
    lapKlonoz: ajtoszabaly(async (ut: string) => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      if (typeof ut !== 'string' || ut.trim() === '') return rosszArg('A `lapKlonoz` egy nem üres utat vár (string).');
      return k.lapKlonoz(ut);
    }),
    /*
     * ⚠ A NÉGY DESTRUKTÍV MŰVELET EGY GYÁRBÓL. Kézzel írva négy majdnem-azonos ág volna, és a
     * mutáció mérte, hogy egy ilyen ágból pont a kapu marad ki — a `haromSzabaly` és az
     * argumentum-őr így SZERKEZETILEG nem tud egyetlen műveletről lehiányozni.
     *
     * ⚠ Az argumentum-őr SZIGORÚ: az `undefined` a „kérek tervet" jelzés, az üres string
     * viszont ELGÉPELÉS — egy `lapArchival('')` terv-kérésnek látszana, holott a hívó
     * megerősítést akart. A kettő összemosása pontosan egy archiválást jelenthet vakon.
     */
    ...destruktivMuveletek(rosszArg, nincs, ajtoszabaly),
    ...kotegesMuveletek(rosszArg, nincs, ajtoszabaly),
    kepBeallit: ajtoszabaly(async (blokkId: string, ut: string, assetUrl: string, alt: string) => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      if (typeof blokkId !== 'string' || blokkId === '' || typeof ut !== 'string' || ut === '') {
        return rosszArg('A `kepBeallit` blokkId-t és a kép-slot útját várja — az `allapot()` blokkjainak `kepek[].ut`-ja.');
      }
      if (typeof assetUrl !== 'string' || !assetUrl.startsWith('/api/assets/')) {
        return rosszArg('Az `assetUrl` a feltöltés `asset.url`-je (`/api/assets/<név>`) — kitalált vagy külső cím nem.');
      }
      if (typeof alt !== 'string' || alt.trim() === '' || alt.length > 300) {
        return rosszArg('Az `alt` kötelező (1–300 karakter), és a kép tartalmát mondja el ezen a nyelven.');
      }
      return k.kepBeallit(blokkId, utFeloldas(ut), assetUrl, alt);
    }),
    sarokkartyaBeallit: ajtoszabaly((kartya: string) => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      if (typeof kartya !== 'string' || kartya.trim() === '') {
        return rosszArg('A `sarokkartyaBeallit` egy kártya-kulcsot, "none"-t vagy "default"-ot vár — l. `allapot().sarokkartya.valaszthato`.');
      }
      return k.sarokkartyaBeallit(kartya.trim());
    }),
    mezoMutat: ajtoszabaly(async (blokkId: string, ut: string, hol: MezoMutatHol = 'mindketto') => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      if (typeof blokkId !== 'string' || blokkId === '' || typeof ut !== 'string') {
        return rosszArg('A `mezoMutat` blokkId-t és utat vár (string) — a fejléc blokkja "@fej".');
      }
      if (!MEZO_MUTAT_HOL.includes(hol)) return rosszArg(`A \`hol\` csak ${MEZO_MUTAT_HOL.map((h) => `"${h}"`).join(' | ')} lehet.`);
      return k.mezoMutat(blokkId, ut === '' ? [] : utFeloldas(ut), hol);
    }),
    archivum: ajtoszabaly(async () => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      return k.archivum();
    }),
    /*
     * ⚠ A MENÜ — a referencia-Studio alakjában: `menuSzerkeszt(muveletek, { tervAzonosito? })`. Az opció OBJEKTUM,
     * nem második string: így egy elgépelt azonosító nem mosódik össze egy terv-kéréssel (ugyanaz az őr,
     * mint a destruktív gyáré). A műveletek MÉLY ellenőrzése a szerveré (`menu-muvelet.ts`).
     */
    menuSzerkeszt: ajtoszabaly(async (muveletek: unknown, opciok?: { tervAzonosito?: string }) => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      if (!Array.isArray(muveletek) || muveletek.length === 0) {
        return rosszArg("A `menuSzerkeszt` első argumentuma nem üres tömb: [{ fajta: 'beszur' | 'atnevez' | 'mozgat' | 'torol', … }].");
      }
      if (opciok !== undefined && (typeof opciok !== 'object' || opciok === null || Array.isArray(opciok))) {
        return rosszArg('A `menuSzerkeszt` második argumentuma objektum: { tervAzonosito? }.');
      }
      const t = opciok?.tervAzonosito;
      if (t !== undefined && (typeof t !== 'string' || t.trim() === '')) {
        return rosszArg(
          'A `tervAzonosito` nem üres string, vagy hiányzik (akkor TERVET ad). Üres szöveggel hívva nem tudjuk ' +
            'megmondani, tervet kérsz-e vagy megerősítesz.',
        );
      }
      return k.menuSzerkeszt(muveletek, t);
    }),
    /*
     * ⚠ A LAP-KÉSZLET (1.12.0) — a szerver-oldali magok belépési pontjai. Az argumentum-őr itt a FORMÁT
     * nézi (nem üres string, objektum-opció); a tartalmi ellenőrzés (út-őr, jog, foglalt út) a szerveré.
     */
    lapSzerkezet: ajtoszabaly(async (ut: string, nyelv?: string) => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      if (typeof ut !== 'string' || ut.trim() === '') return rosszArg('A `lapSzerkezet` egy nem üres utat vár (string).');
      if (nyelv !== undefined && typeof nyelv !== 'string') return rosszArg('A `nyelv` string ("hu", "en") vagy hiányzik.');
      return k.lapSzerkezet(ut, nyelv);
    }),
    lapLetrehoz: ajtoszabaly(async (forras: string, ujUt: string, opciok?: AjtoLapLetrehozOpciok) => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      if (typeof forras !== 'string' || forras.trim() === '' || typeof ujUt !== 'string' || ujUt.trim() === '') {
        return rosszArg('A `lapLetrehoz` két nem üres utat vár: (forras, ujUt).');
      }
      if (opciok !== undefined && (typeof opciok !== 'object' || opciok === null || Array.isArray(opciok))) {
        return rosszArg('A `lapLetrehoz` harmadik argumentuma objektum: { uresSzovegekkel?, mezok?, menuponttal?, menuSzulo?, … }.');
      }
      return k.lapLetrehoz(forras, ujUt, opciok ?? {});
    }),
    nyelviValtozat: ajtoszabaly(async (utak: readonly string[], opciok: { nyelvek: readonly string[]; tervAzonosito?: string }) => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      if (!Array.isArray(utak) || utak.length === 0 || utak.some((u) => typeof u !== 'string' || u.trim() === '')) {
        return rosszArg('A `nyelviValtozat` első argumentuma nem üres út-lista: ["megoldasok/…"].');
      }
      if (typeof opciok !== 'object' || opciok === null || !Array.isArray(opciok.nyelvek) || opciok.nyelvek.length === 0) {
        return rosszArg('A `nyelviValtozat` második argumentuma KÖTELEZŐ: { nyelvek: ["en"], tervAzonosito? }.');
      }
      const t = opciok.tervAzonosito;
      if (t !== undefined && (typeof t !== 'string' || t.trim() === '')) {
        return rosszArg('A `tervAzonosito` nem üres string, vagy hiányzik (akkor TERVET ad).');
      }
      return k.nyelviValtozat(utak, opciok.nyelvek, t);
    }),
    sablonLetrehoz: ajtoszabaly(async (forras: string, ujUt: string, sablon: string, opciok?: AjtoSablonOpciok) => {
      const k = aktualisKezelo();
      if (k === null) return nincs();
      if ([forras, ujUt, sablon].some((x) => typeof x !== 'string' || x.trim() === '')) {
        return rosszArg('A `sablonLetrehoz` három nem üres stringet vár: (forras, ujUt, sablon).');
      }
      if (opciok !== undefined && (typeof opciok !== 'object' || opciok === null || Array.isArray(opciok))) {
        return rosszArg('A `sablonLetrehoz` negyedik argumentuma objektum: { uresSzovegekkel?, eltres? }.');
      }
      return k.sablonLetrehoz(forras, ujUt, sablon, opciok ?? {});
    }),
  };

  ablak.itStudio = ajto;
  return () => {
    if (ablak.itStudio === ajto) delete ablak.itStudio;
  };
}
