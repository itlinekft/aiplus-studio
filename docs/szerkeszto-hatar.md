# A szerkesztői határ — mit tesz ki az pelda-web a Cowork-pluginnak

<!-- GENERÁLT ARTEFAKT — NE SZERKESZD KÉZZEL. -->
<!-- Generátor: scripts/szerkeszto-hatar.mjs · újraírás: npm run hatar · kapu: npm run check:hatar -->

> **GENERÁLT LAP.** A forrása a `scripts/szerkeszto-hatar.mjs` `HATAR` és `ARTEFAKTOK`
> deklarációja, plusz a tool-katalógus, az ajtó és a cikk-szerződés MAI állapota.
> Kézzel beírt javítást a következő `npm run hatar` elmos — a `npm run check:hatar` pedig már
> előbb megnevezi. Szerkeszteni a generátort kell.

Ez a lap egyetlen kérdésre válaszol: **mi az, amit a plugin nem birtokol, és a
szervertől kap?** A plugin (`pelda-editor`) MUST NOT támaszkodjon olyan
szerver-belsőségre, ami itt nem szerepel.

⚠⚠ **A LAP AZÉRT ÁLL ITT, A SZERVER FÁJÁN, mert kézzel a plugin oldalán MÁR
ELAVULT.** Az `pelda-editor/docs/hatar.md` 2026-09-24-én mind a négy felületre
„nem létezik"-et mondott; a transport, a belépés, a katalógus és a pontozó azóta
megépült, a lap viszont nem tudott róla. Egy határ-lap, ami a szerver MÁSIK repójában
lakik, semmilyen kapuval nincs a szerverhez kötve.

## 1. Az MCP-végpont

```
https://studio.pelda.hu/api/studio/mcp/
```

- **Transport-szegmens:** `mcp`. A fehérlista:
  `src/lib/studio/mcp-transport.ts` — `mcp`, `sse`.
- **A ZÁRÓ PERJEL NEM ELÍRÁS.** A perjel nélküli alak 308-at ad, és egy
  connector-konfigurációban az átirányítás-követésre nem érdemes alapozni.
- **Hitelesítés:** OAuth — a Studio szerkesztő-azonosságán át. A belépési utak:
  - `src/app/api/studio/oauth/authorize/route.ts`
  - `src/app/api/studio/oauth/token/route.ts`
  - `src/app/api/studio/belepes/route.ts`
- **A route:** `src/app/api/studio/[transport]/route.ts`.
- **A tool-regisztrációk helye:** `src/lib/studio/mcp-register/` — egy függvény funkciónként, a route csak hívja őket.

⚠ **A ${…} alak TILOS a plugin `.mcp.json`-jában.** Mérve: nem expandálódik,
literálisan megy át, és a connector elhasal. Ezért áll a fenti URL LITERÁLKÉNT — a
határ-lap maga sem hordoz ilyen alakot, és a `npm run check:hatar` ezt méri.

⚠ A CSUPASZ `/api/studio/` **egy szegmens**, tehát a NYILVÁNOS route fogja el
`transport="studio"` néven. Aki azt próbálja, abból azt olvassa ki, hogy a Studio
hitelesítés nélkül válaszol. A helyes alak a fenti.

## 2. A tool-katalógus

**Forrás:** `src/lib/studio/tool-katalogus.ts`, `STUDIO_TOOLS` export.
A regisztrációkkal való egyezést a `npm run check:mcp-leltar` méri, név szerint.

| tool | ír? | mit ad vissza |
|---|---|---|
| `studio_allapot` | olvas | Megmondja, hogy a Studio MCP transport él-e, a belépő érvényes-e, és melyik oldalé. |
| `cikk_audit` | olvas | Megméri egy cikk szerkezetét, és megnevezi, mi javítandó — determinisztikusan. |
| `cikk_letrehoz` | **ír** | Új cikket hoz létre — MINDIG draftként, publikálatlanul. |
| `cikk_blokk_ir` | **ír** | Egy bekezdést ír át egy cikk DRAFTJÁBAN, azonosítóval címezve. |
| `plugin_verzio` | olvas | A szerkesztő-plugin legújabb verziója a bérlő privát repójában, és a frissítés útja kliensenként. |
| `get_site_structure` | olvas | Az oldal szerkezete: menü, lapok állapottal, layout-családok, cikkek, eltérések — csak olvas. |
| `edit_menu` | **ír** | A menü írása műveletlistával (beszur · atnevez · mozgat · torol) — KÉT FÁZISBAN. |
| `get_page_layout` | olvas | Egy lap szerkezete és szerkeszthető mezői — navigálás nélkül, csak olvas. |
| `studio_set_page_fields` | **ír** | Egy meglévő lap szövegmezői (blokkok, fejléc, SEO-cím és -leírás) a piszkozatba, egy nyelven: mind vagy egyik sem. |
| `studio_get_page_history` | olvas | Egy lap korábbi változatai nyelvenként, és egy változat eltérései a mai laptól — csak olvas. |
| `studio_restore_page_version` | **ír** | Egy korábbi változat visszaállítása a lap piszkozatába; az élő oldal nem változik. |
| `studio_list_site_snapshots` | olvas | Az egész oldalról készült, névvel ellátott mentések, a legújabb elöl — csak olvas. |
| `studio_create_site_snapshot` | **ír** | Névvel ellátott mentés az egész oldal mostani állapotáról; az oldal nem változik. |
| `studio_restore_site_snapshot` | **ír** | Az egész oldal visszaállítása egy mentésre — KÉT LÉPÉSBEN: előbb terv, a szerkesztő igene után a visszaállítás. |
| `studio_list_images` | olvas | Az oldal lapjain elhelyezett képek: méret, alt szövegek és hol szerepelnek — csak olvas. |
| `studio_set_image_alt` | **ír** | Egy kép saját alt szövege, amit a későbbi elhelyezések alapból kapnak; a lapok nem változnak. |
| `studio_list_forms` | olvas | Az oldal űrlapjai, és hogy az érdeklődések hova érkeznek, milyen kereséssel találhatók — csak olvas. |
| `studio_set_form_fields` | **ír** | Egy kapcsolati blokk űrlapjának mezői (fajta, címke, kötelező, opciók, helyőrző, gomb) a lap DRAFTJÁBA, nyelvenként. |
| `studio_get_newsletter_status` | olvas | A hírlevél állapota: be van-e kapcsolva, a beállítások, megvan-e a kulcs (csak a neve), a szolgáltató listája és a feliratkozók száma, a feliratkozást tartalmazó lapok, és a szolgáltatóba teendő szövegek. Csak olvas. |
| `studio_set_newsletter_signup` | **ír** | Egy kapcsolati blokk hírlevél-feliratkozása a lap DRAFTJÁBA, nyelvenként (vagy le a blokkról). Nem publikál. |
| `studio_remove_newsletter_subscriber` | **ír** | Egy címre a szolgáltató egész fiókjában letiltja a marketinglevelet, törlés nélkül: előbb tervet ad, csak a terv azonosítójával hat. |
| `studio_list_editors` | olvas | Az oldal szerkesztői: név, e-mail, szerep, állapot és egy nyitott meghívó lejárata — csak olvas, titkot nem ad. |
| `studio_get_auto_connect` | olvas | Az automatikus csatlakozás beállítása: be van-e kapcsolva, és melyik Claude-szervezeteknek bízik a Studio — csak olvas. |
| `studio_set_auto_connect` | **ír** | Az automatikus csatlakozás kikapcsolása, és megbízott Claude-szervezet kivétele a listából — csak admin; bekapcsolni és szervezetet felvenni a Studio panelben lehet. |
| `studio_get_guide` | olvas | A Studio útmutatója funkciónként: mit kérhet a szerkesztő, a lépések a gombokkal, mi piszkozat és mi élő — csak olvas. |
| `studio_get_next_step` | olvas | Mi vár a Studio gombjára, mi rejtett, és mi a következő lépés az oldal állapota szerint — a „kész” és a „mi jön most?” olvasása, csak olvas. |
| `studio_set_article_tags` | **ír** | Egy cikk teljes címkelistája a cikk DRAFTJÁBA; az üres lista törli a címkéket. |
| `studio_set_article_fields` | **ír** | Egy cikk címe és összefoglalója a cikk DRAFTJÁBA; az élő cikk nem változik. |
| `add_article_image` | **ír** | Egy saját kép egy cikk DRAFTJÁBA, önálló blokkként — mért mérettel, alt szöveggel; a cikk elejére, egy blokk mögé vagy egy cikk-kép helyére. |
| `audit_links` | olvas | Törött belső linkek nyelvenként, ahogy renderelődnek (menü, lap-blokkok, cikkek), okkóddal és javítási vázlattal; kérésre a külső URL-ek is — csak olvas. |
| `audit_ai_readiness` | olvas | Az oldal gépi felületeinek 0–100 pontszáma (sitemap, llms.txt, metaadat, JSON-LD, robots.txt), ellenőrzésenként indokolva, javítási vázlattal — determinisztikusan, csak olvas. |
| `get_search_console_status` | olvas | A Google Search Console kapcsolat állapota: be van-e kapcsolva, kint van-e az ellenőrző kód, látja-e a Studio az adatokat, és mi a következő lépés. Csak olvas. |
| `get_search_performance` | olvas | Az oldal Google-keresési számai az elmúlt 7, 28 vagy 90 napból: kattintás, megjelenés, átkattintási arány, átlagos helyezés, a fő keresőkifejezések és lapok. Csak olvas. |
| `studio_get_visitor_numbers` | olvas | Az oldal látogatószámai az elmúlt 7, 28 vagy 90 napból: látogatók, oldalmegtekintések, a legnézettebb lapok, honnan jöttek, napi bontás. Csak olvas. |
| `set_search_console_verification` | **ír** | A Google Search Console ellenőrző kódja az oldal fejlécébe, újratelepítés nélkül; null törli. |
| `get_integrations` | olvas | Az oldal mérése: a Google Analytics 4 be van-e kapcsolva, milyen azonosítóval, és honnan jön a beállítás. Csak olvas. |
| `set_integration` | **ír** | A Google Analytics 4 mérés be- vagy kikapcsolása és az azonosítója, újratelepítés nélkül. Előbb tervet ad; az alkalmazás élesre hat. |
| `szabalyok` | olvas | A bérlő szerkesztési szabályai: hangnem, nevek, tiltott fordulatok, képstílus és a mező-keretek — csak olvas. |
| `studio_set_skill_supplement` | **ír** | Egy skill kiegészítése (írási útmutató) a tárban — KÉT FÁZISBAN: terv, a szerkesztő igene, aztán alkalmazás. |
| `studio_add_rule_entry` | **ír** | Egy bejegyzés a szabálylistára (megnevezhető ügyfél, jóváhagyott hivatkozás, tiltott fordulat) — KÉT FÁZISBAN: terv, a szerkesztő igene, aztán alkalmazás. |
| `create_page` | **ír** | Új lap egy forrás-lap szerkezetéből — rejtetten, minden nyelven, alapból üres szöveggel. |
| `create_language_variant` | **ír** | Nyelvi változat meglévő lapokhoz — KÉT FÁZISBAN, rejtetten, az alapnyelv szövegével. |
| `studio_prepare_site_language` | **ír** | Új nyelv tartalma a tárba — KÉT FÁZISBAN, élőbe semmi; az adatkezelési lap rejtve, a publikáló módig. |
| `create_page_template` | **ír** | Kompozíció-változat egy LÉTEZŐ sablonon: blokkok elhagyása, sorrend, felvétel mintából — rejtetten. |
| `create_legal_page` | **ír** | Impresszum vagy adatkezelési tájékoztató a cégadatokból — rejtetten. |
| `create_image_upload` | **ír** | Rövid életű feltöltő-jegy egy képhez — a bájt HTTP-n megy, nem a kontextuson át. |
| `set_block_image` | **ír** | Kép egy lap kép-slotjába — mért mérettel, kötelező alt-tal, a DRAFTBA. |
| `create_design_upload` | **ír** | Rövid életű feltöltő-jegy a Claude Design zipjéhez — a bájt HTTP-n megy, nem a kontextuson át. |
| `get_design` | olvas | A tárolt kezdő design visszakérése: a verziók listája, vagy egy verzió szövege — csak olvas. |
| `analyze_design` | olvas | Egy tárolt design kötési elemzése a dobozban: szerepek, blokkok, új blokkok, tokenek — modell nélkül, csak olvas. |
| `start_design_job` | **ír** | Elindítja a tárolt designból a kinézet elkészítését az előnézetre. Az élő oldalt nem változtatja. |
| `get_design_job` | olvas | Egy design-munka állapota: hol tart, az előnézet linkje, mi nem került át a mostani oldalról — csak olvas. |
| `get_design_pack` | olvas | A design-munka rád váró lépése: az utasítás, a bemeneti fájlok és a kért kimenetek — csak olvas. |
| `submit_design_pack` | **ír** | A rád váró design-lépés kimeneti fájljait küldi be egy hívásban, és lezárja a lépést. Az élő oldal nem változik. |
| `create_brand_upload` | **ír** | Feltöltő-jegy egy SVG logóhoz a márkakészlethez. Csak tárol, az oldalon semmi nem változik. |
| `set_brand_kit` | **ír** | A márkakészlet (logó, színek, betűk, hangnem) piszkozatként, ellenőrizve. Az élő oldal nem változik. |
| `get_brand_kit` | olvas | A márkakészlet: az élő és a piszkozat, az előnézet állapota és az élesítés terve — csak olvas. |
| `list_corner_cards` | olvas | A választható sarokkártyák egy nyelven — csak olvas. |
| `set_page_corner_card` | **ír** | Egy lap sarokkártyája — kártya, alapértelmezés vagy semmi — a DRAFTBA. |
| `get_company_details` | olvas | A cég közzétett adatai: név, telefon, e-mail, adószám, székhely, terület, profilok és nyitvatartás. |
| `set_company_details` | **ír** | A cég telefonszáma, e-mail címe, adószáma, székhelye, területe, leírása, saját profiljai és nyitvatartása a tartalom-tárba. |
| `request_go_live` | olvas | Az élesítés feltételei, és a link, ahol a szerkesztő élesít. Csak olvas. |
| `get_site_frame` | olvas | Az oldal kerete nyelvenként: a felső sáv, a lábléc szövege és linkjei, a kapcsolat-bevezető. Piszkozat és élő változat. Csak olvas. |
| `set_site_frame_field` | **ír** | A keret egyetlen mezője egy nyelv piszkozatába: a felső sáv, a lábléc szövege vagy linkjei, vagy a kapcsolat-bevezető. Nem publikál. |
| `create_social_post` | **ír** | Új közösségi poszt piszkozata egy platformra (Facebook, Instagram, LinkedIn, YouTube). Nem tesz ki és nem tölt fel semmit. |
| `update_social_post` | **ír** | Egy közösségi poszt piszkozatának szövege, hashtagjei, célja, kampánya, tervezett ideje, a képek alt szövege, YouTube-on a videó adatai is. A módosítás piszkozatba teszi vissza. |
| `get_social_post` | olvas | Egy közösségi poszt piszkozata az előnézettel és a jóváhagyást akadályozó pontokkal. Csak olvas. |
| `list_social_posts` | olvas | A közösségi poszt piszkozatok listája állapot, platform vagy nyelv szerint. Csak olvas. |
| `discard_social_post` | **ír** | Egy közösségi poszt elvetése. Az elvetett poszt megmarad, de nem módosítható és nem hagyható jóvá. |
| `duplicate_social_post` | **ír** | Egy közösségi poszt másolata új piszkozatként: ugyanaz a szöveg, a hashtagek, a cél, a kampány, a képek és az alt szövegek, tervezett idő és jóváhagyás nélkül. |
| `set_social_post_image` | **ír** | Feltöltött Studio-kép a közösségi poszthoz, vagy több feltöltött kép körhintaként, sorrendben. A módosítás piszkozatba teszi vissza. |
| `render_social_post_image` | **ír** | A Studio megrajzolja a közösségi poszt képét a weboldal színeivel és betűivel: egy borítót vagy körhintát (Facebookra legfeljebb 10, Instagramra és LinkedInre legfeljebb 20 diát), 4:5 vagy 1:1 arányban, YouTube-ra egy 16:9 bélyegképet vagy 9:16 Shorts-borítót. Egy dia mögé feltöltött fotó is kerülhet. |
| `approve_social_post` | **ír** | A közösségi poszt jóváhagyása — KÉT FÁZISBAN: terv, a szerkesztő kifejezett igene a chatben, aztán alkalmazás. |
| `record_social_post_sent` | **ír** | Rögzíti a Studióban, hogy a jóváhagyott poszt kint van: a szerkesztő meta-kapuja küldte ki, vagy ő maga tette ki. A Studio nem küld ki semmit. |

⚠ **Darabszám nincs ebben a lapban, és nem is lesz.** A prózába írt tool-szám
pontosan az a sodródás, ami miatt a leltár-kapu létezik: a referencián egy kézzel írt
szám HÁROMMAL tért el a valóságtól. A táblázat SZÁRMAZIK, tehát nincs mit elszámolni.

⚠ Az `annotations` blokk **hint, nem határ** — az MCP-spec kimondja, hogy a
kliensnek megbízhatatlanként kell kezelnie. A valódi garancia szerver-oldali.

## 3. A pontozó felület — a plugin KÉRI, nem másolja

**A tool:** `cikk_audit`. **A mérés forrása:** `src/lib/studio/cikk-audit.ts`.
**A szerkezeti szerződés:** `src/lib/studio/cikk-szerzodes.ts` — a tool-leírásba interpolálva.

A tool determinisztikus megállapítás-listát, egy tájékoztató **0–100 pontszámot** és
alapadatokat ad vissza. ⚠ **A pontszám NEM blokkol**, és a publikálás emberi lépés
marad.

⚠⚠ **EZ A TÉTEL TOOL-NEVET AD, NEM ALGORITMUST — és ez a tartalma.** A pontozás
szerver-oldali marad: egy pluginba vendorolt pontozó minden tenant klónjában KÜLÖN
avulna el, nem egy helyen. A plugin ezért hívja, és nem számol.

A megállapítás-kódok, amikre a plugin számíthat — `src/lib/studio/cikk-audit.ts`-ból olvasva:

- `banned_phrase`
- `empty_body`
- `h1_in_body`
- `heading_skip`
- `hidden_chars`
- `lead_repeated`
- `named_client`
- `no_quotable_figure`
- `preamble_opening`
- `rule_lists_unreadable`
- `section_opens_with_question`
- `section_without_answer`
- `topic_drift`
- `word_count`

És a hangnem-ág, `voice/` kategóriánként egy kód:

- `voice_ai-slop`
- `voice_helykitolto`
- `voice_igeret`
- `voice_onhivatkozas`
- `voice_szuperlativusz`

⚠ **A szólisták TARTALMA nem része a határnak.** Azok KAPU-KONFIGURÁCIÓK: kiadva egy
nyilvános lapon pontosan azt adnák meg, mit kell elkerülni ahhoz, hogy a kapu ne
szóljon. A kategória-NÉV a határ, a fordulat nem.

## 4. Az ajtó és a verziója

**Forrás:** `src/lib/studio/ajto.ts`, `AJTO_VERZIO` = `1.28.1`.
**Gépi lekérdezés a böngészőből:** `window.itStudio.allapot().verzio`.
**A vendorolható szerződés:** `docs/szerkeszto-ajto-szerzodes.json` — a plugin EZT másolja be (3.7).

Az AUTORITATÍV felület az `ItStudio` típus. A `SUGO` a DOKUMENTÁCIÓS réteg:

| művelet | aláírás | a súgó dokumentálja? |
|---|---|---|
| `verzio` | `verzio` | igen |
| `sugo` | — | ⚠ **NEM** |
| `allapot` | `allapot()` | igen |
| `mezoIr` | `mezoIr(blokkId, ut, ertek)` | igen |
| `seoIr` | `seoIr(mezo, ertek)` | igen |
| `fejIr` | `fejIr(mezo, ertek)` | igen |
| `blokkMozgat` | `blokkMozgat(blokkId, irany)` | igen |
| `blokkFelvesz` | `blokkFelvesz(tipus)` | igen |
| `blokkTorol` | `blokkTorol(blokkId)` | igen |
| `elemFelvesz` | `elemFelvesz(blokkId, ut)` | igen |
| `elemTorol` | `elemTorol(blokkId, ut, index)` | igen |
| `elemMozgat` | `elemMozgat(blokkId, ut, index, irany)` | igen |
| `ment` | `ment()` | igen |
| `reloadDraft` | `reloadDraft({ discard })` | igen |
| `lapKlonoz` | `lapKlonoz(ut)` | igen |
| `lapArchival` | `lapArchival(tervAzonosito)` | igen |
| `lathatova` | `lathatova(tervAzonosito)` | igen |
| `kozzetetel` | `kozzetetel(tervAzonosito)` | igen |
| `visszavonas` | `visszavonas(tervAzonosito)` | igen |
| `kozzetetelEsElesites` | `kozzetetelEsElesites(tervAzonosito)` | igen |
| `menuKivetel` | `menuKivetel(tervAzonosito)` | igen |
| `menuKivetelVissza` | `menuKivetelVissza(tervAzonosito)` | igen |
| `lapVisszaallit` | `lapVisszaallit(ut, tervAzonosito)` | igen |
| `archivum` | `archivum()` | igen |
| `menuSzerkeszt` | `menuSzerkeszt(muveletek, {tervAzonosito?})` | igen |
| `lapSzerkezet` | `lapSzerkezet(ut, nyelv?)` | igen |
| `lapLetrehoz` | `lapLetrehoz(forras, ujUt, opciok?)` | igen |
| `nyelviValtozat` | `nyelviValtozat(utak, {nyelvek, tervAzonosito?})` | igen |
| `sablonLetrehoz` | `sablonLetrehoz(forras, ujUt, sablon, opciok?)` | igen |
| `lapLathatova` | `lapLathatova(utak, {tervAzonosito?})` | igen |
| `lapVisszavon` | `lapVisszavon(utak, {tervAzonosito?})` | igen |
| `draftPublikal` | `draftPublikal(utak, {tervAzonosito?})` | igen |
| `draftPublikalEsElesit` | `draftPublikalEsElesit(utak, {tervAzonosito?})` | igen |
| `lapokArchival` | `lapokArchival(utak, {tervAzonosito?})` | igen |
| `mezoMutat` | `mezoMutat(blokkId, ut, hol?)` | igen |
| `kepBeallit` | `kepBeallit(blokkId, ut, assetUrl, alt)` | igen |
| `sarokkartyaBeallit` | `sarokkartyaBeallit(kartya)` | igen |

A hibakódok, amiket a plugin kezelnie kell — az `AjtoHibaKod` unióból:

- `embed_ervenytelen`
- `ervenytelen_ut`
- `idopont_mult`
- `idopont_tul_messze`
- `ismeretlen_blokk`
- `ismeretlen_kartya`
- `ismeretlen_mezo`
- `konfliktus`
- `link_ervenytelen`
- `mentes_sikertelen`
- `menu_hely_kell`
- `nem_engedett_blokktipus`
- `nem_szerializalhato`
- `nem_szerkesztheto_mezo`
- `nem_tamogatott`
- `nincs_draft`
- `nincs_jogosultsag`
- `nincs_szerkeszto`
- `rossz_argumentum`
- `szemely_teszi_elesre`
- `szerkezet_zarolva`

A verzió-TÖRTÉNET — a 3.7 ehhez mér, nem a jelen pillanathoz:

- `1.0.0` — `allapot`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `ment`, `mezoIr`, `sugo`
- `1.1.0` — `allapot`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `ment`, `mezoIr`, `sugo`
- `1.2.0` — `allapot`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `ment`, `mezoIr`, `sugo`
- `1.3.0` — `allapot`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `lapKlonoz`, `ment`, `mezoIr`, `sugo`
- `1.4.0` — `allapot`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `lapKlonoz`, `ment`, `mezoIr`, `seo`, `seoIr`, `sugo`
- `1.5.0` — `allapot`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `lapKlonoz`, `ment`, `mezoIr`, `seoIr`, `sugo`
- `1.6.0` — `allapot`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `figyelmeztetes`, `kozzetetel`, `lapArchival`, `lapKlonoz`, `lathatova`, `ment`, `mezoIr`, `seoIr`, `sugo`, `visszavonas`
- `1.7.0` — `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `ertekek`, `fejIr`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapVisszaallit`, `lathatova`, `ment`, `mezoIr`, `seoIr`, `status`, `sugo`, `visszavonas`
- `1.8.0` — `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `cikk`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapVisszaallit`, `lathatova`, `ment`, `mezoIr`, `seoIr`, `sugo`, `visszavonas`
- `1.9.0` — `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `cta`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapVisszaallit`, `lathatova`, `ment`, `mezoIr`, `seoIr`, `sugo`, `visszavonas`
- `1.10.0` — `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `elerhetoseg`, `fejIr`, `figyelmeztetes`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapVisszaallit`, `lathatova`, `ment`, `mezoIr`, `null`, `seoIr`, `sugo`, `visszavonas`
- `1.11.0` — `AjtoHibaKod`, `MenuEredmeny`, `allapot`, `archivum`, `atnevez`, `beszur`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kod`, `kovetkezoLepes`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapVisszaallit`, `lathatova`, `ment`, `menuSzerkeszt`, `mezoIr`, `mozgat`, `seoIr`, `sugo`, `torol`, `visszavonas`
- `1.12.0` — `AjtoHibaKod`, `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lathatova`, `ment`, `menuSzerkeszt`, `mezoIr`, `nyelviValtozat`, `sablonLetrehoz`, `seoIr`, `sugo`, `visszavonas`
- `1.13.0` — `AjtoHibaKod`, `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `ment`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `nyelviValtozat`, `sablonLetrehoz`, `seoIr`, `sugo`, `visszavonas`
- `1.14.0` — `AjtoHibaKod`, `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kepBeallit`, `kepek`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `ment`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `nyelviValtozat`, `sablonLetrehoz`, `seoIr`, `sugo`, `visszavonas`
- `1.15.0` — `AjtoHibaKod`, `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kartya`, `kepBeallit`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `ment`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `nyelviValtozat`, `sablonLetrehoz`, `sarokkartya`, `sarokkartyaBeallit`, `seoIr`, `sugo`, `visszavonas`
- `1.16.0` — `AjtoHibaKod`, `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `elhelyezes`, `fejIr`, `kepBeallit`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `ment`, `menuKivetel`, `menuKivetelVissza`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `null`, `nyelviValtozat`, `sablonLetrehoz`, `sarokkartyaBeallit`, `seoIr`, `sugo`, `tervAzonosito`, `visszavonas`
- `1.17.0` — `AjtoHibaKod`, `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kepBeallit`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `ment`, `menuKivetel`, `menuKivetelVissza`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `nyelviValtozat`, `sablonLetrehoz`, `sarokkartyaBeallit`, `seoIr`, `sugo`, `visszavonas`
- `1.18.0` — `AjtoHibaKod`, `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kepBeallit`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `ment`, `menuKivetel`, `menuKivetelVissza`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `nyelviValtozat`, `sablonLetrehoz`, `sarokkartyaBeallit`, `seoIr`, `sugo`, `tervAzonosito`, `visszavonas`
- `1.19.0` — `AjtoHibaKod`, `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kepBeallit`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `ment`, `menuKivetel`, `menuKivetelVissza`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `nyelviValtozat`, `sablonLetrehoz`, `sarokkartyaBeallit`, `seoIr`, `sugo`, `visszavonas`
- `1.20.0` — `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kepBeallit`, `konfliktus`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `ment`, `menuKivetel`, `menuKivetelVissza`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `nyelviValtozat`, `reloadDraft`, `sablonLetrehoz`, `sarokkartyaBeallit`, `seoIr`, `sugo`, `visszavonas`
- `1.21.0` — `aiSurfaceLanguage`, `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `both`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `figyelmeztetes`, `figyelmeztetesReszek`, `kepBeallit`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `ment`, `menuKivetel`, `menuKivetelVissza`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `nyelviValtozat`, `reloadDraft`, `sablonLetrehoz`, `sarokkartyaBeallit`, `seoIr`, `sugo`, `visszavonas`
- `1.22.0` — `AjtoHibaKod`, `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `idopont`, `kepBeallit`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `ment`, `menuKivetel`, `menuKivetelVissza`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `nyelviValtozat`, `reloadDraft`, `sablonLetrehoz`, `sarokkartyaBeallit`, `seoIr`, `sugo`, `visszavonas`
- `1.23.0` — `AjtoHibaKod`, `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `href`, `kepBeallit`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `linkFigyelmeztetes`, `ment`, `menuKivetel`, `menuKivetelVissza`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `nyelviValtozat`, `reloadDraft`, `sablonLetrehoz`, `sarokkartyaBeallit`, `seoIr`, `sugo`, `visszavonas`
- `1.24.0` — `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kepBeallit`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `ment`, `menuKivetel`, `menuKivetelVissza`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `nyelviValtozat`, `reloadDraft`, `sablonLetrehoz`, `sarokkartyaBeallit`, `seoIr`, `sugo`, `visszavonas`
- `1.25.0` — `AjtoHibaKod`, `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kepBeallit`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `ment`, `menuKivetel`, `menuKivetelVissza`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `nyelviValtozat`, `reloadDraft`, `sablonLetrehoz`, `sarokkartyaBeallit`, `seoIr`, `sugo`, `visszavonas`
- `1.26.0` — `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kepBeallit`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `ment`, `menuKivetel`, `menuKivetelVissza`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `nyelviValtozat`, `reloadDraft`, `sablonLetrehoz`, `sarokkartyaBeallit`, `seoIr`, `sugo`, `visszavonas`
- `1.27.0` — `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kepBeallit`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `ment`, `menuKivetel`, `menuKivetelVissza`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `nyelviValtozat`, `reloadDraft`, `sablonLetrehoz`, `sarokkartyaBeallit`, `seoIr`, `sugo`, `visszavonas`
- `1.28.0` — `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kepBeallit`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `ment`, `menuKivetel`, `menuKivetelVissza`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `nyelviValtozat`, `reloadDraft`, `sablonLetrehoz`, `sarokkartyaBeallit`, `seoIr`, `sugo`, `visszavonas`
- `1.28.1` — `allapot`, `archivum`, `blokkFelvesz`, `blokkMozgat`, `blokkTorol`, `draftPublikal`, `draftPublikalEsElesit`, `elemFelvesz`, `elemMozgat`, `elemTorol`, `fejIr`, `kepBeallit`, `kozzetetel`, `kozzetetelEsElesites`, `lapArchival`, `lapKlonoz`, `lapLathatova`, `lapLetrehoz`, `lapSzerkezet`, `lapVisszaallit`, `lapVisszavon`, `lapokArchival`, `lathatova`, `ment`, `menuKivetel`, `menuKivetelVissza`, `menuSzerkeszt`, `mezoIr`, `mezoMutat`, `nyelviValtozat`, `reloadDraft`, `sablonLetrehoz`, `sarokkartyaBeallit`, `seoIr`, `sugo`, `visszavonas`

⚠⚠ **RÖGZÍTETT HÉZAG, MÉRVE: az ajtónak HÁROM felülete van, és nem egyeznek.** Az
`ItStudio` típus a teljes felület; a `SUGO` ebből `sugo`-t
NEM dokumentálja, a verzió-történet pedig
`verzio`-t nem listázza.

⚠ **A `SUGO` hézaga nem kozmetikai.** A `studio-ajto` skill kimondja: „Ha valami
nincs a `sugo()`-ban, az ezen a felületen ma nem létezik." Aki ezt követi, arra jut,
hogy a `sugo()` nem létezik — miközben épp azt hívta. ⚠ Ez az AJTÓ (`studio-ui`)
hibája, nem ezé a change-é: a javítás és a verzió-emelés kérdése az ajtó tulajdonosáé.
Ezért RÖGZÍTVE van, nem elhallgatva — a kapu azt méri, hogy a hézag PONTOSAN ez, se
több, se kevesebb. Ha megjavul, a lánc PIROSRA VÁLT, és ez a lap vele frissül.

⚠ A `studio-ajto` skill **prózája** az, ami elsodródhat az ajtó tényleges
alakjától. A drift-kapu tulajdonosi döntés szerint a **pluginban** él — ott, ahol a
mért dolog van. A határ ehhez azt adja, hogy a verzió gépileg olvasható, és a
git-történetben visszamenőleg is követhető.

## 5. A generált artefaktok — SOHA nem szerkesztjük kézzel

| artefakt | forrás | generátor | ma |
|---|---|---|---|
| `skills/tartalmi-review/SKILL.md` (pelda-editor) | `src/lib/studio/cikk-audit.ts` + `src/lib/studio/cikk-szerzodes.ts` (pelda-web) | `scripts/tartalmi-review-artefakt.mjs` | ⚠ forrás ÉL, generátor **nincs** — a szakasz ÜRES |
| `skills/hangnem/references/terjedelem-register.md` (pelda-editor) | ⛔ nincs (pelda-web) | `scripts/terjedelem-register.mjs` | ⛔ forrás nincs — a lap ÜRESEN ship-el |
| `skills/studio-ajto/references/ajto-szerzodes.json` (pelda-editor) | `src/lib/studio/ajto.ts` (pelda-web) | `scripts/szerkeszto-hatar.mjs` | ✅ generálódik |
| `minden skills/*/SKILL.md vasszabály-blokkja` (pelda-editor) | `skills/alapszabalyok/SKILL.md` (pelda-editor) | `scripts/vasszabaly-injekt.mjs` | ✅ **generálódik** — de a határon KÍVÜL |

- **`skills/tartalmi-review/SKILL.md`** — A szerver módszere DETERMINISZTIKUS audit, nem adverzáriális modell-prompt — a generált szakasz tehát az audit-kódokat és a szerkezeti szerződést viszi, nem prózát.
- **`skills/hangnem/references/terjedelem-register.md`** — A register a laptípusok MÉRT mező-hosszait hordozná. Se forrás, se generátor; a lap ezért ÜRESEN ship-el, és a skill kimondja, miért.
- **`skills/studio-ajto/references/ajto-szerzodes.json`** — Az ajtó gépi szerződése: a felület az `ItStudio` TÍPUSBÓL, a történet a modul fejlécéből. A plugin VENDOROLJA, és az `ajto-drift` kapuja ehhez méri a `studio-ajto` skill prózáját. ⚠ A vendorolás KÉZI lépés — ha az ajtó verziót emel, a szerződést újra be kell másolni, és a plugin verziója is emelkedik.
- **`minden skills/*/SKILL.md vasszabály-blokkja`** — Ez az EGYETLEN a három közül, ami MA generálódik — és épp azért, mert a forrása is a pluginban van. A szerver nem tud olyan prózáról, amit nem ő birtokol.

⚠⚠ **AZ „ELLENKEZŐ IRÁNYT" IS MÉRI A KAPU.** Ahol a táblázat azt állítja, hogy a
forrás vagy a generátor MA NEM LÉTEZIK, ott a `npm run check:hatar` megköveteli, hogy tényleg ne
létezzen. Amelyik napon valaki megírja, a lánc PIROSRA VÁLT, és ez a lap vele
frissül. Egy puszta „még nincs meg" megjegyzés ezzel szemben örökre igaznak látszana.

## 6. Ami NINCS a határon

- **A vasszabály-blokk** forrása és generátora is a pluginban van. A szerver nem tud
  olyan prózáról, amit nem ő birtokol.
- **A hangnem-szólisták tartalma** — kapu-konfiguráció, l. a 3. pontot.
- **A tár belső alakja.** A plugin a toolokon át ír, nem a tár-dokumentumokba.
- **Bármi, ami itt nem szerepel.** Ha a plugin ilyenre támaszkodik, az HIBA — nem a
  következő törésnél derül ki, hanem megnevezhető.

## 7. Karbantartás — mit méri a `npm run check:hatar`

1. Ez a lap BÁJTAZONOS a generált alakkal (kézi szerkesztés fennakad).
2. A határon megnevezett MINDEN szerver-oldali út létezik.
3. A lap nem tartalmaz ${…} alakot, és nem tartalmaz kézzel írt tool-darabszámot.
4. A pontozó tétele a katalógus EGY LÉTEZŐ, csak-olvasó tooljára hivatkozik.
5. A „nincs forrás" / „nincs generátor" állítások az ELLENKEZŐ irányban is igazak.
6. A lap nem szivárogtatja a `voice/` fordulatait.
7. A kapu HERMETIKUS: egyetlen `pelda-editor`-beli utat sem olvas a lemezről.
8. A `docs/szerkeszto-ajto-szerzodes.json` bájtazonos, és az ajtó RÖGZÍTETT hézaga pontosan a MÉRT hézag.

⚠ Amit ez NEM bizonyít: hogy a plugin tényleg csak ezen a határon át lát be. Azt a
plugin saját kapui és a kód-átnézés mérik — ez a lap a HATÁRT rögzíti, nem a
betartását.
