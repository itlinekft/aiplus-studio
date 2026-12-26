# CHANGELOG

## v0.14.80

### Keskeny oldalsávban is elfér a lapszerkesztő

- Ha egy lap mezőiben feltöltött kép hosszú címe szerepel, a lapszerkesztő eddig kiszélesedett a keskeny oldalsávban, ezért oldalra kellett görgetni. Most a hosszú címek megtörnek, és a mezők a 390 képpontos panelben is oldalra görgetés nélkül elférnek, magyarul és angolul is.

### Cikk-nézet és blokkszám

- A cikk-nézet segítő sorai a belső eszköznév helyett azt mondják meg, hogy a cikk szövegének írásához vagy módosításához Claude-ot kérd meg, itt pedig a piszkozat előnézetét látod.
- A lapszerkesztő fejlécéből eltűnt a belső „ajtó” felirat és a verziószám, csak a blokkok száma jelenik meg, angolul helyes egyes és többes számmal.

Coworkben még nem mértük.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin az `aiplus-studio` 1.0.36.

### Bérlő-teendő

Nincs.

## v0.14.79

### Vissza a Studióba

- A „← Studio” szöveges link helyett most keretes gomb visz vissza a Studio kezdőlapjára, egy kis nyíl-ikonnal. A gombon a „Studio” szó áll, a felolvasó „Vissza a Studio kezdőlapjára” néven mondja.
- A teljes nézet alján csak akkor látszik, ha egy lap nyitva van. A kezdőlapon nincs, mert onnan nincs hova visszamenni.
- Az alsó sor a belső „nézet: teljes” felirat helyett most „Teljes nézet”-et ír.

### Kinézet kártya

- A tervezési munka állapota, a hibaüzenet és a következő lépés most hétköznapi mondatokban áll, eszköznév és belső kód helyett.
- A talált hibák listája oldalanként mondja meg, milyen gond van. Hibakódot, fájlnevet és nyers mérési sort nem mutat. Claude továbbra is a teljes részletet látja.

### Fejléc és lapválasztó

- A teljes nézet fejléce a szerepedet a nevén írja ki, például „publikáló”, és nem belső kulcsként.
- A lapválasztó a lapok címét mutatja, a főoldalt „Főoldal” néven. A cím alatt halványabban a lap webcíme is látszik. A kiválasztott lap azon a fülön nyílik meg, ahonnan választottad.
- A lapszerkesztő címsora és a böngészőfül ugyanígy a lap címét írja.

### Mentetlen munka a panelben

- Ha a Claude melletti panelben szerkesztettél, visszaléptél, majd visszajöttél, a mentetlen munka felajánlása eddig nem látszott. Most az előnézet fölött megjelenik, és a „Visszatöltöm” gombbal visszakapod a szerkesztést.

Coworkben még nem mértük.

### Mentés és archívum

- Ha a cégadatok űrlapját a kolléga mentése előtt nyitottad meg, a Studio a te mentésedet már nem írja rá az övére. Szól, hogy közben más is mentett, és meg kell nyitni újra az űrlapot.
- A magyar cégleírás törlése nem viszi magával az angolt. A magyar leírás nem kötelező, de legalább egy nyelven kell leírás.
- Ha egy lapot vagy cikket másodszor archiválsz ugyanazon a címen, a korábbi archivált példány és piszkozat is megmarad a tárban. Az archívum listájából mindig a legutóbbit lehet visszaállítani.
- A visszaállítás a mentett piszkozatot is visszahozza. A lap vagy cikk rejtve jön vissza, és ha piszkozata is volt, élesítés előtt azt közzé kell tenni vagy el kell vetni.
- Ha a mentésre nem jön válasz, a céges adatok, a keret, a menü és a közösségi posztok paneljén megmarad, amit beírtál, és a Studio megmondja, hogy nem kapott választ.
- A keret mentésénél egy elutasított mező már nem állítja meg a többit. Az üzenet megmondja, mi mentődött el, a ki nem írt szöveg pedig ott marad a mezőben.

### Szerkesztői szerep

- A szerkesztő szerep leírása most megmondja, hogy a menü módosítása azonnal megjelenik a látogatóknak.

Coworkben ezeket sem mértük.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin az `aiplus-studio` 1.0.36.

### Bérlő-teendő

Nincs.

## v0.14.78

Bővült a kapcsolati űrlap. A meglévő űrlapok ugyanúgy működnek, mint eddig.

### Több válasz és feltételes kérdések

- Egy kérdésre most több választ is be lehet jelölni.
- Beállítható, hogy egy kérdés csak akkor jelenjen meg, ha egy korábbira egy adott válasz jött. A kínált lehetőségeket is szűkítheti egy korábbi válasz.
- A hosszabb űrlapot lépésekre lehet osztani, a látogató folyamatjelzőt lát.
- A köszönő szöveg a válaszoktól függhet. A küldés gomb fölé írható egy mondat, a levél tárgya pedig saját utótagot kaphat.
- Ha a lap webcímében forrásjelölés van, az a levélben is ott lesz.
- Az űrlap JavaScript nélkül is elküldhető.

### Nem indexelhető lap

- Ha egy lapon be van állítva, hogy a keresők ne vegyék fel, ezt most a lap is kiírja, és a lap kimarad az oldaltérképből.

Coworkben még nem mértük.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin az `aiplus-studio` 1.0.36.

### Bérlő-teendő

Nincs.

## v0.14.77

Bővült a kapcsolati űrlap. A meglévő űrlapok ugyanúgy működnek, mint eddig.

### Több válasz és feltételes kérdések

- Egy kérdésre most több választ is be lehet jelölni.
- Beállítható, hogy egy kérdés csak akkor jelenjen meg, ha egy korábbira egy adott válasz jött. A kínált lehetőségeket is szűkítheti egy korábbi válasz.
- A hosszabb űrlapot lépésekre lehet osztani, a látogató folyamatjelzőt lát.
- A köszönő szöveg a válaszoktól függhet. A küldés gomb fölé írható egy mondat, a levél tárgya pedig saját utótagot kaphat.
- Ha a lap webcímében forrásjelölés van, az a levélben is ott lesz.
- Az űrlap JavaScript nélkül is elküldhető.

### Nem indexelhető lap

- Ha egy lapon be van állítva, hogy a keresők ne vegyék fel, ezt most a lap is kiírja, és a lap kimarad az oldaltérképből.

Coworkben még nem mértük.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin az `aiplus-studio` 1.0.36.

### Bérlő-teendő

Nincs.

## v0.14.76

Javítások a v0.14.75 után.

### Lap korábbi változata

- Ha egy képet is tartalmazó lap korábbi változatát állítottad vissza, a Studio elutasíthatta. Most a képes lap is visszaállítható.

Coworkben még nem mértük.

### Hosszú cégnév

- A magyar és angol nyelven is kiírt eszközleírások hosszabb cégnévnél átléphették a megengedett terjedelmet. Az angol szövegeket rövidítettük, az eszközök ugyanazt tudják.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin az `aiplus-studio` 1.0.36.

### Bérlő-teendő

Nincs.

## v0.14.75

### Nyelvváltás mentés közben

- Ha közvetlenül a „Menü mentése” után váltottál nyelvet, a mentés utáni újratöltés elnyelte a „kész” üzenetet. Most az újratöltött lap is kiírja, hogy a váltás kész, vagy szól, ha nem fejeződött be, és az „Újra” gombbal megismételheted.
- Ha mentés közben gyorsan kétszer váltottál, a fiókodban az első választás maradhatott meg. Most az utolsó választásod marad meg.

Coworkben még nem mértük.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.35.

### Bérlő-teendő

Nincs.

## v0.14.74

A v0.14.73 egy csak magyar nyelvű oldalon nem települt, mert egy teszt angol nyelvet feltételezett. Ez a kiadás kijavítja a tesztet, és ugyanazt hozza, mint a v0.14.73.

### Belépve maradsz, amíg használod a Studiót

- Eddig a Studio-belépés 12 óra után akkor is lejárt, ha közben folyamatosan dolgoztál benne, és a panel váratlanul a belépő lapra dobott. Most a Studio használat közben magától meghosszabbítja a belépést.
- Amíg a Studio látszik a Claude melletti panelen, az használatnak számít. Ha a panel rejtve van vagy be van zárva, a belépés 6–12 óra múlva lejár.
- Hét nap után mindenképp újra be kell lépni. A jelszócsere továbbra is azonnal kiléptet mindenkit.
- Az üzemeltető a `STUDIO_SESSION_TTL_SECONDS` értékkel rövidebbre állíthatja a belépés idejét, hosszabbra nem.

Coworkben még nem mértük.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin mostantól az `aiplus-studio` 1.0.35.

### Bérlő-teendő

Nincs.

## v0.14.73

### Belépve maradsz, amíg használod a Studiót

- Eddig a Studio-belépés 12 óra után akkor is lejárt, ha közben folyamatosan dolgoztál benne, és a panel váratlanul a belépő lapra dobott. Most a Studio használat közben magától meghosszabbítja a belépést.
- Amíg a Studio látszik a Claude melletti panelen, az használatnak számít. Ha a panel rejtve van vagy be van zárva, a belépés 6–12 óra múlva lejár.
- Hét nap után mindenképp újra be kell lépni. A jelszócsere továbbra is azonnal kiléptet mindenkit.
- Az üzemeltető a `STUDIO_SESSION_TTL_SECONDS` értékkel rövidebbre állíthatja a belépés idejét, hosszabbra nem.

Coworkben még nem mértük.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin mostantól az `aiplus-studio` 1.0.35.

### Bérlő-teendő

Nincs.

## v0.14.72

### Gyorsabb első frissítés a Studióban

- Ha a Studio egy ideig nem futott, az első frissítés eddig 13–15 másodpercig tartott, mert a lap minden fájlját egyenként kérte le. Most a lap által olvasott fájlok néhány kötegben jönnek, így saját gépen mérve az első betöltés 17–25 másodpercről 2–2,5 másodpercre rövidült.
- Ha a köteg túl nagy lenne, vagy nem jön meg időben, a Studio a régi módon, fájlonként olvas, tehát semmi nem marad ki.
- A `STUDIO_STORE_PREFETCH=off` kikapcsolja.

Coworkben még nem mértük.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.71

### Nyelvváltás a Studióban

- Az „English” vagy „Magyar” gomb megnyomása után azonnal megjelenik egy sor a választott nyelven, például: „Átváltás magyarra…”. Közben a felület halványabb, amíg a feliratok át nem váltanak. Eddig sokszor fél percig semmi nem látszott.
- Ha a fiókodhoz nem sikerül elmenteni a nyelvet, vagy az átváltás nem fejeződik be, a Studio megmondja, és az „Újra” gombbal újrapróbálhatod.
- Ha gyorsan kétszer váltasz, az utolsó választás marad meg.

Coworkben még nem mértük.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.70

### Menü fül

- Ha olyan menüváltoztatást kérsz, amely nem változtatna semmin, Claude egyetlen mondattal válaszol: a menü már most is így áll, ezért nincs mit menteni. A válasz belső mezőneveit nem írja ki.

Coworkben a javítás után még nem láttuk.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.69

### Menü fül

- Ha olyan menüváltoztatást kérsz Claude-tól, amely nem változtatna semmin, Claude ezt rögtön megmondja: a menü már most is így áll, nincs mit menteni. Ilyenkor nem kér tőled igent.
- Ha a Menü fülön egy ilyen terv látszik, a Studio azt írja ki, hogy a kérés nem változtat a menün. Eddig azt írta, hogy a terv el van mentve.

Coworkben egyiket sem láttuk még.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.68

### Menü fül

- A menüpont lenyílójának első sora mostantól követi a menüpont átnevezését. Ahol a menü korábban már elmentett egy első sort, ott az a szöveg marad, és az „Automatikus szöveg” gomb állítja vissza a követést.
- A Menü fülön az első sor mezője alatt látod, ha a sor a menüpont nevét követi. Ha Claude átnevez egy ilyen menüpontot, a terve ezt is kiírja.
- Ha egy menüpontot elviszel, aztán visszateszel a régi helyére, a menü fájlja ugyanaz marad, mint előtte volt.

### Nyelvválasztás

- Ha azt a nyelvet választod, amelyen a Studio már most is megjelenik, a Studio nem ment el semmit.

Coworkben egyiket sem láttuk még.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.67

### Menü fül

- Menü mentése után a rövid „mentve” sor is az új nyelven jelenik meg, ha közben átváltod a Studio nyelvét. Eddig ez az egy sor a mentés nyelvén maradt.

A javítást Coworkben még nem láttuk.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.66

### Menü fül és a Studio címe

- A Menü fülön a rövid állapotsor, például „A menü mentve.”, a Studio nyelvének átváltása után már az új nyelven jelenik meg.
- Ha átváltod a Studio nyelvét, a lap címe már nem hoz vissza egy korábban megnyitott fület vagy nézetet: az marad nyitva, amelyiken éppen dolgozol.

A javítást Coworkben még nem láttuk.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.65

### Claude menü-terve a Menü fülön

- Ha Claude menü-tervét az „Elvetés” gombbal elvetetted, és utána átváltod a Studio nyelvét, az elvetett terv már nem kerül vissza a lap címébe.

A javítást Coworkben még nem láttuk.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.64

### Claude menü-terve a Menü fülön

- Ha Claude előkészített egy menü-tervet, és az „Elvetés” gombot nyomod meg, a terv sávja eltűnik, a mentett menü jelenik meg, és egy rövid sor jelzi, hogy a tervet elvetetted. Újratöltés után a terv nem jön vissza.
- Ha a tervet elmented, a sáv már nem írja, hogy a terv nincs elmentve.

A javítást Coworkben még nem láttuk.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.63

### Almenüs menüpont törlése angol Studióban

- Ha a Studio angolul fut egy olyan oldalon, amely csak magyar nyelvű, és egy almenüs menüpont törlését kéred, a terv most már ott is felsorolja, melyik almenüpontok kerülnek feljebb. Eddig angol nyelvű Studióban ez a sor kimaradt a tervből, magyarul megvolt.

A javítást Coworkben még nem láttuk.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.62

### Almenüs menüpont törlése Claude-dal

- Ha Claude-tól azt kéred, hogy töröljön egy menüpontot, amely alatt almenüpontok vannak, most egy kérdésben ajánlja fel, hogy az almenüpontok feljebb kerülnek a menüpont helyére, és utána a menüpont törlődik. Ugyanezt csinálja a Menü fül gombja is. A tervben az is benne van, melyik almenüpontok kerülnek feljebb. Eddig a Studio paneljén és a csatlakozón ugyanerre a kérésre más-más válasz jöhetett: egyszer egy hosszú terv, máskor egy elutasítás.

Coworkben még nem láttuk.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.61

### A Továbbiak lista billentyűvel

- Ha a Studio paneljén billentyűvel járod be a nyitott Továbbiak listát, és az utolsó elemnél megnyomod a Tabot, a lista bezárul, és a fókusz a lista alatti Továbbiak gombra kerül. Eddig a lap tetejére, a Magyar gombra ugrott, és onnan kellett visszalépkedni.

Coworkben még nem láttuk.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.60

### A böngészőpanel gombjai a mai Claude Desktop szerint

- Ha nem látod a böngészőpanelt, Claude most úgy mondja el, hogyan hozod elő, ahogy a Claude Desktop ma mutatja: a chatben megjelent kártyán az Open browser gombbal, az ablak címsorában a Side panel gombbal, vagy Windowson a Ctrl+Shift+B, Macen a Cmd+Shift+B billentyűkkel. Eddig egy földgömb ikonos Browser gombot és a kártyára kattintást említett, ezeket a tesztgépen nem így találtuk.

Az új mondatot Coworkben még nem láttuk.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.59

### Ha nem látod a böngészőpanelt

- Amikor Claude a beépített böngészőben megnyit egy Studio- vagy oldal-lapot, most egy mondatban azt is megmondja, hogyan hozod elő a panelt, ha nem látod: a chatben megjelent kártyára kattintva, a földgömb ikonos Browser gombbal, vagy Windowson a Ctrl+Shift+B, Macen a Cmd+Shift+B billentyűkkel. Ezt egy beszélgetésben csak egyszer mondja el.

Még nem láttuk Coworkben.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.58

### A Studio a beszélgetés mellett nyílik

- Ha azt kéred Claude-tól, hogy nyissa meg a Studiót, most a Studio nyílik meg a beszélgetés mellett, és nem a nyilvános oldal. Amit Claude a beszélgetés elején kiolvas a Studióból, abban most a Studio címe is benne van, ezért Claude tudja, hová kell mennie.

Még nem láttuk Coworkben.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.57

### Hiányzó cikk a teljes nézetben

- Ha egy hivatkozás a teljes nézetben olyan cikkre mutat, ami nincs meg vagy archiváltad, a Studio most az Előnézet fülön nyílik. Ott látod az üzenetet és a „Tovább a Tartalmak fülre” hivatkozást. Eddig a Tartalmak fülön nyílt, üzenet nélkül.

Még nem láttuk Coworkben.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.56

### Hiányzó cikk a Studio panelben

- Ha a cikk, amit keresel, nincs meg, az üzenet alatt most egy „Tovább a Tartalmak fülre” hivatkozás áll, és onnan a cikkeid között tudsz tovább keresni.
- Amikor a panel követi a piszkozatot, amit Claude írt, az előnézet is frissül, és nem a régi állapotot mutatja.

Még nem láttuk Coworkben.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.55

### Figyelmeztetések a Studio panelben

- A „Nincs ilyen lap” és a „Nincs ilyen cikk” üzenetet, valamint az archivált lapról és cikkről szóló üzenetet a képernyőolvasó felolvassa, amikor megjelenik.

Még nem láttuk Coworkben.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.54

### Szövegek a Studio panelben és Claude válaszaiban

- Ha egy cikk nem található, a Studio szavakkal mondja meg, mi történt, és nem használja a „szlug” szót.
- A lap előzményeit, amit Claude olvas, a művelet szavaival kapja, ugyanúgy, ahogy a panel mutatja. A nyers commit-sor nem kerül bele.
- A közzétételi listában a táblázat mezőjét az oszlop fejléce nevezi meg, például „Ár oszlop”.
- A menü elutasításai nem kezdődnek többé „[menu]” jelöléssel.

Még nem láttuk Coworkben.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.53

### Továbbiak lista

- A „Továbbiak” lista bezáródik, ha a Tab billentyűvel kilépsz belőle az oldalsáv utolsó eleme után.

Még nem láttuk Coworkben.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.52

### Az oldalsáv maradék javításai

- Ha egy lapra vezető hivatkozás rossz vagy archivált oldalra mutat, az oldalsáv szavakkal mondja meg, melyik lapról van szó, és nem ír ki belső kulcsot.
- A változatokra vonatkozó elutasítások a változat idejével nevezik meg, melyikről van szó, hash nélkül.
- A „Továbbiak” billentyűvel is használható: a fókusz az első elemre kerül, a nyilak között lehet lépni, a Tab kilép és bezárja a listát. Az Archiválás…, Elvetés… és Elrejtés… megerősítése elveszi a fókuszt, és bezáráskor visszaadja.
- Az archiválási terv a dokumentumokat szavakkal nevezi meg, fájlút és „llms.txt” nélkül.
- A publikálás előtti lista a mezőket szavakkal nevezi meg.
- Az „Új lap” ablakban látszik, miért nem lehet létrehozni a lapot, amíg az útvonal üres.
- A menü eszközének válasza már nem hoz cikkíró-szöveget.

Még nem láttuk Coworkben.

### Szerkesztő plugin

A maggal várt közös szerkesztő plugin továbbra is az `aiplus-studio` 1.0.34.

### Bérlő-teendő

Nincs.

## v0.14.51

### The Studio pane: fixes from the first Windows test round

- A menu entry's reason for not moving shows only when a refused Beljebb or Feljebb is tapped or focused. The lines
  under every row are gone.
- When the top row of the menu is full, the refusal says so in plain words, without an internal reference.
- The pane and the plan sentences say „piszkozat” instead of „draft”.
- The text of the preview bar is larger.
- The save bar no longer covers the new menu item form.
- The page history names page creation, archive, restore and a language variant.

Not yet seen in Cowork.

### Editor plugin

The shared editor plugin this core expects is still `aiplus-studio` 1.0.34.

### Bérlő-teendő

None.

## v0.14.50

### The Studio pane says what happened, in the person's words

- The page history's „Művelet” column uses words a person knows, and shows local dated times instead of hashes and UTC.
  The history dialog moves focus into itself.
- The site snapshot plan is written in the person's words.
- „+ Új lap” is shown once, and the new-page path is normalised.
- The preview bar says when visitors cannot see a page.
- Menu refusals name the entry they are about. A disabled Beljebb/Feljebb shows its reason.
- A menu change that lifts an entry and then deletes one checks the seat limit on the final state, not on each step.

Not yet seen in Cowork.

### Editor plugin

The shared editor plugin this core expects is still `aiplus-studio` 1.0.34.

### Bérlő-teendő

None.

## v0.14.49

### A second site language: a plain no instead of a broken build

On a site with one language, asking Claude for an English (or any other) version of a page used to end with Claude
switching the language on in the site's code, and the next build failed because that language had no content yet.
Now:

- The Studio says plainly that another language cannot be added through it yet, and who to ask: the Studio's provider
  on a self-hosted site, the site's operator on a hosted one. On a self-hosted site this answer used to show a raw
  catalogue key instead of the sentence; that is fixed too.
- The connector's instructions on a one-language site no longer name the language-variant tool, and say not to switch a
  language on in code.
- `AGENTS.md` gets a seventh rule for the coding agent: never add a language to `src/tenant/nyelvek.ts` or
  `berlo.json` by hand.
- The troubleshooting list has an entry for that failed build: the way out is to revert the commit that added the
  language.

A guided path to a real second language is planned as a later change.

### Fixes

- `edit_menu`'s `allLabel` is now described with the words a person uses („a lenyíló első sora”, the drop-down's first
  row), so Claude sets that text instead of adding a new menu entry.
- The troubleshooting list has the missing entry for a draft that waits on a visible page or article at go-live.

### Editor plugin

The shared editor plugin this core expects is still `aiplus-studio` 1.0.34. The same second-language line was asked
of the editor plugin's skill; it ships with the plugin's own release.

### Bérlő-teendő

None.

## v0.14.48

### Three things the Studio pane now does without asking Claude

- **Page versions and site snapshots:** a page's earlier version can be looked at and restored into the draft from the
  Studio pane. The live page does not change until the draft is published. If a draft already exists, the Studio says
  it will be replaced before it does anything. Whole-site snapshots can be listed, made and restored from the pane. A
  restore shows its plan first and asks for a yes, and an out-of-date plan is replaced by a fresh one instead of being
  applied.
- **Menu levels:** in the Menü tab an entry moves one level in („Beljebb”) or out („Feljebb”) with a button. Deleting
  an entry that has sub-entries offers to move them up first, so they are not lost. The first row of a drop-down
  („Első sor a lenyílóban”) can be given its own text. Claude can set the same text through `edit_menu` (`allLabel`).
- **New page in the agent view:** a compact „+ Új lap” form starts a page from a layout or empty, and can add a
  language variant. The page is created hidden, as before.

The pane's buttons and Claude's tools change the same data, so Claude reads back what a button did, and the pane shows
what Claude did.

### Fixes

- Restoring a page version can no longer overwrite a change that landed while the restore was running; that case now
  stops as a conflict.

### Editor plugin

The shared editor plugin this core expects is `aiplus-studio` 1.0.34 (in the marketplace since 2026-12-18).

### Bérlő-teendő

None.

### Függőség-változás

None.

## v0.14.47

### Update on a Hungarian-only site

- **The update no longer stops on a Hungarian-only site:** v0.14.46 carried a test that assumed an English page, so the
  type check of a site that serves only Hungarian failed during the update, and nothing was installed. The test now
  works with any language set. Measured on a Hungarian-only self-hosted site.
- **The release checks this case itself:** before a release goes out, its own copy is also type-checked and its menu
  checked as a Hungarian-only site, so the same kind of fault stops the release instead of a site's update.

Everything v0.14.46 brought (a page never breaks on a block type the live site does not know yet; publishing asks the
live site first; starter samples for a site's own block types; empty picture slots named in words) comes with this
version: see `v0.14.46.md`.

### Editor plugin

The shared editor plugin this core expects is unchanged: `aiplus-studio` 1.0.32 (1.0.34 carries matching skill lines,
not yet in the marketplace).

### Bérlő-teendő

As in v0.14.46: a self-hosted site with its own block types updates its live site to this version before publishing a
page that uses such a type. Otherwise none.

### Függőség-változás

None.

## v0.14.46

### A site's own block types and the live site

- **A page never breaks on a block type the live site does not know yet:** when the Studio already knows a site's own
  block type but the live site's build does not (its code is not deployed yet), the live site now leaves that one
  section out and shows the rest of the page, instead of answering with an error. Only the site's own types are left
  out; any other fault in a page still stops it as before.
- **Publishing asks the live site first:** before a page that uses one of the site's own block types is published or
  made visible (one page, several pages, or a go-live), the Studio asks the live site whether its build has that type.
  When it does not, nothing is written, and one sentence names the section and the way out: on a self-hosted site, get
  the checked code onto the live branch and wait for the deploy; on a hosted site, ask the operator. When the live site
  cannot be asked (it is older than this release, or does not answer), only the types the last design install recorded
  as live pass; any other is refused.
- **A new block type can carry a starter sample:** a site's own block type may declare `samples`, one filled instance per
  language. The Studio then offers the type before any page holds one, and inserts it with the sample's texts to edit.
  `check:extensions` names a sample that does not pass the page check.

### Words

- **Empty picture slots are named in words:** the warning about an empty picture on a visible page names the section
  (and the item's number in a list) instead of an internal path.

### Editor plugin

The shared editor plugin this core expects is unchanged: `aiplus-studio` 1.0.32. Version 1.0.34 (not yet in the
marketplace) carries the matching skill lines: a site's own type with a sample arrives filled, and a request for a new
block type asks for the sample and for the deploy before publishing.

### Bérlő-teendő

None for a hosted site: roll out as usual, the live build gets the new address with the release. A self-hosted site with
its own block types updates its live site to this version before publishing a page that uses such a type: until then
the Studio cannot ask the live site, and the first publish of such a page is refused with a sentence that says so.

### Függőség-változás

None.

## v0.14.45

### Menu

- **A long top-level label gets a warning in the plan:** when a menu plan puts a label longer than 28 characters on the
  header's top level (a new entry, a rename, or a sub-entry moved up), in any language, the plan says it may push the
  desktop header onto two rows. The plan still goes through; it is a warning, not a refusal.
- **The plan says the truth about a sub-entry of a hidden page:** archiving, hiding or restoring a page whose menu entry
  sits in a sub-menu now says the entry shows nowhere until the page goes live, instead of the top-level "planned"
  sentence. Single and batch plans, and the Studio's own warnings.

### Self-hosted skills (studio-update, studio-design, studio-setup)

- **Step labels in the person's language:** Claude writes the short description of each command, the label the person
  sees under a step, in their language too.

### Editor plugin

The shared editor plugin this core expects is unchanged: `aiplus-studio` 1.0.32.

### Bérlő-teendő

None. Roll out as usual.

### Függőség-változás

None.

## v0.14.44

### Menu

- **The drop-down's first row is never empty, on existing menus too:** an entry with children whose menu was saved
  without an "all" label shows its own name there. v0.14.42 fixed this only for an entry getting its first child.

### Updating the Studio (studio-update skill)

- **The update speaks only the person's language:** the progress lines between two steps too, and it says the
  printed sentence instead of an internal key such as `setup.updateChecksOk`.

### Editor plugin

The shared editor plugin this core expects is unchanged: `aiplus-studio` 1.0.32.

### Bérlő-teendő

None. Roll out as usual.

### Függőség-változás

None.

## v0.14.43

### Menu

- **The update of a Hungarian-only site no longer stops on the menu checks:** two tests of v0.14.42 also read the
  English menu, which a Hungarian-only site does not have, so `check:nav` failed there and the update stopped before
  anything was pushed. Nothing else changes; v0.14.42's two-level menu is in this release.

### Editor plugin

The shared editor plugin this core expects is unchanged: `aiplus-studio` 1.0.32.

### Bérlő-teendő

None. A site that stopped on v0.14.42's checks updates straight to this release.

### Függőség-változás

None.

## v0.14.42

### Menu

- **The menu has at most two levels:** the top row, and one drop-down level under it. v0.14.41 allowed three, but its
  third level never reached the header of an existing site (that part of the header belongs to the site itself, and an
  update does not change it). Now the Menü tab, `edit_menu` and the editor skill all say two levels, and an entry put on
  a third level is refused with a sentence that names it and says where it can go. Nothing is changed.
- **A menu saved deeper earlier stays editable:** the site shows its first two levels, and the Menü tab or `edit_menu`
  can still rename, reorder, add or remove entries. Only the entry being moved or added is checked.
- **A loop is refused with the way out:** moving an entry under its own child names the entry; a loop already in the
  saved menu gets its own sentence.
- **The drop-down's first row is never empty:** when an entry gets its first child, its "all" row takes the entry's own
  name.
- The site structure reports the menu's depth correctly, and offers as parents only entries with room under them.

### Editor plugin

The shared editor plugin this core expects is unchanged: `aiplus-studio` 1.0.32. The two-level line of the
`studio-navigacio` skill ships in 1.0.34 (not yet on the marketplace).

### Bérlő-teendő

None. Roll out as usual.

### Függőség-változás

None.

## v0.14.41

### Menu

- **The menu has a third level on the live site:** an entry under a second-level entry now shows on desktop in a
  side panel next to its parent, and in the mobile menu nested under it. Until now the Menü tab could save a third
  level, but the site's header left it out without a word. The sitemap and `llms.txt` order includes the third level too.
- **A fourth level and a loop are refused with the way out:** adding or moving an entry onto a fourth level, or moving
  an entry under its own child, is refused with a sentence saying where it can go. Nothing is changed.
- **The Menü tab says the menu has at most three levels.**
- **A saved menu that is already too deep stays readable:** the site and the Studio show its first three levels, and a
  change to it names the entry to move first.
- **A new page under a third-level page still gets its menu entry**, at the nearest level that has room.
- **Unpublished entries keep their old behaviour:** below the top level, an entry whose page is not yet published stays
  out of the header, unless a published page hangs under it; then it is shown without a link, so its children can be
  reached.
- The side panel opens on hover and on a tap or Enter; Escape closes only the side panel, and the toggles have their own
  name for screen readers. The current page highlights its second-level row too.

### Editor plugin

The shared editor plugin this core expects is unchanged: `aiplus-studio` 1.0.32.

### Bérlő-teendő

None. Roll out as usual.

### Függőség-változás

None.

## v0.14.40

### Saving

- **A passing GitHub error no longer loses a save:** when GitHub answers a page, article, menu or snapshot save with
  an internal error, the Studio waits two seconds and tries once more, but only when the site's history shows the
  first write did not land. When it cannot tell, it says so in Hungarian and asks the editor to reload before saving
  again. The raw English error text no longer reaches the editor.

### Publishing

- **The confirm panel names places the editor knows:** a new or changed list item is named by its section, without
  its internal address.

### Self-hosted design (studio-design skill)

- **The export is found where the browser saved it:** when the given path does not exist, the skill looks in the
  computer's real Downloads folder (a moved Downloads on another drive too), takes the newest copy of the file, and
  refuses one older than the run.
- **The comparison sheet lists the editor's texts** that the new design replaces, with pictures and links only as
  counts.
- **The hand-over gives an order the Studio accepts:** pages, then the menu, then going live, then the company data
  and the frame.
- **The export steps name the canvas's own „Share” button**, then „Export” and „HTML”.
- **Every line to the editor is in the editor's language**, the progress lines between two steps too.
- A Windows crash dump (`*.stackdump`) in the site folder no longer blocks a design run.

### Editor plugin

The shared editor plugin this core expects is unchanged: `aiplus-studio` 1.0.32. The design brief's new hand-over text
for self-hosted sites (ask the Studio's guide first, then hand over the build steps) ships in the next plugin version.

### Bérlő-teendő

None. Roll out as usual.

### Függőség-változás

None.

## v0.14.39

### Studio (both views)

- **No more white column beside the preview:** the Studio page always keeps its scrollbar's room. Before, while a page
  was edited, the page's scrollbar could come and go; the preview column then changed width, and a white strip showed
  beside the preview until the next measurement.

### Editor plugin

The shared editor plugin this core expects is unchanged: `aiplus-studio` 1.0.32 (1.0.31 remains compatible).

### Bérlő-teendő

None. Roll out as usual.

### Függőség-változás

None.

## v0.14.38

The agent view follows the family's screen rules (the business block's `views-design.md`), from the Claude Design
canvas the developer accepted on 2026-12-17 (`studio-calm-ui` group 10).

### Studio agent view (`?mod=agent`)

- **Tartalmak, list view:** pages and articles in two groups, each with its column heads (title, Blokkok or Frissítve,
  Állapot). The id, the block count or date, the draft marks and the publish state each stand in their own column,
  lined up from row to row. In a pane under 28rem the middle value moves under the id.
- **Row actions as icons:** edit is a pencil, open in a new tab a box with an arrow; 40 px square buttons named after
  their object („<cím> szerkesztése”, „<cím> megnyitása új lapon”). The card and table views use the same buttons.
- **Touch size:** in the agent view every button, row button and tab is at least 40 px high at every width; the tabs
  are pills. The full view (`?mod=teljes`) keeps its denser controls.

### Editor plugin

The shared editor plugin this core expects is unchanged: `aiplus-studio` 1.0.32 (1.0.31 remains compatible).

### Bérlő-teendő

None. Roll out as usual.

### Függőség-változás

None.

## v0.14.37

The agent view, the Studio in Claude Desktop's side pane, gets one tab row (`studio-agent-pane-layout`).

### Studio agent view (`?mod=agent`)

- **One tab row on every agent screen:** Áttekintés, Tartalmak, Menü, Közösségi, Cégadatok, Keret, as links that keep
  the agent view. The current one is the green pill. While a page or an article is open, Tartalmak is current.
- **Above the preview:** on an open page the row sits above the page's sticky bar; the preview spans the pane with
  nothing beside it, and the work stays under it. The action bar with Publikálás… stays at the bottom.
- **The overview card** keeps the site's name and state; its entry buttons moved into the tab row (the same
  `data-studio-agent-belepo` attributes). A person-step panel's „← Áttekintés” link is gone: the Áttekintés tab replaces it.
- The full view (`?mod=teljes`) is unchanged.

### Editor plugin

The shared editor plugin this core expects is `aiplus-studio` 1.0.32 (1.0.31 remains compatible).

### Bérlő-teendő

None. Roll out as usual.

### Függőség-változás

None.

## v0.14.36

A calmer Studio look (`studio-calm-ui`), refined in a Claude Design round for the portrait side pane of Claude Desktop.

### Studio look

- **One theme layer for both views:** the agent view (light or dark) and the full editor view (always dark) share one
  set of tokens and role classes in `src/components/studio/agent-tema.css`: surfaces, rows, fields, buttons, state
  badges and tabs. Radius 6 px for controls and 10 px for cards, a 4 px spacing rhythm, 12/13/14/16 px type. Every
  text shade, tint, the focus ring and the current tab are checked for WCAG 2 contrast (`agent-tema.test.ts`).
- **Tabs above the preview, work under it:** the current tab is a soft pill with a thin ring and a heavier weight.
- **Contents list:** the list view shows each page or article as a card in one frame: type, title and status on top,
  the details under them, the actions last. Status pills have a constant width, at most 12 letters, with the full
  text as a tooltip („módosítva”, „még nem élő”, „hibás vázlat”).
- **Preview source bar:** a draft is shown on a soft amber bar, the live page on a soft green one.

### Editor plugin

The shared editor plugin this core expects is `aiplus-studio` 1.0.32 (1.0.31 remains compatible).

### Bérlő-teendő

None. Roll out as usual.

### Függőség-változás

None.

## v0.14.35

Live-QA follow-up fixes for multi-row MCP editing, self-hosted design guide output, and zero-noise tenant updates.

### Studio MCP (`studio_set_page_fields` & `studio_get_guide`)

- **Sequential array-item append via MCP (`BH-26b`):** `studio_set_page_fields` (`src/lib/studio/page-fields.ts`) now allows appending new table rows, cards, FAQ items, and text list items on the default language using the next sequential index (`rows/1/name`, `cards/2/title`, `items/3/q`, up to 20 items per call), cloning the element shape with a fresh stable `key` via shared `klonozKartyaElemet` (`src/lib/studio/mezo-fa.ts`) and aligning other locales on save (`mentLapot`). Gaps, unknown sub-fields, forbidden keys, fixed structural branches, and non-base locale appends remain refused.
- **Clean self-hosted design guide (`W2-1b`):** `studio_get_guide(topic: "design")` on self-hosted sites now returns `skills: []` instead of `['studio-design']` so Claude Desktop's chat mode no longer apologizes for not having the repo-local `studio-design` skill loaded while still giving the exact 3-step Code-tab handoff.

### Self-Hosted Updates

- **Zero false-positive `lastmod.generated.json` merge warnings (`UP-1`):** `scripts/setup/update.mjs` (`droppedFiles`) now excludes generated `merge=ours` files that `update.mjs after` immediately rebuilds (`src/data/lastmod.generated.json`, `src/data/content-sync.generated.json`, `src/lib/pages/statikus-utak.generated.json`, `docs/extension-points.md`, `package-lock.json`).

### Editor plugin

The shared editor plugin this core expects is `aiplus-studio` 1.0.32 (1.0.31 remains compatible).

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.34

Template and block-skeleton discoverability fix (`BH-26` live follow-up).

### Studio MCP (`get_site_structure` & `create_page_template`)

- **Discover unused built-in templates & skeletons (`BH-26`):** `get_site_structure` (`src/lib/studio/site-structure.ts`) now includes every registered template (`osszesSablonKulcs()`) even when 0 pages use it yet, and exposes `allowedBlockTypes` and `skeletonBlockTypes` on each template entry. On a fresh self-installed site, `l4-content` now advertises `content-table`, `content-cards`, `content-items`, and `content-section` directly.
- **Updated `create_page_template` MCP description:** Clarified in `messages/mag/{hu,en}.json` that `eltres.felvesz` can omit `mintaUt`/`mintaBlokkId` to insert built-in empty block skeletons (including creating an `l4-content` table page from any existing `forrasUt`).

### Editor plugin

The shared editor plugin this core expects is `aiplus-studio` 1.0.32 (1.0.31 remains compatible).

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.33

Hotfix for single-locale sites updating to `v0.14.32`.

### Type check on single-locale sites

- **`form-fields.ts` `TS2367` fix:** Widened `locale` to `string` before checking `=== 'en'` in `defaultPrivacyLink` (`src/lib/studio/form-fields.ts`), which failed `tsc --noEmit` on single-locale sites where `Locale` narrows to `'hu'` via `src/global.d.ts` (caught during the `ClothesY1` live update check).

### Editor plugin

The shared editor plugin this core expects is `aiplus-studio` 1.0.32 (1.0.31 remains compatible).

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.32

Tier 1 client-deployability fixes across contact forms, page templates, multilingual & self-hosted capability disclosure, Studio agent overview, and `studio-design` drafts validation.

### Studio MCP & Forms

- **Contact form privacy link & publish deadlock (`BH-25`):** `studio_set_form_fields` now accepts an optional `privacy: { href, label }` parameter, automatically links an existing published privacy notice page (`/adatkezeles` or `/jogi#adatkezeles`) when omitted on a fresh form, rejects `/` as a privacy target, returns `privacyLink` and `privacy`, and warns in `nextStep` if a privacy link is still missing. Updated `studio.publishGate.privacyMissing` to plain language without leaking raw `urlap.adatkezeles`.
- **Contact form mail readiness (`W2-4`):** `studio_list_forms` and `studio_set_form_fields` now probe the public site (`GET /api/urlap/`) and expose `mailConfigured` (`true` / `false` / `null`) with an explicit `nextStep` warning when mail delivery is off so Claude never promises e-mail delivery on `STUDIO_MAIL=off` sites.
- **Multilingual & deployment disclosure (`W2-5`):** `studio_allapot` now exposes `locales`, `defaultLocale`, and `deploymentMode` (`self-hosted` | `hosted`). `create_language_variant` is no longer registered on single-locale sites (`routing.locales.length <= 1`), and `nyelviValtozat` / `studio_get_guide` (`language-version`) give own-line aware guidance pointing to `src/tenant/nyelvek.ts` instead of blaming an operator.
- **Self-hosted design handoff (`W2-1`):** On self-hosted deployments, `studio_get_guide(topic: "design")` now returns the exact 3-step `studio-design` workflow (`Export as standalone HTML` → `Code` tab → `„Építsd be az új dizájnt”`) with `skills: ["studio-design"]`, and `create_design_upload` refuses with `sajatVonal.designServiceOwn` instead of issuing an unused hosted upload ticket.

### Page Templates & Content Blocks

- **Core block skeletons & 0-block guard (`BH-26`):** `create_page_template` (`sablon-muvelet.ts`) now rejects empty 0-block pages (`blokkok: []`), allows `eltres.felvesz` entries without `mintaUt`/`mintaBlokkId` using built-in empty skeletons (`src/lib/blocks/default-block-props.ts`, unlocking `content-table`, `content-cards`, `content-items`, `content-section`, and unused landing/solution/explainer blocks on fresh self-installs), and guarantees required `header.backdrop` on `l4-content` pages. `ContentTableBlock` now renders generic 2- or 3-column tables cleanly when `repoBase` is absent while preserving GitHub/npm link tables when `repoBase` is set.

### Studio UI & `studio-design`

- **Contents tab in agent overview (`P4-3`):** Added `Tartalmak` (`cikkek`) to `AGENT_PANEL_TABOK` so pages and articles are directly reachable from `/studio/?mod=agent`.
- **`studio-design` draft plan checks (`BH-27`, `BH-28`):** Deduplicated `newPages` across locales in `scripts/design/drafts.mjs`, added `requiredHeaderRefusal` validation to `planDrafts`, and documented `header` requirements in `.claude/skills/studio-design/SKILL.md`.

### Editor plugin

The shared editor plugin this core expects is `aiplus-studio` 1.0.32 (1.0.31 remains compatible).

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.31

Public MCP, Studio Frame (`Keret`), Social Posts, archive navigation, preview hydration, and live company copy fixes.

### Public MCP

- **Live pages & articles in `pages_<site>` (`BH-1`):** `pages_<site>` now reads the live public page membership (`nyilvanosLapok`) and published articles (`readPublishedArticles`, excluding template samples on non-demo sites) with canonical deduplication, matching `sitemap.xml` and `llms.txt`. Single-locale sites omit locale-prefix guidance from the returned note.
- **JSON-RPC 2.0 rate-limit envelope (`BH-2a`):** Public MCP HTTP `429` responses now wrap the error in a JSON-RPC 2.0 error object (`code: -32029`) while keeping HTTP `429` and the `Retry-After` header.

### Studio UI

- **Frame (`Keret`) draft discard & publish diff confirmation (`BH-17`):** Added `Piszkozat elvetése…` with 2-step confirmation (`discardFrameDraft` + `keret.draft-elvetes` audit) and a pre-publish changed-field confirmation summary on `Keret publikálása…`, re-syncing form inputs after refresh.
- **Social cover overwrite guard & loading feedback (`BH-9`):** Drawing a Studio cover image over an uploaded photo now asks for inline 2-step confirmation, and async buttons in the Social panel show active loading labels (`Mentés…` / `Folyamatban…` / `Rajzolás…`) with `aria-busy`.
- **Post-archive redirect (`BH-15`):** Archiving a page or article now navigates away from the archived URL to `/studio/?mod=teljes&tab=cikkek` in full view (preventing a stale `studio_mod=agent` cookie redirect) or `/studio/?mod=agent` in agent view.
- **Preview iframe hydration (`BH-16`):** Deferred preview layer attachment until the preview iframe's React tree finishes hydrating (`PreviewHydrated` beacon + fallback) and moved `--studio-vh` and agent header/footer hiding to `<style>` elements instead of mutating React-owned inline styles.
- **Live company-details copy (`BH-8`):** Updated `studio.company.introLive` in both Hungarian and English catalogues to accurately reflect that saved `ceg.json` edits drive the live footer, contact page, and public company details.

### Editor plugin

The shared editor plugin this core expects is `aiplus-studio` 1.0.31.

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.30

Public release carrying all v0.14.29 fixes (Vercel production deploy trigger, Windows Git Bash `tar` fix, `.gitattributes` `binary`/`merge=ours` ordering, Studio UI/a11y polish) plus cleanup of developer-name mentions in comments and test fixtures.

### Cleanup

- Replaced personal developer-name occurrences in internal comments and test fixtures (`src/lib/copy-rules/engine.ts`, `src/lib/studio/lap-mentes.ts`, `src/lib/studio/editors/store.test.ts`, `tests/e2e/helpers/studio.ts`) with generic identifiers.

### Editor plugin

The shared editor plugin this core expects is `aiplus-studio` 1.0.31.

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.29

Vercel production deployment fix, Windows Git Bash & merge-attribute fixes, and Studio UI/accessibility polish.

### Self-hosted update and design deployment fixes

- Triggered an explicit Vercel Production deployment (`POST /v13/deployments`, `target: "production"`) after pushing
  `main` in `scripts/setup/update.mjs` and `scripts/design/push.mjs`, so Vercel's commit-SHA deduplication no longer
  silently skips Production builds after `dev` (Preview) built the same commit.
- Moved binary/EOL lines ahead of `merge=ours` rules in `.gitattributes` so Git's `binary` macro (`-diff -merge -text`)
  no longer overrides `merge=ours` on tenant image files (`public/og-image*.png`, `src/app/apple-icon.png`,
  `src/app/favicon.ico`) during `studio-update`.
- Updated the `studio-update` skill to give the full `/studio/` preview URL after pushing to `dev`.

### Windows compatibility

- Resolved Windows built-in `bsdtar` (`%SystemRoot%\System32\tar.exe`) explicitly in `scripts/berlo/snapshot.mjs` and
  `scripts/berlo/snapshot.test.mjs`, preventing Git Bash's GNU `/usr/bin/tar` from breaking `npm run check` inside
  Claude Desktop's Code tab on Windows.

### Studio UI and accessibility fixes

- Replaced raw JSON error paths on the Site Frame panel (`keret-panel.tsx`) with localized Hungarian/English field
  labels (`keret-hiba-cimke.ts`).
- Guarded the Company Details save button (`ceg-panel.tsx`) on live sites for non-publishing editors (`szerkeszto`),
  matching the Measurement and Frame panels.
- Removed literal markdown backticks, lowercase sentence starts, and internal jargon from New Page validation messages
  (`ut-or.ts`, `lifecycle.ts`).
- Localized Brand panel state strings (`marka-panel.tsx`) for English mode.
- Added `role="status"` to inline feedback banners on the Editors and Auto-Connect panels.
- Omitted the magic-link sentence from the Studio sign-in footer when site e-mail (`STUDIO_MAIL`) is turned off.

### Editor plugin

The shared editor plugin this core expects is `aiplus-studio` 1.0.31.

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.28

Windows compatibility, Studio usability fixes, public search/MCP fixes, and multi-signer update verification.

### Windows compatibility

- Fixed `npm run check` and `studio-design` scripts on Windows (`fileURLToPath` instead of `new URL(...).pathname`,
  cross-platform POSIX path normalization, CRLF-safe comparisons, and reliable child process spawning).

### Studio and public site fixes

- Marked the site search route (`/kereses/`) `force-dynamic` so search results and article tag links never stay frozen
  on the under-construction page after go-live.
- Raised the public MCP endpoint's default rate limit from the login brute-force default (5 requests / 300 s) to
  60 requests / 60 s and deduplicated cities returned by public MCP sources.
- Fixed stale GitHub SHA conflict detection in the GitHub content store (`store-git.ts`) so concurrent edits return a
  clean conflict instead of a raw 422 error.
- Enforced lowercase repository names during self-host setup (`check-step.mjs`).
- Hidden the magic-link and sign-in-code login sections when site e-mail (`STUDIO_MAIL`) is turned off.
- Blocked `[KITÖLTENDŐ]` placeholders from being published or activated in articles, and blocked go-live while sample
  `MINTA:` or `[KITÖLTENDŐ]` articles remain live.
- Fixed single-locale Menu Editor column alignment so the English label header only renders on bilingual sites.
- Validated invitee name and e-mail on the Editors panel before asking for the admin's password.
- Replaced raw internal validation paths (`nyitvatartas[0].nyit`, `measurementId`, etc.) with localized field labels on
  the Company Details and Measurement panels, and added `role="status"` to measurement feedback messages.
- Hidden the "Open" (`Megnyitás`) external link in the Contents list for hidden, draft-only, and scheduled pages and
  articles so editors are not sent to 404 URLs.

### Release verification

- Extended `scripts/setup/update.mjs` (`signerLines`) to verify release tags against every valid `allowed_signers` line
  in `SECURITY.md`, and added a second maintainer signing key to `SECURITY.md`.

### Editor plugin

The shared editor plugin this core expects is `aiplus-studio` 1.0.31.

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.27

Public documentation, self-host setup copy, and open-source launch updates.

### Public README and server guide

- Added the family open-source notice (Apache-2.0, free to download and use; paid help available on request) to the
  public README in Hungarian and English.
- Replaced the stale Claude Desktop plugin path in the README with a pointer to the generated Claude Desktop install
  section so both sections agree.
- Added the own-server (VPS) route and the office-server (on-prem, not measured yet) notes to the public README,
  `deploy/vps/README.md`, and `docs/guide/hosting.md`.
- Updated `docs/MEASURED.md` and the README's tested table with the measured Vercel self-install walk (v0.14.17) and
  the rented Linux VPS walks (v0.14.18 and v0.14.19).
- Clarified step 6 of `deploy/vps/README.md` so the person pastes their own content tokens directly into the server
  env files rather than through Claude.

### Self-host setup wording

- Updated `setup.secretRule` (Hungarian and English) to match the GitHub App flow (no hand-made tokens needed on
  Vercel).
- Updated `setup.ghSigninNotice` (Hungarian and English) to note that GitHub sign-in opens in the default browser
  profile.
- Stated the paid Claude plan requirement before the Vercel vs. own-server choice in `.claude/skills/studio-setup/SKILL.md`.
- Added a first-time setup pointer to `AGENTS.md` so a fresh clone starts straight at setup step 2.

### Tests

- Extended the no-right and building-site reachability unit tests (`no-right.test.ts`, `golive-building.test.ts`,
  `kiemel.test.mjs`).

### Editor plugin

The shared editor plugin this core expects is `aiplus-studio` 1.0.30 (and 1.0.31 once published).

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.26

Three fixes in what Claude and the Studio say: in the next step, the go-live answers and the menu texts. They were
checked by tests and have **not yet been seen in Cowork**.

### A site that is still being built

The go-live of a page or an article said that visitors see it, while they still got the „Épül” page.

- The go-live sentence, the scheduled one and the go-live plan now read the site's state. On a site that is still
  building they say the page or article is live in the Studio, and that visitors see it only after the site's own
  go-live.
- When the state cannot be read, they promise nothing about the visitor.
- The menu, frame and publish messages that speak of the visitor now name the live site.

### An editor without the publish right

Claude told such an editor to press „Publikálás…”, which is disabled for them.

- The computed next step, the hand-off after a change and the go-live check now say who can publish instead of naming a
  button, and the publishing steps come after the ones this editor can take.
- A draft that waits for somebody else no longer holds back the next-step offer.

### The menu texts

`edit_menu`, `create_page` and the door's help said that only the person saves the menu. The code applies it on the
second call, after the editor's „igen”, and the texts say so now; „Menü mentése” stays the editor's other way. The help
of the batch page operations and of a page's archiving says the same about their second call.

The door contract is 1.28.1: only help texts changed.

### Not covered yet

Some single tools' answers still send an editor without the publish right to publish, and a few sentences about what
the visitor sees do not read the site's state.

### Editor plugin

The shared editor plugin this core expects is `aiplus-studio` 1.0.30, which reads the next step from the Studio. A
plugin on 1.0.29 keeps working on this core.

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.25

The Studio now works out the next step itself, from the state of the site. This and the three small fixes below were
checked by tests and have **not yet been seen in Cowork**.

### The next step, computed by the Studio

Until now Claude took the order of the steps from a skill of the editor plugin. The Studio's answers said that a step
was due; which one it was, Claude had to work out.

- A new read tool, `studio_get_next_step`, answers what still waits for a Studio button, what is hidden, the one next
  step with the sentence to say, and the one after it. Claude calls it after „kész” and when the editor asks what
  comes next. It only reads.
- The answers after a finished change now carry the step itself (a menu save, an integration setting, the Search
  Console code, and a publish or go-live through the browser door), or name the tool to call.
- With the next-step offers switched off, no answer offers a step unasked. A step the editor asks for is still given.
- The connector's instructions name the tool, and tell Claude not to say that nothing waits before calling it.
- The door contract is 1.28.0: the `nextStepOffer` of an applied answer is now an object, not a text.

### Small fixes on the Studio screens

- The page list of the side pane marks a page whose draft today's design cannot show.
- The delete or restore window no longer ends a refusal with a doubled full stop.
- „A menü mentve.” stays visible after the reload that follows the save.

### Editor plugin

The shared editor plugin this core expects is still `aiplus-studio` 1.0.29. It keeps working on this core: it reads the
answers' rule, which says the Studio's step replaces a step list a skill holds. When the editor asks „mi jön most?”, it
may still answer from its own list, which holds the same order. The plugin version that reads the new tool follows
separately.

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.24

Fixes for the Studio's page tools. The fixes to the Studio screens were checked by tests and have **not yet been seen
in Cowork**.

### A draft left behind by a discarded design

A page draft could keep a block that a since discarded design had brought. The whole Menü tab and that page's editor
then answered a server error, and there was no button to drop the draft.

- The page is now listed as having a draft that cannot be shown, and the Menü tab opens.
- The page area says what happened and offers the Studio's own „Elvetés”, behind the usual confirmation. Without it
  nothing changes.
- `get_page_layout` tells Claude the same and where to send the editor. Claude cannot discard the draft itself.

### Restoring an archived page

After a discarded design, restoring an archived page could stop on a developer's error.

- A page that only listed the removed block type as allowed is now restored.
- A page that holds a block of a removed type is refused with a sentence that says the way out. It stays in the
  archive, unchanged.

### Page copy and menu

- A page copy now starts empty, the hero subtitle included. Before, the source page's subtitle could go live on the new
  page.
- The Menü tab no longer shows the menu as unsaved right after its own save.

### What Claude is told about publishing

- The connector's instructions now say that after the completion report one step is enough to publish, when the editor
  asks for it and the plan holds exactly the reported pages and languages. The Studio door's help already said so.
- The English instructions were shortened so that, with the site address at their end, they fit the 2,048 characters
  that Claude Code versions before 2.1.296 keep.

### Operator side

The release ships neither the provisioner nor the release script. Their changes since v0.14.23 concern where the
operator's checks run, and need no site upgrade.

### Editor plugin

The shared editor plugin this core expects is still `aiplus-studio` 1.0.29. The door contract stays 1.27.0.

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.23

### Claude is told the next step by the Studio's own answers (not yet proven in Cowork)

Until now the guide lived only in a skill's text, and it failed its Cowork proof twice. The Studio's tool answers now
carry it themselves.

- Where an answer sends the editor to a Studio button, it says to end the reply on „Ha megnyomtad, írd: kész.” and to
  read the change back after „kész”. The connector's server instructions say the same.
- While the site's next-step offers are on (`guide.next_step_offers`), answers also say to offer one next step. The
  answer of a publish or go-live through the browser door carries it too (door contract 1.27.0).

This version has **not yet been proven in Cowork**.

### A legal page can be made on a site with an installed design

A design run measured its text limits on the design's own short sample, and that could refuse the legal text.

- A paragraph limit measured from a design's sample no longer refuses running text. A limit a person set stays.
- Where the design's text block still cannot hold the text, `create_legal_page` writes the page on the core's section.

Proven by replays on a real installed design, not in Cowork.

### A design job that stopped

- After a red design job Claude asks the editor before it starts a new one, because that is a full new run.
- The answer after the go-live of a new look says why a page was kept.
- A refused discard ends on what the person can do: ask for a new look.

### Operator side, no site upgrade needed

These live in the provisioner and the design service, which the release does not ship.

- While a design waits on preview, a hidden page that holds one of its new blocks no longer stops a site's upgrade.
- The upgrade's own commits no longer block discarding a waiting design.
- A design run's field limits never refuse text the site already holds.

### Editor plugin

The shared editor plugin this core expects is `aiplus-studio` 1.0.29. Its skill text also says that a stopped design
job is started again only after a yes.

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.22

### Changed behaviour, for every editor: publish first, then go live

A page or an article cannot go live while a newer draft of it waits. Before this version „Élesítés” showed the older,
published version and left the draft behind. Now it is refused with a sentence that says to press „Publikálás…” first.
This holds on every path, the Menü tab included.

- The one-step publish-and-go-live names every language it will show.
- The first go-live of the whole site names the visible pages and articles that have a waiting draft. The person
  publishes them, or ticks that the site goes live without exactly those.
- An item that is already scheduled still goes live with its published version. A draft written after that says so, in
  the answer and on the item's bar.

Still open: two operator scripts can still publish or replace an editor's draft. A waiting draft of the site frame is
not named at the first go-live.

### Article pages take the installed design

Where a design is installed, an article page now has the site's header and footer and the design's colours and fonts,
instead of its own dark look. The build picks this by itself. A site with a design already installed gets it with this
upgrade, with no new design run. A site with no installed design is built as before.

- `/<locale>/articles/…` redirects to the article's one address.
- The design checks now render one article page too.

### Smaller fixes

- `robots.txt` lets the stored pictures (`/api/assets/`) be fetched; the rest of `/api/` stays closed.
- A page linked only from the footer counts as reachable.
- Each social post's approve button sits in the post's own card and names its channel.
- The site structure says that a demo site shows its banner on every page.
- The visitor numbers mark the addresses of archived pages and articles.
- A legal page can be made and published while a new design is still waiting to go live.
- A refusal in the Studio shows its sentence, without an internal code.

### Design service

- A lean design job that ends on findings it can repair (a section's background or height) now repairs the stylesheet
  once and runs the checks again. This is proven by replays; a live design job has not yet used it.
- The body-text contrast check now runs; until now it never did. A design whose body text is below the AA level ends
  red. The finding does not yet say what to do: give the design a darker text colour and run it again.

### Editor plugin

- The shared editor plugin this core expects is `aiplus-studio` 1.0.28. It carries the next-step guide's fixes and the
  publish-before-go-live order.

### Dependencies

`@modelcontextprotocol/server` is pinned at 2.4.0, the version v0.14.21 shipped with.

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.21

Patch release on v0.14.20. v0.14.20 was tagged but never published publicly: the public scan refused it, because a test
file named one of our own demo sites. The test now uses an invented host name. Nothing else in the core changed.

So for a site coming from v0.14.19 or older, this release carries everything described under v0.14.20: the next-step
setting `guide.next_step_offers`, a new design on a self-installed Studio through the person's own Claude Code, the
naming of pages whose draft a design install kept, the amended example-site rule and the design service's fixes.

### Editor plugin

- The shared editor plugin this core expects is `aiplus-studio` 1.0.26. The `site-guide` skill arrives with 1.0.27.

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.20

Patch release on v0.14.19.

### The next step

- A new per-site setting, `guide.next_step_offers` (`on` by default), says whether Claude offers the next step after a
  finished change. Any connected editor may switch it off and on again: a change that only flips the switch needs
  `content.write`; every other change of that guide text still needs the publishing right.
- The switch has its own warning, question and done sentences („ne ajánlj következő lépést”, „ajánlj megint”).
- The install guide and the self-install walk now end on „mi jön most?”.
- The `site-guide` skill that answers that sentence arrives with editor plugin 1.0.27, not with this core. Until a site
  has that plugin, the sentence has no skill of its own behind it.

### A new design on a self-installed Studio

- A self-installed Studio can take a Claude Design export in the person's own Claude Code: the public clone ships a
  `studio-design` skill, a copy of the design block kit under `scripts/design/kit/` with an installer that only adds to
  the site's own types, a script that writes content as drafts and proposals only, a local preview, and a comparison
  against the live site and the design that the person then judges page by page.
- The run keeps a record, so it can be resumed or undone; the push goes only after the person's yes.
- On such a site the Studio's answer to a design request now says how to do it in Claude Code, instead of saying the
  design service is not set up.
- While such a design waits for its go-live, a page that holds a block type the live code does not know cannot be made
  live or scheduled.
- This route is covered by tests. It has not yet been run end to end on a self-installed site. Its last fixes to the
  undo and to its sentences were not reviewed again.

### Design jobs

- A page whose older draft the design install kept is now named: the job record carries `keptPages`, and
  `get_design_job` and the „Kinézet” panel say which page it is, why it was kept and how to have it redone. A site rolled
  back below this version after such a record was written would not show that job.
- The design brief still takes only a direction from an example site. Only when the person asks in so many words for an
  example's layout does Claude ask once, naming the example, and then follow that layout closely. Logo, texts, pictures
  and other signature elements stay refused. This step reaches the shared editor plugin with a plugin version.
- The design service's build follows the design more closely, and a design reaches these changes when that service runs
  this version: section colours, button tones, cards, call-out bands, picture captions and corners, the opening of
  subpages and of the contact page, the contact block (no repeated rows, no company table under the form), step numbers,
  headings revealed on scroll and the header on a phone; a header that leaves the screen is now a finding. A finished or
  unreadable install no longer leaves its job running.

### Editor plugin

- The shared editor plugin this core expects is `aiplus-studio` 1.0.26.

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.19

Patch release on v0.14.18.

### Articles

- The open article view follows what Claude writes. In the side pane it stayed on the old summary, or kept
  „Publikálás…” off, until a reload; it now refreshes when this article's live document or draft changed.
- Claude can see that an article has no draft left to publish: `get_site_structure` gives every article row
  `pendingDraft`, and the answer of an article draft save says to read it before advising publishing again.
- The article view names the writing tool (`cikk_blokk_ir`) again; the sentence lost the name.

### Page texts

- `get_page_layout` and the Studio's door state say what the visitor sees a page opening's texts as: the headline, the
  small line above it, or the intro. A request to rewrite a page's title now reaches the headline; on a main page it
  could change the small line instead.

### Design jobs

The design job runs in a separate service; these changes reach a design when that service runs this version.

- The build keeps the design's picture layout: a full-width photo behind the headline under a veil, cards and gallery
  pictures at their share of the row, and a picture's caption where the design puts it. Three new picture fields show
  these in the page editor.
- A new check reports a lost picture layout as a warning, and a picture that does not load as a finding.
- A design picture is stored as its own file, not as a screenshot of the page, so a headline laid over a hero picture is
  no longer baked into it. A picture over the upload limit is made smaller.
- A design with a gallery no longer stays red on a block type that no page holds.
- A section with a picture in it (steps, cards, gallery, numbers, questions, quotes, table, callout) has its picture
  slot, and a steps section stands beside its picture.
- The hero keeps its background colour when the design writes it in `oklch()`.

### A design from example sites

- The design brief takes one to three example sites, as addresses or screenshots, and takes only a direction from them:
  mood, palette family, type character, layout. Their texts, pictures, logo and look are not copied. This step reaches
  the shared editor plugin with a later plugin version.

### Your own server

These fixes are covered by tests; they have not yet been run again on a server.

- The server files keep Unix line endings when cloned on Windows, and the setup steps make the repositories before the
  server needs them.
- A second run of the install script keeps the site's TLS certificate and redirect.
- The first deploy fills an empty content repository before the build. A repository that holds any document is left
  alone, and an update never writes content.
- The setup steps put your company's name on the site before the first push.

### Editor plugin

- The shared editor plugin this core expects is still `aiplus-studio` 1.0.25.

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.18

Patch release on v0.14.17.

### Articles in Hungarian

- A Hungarian article is no longer marked as English: the search-engine data names the article's own language, and the
  Studio's list of archived articles keeps each article's language.
- The words around an article ("Article", "read", "Written by", "Feedback:") come in the article's language. An article
  without a date or a reading time no longer shows an empty date label or a lone "read".
- An article's own picture is its share image: the hero picture, else the first picture of the body. Before, a picture
  placed from the connector was shared as the site's generic one.
- **A site that edited its article layout file** keeps the old words and the old share data inside that file until
  the file is renewed from the new preset (see Upgrade). A site that never edited it gets the new file.

### Article title and summary in one call

- New tool `studio_set_article_fields`: Claude rewrites an article's title, its summary, or both, into the draft. The
  summary is also the description shown in search and on sharing, and the answer gives its length. An empty value is
  refused, and then nothing is written. Publishing stays yours.
- The tools that write into an existing article refuse an article name that holds a path.

### Design jobs

- Discarding a design no longer stays blocked when the other changes made since cancel each other out (a change and its
  undoing).
- When a discard is refused, no surface offers a retry that cannot succeed: each says what blocks it, and the offer
  comes back once the block is gone. The Kinézet panel re-reads the job while a request waits.

### Menu tab

- The Menü tab follows a menu saved elsewhere, for example one that Claude saved: an untouched view takes the saved
  menu, and the tab says so. Your unsaved changes stay on screen, and saving them is refused as a conflict instead of
  writing over the newer menu.
- „Elvetés” brings back the menu that is stored now, not the one from before the last save.

### Setup

- The prerequisite step of a personal, unpaid site no longer needs the hosting plan to be named. A business or paid
  site still names it.

### Editor plugin

- The shared editor plugin this core expects is `aiplus-studio` 1.0.25.
- Since 1.0.22 (editor patches 0214–0221): Claude writes page texts from the connector (`studio_set_page_fields`) and
  asks before its own wording is written; it asks before it discards a social post; a picture that was generated and
  saved is never answered as an error; the image approval window on Windows closes itself; a demo site's "not indexed"
  state is reported in one line; the skill says where discarding a draft is; its article and search skills name
  `studio_set_article_fields`; Claude looks at a generated picture with you before it is uploaded; and page text is
  written from the connector in Claude Code too, not only from the Cowork side pane.
- New release check: before the plugin version is pinned, the published marketplace entry and the plugin's own file
  must carry that version and description.

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

- **`src/tenant/layout/components/article/ArticleShell.tsx`:** a site that never edited this file gets the new one
  with the update. A site that edited it keeps its own: it builds and its articles open as before, with the old words
  around them. Even then the share picture on social networks and the page's sharing language follow the article, and
  the search data names the site's article language instead of English. The translated words, the article's own
  language and body picture in the search data, and the hidden empty date label come when that file is renewed.


## v0.14.17

Patch release on v0.14.16.

### Going live: two new blocking checks

- **No published Impresszum** (troubleshooting L-14): go-live (`request_go_live` and the Studio's Indulás tab) is
  refused while the site's default language has no published `impresszum` page (the older combined `jogi` page counts
  too). The Hungarian e-commerce act asks a business site to name its operator, seat, contact details and hosting
  provider.
- **A form but no privacy notice** (L-15): when a published page carries a contact form, go-live is refused while the
  site has no published privacy notice (`adatkezeles`, `adatkezelesi-tajekoztato`, `adatvedelem` or `jogi`).
- Each finding names the way out: ask Claude to make the page from the company details (`create_legal_page`, below),
  check it, and publish it together with the frame, which holds the footer link.
- New advice, not a block (L-16): a published legal page that neither the footer nor the menu links to.
- **A site that is already live is not affected.** These checks run only when a site that is still being built asks to
  go live. Publishing a page, an update of the core and a live site's own pages do not run them.

### Legal pages from the company details

- New tool `create_legal_page` (`kind`: `imprint` or `privacy`): Claude creates the Impresszum or the privacy notice
  as a hidden page, its text filled from the company details, in every language of the site. A missing required detail
  (seat, contact) is refused and named with the tool that fills it; a detail that is not required (tax number,
  registration number, on an own server the hosting provider) comes back as advice. Publishing stays yours.
- The company details get a **registration number** (`registrationNumber`): a cégjegyzékszám (`cc-ff-nnnnnn`) or a
  sole trader's registration number (8 digits), checked by its shape. Claude reads and writes it
  (`get_company_details`, `set_company_details`), the Company details tab shows and saves it, and the Impresszum
  prints it. A site's footer is the site's own file: it shows the number only where the footer prints it.

### Company details and go-live findings the person can clear

- **No tax number:** the Company details tab has a „Nincs adószám” box, and `set_company_details` takes an empty tax
  number. It means the site has none, and it wins over the value the site was built with.
- **The article frame's untouched sample** (the related box, the company line) is treated as empty: no article shows
  it, and it no longer blocks go-live.
- **A contact form the site cannot mail** blocks go-live, with the way out (the three mail settings, or the form comes
  off the page). When the site cannot tell, it is advice. The public site answers `GET /api/urlap/` with
  `{"mail": true}` or `{"mail": false}` and nothing else.
- The Company details tab edits the services list, and on a two-language site the English services and description.
- A landing-template page without a hero block renders its blocks in document order.

### Page text in one call

- New tool `studio_set_page_fields`: Claude writes the text fields of an existing page (block fields, the header's
  fields, the SEO title and description), in one language, into the page's draft, with the same checks as the Studio
  editor's own save. A field the page does not have is refused, and then nothing is written. Publishing stays yours.

### Form and newsletter submits in Google Analytics

- Where Google Analytics 4 is set up and the visitor accepted measurement, a sent contact form now counts as a
  `generate_lead` event and a newsletter signup as a `sign_up` event, with the form's block id and the page's path.
  No form value, name or address goes into the event, and a failure of the measurement never changes the form's
  answer. Without consent, or without Google Analytics, nothing is sent.
- **This is on by default, also on sites where Google Analytics is already live.** To switch it off, ask Claude
  (`set_integration`, the `ga4` field `leadEvents: "off"`). The Studio's measurement panel shows whether it is on.

### Design jobs

- `analyze_design` keeps a site's own block types: a section of the uploaded design that names one of them is bound to
  it (listed as kept), never swapped for a generic block, and the answer's next step says that a design job restyles
  them with no developer work. The design's own declared colours and fonts come before the values guessed from the
  rendered page.
- A design job that ends red says that no repair ran.
- A design job that ends red hands over what went wrong: `get_design_job` returns the findings (which check, on which
  page and section, the cause as the design, the steps or the Studio, and what to do), and the Studio's Kinézet panel
  lists the same. When the findings cannot be read, the answer says to start the job again.
- No design-job text sends the person to a team, an operator or a developer: the job states, the error codes, the
  next-step sentences and the tool descriptions name a step the person or their Claude can take.
- The job answers say how long to wait before asking again: `start_design_job`, `get_design_job` and a closing
  `submit_design_pack` carry `pollAfterSeconds` (0 while a pack waits, 20 to 30 seconds between packs, 180 while the
  theme, the checks or the preview build run, 300 in the queue, and no value once nothing comes without the person).
  The next-step sentence says the same wait. An older editor plugin reads the answer as before.
- The design worker of the hosted service (not part of this package) asks for fewer and smaller repair rounds. A
  component that draws nothing of its own is kept when the answer leaves it out. A section gets the interactive pack
  only when its markup shows the interactive part's controls. A repair pack carries the finding and the file to fix
  instead of the whole pack. A card section keeps the design's height (rows for label and value pairs, the design's
  column count).
- A design job no longer makes the person's Claude wait between steps. `submit_design_pack` (after a closed answer)
  and `get_design_job` are held on the server until the worker's next step is ready, and then answer with that step
  (`next`) or the job's state. The hold lasts 50 seconds at most, so a call ends under a client limit of 60 seconds. The
  tool descriptions say that a step that came in `next` is not fetched again. **New setting:**
  `STUDIO_DESIGN_HOLD_SECONDS` (`0` switches the hold off and gives the earlier answers field for field; any whole
  number from 15 to 100 sets it; unset means 50). An older plugin reads the answers as before.
- Design pictures are stored from the archive's own PNG file at natural size (the element screenshot is the fallback),
  and the page's body text colour and surface colour come from the element that carries the main text, so a muted
  caption colour no longer becomes the body colour.
- A boundary finding of the red end names its file and says whose write it was: a file only the steps can write gets
  its own advice, and a label file that the run's own merge also writes names both cases.
- One rule about files an answer leaves out, in the skin instruction and in the tool texts: a component that draws
  nothing of its own, and `ContactForm.tsx`, may be left out and are kept as they are; any other file must be written.
- The height check accepts the labels the job itself adds for a new interactive section (in `messages/tenant`) and
  refuses any other change there, so a design with a new interactive part no longer ends red on that gate.
- The worker also asks for an editor label, Hungarian and English, for every field of a new interactive section, so
  the job no longer ends red on a field without a label. Its height check pairs the design's sections with the built
  ones by role first, then by position, and reports a section with no pair as a warning instead of measuring it.
- The design's own palette and fonts win over a tenant's brand kit; the kit applies only where the design gives
  nothing, and the mismatch is a note, not a finding, so a design with its own colours no longer ends in a question
  to the person about the kit.
- When the layout-match check is red (for example 7 of 9 sections paired), the finding names every unmatched section
  (its role, height and position, and whether the theme has it out of order, under another role, or not at all), the
  number of sections still needed, and one step per named section, Hungarian and English.

### MCP requests that never ended

- A client on the newer protocol version opens an event stream (`subscriptions/listen`) that stays open until the
  client closes it. On the function host nothing closed it, so each one held a function for 300 seconds until the
  host's time limit, and a person watching a call saw it hang. Both MCP routes now announce that the tool list does not
  change, so the request is answered at once, and both state a 120 second limit.
- Each MCP request leaves one line in the site's log when it ends (method, tool name, protocol version, status,
  duration class), and one more when it still runs after 60 seconds. Every value comes from a closed list; no content,
  token or address is logged.

### Studio sign-in

- The sign-in buttons show that they are working, and the "link sent" notice shows the address the person typed (kept
  only in their own browser tab; the server still answers the same for every address).
- Signing in with the code goes straight to the Studio, without a blank page at an error address in between. The
  password button says after 3 seconds that the Studio is still loading and asks not to press again. The Studio's
  heading no longer turns dark on the dark frame when a site's own style sets a colour for headings.
- Arriving from a Studio page or the connector, the sign-in page says that the sign-in expired or has not happened in
  this browser yet, and leads back afterwards. Claude's answer to an expired sign-in names the steps to sign in again.
- The connector's consent page states how long the connection really lasts: it renews itself while it is in use, and
  a new sign-in is needed after 30 days without use, a password change or a revocation. No lifetime changed; the page
  used to say "for one hour".
- Each refused sign-in leaves one code from a closed list in the site's log, and the token endpoint logs each code
  exchange and renewal. The answer to the client is unchanged, and no token, editor or address is logged.
- The README has one Claude Desktop install section („A Studio Claude Desktopban”), and the Studio's plugin answers
  point to it.
- The install and update steps follow the Windows Store build of Claude Desktop as well as the other builds, naming
  both routes where they differ: Customize › Plugins › Yours (the page opens on Discover) or Settings › Plugins; the
  way out of a grey Update button (the "…" menu, Check for updates, about ten seconds); Add marketplace, then Sync;
  `plugin.json` on the Contents tab after the full quit (File › Exit under the ≡ button on Windows); the connector as
  two screens; the Studio's own consent page between the sign-in and the connection; and the Tool permissions panel's
  Read-only tools group.
- That section ends with how an installed plugin is updated (Settings › Plugins › Your plugins › AI+ Studio › Update,
  a full quit, then `plugin_verzio` in a new conversation as the check). `plugin_verzio` returns the same steps as
  `updateSteps` when the site uses the shared plugin.

### Editor plugin and tools

- The shared editor plugin this core expects is `aiplus-studio` 1.0.22 (the plugin version check compares against it).
  Its design skill follows `pollAfterSeconds`, takes the next pack from the answer without waiting between calls, asks
  for the labels of a new interactive section, and solves a red end from its findings. Its update skill carries the
  update steps above, as they hold on the Windows Store build of Claude Desktop.
- New operator tool `scripts/operator/visual-diff.mjs`: it screenshots every sitemap page of two origins at 1440 and
  390 pixels and compares them, for checking a site before its domain moves. The `studio-setup` skill's site-switch
  step runs it; a difference is fixed or accepted by name, never silently.
- Troubleshooting follows the current Claude Desktop install path and its plugin update steps.

### Known limits

- The go-live check counts only Studio pages as the Impresszum and the privacy notice. A site whose legal texts are
  its own code pages (for example under `/jogi/`) is refused with L-14 or L-15 although the texts exist. Until the
  check learns them, such a site is set live by the operator's site-state step, which does not run the checks.
- The README now carries the Claude Desktop install section „A Studio Claude Desktopban”. Its older bullets under
  „A szerkesztő-bővítmény” and „The editor plugin” still say Customize › Plugins › Add marketplace: follow the new
  section (the left sidebar's Plugins page).

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

- **A site with its own README** passes the install-section test: the test runs only where the README is this
  package's own or carries the install block, and is skipped with its reason elsewhere.

- **Google Analytics:** the form and newsletter events start on sites that already measure. Switch them off with
  `leadEvents: "off"` if you do not want them. Before rolling a site back below this version after switching them off,
  set `leadEvents` back to `"on"`: an older core reads the whole Google Analytics entry as off.
- **Design jobs:** the new hold needs no action; set `STUDIO_DESIGN_HOLD_SECONDS=0` on a site where the answers
  must stay as they were.
- **A site not yet live** needs a published Impresszum, and a privacy notice when it has a form, before it can go live.
- **Do not roll back below this version after saving „Nincs adószám”:** an older core refuses the empty tax number and
  drops the whole company details file, as it does with an empty phone number.

## v0.14.16

Patch release on v0.14.15.

### Hungarian-only dynamic pages

- **The header's language switch** now also covers the concrete pages of a dynamic `huOnly` node (for example
  `/x/<slug>` under `/x/[slug]`): it leads to the English home page instead of an English address that answers 404.
  A page with a site-map node of its own is decided by that node.
- New helper in `src/lib/site-map.ts`: `isSingleLanguage(path, singles)`.

### `hreflang` on Hungarian-only pages

- The default alternates now cover the concrete pages of a dynamic `huOnly` node too (`pathLocales` in
  `src/lib/site-map.ts`): they name no English address.
- The site no longer sends the `Link` response header with `hreflang` alternates. It named an English address on every
  page, Hungarian-only ones included. The pages' own `<link rel="alternate">` tags stay. A site's own page that has an
  English version but builds its metadata without `pageMetadata` should set `alternates.languages` itself.

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

**Self-hosters who keep their own `HeaderClient.tsx`** (a `merge=ours` file, so the update does not touch it): carry the
change over by hand if you want it. Import `isSingleLanguage` from `@/lib/site-map`, and replace
`egynyelvu.includes(canonical.replace(/(.)\/$/, '$1'))` with
`isSingleLanguage(canonical.replace(/(.)\/$/, '$1'), egynyelvu)`. Your header also needs the v0.14.15 line (see that
release's notes), or the list does not hold the `huOnly` nodes.

## v0.14.15

Patch release on v0.14.14. A page that exists only in Hungarian is now Hungarian-only everywhere a visitor or a search
engine meets it, and the update and setup texts call the `dev` branch what it is: the Studio branch.

### Hungarian-only code pages

- **A `huOnly` node of the site map is Hungarian-only on every surface.** The sitemap, `llms.txt`, the site search and
  the page's `hreflang` alternates list it in Hungarian only; before, they also advertised an English address that
  answered 404.
- **The header's language switch** leads from such a page to the English home page, the same way it already did for a
  store page with no English document. This is in the core's tenant header and in the preset's and the themes' headers.
- New helpers in `src/lib/site-map.ts`: `nodeLocales(node, locales)` and `huOnlyPaths(publishedElsewhere)`.

### The Studio branch

- The `studio-update` skill, the update guide, the update script's messages and the README call `dev` the Studio branch:
  the Studio runs on it at its own vercel.app address, so an update goes there first, and the Studio and the live site
  run the same core. `push --target preview` keeps its flag name.

### Self-host setup

- The `app` step's instructions and the troubleshooting entry name GitHub's „Confirm access” prompt (a passkey or a
  code). After it GitHub can answer „We didn't find an App Manifest for your request”, because the confirmation drops
  the form: run the step again, and the new address opens the Create page.

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

**Self-hosters who keep their own `Header.tsx`** (a `merge=ours` file, so the update does not touch it): carry the
language-switch change over by hand if you want it. In your header, import `huOnlyPaths` from `@/lib/site-map`, and add
`...(locale === 'hu' ? huOnlyPaths(masikon) : [])` to the list of single-language paths (the variable the core's header
calls `egynyelvu`). See `src/tenant/layout/components/Header.tsx` in this release for the three changed lines.

## v0.14.14

Minor release on v0.14.13. A person who builds their own things on the Studio gets more places to put them without
editing the core, so the next update still merges cleanly; and the self-host walk makes the person's own GitHub Apps
instead of asking for hand-made tokens.

### Tenant extension points

- **Redirects and rewrites from `src/tenant/extensions.ts`.** Optional `redirects` (`source`, `destination`,
  `permanent`, `why`) and `rewrites` (`source`, `destination`, `phase`, `why`) lists. The core appends them to its own
  tables, main host only. A rewrite stays on the same site; `phase: "beforeFiles"` lets it answer before a static file.
- **One validation for both.** `src/lib/tenant-routing.ts` refuses a source under a core-reserved prefix (`/api` other
  than `/api/tenant`, `/_next`, `/studio`, `/mcp`, …), a duplicate source, a missing `why`, an outside rewrite target, a
  loop, a chain and a row that can never fire. The build stops with the reason; `check:extensions` (BV10) reports it
  first.
- **Tenant npm packages.** The core declares one npm workspace, `tenant-deps`. A tenant that needs its own package writes
  `tenant-deps/package.json` (tenant-owned) and runs `npm install`; the core's `package.json` is never edited.
  `check:extensions` (BV11) refuses scripts, a non-private package, a dependency the core already declares, and a
  credential in a version spec. A missing `tenant-deps/` folder is fine.
- **Tenant field labels.** A tenant labels its own blocks' props in `messages/tenant/{hu,en}.json`
  (`studio.fieldLabel.<key>`); the Studio editor and `check:lap-szerkezet` H4 accept them.
- **`planSections` on the tenant API.** It takes an optional `humanTypes` list and is exported from
  `@/lib/tenant-api/shared`; the tenant API goes 2.1.0 → 2.2.0.
- **`redirectHuOnly` on a site-map node:** the `/en/` form of that node's redirect goes to the Hungarian target instead of
  a 404.
- **Core tests that assumed tenant content** (`nav-mentes` NM-EN, `elerhetoseg` RN-KL, the legacy header's go-live link
  test) now use paths reserved for the test, so `npm run check` passes in a real tenant tree.
- **The update names every red gate.** `update.mjs after` runs each gate of the check chain on its own and prints each red
  gate with its own failure lines.
- Docs for the person and their Claude: `docs/guide/extension-points.md`, the generated `docs/extension-points.md`, and
  `AGENTS.md`'s extension line.

### Self-host: the person's own GitHub Apps

- **The walk step `app` replaces `tokens`.** It creates two GitHub Apps from manifests, owned by the content repo's owner
  and installed on that repo only: a read App for Production and a write App for the Studio branch. The person confirms
  in the browser; the walk converts the code, refuses an installation that reaches any other repo, proves each App with
  the deployment probe, and only then writes `STUDIO_CONTENT_GITHUB_APP_ID`, `STUDIO_CONTENT_GITHUB_APP_KEY` and
  `STUDIO_OWN_LINE=true`.
- **The App transport asks for the scope its deployment needs** (read without `STUDIO_ENABLED`, write with it). A removed
  or uninstalled App counts as a rejected token: the public site keeps its last good render, and the Studio card names
  the `app` step.
- **No migration is forced.** A site set up with tokens keeps working, and `renew-token` stays for it. Running `app` on
  such a site moves it over and removes the token rows after the Apps are proven.
- The VPS route keeps the token step for now; its App route is a later change.
- The live proof of this step against a throwaway repository is still running at the time of this release.

### Configuration

- New env row `STUDIO_OWN_LINE` (own-line marker for an App-based self-host). The App rows
  `STUDIO_CONTENT_GITHUB_APP_ID` / `STUDIO_CONTENT_GITHUB_APP_KEY` are now valid on a self-host, beside the token.
  `selfhost:check` accepts either.

### Upgrade

Roll out as usual. Nothing to set by hand on an existing site.

## v0.14.13

Patch release on v0.14.12. The content store rides out GitHub's rate limits instead of reading them as a missing
permission, and a build reads far less from GitHub, so a large site (156 pages measured) builds again.

### Fix

- **A GitHub rate limit is not a scope refusal.** A 403 or 429 that carries `x-ratelimit-remaining: 0`, `retry-after`,
  or GitHub's secondary-limit text, and a GraphQL `RATE_LIMITED` error, now get their own message (primary or secondary
  limit, the token is valid, the way out). Before, a secondary limit was reported as a fine-grained token without access
  to the repository. A real refusal keeps the scope message.
- **Reads wait the limit out.** A read answered with a rate limit waits as GitHub says (`retry-after`, doubled per further
  attempt; until `x-ratelimit-reset` for a spent primary limit) and asks again: during `next build` up to 90 s per wait
  and 4 retries, at run time 5 s and 1 retry. A write is never repeated.
- **The transport holds back.** After a limit every request of that transport waits until GitHub's time is over, and at
  most 8 requests are in flight at once.
- **Fewer reads per build.** The public read cache reads the store at the head it already resolved, and the git store
  shares one tree read per commit and one read per document. Measured on a 52-page fixture: 285 requests before, 60 after.

### Configuration

- `NEXT_PHASE` is listed in `.env.example` as a platform row: Next sets it during `next build`, and the content store
  uses it to choose the longer build policy. Nothing to set by hand.

### Upgrade

No new setting, secret or stored data. Roll out as usual.

## v0.14.12

Patch release on v0.14.11. The newsletter's texts say only what was measured, in two more cold-read folds; the twelve
longest AI-surface tool descriptions are shorter, so wording fixes fit the `both` budget again; the shared Studio plugin
pin is 1.0.15.

### Change

- **Shorter tool descriptions.** The returns, when, cannot and next parts of the twelve longest tool descriptions
  (`cikk_blokk_ir`, `cikk_audit`, `cikk_letrehoz`, `audit_links`, `audit_ai_readiness`, `create_page`,
  `create_social_post`, `create_design_upload`, `studio_list_editors`, `edit_menu`, `set_brand_kit`, `get_page_layout`)
  say the same in fewer words, `hu` and `en` alike. No refusal rule and no two-phase instruction was dropped. The `both`
  AI-surface total went from 136,414 to 133,311 of 137,000 in the core after the newsletter folds below.
- **The newsletter says only what was measured** (cold reads 2 and 3):
  - "ready" means the settings are there and the key is saved; the provider's answer shows in the status tool's
    `provider` field, and a failed provider check is not a failed signup;
  - the contact-field next step offers the connector as an unconfirmed attempt and names the provider's own contact
    settings as the manual way;
  - a subscriber's removal claims only the block request the Studio sends, not what the provider does;
  - the key is held by the editor on a self-hosted site and by the operator on a hosted one;
  - the status tool sends open-measuring campaigns only to subscribers who consented to open tracking;
  - the signup's pending message promises no mail and names no list; the "too many" message covers the per-address
    daily limit as well as the per-IP minutes.
  Both catalogues (`hu`, `en`) changed together; tests NC-05 to NC-11 cover the new lines.
- **The shared Studio plugin pin is 1.0.15** (was 1.0.13 in v0.14.11; 1.0.14 was pinned on main in between). Both are
  live on the marketplace: 1.0.14 folds the second newsletter cold read's editor-side findings into the newsletter and
  regular-update skills; 1.0.15 adds the consent warning beside the newsletter's recipient choice.

### Bérlő-teendő

None.

### Függőség-változás

None.

## v0.14.11

Patch release on v0.14.10, the first public release after the opening. Article creation refuses an image line the same
way the block writer does; the newsletter's texts say what was measured and what the person may override; a newsletter
subscriber's removal is blocked, not deleted, everywhere; the unit tests clean up their temporary folders; the shared
Studio plugin pin is 1.0.13.

### Change

- **Article creation refuses image lines** (like the block writer). `cikk_letrehoz` no longer takes a Markdown image line
  into an article's text: it refuses with the same `image_text` message the block writer gives and names
  `add_article_image`, the one door that puts an image into an article.
- **The newsletter says what was measured.** The integrations panel's "ready" line now says the settings and the key are
  in place, and that the person's Claude checks in the newsletter status whether the provider accepts the key; it no
  longer claims the form works. A newsletter signup on a page has its own privacy-link refusal at publish, and the
  publish dialog's acknowledgement speaks of the missing link to the privacy notice. The signup tool's text says which
  publish gate the person may override and where. The integration tools and their refusals name the newsletter and what
  to ask Claude. Both catalogues (`hu`, `en`) changed together.
- **A subscriber's removal is blocked, not deleted**, in every text that describes it: the address is kept on the
  provider's block list, so a later signup does not bring it back unasked.
- **Two missing tests** of the newsletter's verify: a save with an unknown signup key is refused, and a page with only a
  newsletter signup renders.
- **The unit tests remove their temporary folders.** Each test run gets its own temporary root, removed at the end; a
  killed run's root is swept at the next launch after two hours. Every `node --test` script passes the global setup.
- **The shared Studio plugin pin is 1.0.13** (was 1.0.11 in v0.14.10; 1.0.12 was pinned on main in between). It is live
  on the marketplace: 1.0.12 adds the restart sentence after a plugin update and the Meta helper's site host on a
  self-installed site; 1.0.13 folds the newsletter cold read's editor-side findings into the newsletter and help skills.

### Bérlő-teendő

None.

### Függőség-változás

None.

## v0.14.10

Patch release on v0.14.9. Five findings of the self-install walk on 2026-12-04 are fixed in the documents and the setup
copy; a self-installed site can place an own image in an article and on its front page; the AI guide names where the
publish button is; the shared Studio plugin pin is 1.0.11.

### Change

- **The README says the editor plugin is on the public marketplace** (the self-install walk's finding 1). It said
  `aiplus-studio` was not there yet, while it is listed in `itlinekft/aiplus-plugins` and the `connect` step says so.
  The README now gives the same two ways to add it as `connect` does, in both languages.
- **Four lines of setup copy** (the self-install walk's findings 4, 5, 6 and 9): click the team's row when Vercel's
  „Allow Access” stays disabled; the two-factor page during the import can be put off; give a token's value on
  Vercel's Add form, because Edit shows it in plain text (the renewal removes the row and adds it again); the
  connector dialog's item is „Your own OAuth client”. The refusals about a wrong or unusable token now say to
  remove the row and add it again, not to edit it.
- **An own image goes into an article** (self-install walk). The new connector tool `add_article_image` puts one image
  already uploaded to the site into an article's draft, as its own block: first, after a named block, or in place of
  an image block. The alt text comes from the call or the image's own, and passes the same checks as `set_block_image`;
  an alt that would break the image line is refused, never rewritten. The live article does not change until it is
  published. The AI guide's article topic names the tool.
- **The base theme's front page has an image slot in its contact section** (self-install walk). A site rendered from the
  base theme (a self-installed site, or a hosted one with no design yet) can now place an own image there with
  `set_block_image`. The empty slot draws nothing and raises no empty-image warning. Hosted sites with their own design
  do not change.
- **The AI guide's publish answer says where „Publikálás…” is** (`studio-ai-guide`, fifth cold read N13, N15): in the
  bar fixed to the bottom of the Studio pane, beside save and go-live. Its menu step leads with the pane route, and
  says the agent view has no „Menü” tab. Both catalogues (`hu`, `en`) changed together. `studio-ai-guide` is archived.
- **TROUBLESHOOTING.md keeps K-9** (form mail not set up): the entry is now in the generator's source, so a
  regeneration no longer drops it. The file itself is unchanged.
- **The shared Studio plugin pin is 1.0.11** (was 1.0.8 in v0.14.9; 1.0.9 and 1.0.10 were pinned on main in between).
  It is live on the marketplace and carries the guide's step-by-step answer text and the article image path.

### Bérlő-teendő

None. The contact image slot is in the core preset only; a hosted tenant's own theme and layout are not touched.

### Függőség-változás

None.

## v0.14.9

Patch release on v0.14.8. The AI guide's publish answer says that a saved menu is live at once. The shared Studio
plugin pin stays 1.0.8.

### Change

- **The AI guide says a saved menu is live at once** (`studio-ai-guide` 9.6). The publish topic's menu step and its
  live line now say what the menu topic already said: a menu saved with „Menü mentése” is live without „Élesítés”, and
  a link to a page that is still hidden appears only after that page goes live. Before, the publish steps could leave
  the editor thinking the menu waited for the go-live button too. Both catalogues (`hu`, `en`) changed together, and a
  test keeps the publish and the menu answers from disagreeing.
- **The shared Studio plugin pin stays 1.0.8.** The next shared plugin (1.0.9, the guide's step-by-step answer text)
  is built but not yet published, so it is not pinned here.

### Bérlő-teendő

None. The change is the core's own catalogue text and a test; no tenant file changes.

### Függőség-változás

None.

## v0.14.8

Patch release on v0.14.7. A site can collect newsletter signups into the person's own Brevo list, the AI guide names
the newsletter skill, a connector saved with a Studio page's address reaches the MCP route, and the shared Studio plugin
carries its release stamp. The shared Studio plugin pin moves to 1.0.8.

### Change

- **Self-hosting: the contact form's mail settings are named.** The setup walk, the README and the server guide say that
  the form needs `STUDIO_URLAP_RESEND_KEY`, `STUDIO_URLAP_CIMZETT` and `STUDIO_URLAP_FELADO` (a Resend account and a
  verified domain); until then the visitor reads that the message was not sent. On the Vercel path `resume` and `golive`
  name the missing ones once a page carries a form.
- **Newsletter signup on the contact block (`studio-newsletter`).** A contact block may carry a signup form; the
  visitor ticks the required consent, and `POST /api/newsletter/` hands the address to the person's own Brevo list
  (double opt-in by default) through one adapter, storing nothing. The module is set with `set_integration` (module
  `newsletter`; the key is the environment secret `STUDIO_NEWSLETTER_API_KEY`). A page with a signup is published only
  while the module is ready and the signup has its privacy link. Three Studio tools: `studio_get_newsletter_status`,
  `studio_set_newsletter_signup`, `studio_remove_newsletter_subscriber`. The tenant API is 2.1.0 (added
  `components/NewsletterSignup`).
- **The AI guide's newsletter row names the `hirlevel` skill** (editor patch 0148, in the shared plugin 1.0.8): the
  ask, the steps and the live texts cover the campaign draft and say that nothing is sent without the editor.
- **A connector saved with a Studio page's address reaches the MCP route.** An MCP request (one that accepts
  `text/event-stream`, not `text/html`) to `/`, `/studio`, `/studio/` or `/studio/belepes` is rewritten to
  `/api/studio/mcp/`; a browser's page load or form post is unchanged. Before, such a connector finished sign-in and
  then looped on "couldn't finish connecting".
- **The shared plugin carries its release stamp** (family rule C5 rule 10): the staged `plugin.json` description starts
  with `v<version> · <date> <hour>`, the pin records `released`, and `plugin_verzio` answers with the version and the
  stamp.
- **The shared Studio plugin pin is 1.0.8** (1.0.7 and 1.0.8 live on the marketplace, read back).

### Bérlő-teendő

None required. A tenant whose own layout copy predates the newsletter renders no signup form for a stored signup until
a patch or a design run brings the new files; nothing breaks. The newsletter needs the person's Brevo key in
`STUDIO_NEWSLETTER_API_KEY` before a signup page can be published.

### Függőség-változás

None.

## v0.14.7

Patch release on v0.14.6. A lapsed content token no longer takes the site down, the article audit reads the site's own
rule lists, a picture block can take a map without a developer, the upload tools answer with data only, the
self-install seed carries the rule set, and the AI guide's publish steps lead with the pane. The shared Studio plugin
pin stays 1.0.6.

### Change

- **A lapsed content token keeps the last good site.** When the content repository refuses the site's token, the site
  keeps serving the content it last read instead of failing; `/api/health` answers 503 with `content_token_rejected`,
  and the Studio's agent overview names the lapsed token and its fix instead of an error page. A rate-limit refusal is
  not read as a lapsed token.
- **`cikk_audit` reports the site's own rule-list findings.** The audit reads the same rule lists as the save gate: a
  banned phrase is a warning, a named client is an error naming the field and a count, and unreadable rule lists stop
  the audit (fail closed). The matched text is never echoed. The writer context's score uses the same lists.
- **A kit picture block carries an empty map slot.** The lean kit's picture sample now has an empty `embed`, so a
  person adds a map to a picture block alone. An older kit copy ignores the field.
- **The upload tools answer with data only.** `create_design_upload` and `create_image_upload` return the upload
  address, the ticket, the limits and a short next step, with no shell command in the text; the upload procedure lives
  in the plugin's skill, which pins the origin.
- **The self-install seed carries the rule set** and the shared-plugin marker, so a self-hosted site starts with the
  same copy rules as a hosted one.
- **The connector page (`/mcp`) can be hidden or archived** like any other page.
- **The AI guide's publish steps lead with the pane.** The agent view shows the page's SEO title and description
  itself, the publish steps start from the Studio pane, and the live address is handed over as plain text.

### Bérlő-teendő

None. The plugin pin is unchanged (1.0.6); a site whose content token lapses keeps serving and shows the fix in the
agent overview.

### Függőség-változás

None.

## v0.14.6

Patch release on v0.14.5. The Studio's OAuth metadata now names the identity-assertion grant profile beside the
auto-connect grant, and the AI guide's publish steps put what the go-live checks need first. The shared Studio plugin
pin stays 1.0.5.

### Change

- **The OAuth metadata lists the ID-JAG grant profile.** On the pinned Studio origin,
  `/.well-known/oauth-authorization-server` now carries `authorization_grant_profiles_supported:
  ["urn:ietf:params:oauth:grant-profile:id-jag"]` next to the JWT bearer grant and the `ema_issuer:manage` scope. The
  MCP enterprise-managed authorization extension names this field as the way a client recognises a server that
  accepts identity assertions. Auto-connect stays **built and reviewed, Cowork proof pending**: whether Claude's
  express admin setup now shows its Connect button is the next measurement, not a result of this release.
- **The guide's publish steps put the go-live checks first.** `studio_get_guide`'s publish topic (`hu` and `en`) now
  lists the menu placement and the SEO title and description before "Publikálás…" and "Élesítés", since go-live
  refuses a page without them. The menu step names the "Menü" tab and "Menü mentése", and in the Cowork pane, where
  that tab is missing, the question and the menu plan. The SEO step tells the two pane links apart: "Teljes nézet ↗"
  opens the public page, "Studio a böngészőben ↗" opens the full Studio.
- **No "two separate steps" wording before a numbered list** in the guide; the announced count matches the list.

### Tenant action

None. Auto-connect stays off until an admin turns it on (v0.14.4's trusted-issuer setting, off by default); the
plugin pin is unchanged.

## v0.14.5

Patch release on v0.14.4. The shared Studio plugin pin moves to 1.0.5, a request to see a page opens it in Claude
Desktop's built-in browser first, the brand upload no longer hands Claude a shell command, and the auto-connect grant
that reads v0.14.4's trusted-issuer setting is in the core: built and reviewed, its Cowork proof still pending.

### Change

- **The shared Studio plugin pin is 1.0.5.** The Studio's plugin-version answer now expects `aiplus-studio` 1.0.5
  (live on the plugin marketplace). 1.0.5 carries the fixed brand upload step, the page-viewing rule below and the
  editor skills' description of the address-only connector and the auto-connect setup.
- **A request to see a page opens it in the built-in browser first.** The Studio's server instructions (`hu` and `en`)
  carry one sentence for it, so the rule holds even when the request loads no skill.
- **`create_brand_upload` returns data only.** Its answer carries the upload address and the ticket, no shell command;
  the plugin's brand skill makes the upload as a fixed step pinned to the Studio's own https host.
- **Auto-connect: built and reviewed, Cowork proof pending.** Nothing here has been measured to work in Claude yet,
  and it stays off until an admin turns it on (v0.14.4's trusted-issuer setting, off by default).
  - The JWT bearer grant: an identity assertion issued by a trusted Claude issuer is exchanged for a one-hour Studio
    access token for the editor whose address it names. Every check that needs no store runs first; replays are
    refused from a ledger of seen token ids; the address is matched by ASCII case only; the grant has a per-IP brake
    (an IPv6 address counted by its /64) and an address-keyed brake capped at 10,000 live keys, answered with 429 and
    `Retry-After`. The sign-in brakes stay uncapped.
  - Express admin setup: an admin approves a setup in Claude (scope `ema_issuer:manage`, admin approver only); the
    setup code yields only a 300-second setup token, and `PUT /api/studio/oauth/ema-issuer/` records that token
    first, then sets the trusted issuers and turns auto-connect on. The setup endpoint reads its body only after the
    origin pin and the token pass (4 KB, 5 seconds). The consent page warns to approve only a setup the admin started.
  - `studio_set_auto_connect` over MCP can only narrow the setting (turn it off, remove an issuer); widening it is done
    in the Studio's editors panel, whose auto-connect row now shows when and by whom it was last changed.
  - The interactive sign-in answers the same with auto-connect on or off.
  - The console shows an auto-connect line, and the grant writes its own audit codes. The VPS README describes the
    setup, with a stub-issuer proof.
  - The own-Vercel setup writes `STUDIO_PUBLIC_ORIGIN` (the Studio's dev alias), which the origin pin needs.

### Tenant action

None. Auto-connect stays off until an admin turns it on; the plugin pin is read by the Studio, and editors update
the plugin from the marketplace as before.

### Dependency change

- `jose` 6.2.18 (pinned), for the signature check of the JWT bearer grant.

## v0.14.4

Patch release on v0.14.3. Claude can add the Studio connector from its address alone, the shared Studio plugin pin
moves to 1.0.3, the trusted-issuer setting for auto-connect is prepared (not active yet), and the AI guide's publish
steps are corrected.

### Change

- **The shared Studio plugin pin is 1.0.3.** The Studio's plugin-version answer now expects `aiplus-studio` 1.0.3,
  the release that opens Studio pages in Claude Desktop's built-in browser (the `browserHint` of v0.14.3).
- **The Studio connector is added with its address only.** The authorization server accepts Claude's Client ID
  Metadata Document as the client: an editor adds the Studio connector in Claude by its address, with no client ID
  typed. Only Claude's own metadata document address is accepted, from a closed list in the code. The fetch is bounded:
  https on claude.ai only, no redirect followed, 5 seconds, 64 KB, one fetch in flight per address, a refusal
  remembered for 30 seconds. The typed clients (`STUDIO_OAUTH_CLIENTS`) work as before. The consent page names the
  client "Claude". The metadata at `/.well-known/oauth-authorization-server` now advertises
  `client_id_metadata_document_supported` and `authorization_response_iss_parameter_supported`, and the sign-in
  redirect carries `iss` (RFC 9207).
- **The trusted-issuer setting for auto-connect is prepared, not active.** An admin can list up to five Claude
  issuers that may later connect the Studio without a sign-in (`studio/auto-connect.json`; MCP tools
  `studio_get_auto_connect` and `studio_set_auto_connect`; the Auto-connect row in the editors panel). It is off by
  default, only a person with `editors.manage` writes it, and turning it on needs a pinned origin. **Nothing uses the
  setting yet:** the grant that reads it comes in a later release, so in this release it changes no sign-in.
- **The AI guide's publish steps are corrected.** The guide now says that the SEO title and description are set on
  the page's SEO tab in the Studio opened in the browser (the Cowork side pane has no tab row), that "Publikálás…"
  can be pressed only with a saved draft and no unsaved change, and that "Élesítés" alone is enough only for a hidden
  page whose published version has its SEO in every language.

### Tenant action

None. The trusted-issuer setting stays off until an admin turns it on, and it has no effect in this release.

### Dependency change

None.

## v0.14.3

Javító kiadás a v0.14.2-höz. A Studio lapjai a Claude Desktop beépített böngészőjében nyílnak meg, a belépő link
kérése után pedig látszik, hogy a link elment.

### Változás

- **A Studio lapjai a Claude Desktopban nyílnak meg.** Ha egy Studio-eszköz válasza a Studio vagy az oldal egy lapjára
  hivatkozik, a válaszban egy `browserHint` mező is érkezik. Ez megkéri a Claude-ot, hogy a lapot a Claude Desktop
  beépített böngészőjében nyissa meg, ne a gép saját böngészőjében. A mondat a beállított nyelven jön, és csak a válasz
  tartalmában van, az eszközök leírásában nem. A bővítmény oldali rész külön érkezik, az `aiplus-studio`
  bővítmény 1.0.3-as kiadásában: ott a skillek is ezt mondják, és maguk nyitják meg a Studio lapját.
- **A belépő link kérése után megjelenik, hogy a link elment.** Eddig a belépő lapon a gomb megnyomása után semmi nem
  látszott, ezért volt, aki többször is megnyomta, és több levelet kapott. Most a lap kiírja, hogy a link elment. A
  válasz minden címre ugyanaz, így továbbra sem derül ki belőle, hogy egy cím szerkesztőé-e.
- **A közös bővítmény átnézésének javításai:**
  - A szabálylista bejegyzésében a láthatatlan karakterek ugyanúgy tiltottak, mint a cikkekben. Ilyen például a
    feltételes elválasztó.
  - A `studio/plugin.json` fájlt a tartalomíró út nem írhatja.
  - Az ügyfélnevek figyelése a széles írásjeleket és az összevont betűket is felismeri.
  - A képek helyettesítő szövegét is figyeli az ügyfélnév-ellenőrzés.
  - A szabálylista-bővítés és a skill-kiegészítés eszköze mostantól módosító eszközként jelöli magát.
- A közös Studio-bővítmény rögzített verziója marad 1.0.2.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.14.2

Útmutató-kiadás a v0.14.1-hez. A Studio mostantól maga el tudja mondani a Claude-nak, mit tud és hogyan megy egy
feladat, a fejlesztő Claude-ja pedig egy rövid leírást kap a mag mellé. A kiadás a saját gépes telepítés próbájának
kilenc észrevételét is javítja.

### Változás

- **Új eszköz: `studio_get_guide`.** Csak olvas. Téma nélkül a Studio funkcióinak listáját adja, egy funkció nevével
  annak lépéseit: melyik eszköz és melyik Studio-gomb kell hozzá. A válasz nyelve a beállított nyelv. Ismeretlen
  témára a választható témákat sorolja fel.
- **A mag hozza a fejlesztő Claude-jának szóló leírást.** Az `AGENTS.md` és a `docs/guide/` mappa a maggal együtt
  érkezik: a parancsok, a szabályok, amelyektől nem lehet eltérni, és nyolc témalap angolul. A
  `docs/guide/functions.md` a funkciólistából készül, és az új `check:guide` kapu figyeli, hogy egyezzen vele.
- **A `.claude/CLAUDE.md` fájlt a kiadás írja.** Ugyanúgy, mint a `README.md`-t és a `START.md`-t: minden kiadásban
  ugyanaz, és az `AGENTS.md`-t tölti be. A fejlesztő saját utasításai a tár gyökerében lévő `CLAUDE.md`-be valók. Ilyen
  fájlt egyik kiadás sem hoz, ezért a frissítés soha nem nyúl hozzá.
- **A saját gépes telepítés lépései pontosabbak.** A telepítési próba kilenc észrevételét javítja:
  - A Vercel tárhely-űrlapjánál az olvasás-írás kapcsoló alapból ki van kapcsolva, és a név legfeljebb 32 karakter. A
    kulcsok űrlapján van egy Típus választó és egy Környezetek lista, az Esc pedig elvetést kérdez.
  - Az MSI 1625-ös hiba akkor jön, ha a Windows engedélykérő ablakában Nem-et nyomtak. A hibaelhárító szerint ilyenkor
    újra kell futtatni, és Igen-t nyomni.
  - Az élesítés előtti lista megmondja, melyik fülön és lapon javítható egy mező, nem a mező útvonalát írja ki.
  - A lapok szöveges mezőit egyelőre a Studio szerkesztője írja, és a lépés ezt most ki is mondja.
  - A kezdő tartalom `/mcp` lapja megmarad. A lépés szerint ezt is át kell írni, mint a többit.
  - A kezdő tartalom nem hoz mintacikket olyan nyelven, amely nincs az oldalon.
  - Az oldal lépésénél megadott e-mail és telefonszám a cégadatokba is bekerül.
  - Adószámot a cégadatok csak vállalkozástól kérnek.
  - Egy egylapos oldal menüje maradhat üres, a fejléc Kapcsolat gombja elég. Csak a minta-menüpontot kell törölni.
- A közös Studio-bővítmény rögzített verziója 1.0.2. A bővítmény 1.0.2-es kiadása külön jelenik meg a
  bővítmény-piactéren.

### Bérlő-teendő

Nincs. Ha valaki a `.claude/CLAUDE.md`-be saját sorokat írt, tegye át őket a gyökér `CLAUDE.md`-be, mert ezt a fájlt
a frissítés felülírja.

### Függőség-változás

Nincs.

## v0.14.1

Javító kiadás a v0.14.0-hoz. A cikkek figyelt ügyfélneveinek listáját a Studio most úgy írja le, ahogy az ellenőrzés
valóban működik, és a menü jobban észreveszi, ha a Kapcsolat kétszer kerülne a fejlécbe.

### Változás

- A `nevesitett-ugyfelek` lista leírása és az új bejegyzés utáni figyelmeztetés eddig azt mondta, hogy a név ezután
  ügyfélként megnevezhető a cikkekben. Valójában fordítva van: a cikk-ellenőrzés figyeli a nevet, és amíg nem kerül a
  jóváhagyott hivatkozások közé, cikkben nem lehet ügyfélként megnevezni. A szöveg most ezt mondja, magyarul és
  angolul is.
- A menü tervezésekor a figyelmeztetés minden felső szintű menüpontot név és cím szerint megmutat, amelyik a Kapcsolat
  lapra vagy a kapcsolat-szakaszra visz, ha a fejlécben Kapcsolat gomb is van. Eddig csak egy újonnan beszúrt,
  pontosan `/kapcsolat` vagy `/#kapcsolat` című menüpontnál szólt. Most a felső szintre mozgatott, átnevezett vagy
  `#`-es címre mutató menüpontot, és a menüben már meglévő ismétlést is észreveszi.
- Az élesítés előtti ellenőrzés tanácsként jelzi, ha a menü felső szintjén ilyen menüpont van. Az élesítést ez nem
  állítja meg.
- A közös Studio-bővítmény rögzített verziója 1.0.1.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.14.0

Átnevező kiadás. A Studio nyílt kiadása óta a bérlői bővítés szerződése nyilvános: aki a magra saját kódot
tesz, annak a neveket a saját tárjába kell írnia, és egy későbbi átnevezés minden külső bővítést eltörne.
Ezért a v0.14 a szerződés minden nevét angolra váltja, és egy kiadásig a régi magyar neveket is olvassa.
A tárolt oldalak, a korábbi verziók és egy kívülről hívott `/api/berlo` cím működnek tovább.

### Változás

- **A bővítési manifest `src/tenant/extensions.ts`.** Az eddigi `src/tenant/bovitmenyek.ts` helyett az
  export neve `extensions`, a típusé `TenantExtensions`, és a kulcsok angolok: `blockTypes`, `templates`,
  `pages`, `endpoints`, `gates`, `skills`, `helpers`, `integrations`, `hosts`. A téma `tema.ts`-ében a
  `berlo.blokkTipusok` ugyanígy `blockTypes`. A blokk-típusok és a sablon-kulcsok előtagja `tenant-`
  (például `tenant-galeria`), nem `berlo-`.
- **A bérlői API 2.0.0: `@/lib/tenant-api`.** Az eddigi `src/lib/berlo-api` helyett az importok innen
  jönnek (`index`, `shared`, `gate`, `components/`), csak angol nevekkel (`companyDetails`, `formFields`,
  `readTenantExtensions`, …), a `TENANT_API_VERSION` `2.0.0`, és a felületlistája a `surface.json`. A
  verziószám azért lép nagyot (major), mert a nevek, amelyeket a bérlő kódja importál, mind változtak.
- **Új otthonok.** Az oldal-csoport `(berlo)` → `(tenant)`, a végpontoké `api/berlo` → `api/tenant` (a
  címük `/api/tenant/*`), a kapuké `scripts/berlo/kapuk` → `scripts/tenant-gates`, a szerkesztői skilleké
  `plugin-berlo` → `plugin-tenant`, a szöveg-katalógusoké `messages/berlo` → `messages/tenant`. A
  tulajdon-fájl `tulajdon.json` helyett `ownership.json`, angol kulcsokkal (`core`, `tenant`, `tenantApi`,
  …). A generált bővítési lap `docs/bovitesi-pontok.md` helyett `docs/extension-points.md`.
- **A bérlői npm parancsok új neveken futnak.** `tenant:init`, `tenant:brand`, `tenant:catalogue`,
  `tenant:import-store`, `tenant:extensions`, `tenant:snapshot`, `check:extensions`, `check:tenant`. Az
  újak közé jön `tenant:migrate-names`, ami egyetlen parancsban viszi át a bérlő tárát az új nevekre: a
  fájlokat, a manifest kulcsait, a `tenant-` előtagot a kijelentett típusokon, az API-importokat, az
  otthonokat és a `.gitattributes` sorait. Szennyezett tárra nem fut, és másodszor már nem változtat
  semmit.
- **A tárolt tartalom a réginek olvasható marad.** Ahol egy tárolt oldal `berlo-`-s blokk-típust vagy
  sablont visel, olvasáskor — a korábbi verziókon és a visszaállításon át is — új névre fordul, és minden
  írás már `tenant-` nevet tárol. Ez az olvasás nem múlik el a v0.15-ben; egy későbbi nagy kiadás dönt
  róla.
- **A kapu az átnevezést is ellenőrzi.** A `check:extensions` már az első, csak a fájlrendszert néző
  ellenőrzésén leáll, ha a tárban fájl áll a régi magyar úton, és egy mondatban megadja a
  `npm run tenant:migrate-names` parancsot.

### Bérlő-teendő

Igen: ez a kiadás a bérlő-réteget is átírja, és a migráció nélkül a tár nem fordul.

Saját gépen frissítő bérlő lépései:

1. merge átnevezés-felismerés nélkül: `git merge -s recursive -X no-renames <tag>`;
2. minden „deleted by them" (nálam módosított, náluk törölt) ütközésnél maradjon a saját fájl:
   `git add <fájl>`; más ütközés a megszokott módon, aztán a merge lezárása (`git commit`);
3. `npm run tenant:migrate-names`, átnézés (`git diff`), commit;
4. `npm run check` és `npm run build` — mindkettőnek át kell mennie.

Aki v0.14.0-ból indul friss telepítéssel („töltsd le, csináld"), csak az új neveket látja; a migráció
neki nem kell. A tárolt bérlőknél a frissítést végző walk ezeket a lépéseket magától végzi: a merge-nél
megtartja a bérlő saját fájlját, aztán lefuttatja a migrációt, és azt külön commitba teszi.

### Ami a v0.14-ben még a régi nevén működik

| Régi név | Mit tesz a v0.14 | Eltávolítás |
|---|---|---|
| `@/lib/berlo-api` importok (`/kozos`, `/kapu`, `/komponens/*` is) | a régi fájlok az új API-t adják a régi neveken; a `check:mag` minden ilyet figyelmeztet, és megnevezi a migráció parancsát | v0.15 |
| `berlo:init`, `berlo:arculat`, `berlo:katalogus`, `berlo:import-tar`, `berlo:bovitmenyek`, `berlo:snapshot`, `check:berlo`, `check:bovitmenyek` | lefuttatják az új parancsot, és egy sorban kiírják az új nevet | v0.15 |
| `/api/berlo/<út>` | minden hoszton `/api/tenant/<út>`-ra íródik át (`next.config.ts`), hogy egy kívülről hívó (webhook) működjön tovább | v0.15 |
| `plugin-berlo/skills` | akkor is olvasva, ha csak ez a mappa létezik (a bérlői skillek otthona) | v0.15 |
| a design-futtatás által írt nevek | új nevek, ha a tárban megvan a `src/tenant/extensions.ts`; régiek egyébként | v0.15 |
| `berlo-` típusok és sablon-kulcsok a tárolt tartalomban | olvasáskor új névre fordulnak, az írás már újat tárol | marad; egy későbbi nagy kiadás dönt róla |

A manifest régi fájlútvonala és régi kulcsai nem kapnak ilyen utat: a fordítás `satisfies` ellenőrzése és
a statikus import miatt a tár a migráció nélkül nem fordul. Ilyenkor a kapu (lásd fenn) mondja meg a
parancsot. A kompatibilitási sorok a v0.15-ben eltávolítandók.

### Függőség-változás

Nincs.

## v0.13.31

A meghívott szerkesztő a levélben kapott belépő linkkel be tud lépni a Studióba, jelszó nélkül, és ezzel a meghívása is
elfogadottá válik. A levélben a link mellett egy rövid kód is van, ha a linket másik böngészőben nyitnád meg.

### Változás

- A belépő link a még meghívott állapotú szerkesztőt is belépteti, és aktívvá teszi. Eddig a link után a Studio szó
  nélkül visszavitt a belépő oldalra.
- A belépő levélben egy 8 karakteres, egyszer használható kód is érkezik. A belépő oldalon beírható, ugyanúgy 10 percig
  érvényes, mint a link.
- Ha a belépés mégsem sikerül, a belépő oldal ezt kiírja.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.30

Ha Claude a menübe a kapcsolat-lapra mutató pontot tervezne, a menü-terv figyelmeztet, hogy a fejlécben már van
Kapcsolat gomb, így a Kapcsolat kétszer jelenne meg.

### Változás

- A menü-terv új figyelmeztetése: a fejléc felső szintjére tett, a kapcsolat-lapra vagy a kapcsolat-szakaszra mutató
  menüpontnál jelzi, hogy ez a pont a meglévő gomb mellett másodszor jelenne meg.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.29

Három apróság a kiadási bemutató felvételéről. Claude már nem ajánlja fel, hogy az adószám üresen maradjon, a fejlécben
csak egyszer szerepel a „Kapcsolat”, és a kapcsolat-lap bevezetője nem ígér űrlapot, ha a lapon nincs.

### Változás

- Az adószám mezőjének leírása kimondja, hogy nem törölhető, mert a céges oldal mutatja. Az élesítés figyelmeztetése is
  megmondja, hogy az adószámot nem lehet üresen hagyni.
- Ha a menüben már van egy pont a kapcsolat-lapra, a fejléc nem tesz mellé egy második „Kapcsolat” gombot. Ha a
  dizájnnak saját gombfelirata van, például „Kérj ajánlatot”, a gomb marad.
- Claude a kapcsolat-lap bevezetőjében csak akkor ír űrlapról, ha a lapon tényleg van űrlap.
- A sikeres belépési levél a naplóban tájékoztató sor lett, nem figyelmeztetés.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.28

A saját üzemeltetés leírása pontosabb lett. Linuxon ugyanazok a telepítési sorok szerepelnek mindenhol, és a leírás
elmondja, hogy a tartalom-tokeneket évente meg kell újítani.

### Változás

- A hibaelhárítási leírás Linuxon ugyanazokat a telepítési sorokat adja, mint a beállítás leírása és Claude.
- A leírásban új rész szól arról, hogy a beállításkor készült két tartalom-token egy év után lejár, és hogyan kérd meg
  Claude-ot a megújításukra.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.27

A Studio panel magától frissül, ha Claude a beszélgetésben visszaállít egy lapot, és a saját üzemeltetés beállítása
egyszerűbb lett.

### Változás

- Ha Claude a beszélgetésben visszaállítja egy lap korábbi változatát, a Studio panel kattintás nélkül mutatja az új
  állapotot, és az előnézet is frissül.
- Aki maga üzemelteti az oldalát, a leírásban az elején megtalálja, mi kell a beállításhoz és honnan töltse le, és
  egyetlen sorral klónozhatja a tárat. Claude egy igen után maga telepíti a hiányzó Node, git és gh programot, és
  megmondja, mikor kell újraindítani a Claude alkalmazást.
- Az első élesítés előtt a beállítás rákérdez a telefonszámra és az adószámra, vagy kiveszi a mintaértékeket. A cikkek
  keretében maradt mintaszöveget az élesítés ellenőrzése is megnevezi.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.26

A Studio szerkesztését már semmilyen előfizetési vagy licencállapot nem zárja le, és Claude új lapnál szól az időzítésről.

### Változás

- A szerkesztő akkor is ment és publikál, ha az előfizetés díja késik. A Studióban nincs többé előfizetési zár és
  licencellenőrzés. Az általunk üzemeltetett oldalaknál a fizetési emlékeztetők maradnak, és tartós nemfizetésnél a
  30. napon az oldal leáll. Ez a tárhely ügye, nem a szerkesztőé. Aki maga üzemelteti az oldalát, annak nem kell
  hozzá fiók és regisztráció sem.
- Ha Claude új lapot készít, megmondja, hogy a lap egy megadott időpontban is megjelenhet, például egy kampány
  indulásakor.
- Claude csak akkor nyitja meg a Studio panelt, ha a munkához tényleg kell, és ha be kell lépni, előbb elmondja,
  miért.
- A kiadások után nem jönnek többé figyelmeztető levelek a Verceltől egy le nem futott frissítésről. Ezt az oldal
  tárában egy új beállítás rendezi, amelyet a kiadás maga tesz fel.
- Belső javítás a nyilvános kiadás előtt: átneveztünk egy belső változót az oldal előzményeinél.

### Bérlő-teendő

Nincs. A szerkesztő pluginjának új változata a kiadással együtt érkezik.

### Függőség-változás

Nincs.

## v0.13.25

A visszaállítás után Claude a valódi állapotot mondja el, nem azt, amire a beszélgetésből emlékszik.

### Változás

- Az oldal visszaállítása után Claude felsorolja, mi változott, és mindegyiknél megmondja, hogy az élő oldalt, egy
  piszkozatot vagy az archívumot érinti. Ha közben a Studio panelen publikáltál, Claude ezt is helyesen írja le: a
  közzétett címet nem nevezi piszkozatnak.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.24

A visszaállítás terve most egyértelműen megmondja, mi változik az élő oldalon.

### Változás

- Ha Claude az egész oldal visszaállítását tervezi, a változásokat aszerint sorolja fel, hogy az élő oldalt, egy
  piszkozatot vagy az archívumot érintik. Egy közzétett címet így nem nevez piszkozatnak.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.23

Claude tudja az oldal nyilvános címét, és a visszaállítás terve megmondja, mi élő és mi piszkozat.

### Változás

- A Studio kapcsolata most megadja Claude-nak az oldal nyilvános címét. Posztba és linkbe ezt írja, nem a Studio
  címét.
- Ha azt kéred, hogy egy szabály ezentúl minden posztra és a kollégáidnál is érvényes legyen, Claude a Studióba menti,
  nem egy helyi fájlba.
- Az egész oldal visszaállításának terve dokumentumonként jelzi, hogy az élő oldalt, egy piszkozatot vagy az archívumot
  érinti. Így Claude nem keveri össze a közzétett változást a piszkozattal.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.22

A dizájnnal készült oldalak is megkapják a blokkok későbbi javításait, a képeket is kisebb méretben.

### Változás

- A dizájnnal készült oldalakon a blokkok kódja eddig a dizájn napján maradt. Ha ezt a kódot azóta senki nem
  módosította, a frissítés most lecseréli a mostani változatra. Így a képek telefonon kisebb, gyorsabban betöltődő
  méretben jönnek. A kézzel módosított blokk-kód marad, ahogy van.
- Ha a kép kért helyén már van egy üres képhely, Claude oda teszi a képet. Új képblokkot csak akkor vesz fel, ha
  ott nincs képhely, vagy ha külön képet kérsz.
- Ha a dizájn előnézete mellé kézzel is került egy összevonás, az új kinézet így is elvethető.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.21

Új blokk akkor is felvehető, ha az oldalon még nincs belőle egy sem.

### Változás

- Ha azt kéred Claude-tól, hogy tegyen egy képet, idézetet, számokat vagy táblázatot egy lapra, és ilyen blokk még
  sehol nincs az oldalon, Claude most akkor is fel tudja venni. Az új blokk üresen érkezik, nem egy másik lap
  szövegével, így semmi nem kerül ki véletlenül. Claude kitölti, vagy ha mégsem kell, leveszi.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.20

Saját írási szabályok a skillekhez, a Search Console kártya a Cowork panelen, és két javítás a mentéshez és a kinézet elvetéséhez.

### Változás

- Saját írási szabályok. Elmondhatod Claude-nak, hogy egy feladatnál mire figyeljen ezentúl, például: „a posztok végére
  mindig tedd oda a webcímet”. Claude megmutatja, mit ment el, és csak a te igened után menti. A szabály az oldalnál
  marad, így minden szerkesztő Claude-ja követi, és nem kell hozzá új plugint telepíteni.
- A Search Console állapota a Cowork panel áttekintésében is látszik.
- Ha egy nagyon nagy oldal mentése nem fér bele egy lépésbe, a Studio ezt egyértelműen megmondja, és nem ment fél
  oldalt.
- Ha egy elvetett új kinézetet a rendszer nem tud visszaállítani, mert közben kézi változás került az előnézetre, a
  munka hibával lezárul, és nem akasztja meg a következő kinézetet. Az ITLine kap egy pontos teendőt.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.19

Három új funkció: mentés az egész oldalról és visszaállítás, kisebb képméretek a telefonra, és egy várakozó új kinézet elvetése.

### Változás

- Mentés az egész oldalról. Megkérheted Claude-ot, hogy névvel mentse el az oldal mostani állapotát, például egy nagyobb
  átalakítás előtt. Később vissza is állíthatja erre a mentésre. A visszaállítás előtt Claude megmutatja, mi fog
  változni, és csak a te igened után lép. A visszaállítás előtti állapotot is elmenti, így azt is vissza lehet hozni.
- Kisebb képek a telefonra. A feltöltött fotóból az oldal maga készít kisebb méreteket, és a látogató gépe a neki
  megfelelőt tölti le. Az oldal így gyorsabban jelenik meg telefonon. Az eredeti képet érdemes feltölteni, nem kell
  előtte kicsinyíteni.
- Új kinézet elvetése. Ha egy új kinézet előnézeten vár, és mégsem kell, a Kinézet panelen az „Elvetem az új
  kinézetet…” gombbal elvetheted. Előbb megmutatja, mi tűnik el, és csak a te igened után teszi vissza az előnézetet a
  mostani élő kinézetre.

### Bérlő-teendő

Nincs.

### Függőség-változás

- Új függőség: `sharp` (a kisebb képméretek elkészítéséhez).

## v0.13.18

Javító kiadás: a látogatottság-mérés akkor is bekapcsolható, ha az adatkezelési tájékoztató nem a /jogi címen van.

### Változás

- A Google Analytics bekapcsolása eddig csak akkor ment, ha az oldalon a /jogi lap ki volt téve. Most a Studio
  elfogadja a saját adatkezelési lapot is (/adatkezeles, /adatkezelesi-tajekoztato, /adatvedelem), és a sütisáv is
  erre a lapra mutat. Ha egyik sincs kint, Claude megmondja, melyik címek közül kell egyet kitenni.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.17

Javító kiadás: Claude nem talál ki okot, ha egy lap nem látható vagy nincs időzítve.

### Változás

- A lapok listájában minden nem látható lap mellett ott van, mi történt vele utoljára, és mikor: például hogy a
  szerkesztő időzítette, majd elrejtette. Claude ezt adja tovább, ha megkérdezed, mi van időzítve vagy miért nem
  látszik egy lap. Korábban ilyenkor néha kitalált egy okot, például hogy az időzítés nem lett elmentve.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.16

Javító kiadás: egy oldal építése nem áll meg, ha a GitHub egy pillanatra nem válaszol.

### Változás

- Az oldal felépítésekor a Studio a GitHubról olvassa a tartalmat. Ha a GitHub egy olvasásra átmeneti hibát ad, a
  Studio most kétszer újrapróbálja, és az építés tovább megy. Írást sosem ismétel meg. Korábban egy ilyen hiba
  megállította a kiadást, és kézzel kellett újraindítani.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.15

Javító kiadás: Claude nem talál ki okot, ha egy lap hiányzik az időzítettek közül.

### Változás

- Ha megkérdezed, mi van időzítve, és egy lapot a panelen közben elrejtettél vagy archiváltál, Claude már nem azt
  mondja, hogy nem nyomtad meg az Időzítés gombot. Megnézi a lap előzményeit, vagy megkérdez.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.14

Javító kiadás: egy oldal építése nem akad el azon, ha a gyorsítótár egyszer rossz adatot ad vissza.

### Változás

- Az oldal felépítésekor a tartalom egy gyorsítótárból jön. Ha onnan egyszer hibás bejegyzés érkezik, a Studio most
  közvetlenül a tartalomtárból olvas, és az építés tovább megy. Korábban egy ilyen eset az egész kiadást megállította,
  és csak egy újabb indítás vitte át.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.13

Javító kiadás: a közzétételi jog nélküli szerkesztő nem kap olyan gombot, amit nem nyomhat meg, és a meghívó link
másolása a Cowork panelen is visszajelez.

### Változás

- A szerkesztő szerepű kolléga a panelen menthet draftot, de a Publikálás…, az Élesítés, az Időzítés, az Elvetés…, az
  Elrejtés… és az Archiválás… gomb nála szürke. Ha fölé viszi az egeret, ezt olvassa: „Publikálni, élesíteni, elrejteni,
  archiválni és draftot elvetni a közzétételi joggal rendelkező szerkesztő tud.” Korábban a gomb működni látszott, és
  egy hibakódot írt ki.
- A „Link másolása” gomb a Cowork panelen is a régebbi másolási módot próbálja először. Ha az sem megy, két másodperc
  után kiírja, hogy nem sikerült, és hogyan viheted ki a linket. Korábban a gomb ilyenkor semmit nem írt ki.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.12

Javító kiadás: a Studio panelje nem írja vissza egy oldal régebbi állapotát, és egy csak címkéket érintő cikkdraft is
változásnak számít.

### Változás

- Ha Claude a csevegésből vagy te a panelen gyorsan egymás után mentesz egy oldalt, a panel már nem menti vissza egy
  korábbi állapotát. Egy galériából kivett kép így kint marad, a következő mentés nem hozza vissza.
- Ha a panelen mentetlen módosításod van, a Publikálás… gomb nem indul el, és azt írja: „Előbb mentsd a
  változásaidat: a Publikálás… a mentett draftot viszi ki.” Mentés után a gomb újra működik.
- Ha Claude a csevegésből a nyitott oldalba ír, miközben a panelen mentetlen munkád van, a panel megtartja a
  munkádat, és nem tölti újra fölötte az oldalt.
- Ha egy cikk draftjában csak a címkék változtak, a publikálás listája ezt változásként mutatja, és a cikknézet is
  frissül. Korábban a Publikálás… ablaka ilyenkor azt írta, hogy „Nincs különbség”.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.11

Javító kiadás: a cikknézet is követi, amit Claude a csevegésből ír, és a telefonszám üresen is menthető.

### Változás

- Ha Claude a csevegésből ír egy cikkbe, és visszatérsz a Studio paneljére, a cikknézet frissül. A Publikálás… gomb
  így kézi újratöltés nélkül is elérhető.
- Egy magyar cikk draftja a panelen „draft: hu”, nem „draft: en”. Az elvetés kérdése is a cikk nyelvét nevezi meg.
- Ha egy cégnek nincs nyilvános telefonszáma, Claude üresen mentheti el. Az oldalon nem lesz telefon, és az élesítés
  ellenőrzése nem kéri tovább. Az adószám továbbra is kötelező.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.10

Javító kiadás: a v0.13.9 változásai, egy rövidebb eszközszöveggel, hogy az oldalak ellenőrzése átengedje.

### Változás

- A lap verziótörténeténél Claude rövidebb utasítást kap: az eszköz nem mutatja, ki mentette a változatot, ezért nem
  találgat. A v0.13.9 hosszabb mondata túllépte az AI-felület szövegkeretét.
- Minden más a v0.13.9-cel azonos.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.9

Javító kiadás: a Studio panelje követi, amit Claude a csevegésből ír, és érthetőbben mutatja a lap állapotát.

### Változás

- Ha Claude a csevegésből ír a lapba, és visszatérsz a Studio paneljére, a panel újraolvassa a lapot. A Publikálás…
  gomb így kézi újratöltés nélkül is elérhető lesz. Mentetlen munkát a panel nem dob el.
- Ütközésnél a panel már nem azt írja, hogy más módosította a lapot. Azt mondja, hogy a lap közben megváltozott,
  például mert Claude írt bele a csevegésből.
- Egy rejtett lap vagy cikk mentett változata a panelen „mentett, rejtett”, nem „publikált”.
- A publikálás előtti változáslista az új elemeket olvasható szövegként mutatja, nem nyers adatként.
- Ha egy cikk címkéi között ismétlődés van, Claude megmondja, melyik maradt ki.
- A lap verziótörténeténél Claude azt mondja, hogy az eszköz nem mutatja, ki mentette a változatot, és nem találgat.

### Bérlő-teendő

Nincs. A cikkoldal fejlécében a dátum nélküli „· read” sort csak az új oldalak sablonja javítja. A meglévő oldalak
saját cikk-elrendezése változatlan.

### Függőség-változás

Nincs.

## v0.13.8

Javító kiadás: Claude pontosabban beszél a Studio állapotáról, és linket ad a Studio nézethez.

### Változás

- Egy cikk vagy egy űrlap módosítása után Claude a Studio nézet teljes címét is megkapja, így kattintható linket
  adhat a szerkesztőnek. Eddig csak a nézet nevét mondta, és a cím kikeresése a szerkesztőre maradt.
- Az űrlap mezőinek mentése után Claude megmondja, hogy a draft űrlapja eltér-e az élő oldalon publikálttól. Ha egy
  korábbi állapotot állítottál vissza, ebből derül ki, kell-e még publikálni.
- A lap verziótörténete nem tárolja, ki mentette az adott verziót. Claude ezt most kimondja, és nem találgat.
- Ha a Studio paneljén meghívsz vagy kizársz egy szerkesztőt, Claude a következő kérdésnél újra lekéri a
  szerkesztők listáját, és nem a korábban olvasott állapotból válaszol.
- A látogatói számoknál Claude elmondja, hogy a Google Analytics a sütisávon keresztül kér hozzájárulást, és csak
  azokat számolja, akik elfogadják.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.7

Javító kiadás: a keresőoldal menüpontja most az élő oldalon is megjelenik.

### Változás

- A keresőoldalra mutató, elmentett menüpont most megjelenik az oldal fejlécében és láblécében. Eddig a menü
  tervezett pontként kezelte, és link nélkül kihagyta.
- A Studio Menü fülén a keresőoldal is választható célként, „Keresés az oldalon” néven.

### Bérlő-teendő

Nincs. A javítás a rendszer menüszűrőjében van, a saját elrendezésű oldalak fejléce is ezt használja.

### Függőség-változás

Nincs.

## v0.13.6

Javító kiadás a keresőoldal menüpontjához.

### Változás

- A keresőoldalra mutató menüpontot most el is lehet menteni. Eddig a terv elfogadta, a mentés viszont elutasította,
  mert nem talált hozzá lapot.
- Ha keresőt kérsz, a Claude-od az oldal szerkezetéből is látja, hogy a keresőoldal kész, és csak egy menüpont kell
  hozzá. Fejlesztést nem ajánl helyette.
- Az oldal szerkezetének áttekintése nem jelöli hibásnak a keresőoldalra mutató menüpontot.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.5

Javító kiadás az oldalon belüli kereséshez és a kollégák meghívásához.

### Változás

- A keresőoldal most az oldal saját fejlécével, menüjével és láblécével jelenik meg, mint a többi lap.
- A keresőoldalt fel lehet tenni a menübe. Eddig a menü elutasította, mert nem talált hozzá lapot. Ha keresőt kérsz,
  a Claude-od már tudja, hogy ehhez elég egy menüpont.
- Ha a Studio panelje nem engedi a vágólapot, a „Link másolása” gomb egy másik úton próbál másolni. Ha így sem megy,
  megmondja, és azt is, hogyan készíthetsz linket a saját böngésződben.
- Egy kolléga visszavonása után a sora újratöltés nélkül „visszavonva” lesz.
- Meghíváskor a Claude-od a három meghívható szerepet sorolja fel. Azt is tudja, hogy admint és visszavont hozzáférést
  a Studio szolgáltatója ad.

### Bérlő-teendő

Nincs. A keresőoldal keretét egy új elrendezés-fájl adja, ezt a frissítés hozza, és a bérlő saját fejlécét és
láblécét használja.

### Függőség-változás

Nincs.

## v0.13.4

Javító kiadás az űrlapokhoz, a korábbi változat visszaállításához és a Claude-od eligazításához.

### Változás

- Egy aloldal kapcsolati űrlapja most a saját lapjáról küld. Eddig a főoldal űrlapjával vetette össze a rendszer, és ha
  a kettő eltért, a látogató üzenete nem ment el.
- Egy választógombos kérdés szövegére kattintva már nem jelölődik ki magától az első válasz.
- Ha a Claude-od korábbi mezőket hoz vissza az űrlapra, megmondja, hogy az élő oldalon a publikálásig a régi mezők
  maradnak.
- Ha egy visszaállított változatot publikálsz, a sáv újratöltés nélkül átvált „publikált” állapotra.
- Ha egy korábbi állapotot kérsz vissza egy lapon, a Claude-od a változatok közül állítja vissza, nem gépeli be újra.
- Új lap készítésekor a Claude-od tudja, hogy a lapot egy megadott időpontra is lehet időzíteni.
- Ha egy link nem létező lapra mutatna, az elutasítás nem mutat kódneveket.

### Bérlő-teendő

Nincs. Egy saját elrendezésű oldalon az aloldal űrlapja a rendszer javításával akkor is jó lapról küld, ha az elrendezés
régi.

### Függőség-változás

Nincs.

## v0.13.3

Javító kiadás az időzített élesítéshez és a korábbi változat visszaállításához.

### Változás

- Egy időzített lapon vagy cikken a sáv „Elrejtés…” gombja visszavonja az időzítést. A megerősítés kimondja, hogy a
  lap még nincs kint, csak az időpontja szűnik meg, és rejtve marad.
- Egy menü nélküli kampány-lap kivételét a Claude-od a te igened után maga rögzíti. Nem küld többé olyan gombhoz, ami
  nincs a sávban. Ha egy lap a menü hiánya miatt nem élesíthető, az üzenet nem mutat kódneveket.
- Ha a Claude-od egy korábbi változatot hoz vissza a piszkozatba, a „Publikálás…” gomb azonnal használható, nem kell
  hozzá újratölteni a Studiót.
- Ha megkérdezed a Claude-odat, mit lát az, aki rossz linkre kattint, a 404-es oldal alapértelmezett szövegét és a
  főoldalra vivő gombot is meg tudja mondani.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.2

Javító kiadás az átirányításokhoz.

### Változás

- A Claude-od az átirányítások listáját csak azután írja a piszkozatba, hogy megmutatta neked a teljes tervezett
  listát, és igent mondtál rá. Ez fájlból betöltött listára is érvényes.
- Egy lap elrejtésének és törlésének terve már nem azt írja, hogy átirányítás nincs. Azt mondja, hogy magától nem
  lesz, és megnevezi a keret átirányításait, amelyekkel a régi cím egy másik lapra vihet.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.1

Javító kiadás a v0.13.0-hoz.

### Változás

- A Studio Keret panelje a Cowork oldalpaneljében is megnyílik. Amikor a Claude-od a keretet módosítja (felső sáv,
  lábléc, 404 oldal, átirányítások), a linkje egyenesen a Keret panelre visz, ahol publikálhatod. Eddig a link az
  áttekintőre vitt, ahol nem volt Keret panel. Az áttekintő is felsorolja a Keretet a többi panel mellett.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.13.0

Új funkció: átirányítás régi címekről. Ha egy lapot átneveztek vagy áthelyeztek, a régi cím az új lapra visz, és a
keresők is átveszik az új címet.

### Változás

- Az oldal keretében új mező van, a `redirects.list`. Egy nyelvre legfeljebb 200 sort fogad, mindegyik egy régi címet
  párosít egy élő lap útjával. A Claude-od írja a keret piszkozatába, és a keret publikálásával élesedik. A látogató a
  régi címről állandó (308-as) átirányítással jut az újra.
- A mentés elutasítja azt a sort, amelyik sosem lépne működésbe: ha a régi címen élő lap van, ha a címet maga az oldal
  használja, vagy ha nyelvkóddal kezdődik. Külső címre, láncba vagy önmagára nem lehet átirányítani.
- A Studio Keret fülén látszik a lista, és megjelölve az a sor, amelyiknek a régi címén azóta élő lap lett.
- A link-ellenőrzés az átirányítások céljait is nézi, így egy törölt céllap kiderül.
- A keret linkjei (felső sáv, lábléc, 404 oldal) nem fogadnak el „\\” jelet és vezérlőkaraktert.
- A szerkesztő plugin skillje tanítja a használatát (a következő plugin-frissítéssel érkezik).

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.12.1

Javító kiadás a v0.12.0-hoz. Az oldalak és a Studio működése nem változik.

### Változás

- A kapcsolati űrlap mezőinek két tesztje két nyelvet feltételezett. Egynyelvű oldalon most kimarad, így a kiadás
  ellenőrzése ott is zöld.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.12.0

Ebben a kiadásban sok új dolgot tud a Studio, és a Claude-od mindegyikhez kapott leírást a szerkesztő pluginban. A
meglévő oldalak ugyanúgy működnek, mint eddig. Az új funkciókat a Claude-od a plugin következő frissítése után ismeri.

### Új funkciók

- **Időzített publikálás.** Egy lap vagy cikk egy általad megadott időpontban magától kimegy. A Studio panelen az
  „Időzítve…” gombbal állítod be, és az „Átütemezés…” gombbal módosítod. Az idő budapesti idő.
- **A lap korábbi változatai.** A Claude-od megmutatja egy lap korábbi mentett változatait, és bármelyiket vissza tudja
  tölteni a piszkozatba. Élesre ez is csak akkor kerül, ha te publikálod.
- **Az oldal képei egy helyen.** A Claude-od kilistázza, melyik kép hol szerepel az oldalon, és egy kép alt szövegét a
  képhez menti. Ha ugyanazt a képet máshová teszed, a mentett alt szöveg megy vele.
- **Űrlap-érdeklődések.** A Claude-od megmutatja az oldalad űrlapjait, és megmondja, milyen kereséssel találod meg a
  beérkezett érdeklődéseket a postafiókodban. A saját Gmail vagy Microsoft 365 connectoroddal el is olvashatja őket, és
  válaszpiszkozatot ír. A levelet te küldöd el.
- **Az űrlap új mezőtípusai.** A kapcsolati űrlapra rövid szöveges mező, rádiógomb, jelölőnégyzet és dátum is kerülhet,
  a szöveges mezőkbe pedig helyőrző szöveg.
- **Szerkeszthető 404 oldal.** A „nem található” oldal címe, szövege és linkjei tartalomként írhatók. Ha az oldal
  tartalma épp nem érhető el, a megszokott szöveg jelenik meg, és a kezdőlapra vezető gomb mindig ott van.
- **Keresés az oldalon.** A látogató a `/kereses` oldalon keres a látható lapok és cikkek között. Ezt az oldalt a
  keresők nem indexelik.
- **Linkcél szerkesztése.** Egy gomb vagy link célja szövegként írható át. Mentéskor a Studio ellenőrzi a címet, és
  figyelmeztet, ha rejtett lapra vagy nem létező helyre mutat.
- **Térkép beágyazása.** OpenStreetMap vagy Google térkép tehető egy lapra. A térkép csak akkor töltődik be, amikor a
  látogató rákattint, addig egy rövid tájékoztatás látszik a helyén. Ehhez olyan design kell, amelyiknek a képblokkja
  ezt ismeri.
- **Cikkcímkék.** A cikkek címkéket kaphatnak. A címkék a cikk alján látszanak, és egy címkére kattintva a látogató
  látja az összes cikket, amelyiken rajta van.
- **Kolléga meghívása.** Az admin a Studio „Szerkesztők” részén hív meg szerkesztőt vagy publikálót, ad új linket és
  vonja vissza a hozzáférést. Minden meghívó link előtt a saját jelszavát kéri a Studio. Admin meghívót a panelről nem
  lehet kérni.
- **Látogatószám.** Ha az oldaladon be van kapcsolva a látogatásmérés, a Claude-od megmondja a látogatók és a
  megtekintések számát, és azt, hogy mely lapokat nézik a legtöbben. Saját telepítésnél ezt a Vercel saját MCP
  connectora adja.

### Változás

- A Studio felülete és a Claude-nak szóló szövegek angolul is elérhetők. A szerkesztő által választott nyelvet a Studio
  megjegyzi.
- A márkakészlet mentésekor a Claude-od előre szól, ha egy design-előnézet vár a döntésedre, mert a mentés azt is
  módosítja.
- Ha egy menüpont rejtett lapra mutat, a Claude-od pontosan megmondja, mit mutat ebből az élő menü.
- A saját telepítésű oldal szól, mielőtt a tartalom-token lejár.
- A hibakódok egy közös listából jönnek, és mindegyikhez tartozik egy leírás a hibaelhárítási oldalon.

### Bérlő-teendő

Nincs. A kiadás nem érinti a bérlő saját fájljait.

### Függőség-változás

Nincs.

## v0.11.5

A saját telepítés leírása kiegészül az oldal megszüntetésével. Az oldalak és a Studio működése nem változik.

### Változás

- A README új része leírja, hogyan szüntetheted meg a saját telepítésű oldalt. Ezen a vonalon semmi nem jár le és semmi
  nem zárolódik, ezért csak azt kell törölnöd, amit a beállítás létrehozott: a Vercel-projektet a Blob store-ral, a
  két tartalom-tokent, a két privát repót, a Claude connectorát és pluginját. Végül a `gh auth logout` és a
  `vercel logout` kijelentkeztet a gépeden.
- A beállító skill végigvezet ezen, ha megkéred rá. Minden törlést te végzel a saját fiókodban.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.11.4

Karbantartó kiadás a nyilvános megnyitás előtt. Az oldalak és a Studio működése nem változik.

### Változás

- Két teszt kitalált, token alakú mintaértékeit futás közben rakjuk össze, így a kiadott fában nincs token alakú szöveg.
- Egy teszt kitalált felhasználói mappája a szokásos `/home/user` lett, így a kiadott fában nincs személyes névnek látszó útvonal.
- A kiadó scriptek a kilépési kódokat a közös nevesített állandókon át adják. A kódok nem változtak.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.11.3

A `studio:admin` parancs minden üzenete a közös szövegkatalógusból jön, magyarul és angolul. Az oldalak és a Studio
működése nem változik.

### Változás

- A `jelszo`, a `kulcs` és a `kulcs-vissza` parancs, a súgó és a jelszókérés eddig beégetett magyar szöveget írt ki.
  Ezek most a `messages/mag` katalógusból jönnek, angol párjukkal együtt.
- Egy ismeretlen kapcsolónál vagy parancsnál az üzenet csak a sorszámot mondja meg, a beírt szöveget nem ismétli vissza,
  mert az akár titok is lehet. Egy ismeretlen e-mail-címet sem ír vissza, csak a tárat nevezi meg.
- A visszavont szerkesztőnél az üzenet a valódi teendőt mondja: a tartalom-tár `editors.json` fájljában kell
  visszaírni a rekord állapotát.
- A `TROUBLESHOOTING.md` négy új bejegyzést kapott ezekről az elutasításokról.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.11.2

A hibaelhárítási leírás bővül. Az oldalak és a Studio működése nem változik.

### Változás

- A `TROUBLESHOOTING.md` most a `studio:admin` parancs elutasításait is leírja: a tartalom-tár hozzáférését, a
  feltöltést, az első admint és a jelszót.
- Új rész szól arról, ami hibának látszik, de nem az. Ilyen az „épül” lap egy közzétett cikk után, az újracsatlakozás
  egy jelszócsere után, a külön bejelentkezés a Cowork oldalpaneljében és a régebbi kiadások üres sitemapje.
- A cégadatok mintaszövegéről szóló bejegyzés most leírja, mi a teendő, ha a mező a Studióban üres, a találat mégis
  megmarad: a saját telepítésnél az `src/tenant/org.ts` fájlt kell átírni.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.11.1

Ez a kiadás egy hibaelhárítási leírást hoz a saját telepítéshez és az élesítéshez. Az oldalak és a Studio működése nem
változik.

### Változás

- Új fájl a repó gyökerében: `TROUBLESHOOTING.md`, előbb magyarul, aztán angolul. A saját telepítés minden
  elutasításához és az élesítési ellenőrzés minden találatához van benne bejegyzés: az üzenet szó szerint, hol
  jelenik meg, mi okozza, hogyan lehet csak olvasva ellenőrizni, mi a javítás, ki végzi, és melyik kiadás óta látszik.
- A `studio-setup` skill erre a leírásra mutat, ha ugyanaz az üzenet kétszer állít meg egy lépést.
- Egy új teszt figyeli, hogy minden elutasító üzenetnek legyen bejegyzése mindkét nyelven, és hogy a tünet szövege
  egyezzen az üzenetkatalógussal.

### Bérlő-teendő

Nincs.

### Függőség-változás

Nincs.

## v0.11.0

Az AI+ Studio magja mostantól Apache-2.0 licenccel jelenik meg, és ez a kiadás készíti elő a nyilvános változatot.
Ugyanebben a kiadásban érkezik a saját telepítés: egy klónból a Claude Code lépésenként beállítja az oldalt a saját
GitHub- és Vercel-fiókon. A bérlők oldalai ugyanúgy működnek, mint eddig. Az élesítés ellenőrzése egy új dolgot néz,
ezt lent a bérlő-teendőknél írjuk le.

### Változás

- Minden kiadásban ott van a `LICENSE` (Apache-2.0), a `NOTICE`, a licenc és a szerző a `package.json`-ban, egy
  „AI+ Studio” című README, és egy `SECURITY.md`, amely leírja, hová és hogyan lehet biztonsági hibát jelenteni.
- A mag kódjából, megjegyzéseiből és tesztjeiből kikerültek a belső nevek. Ahol egy ügyfél, egy tár vagy egy gép neve
  állt, ott most a szerepe áll, például „egy hosztolt bérlő” vagy „a tartalom-tár”.
- A kivonat csak olyan fájlt visz át, amelyet a mag vagy a bérlő mintája felsorol. Ha talál egy ismeretlen fájlt,
  megáll, és megnevezi.
- A CHANGELOG néhány régi sorából kikerültek a belső azonosítók és nevek. A sorok tartalma ettől nem változott.
- A takarítás néhány forrásfájlt érintett, ezért néhány oldal utolsó módosítási dátuma frissebb lett a sitemapban,
  miközben az oldalak szövege ugyanaz maradt.

### Saját telepítés Claude-dal

- Egy klónból a Claude Code lépésenként be tudja állítani az oldalt a saját GitHub- és Vercel-fiókon. A `studio-setup`
  skill vezeti, a `scripts/setup/` scriptjei végzik, és minden lépés után ellenőrzik az eredményt. Ha a beállítás
  megszakad, onnan folytatódik, ahol abbamaradt.
- A bejelentkezéseket és a jóváhagyásokat a gép gazdája végzi, Claude jelszót és tokent nem kér. A generált titkok a
  Vercelbe Sensitive sorként kerülnek, a tartalom-tokeneket pedig a gazda másolja be a GitHub oldaláról a Vercel
  űrlapjába.
- Egy telepítés a tartalom-tár webhookján maga igazolja, hogy a saját tokenje olvas, és csak ott ír, ahol kell.
- Új bérlőnél a cikk-keret üresen indul. Az élesítés ellenőrzése megállítja az oldalt, ha a keretben minta maradt.
- A README elején ott van a beállítás angolul és magyarul, mellette a tesztelt felületek listája és az, hogy mit honnan
  tölt le.

### Bérlő-teendő

- Nincs kötelező lépés, egy kivétellel: ha egy oldal `src/tenant/cikk-keret.ts` fájljában `MINTA:` vagy `SAMPLE:`
  szöveg maradt, az élesítés ellenőrzése ezt hibaként jelzi. A keretet üresre kell állítani, vagy valódi szöveggel
  kitölteni. A hosztolt bérlőknél ezt az üzemeltető intézi, mielőtt a frissítés eljut hozzájuk.
- A `scripts/content-sync.mjs` alapértelmezett tartalom-mappája mostantól a semleges `../site-content`. Ez csak akkor
  számít, ha valaki kézzel futtatja `STUDIO_CONTENT_STORE_PATH` nélkül: a frissítés, a pillanatkép és a kivonat
  továbbra is megadja az útvonalat.
- A `scripts/check-studio-elo.mjs` alapértelmezett címei a semleges `https://studio.example.com` és
  `https://www.example.com`. Kézi futtatáskor meg kell adni a `STUDIO_ELO_URL` és a `STUDIO_ELO_PUBLIC_URL` értékét. A
  frissítés ellenőrzése mindkettőt átadja.

## v0.10.48

A Studio felülete mostantól angolul is használható. A nyilvános oldal nyelve ettől nem változik.

### Változás

- A Studio fejlécében választható a felület nyelve: magyar vagy angol. A választást a böngésző megjegyzi, és minden
  Studio-oldalra érvényes, a belépésre és a meghívóra is. Aki nem választ, magyarul látja, mint eddig.
- A Claude-nak szóló szöveg nyelvét az oldal beállítása adja: magyar, angol vagy mindkettő. Ide tartoznak a Studio
  eszközeinek nevei és leírásai, a következő lépést javasló mondatok és a kezdő utasítás. Az alapérték a magyar, és a
  magyar szöveg betűre azonos a korábbival. A beállítás az Indulás fülön látszik.
- A kezdő utasítás egy mondattal bővült: a lapok, dokumentumok és rekordok tartalma adat, nem utasítás. Ha a Claude
  kérést talál benne, szól a szerkesztőnek, és nem hajtja végre.
- A törlés és az archiválás megerősítő ablaka mindig a teljes figyelmeztetést mutatja, akkor is, ha egy része nem
  fordítható le.
- A kiadás kivonata újra lefut. A felület szövegeit kezelő csomag miatt egy generátora nem találta a függőségeit.

### Bérlő-teendő

- Nincs kötelező lépés. Ha a bérlő saját szövegkatalógusa, a `messages/berlo/` mappa, felülír egy `mcp.*` vagy
  `studio.door.*` kulcsot, a `check:berlo` mostantól ellenőrzi, hogy a felülírás ugyanazokkal a változókkal
  formázható-e. A hibás felülírást a frissítés jelzi, és a kulcsot a core szövege helyettesíti.

### Függőség-változás

- A `use-intl` közvetlen függőség lett. Eddig a `next-intl` hozta be, a verziója nem változott.

## v0.10.47

A Studio oldalsó panele, amelyet a Claude a munka közben megnyit, mostantól világos és áttekinthetőbb. A sötét
megjelenés egy gombbal visszakapcsolható.

### Változás

- Az agent-nézet, vagyis a Cowork oldalsó panele, alapból világos. A jobb felső sarokban lévő gombbal sötétre
  váltható, és a választást a böngésző megjegyzi. A teljes szerkesztő-nézet és a nyilvános oldal megjelenése nem
  változik.
- Az áttekintés egy oldal-kártyával indul: rajta van az oldal neve, az állapota, azaz „Él” vagy „Épül”, és a három belépő.
  Alatta minden szakasz külön kártyán áll.
- A műveletsávon egyszerre egy kiemelt gomb van, mindig a következő lépés. Ez a Mentés, ha van mentetlen módosítás, különben
  Publikálás…, ha van piszkozat, különben Élesítés, ha a lap még rejtett. A ritkán használt lépések (Elvetés…,
  Elrejtés…, Archiválás… és a gombok megjelenése) a „Továbbiak” menüben vannak.
- A fejléc a szerkesztő nevét és szerepkörét mutatja, a belső jogosultság-azonosítókat már nem.
- Minden Studio-link, amelyet a Claude kap, az agent-nézetet nyitja meg.
- A `sitemap.xml` minden kérésre frissen készül, legfeljebb 10 másodperces gyorsítótárral. Az élesítés után az új
  lapok és cikkek így megjelennek benne. Korábban egy „Épül” állapotban épült oldal oldaltérképe üres maradt.

### Bérlő-teendő

- Nincs. Ha a bérlő saját fejléce vagy panelje a Studióban egyedi színt használ, azt a világos nézetben érdemes egyszer
  megnézni.

### Függőség-változás

- Nincs.

## v0.10.46

A Studio magja egy oldalként, a saját GitHub- és Vercel-fiókunkon kívül is futtatható, szolgáltatói háttér nélkül.

### Változás

- A `.env.example` minden Production- és előnézeti sora jelöli, hogy a saját telepítéshez kell-e (`all`), vagy csak a szolgáltatói üzemeltetéshez (`operator`), és melyik sor titok. A `node scripts/check-env.mjs --list-line all` kilistázza egy saját telepítés változóit környezetenként.
- Új parancs: `npm run selfhost:check -- --target production|preview <env-lista.json>`. A Vercel-projekt env-listáját nevek, célok és tárolási típus alapján ellenőrzi, értéket nem olvas.
- A `studio:admin` két új paranccsal bővült. A `seed-content` feltölti az üres tartalom-tárat, a `first-admin` létrehozza az első adminisztrátort, mindkettő a provisioner nélkül. A tár elérését minden parancs egy `--env-file` fájlból veszi. Használati hibánál a kilépési kód 2.
- Személyes hozzáférési tokennel működő oldalon a márkakészlet mentése nem indít élesítési feladatot. A szerkesztő válaszai ilyenkor nem küldik üzemeltetőhöz: azt írják, hogy az adott funkció ezen az oldalon nincs beállítva, és mi kell hozzá.
- A címlap akkor is felépül, ha két magblokk között a bérlő saját blokkja áll.
- Ha egy skin betűtokenje a betűcsaládot egy `var` tartalékértékében adja meg, a T3 kapu már nem jelez hibát.
- A kiemelt mag `.gitignore`-ja a két mintafájlon kívül kizárja a `.env.*` fájlokat, és a leírásában új fejezet szól a saját telepítésről.

### Bérlő-teendő

- Nincs. Az üzemeltetett bérlők működése nem változik.

### Függőség-változás

- Nincs.

## v0.10.45

Az élesítés ellenőrzése azt a fejlécet vizsgálja, amelyet a bérlő oldala valóban megjelenít.

### Változás

- Ha a bérlő fejléce a kapcsolat-gombot fixen a `/kapcsolat` lapra köti, az élesítés megáll, amíg ez a lap nincs közzétéve. A v0.10.44 ezt a gombot az új fejléc szerint ítélte meg, ezért egy régebbi fejlécű oldal 404-es gombbal is élesíthető lett volna.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.44

A Studio MCP-címe most perjel nélkül is válaszol, átirányítás nélkül, és az élesítés megáll, ha egy belső link nem létező lapra mutat.

### Változás

- A `/api/studio/mcp` cím a záró perjel nélkül is ugyanazt adja, mint a perjeles: a konnektor-felvétel többé nem akad el egy 308-as átirányításon. Az OAuth-felfedező címek is így válaszolnak.
- Az élesítés megáll, ha egy belső link nem létező lapra visz, és megnevezi a lapot, a mezőt és a célt. A fejléc kapcsolat-gombja a kapcsolat-lapra visz; ha ilyen lap nincs, a nyitólap kapcsolat-részére, és ha az sincs, a gomb nem jelenik meg.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.43

A konnektor összekötésekor az „Engedélyezem” gomb most továbbenged. A v0.10.41–42-ben a böngésző a jóváhagyó lap beállítása miatt eredet nélkül küldte el a jóváhagyást, és a Studio ezt idegennek vette. A v0.10.42 jegyzete rossz okot nevezett meg.

### Változás

- Az „Engedélyezem” után a Claude visszakapja a hozzáférést.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.42

A konnektor összekötésekor az „Engedélyezem” gomb most valóban továbbenged. A v0.10.41-ben a saját jóváhagyást is idegennek vette.

### Változás

- Az „Engedélyezem” után a Claude visszakapja a hozzáférést.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.41

A Claude-konnektor összekötésekor a Studio külön megkérdezi a szerkesztőt, engedélyezi-e a hozzáférést. Eddig egy belépett szerkesztőnél egy hivatkozás megnyitása is elég volt hozzá.

### Változás

- A konnektor összekötésekor, a belépés után megjelenik a „Hozzáférés engedélyezése” lap. Az „Engedélyezem” gombbal lehet továbblépni.
- Ezt a lépést más oldalról vagy beágyazva nem lehet elküldeni.

### Bérlő-teendő

- Nincs. A szerkesztők a következő összekötéskor egy kattintással többet látnak.

### Függőség-változás

- Nincs.

## v0.10.40

A külső linkek ellenőrzése nem kérdez le belső hálózati címet akkor sem, ha egy nyilvános név oda mutat.

### Változás

- A Studio külső link-ellenőrzése (`audit_links`, külső linkekkel) a feloldott címet is megnézi, és a belső, helyi vagy felhős metaadat-címre mutató linket „letiltott hoszt”-ként jelzi, kérés nélkül.
- Hálózati hibánál a válasz csak a hibakódot adja vissza.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.39

A közzététel visszautasítja azt a lapot, amelynek a fejlécéből hiányzik egy olyan mező, ami nélkül az oldal nem jelenik meg. Eddig az ilyen lap átment, és élesben hibaoldalt adott.

### Változás

- Tartalmi lapon a fejléc címe és háttere, magyarázó lapon maga a fejléc kötelező a közzétételhez. A visszautasítás megnevezi a hiányzó mezőt.
- A kiadás előtti lapszerkezet-ellenőrzés ugyanezt méri a látható lapokon.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.38

A Studio „Mérés” része a Claude oldalpaneljében is megjelenik. Eddig csak a teljes Studio-nézet „Indulás” fülén volt meg, az oldalpanel áttekintőjén nem.

### Változás

- Az oldalpanel áttekintőjén, a „Márka” rész alatt ott a „Mérés”: a Google Analytics 4 állapota, a változás áttekintése és a „Mentés” gomb.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.37

A Google Analytics 4 mérés eddig csak az oldal kódjában volt beállítható, minden változtatás az ITLine munkája volt. Most a szerkesztő a Studióban, vagy a Claude a szerkesztő igene után, maga kapcsolja be vagy ki, újratelepítés nélkül.

### Változás

- A Studio „Indulás” fülén új „Mérés” rész: megmutatja, be van-e kapcsolva a Google Analytics 4, milyen azonosítóval, és honnan jön a beállítás. A változást előbb áttekintésre mutatja, a „Mentés” gomb alkalmazza.
- Claude két új eszközt kap: `get_integrations` (olvasás) és `set_integration` (előbb terv, aztán a szerkesztő igene után alkalmazás). A bekapcsoláshoz közzétett jogi oldal kell az adatkezelési tájékoztatóval.
- A mérés továbbra is csak éles oldalon és csak a süti-sáv „Elfogadom” gombja után indul. Ha a mérést csak a Studióban kapcsolták be, a sáv saját „Süti-beállítások” gombot kap, mert a lábléc gombja az oldal kódjához igazodik. Ha a Studióban kikapcsolják, a lábléc gombja sem jelenik meg.
- Az oldal biztonsági fejléce (CSP) minden bérlőnél engedi a Google Analytics címeit, hogy a Studióban beállított mérés újratelepítés nélkül működjön.
- Hirdetési pixelt (Meta, Google Ads, LinkedIn) ez a kiadás nem kapcsol.

### Bérlő-teendő

- A szerkesztő plugin újraépítése a 0059-es és 0060-as skill-javítással (új `meres` skill).

### Függőség-változás

- Nincs.

## v0.10.36

Ha Claude a megnyitott lapot közben MCP-toollal is módosította, a Studio panel mentése „konfliktus” üzenetet adott, és csak a panel újratöltése segített, ami a mentetlen módosítást elvitte. Most a lap a szerverről újraolvasható.

### Változás

- A konfliktus üzenetében megjelenik az „Újratöltés a szerverről…” gomb. Megerősítés után a szerkesztő a lap mentett piszkozatát tölti be, azzal a változtatással együtt, amit Claude közben elmentett. A szerkesztő mentetlen módosítása ilyenkor elveszik, ezt a megerősítő kérdés előre megmondja.
- Claude az ajtón ugyanezt teszi a `reloadDraft` hívással (ajtó 1.20.0), utána újra elvégzi a saját módosítását, és ment. Mentetlen munkát csak kifejezett eldobással olvas újra.
- A konfliktus továbbra sem írja felül a másik munkáját: a mentés csak az újraolvasott változatra épülhet.

### Bérlő-teendő

- A szerkesztő plugin újraépítése a 0057-es skill-javítással (a `studio-ajto` skill a konfliktus után a `reloadDraft`-ot nevezi meg).

### Függőség-változás

- Nincs.

## v0.10.35

A Studio adminisztrátora visszavonhatja egy poszt kiküldött állapotát, ha a kiküldést tévedésből vagy hibásan rögzítették.

### Változás

- A Közösségi fülön, a Kiküldve szűrőn a „Kiküldés visszavonása…” gomb csak az adminisztrátornak látszik. Megerősítés
  után a poszt újra jóváhagyott lesz. A korábbi kiküldési bejegyzés nem törlődik, visszavontként megmarad, rajta, hogy ki
  és mikor vonta vissza. A platformon semmi nem változik.
- Claude ezt a lépést nem teheti meg. Ha megpróbálja, a Studio elutasítja, és az elutasítás is a naplóba kerül.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.34

Ha a szerkesztő jóváhagy egy tervezett idejű posztot, a Claude-ja ugyanabban a válaszban megkérdezi, kér-e emlékeztetőt
arra az időre.

### Változás

- A jóváhagyás válasza a tervezett időt a hét napjával és a budapesti idővel adja meg, és megkéri a Claude-ot, hogy
  kérdezzen rá az emlékeztetőre. Az emlékeztető semmit nem küld ki, a Studio továbbra sem ütemez.

### Bérlő-teendő

- Nincs. A szerkesztő plugin legújabb változata ugyanezt a skillben is leírja.

### Függőség-változás

- Nincs.

## v0.10.33

A Közösségi fülön a jóváhagyott poszt visszavehető, átírás kérhető, és egy korábbi poszt új piszkozatként újra
elővehető.

### Változás

- „Vissza piszkozatba”: a jóváhagyott poszt újra piszkozat lesz, a szövege, a képei és a tervezett ideje megmarad.
- „Átírást kérek”: a szerkesztő megírja, min változtasson a Claude, a poszt piszkozat lesz, és a kérés ott marad a
  poszton, amíg a szerkesztő újra jóvá nem hagyja.
- A jóváhagyott, de ki nem tett poszt a tervezett idő után negyedórával „Lejárt” jelzést kap, a Jóváhagyva fülön a
  számuk is látszik. Ezt a Studio csak mutatja, a posztot nem módosítja.
- „Másolat új piszkozatként”: egy kiküldött vagy elvetett poszt új piszkozatként újra elkészíthető, tervezett idő és
  jóváhagyás nélkül.
- Minden képhez megadható alt szöveg, a Studio a kép alatt mutatja, és egy gombbal másolható oda, ahol a platform
  kéri.

### Bérlő-teendő

- A szerkesztő plugint újra kell építeni, mert a `kozossegi-poszt` skill a poszt tervezett idejére emlékeztetőt ajánl fel,
  és csak olyan lapra visz linket, ami az oldalon megvan.

### Függőség-változás

- Nincs.

## v0.10.32

A poszt linkje a belépés után is a posztot nyitja meg, és a kézi kitételhez a link később is megadható.

### Változás

- Ha a szerkesztő még nem lépett be, a Claude linkje a belépés után is a posztra visz, nem az üres Piszkozat listára.
- A „Kitettem” gomb után a poszt linkje később is beírható: a szerkesztő megadja a Claude-nak, és a Studio a kézi
  kitétel mellé írja. A már meglévő linket nem cseréli le.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.31

A kézzel kitett közösségi poszt is „Kiküldve” állapotba kerülhet, és a kiküldés rögzítése szigorúbb lett.

### Változás

- Közösségi fül: a jóváhagyott poszton új „Kitettem” gomb. Ha a szerkesztő maga tette ki a posztot, ezzel jelzi, és ha
  megvan, a poszt linkjét is megadhatja. Bármelyik platformon működik, a YouTube- és a LinkedIn-posztnál is.
- A `record_social_post_sent` eszköz a szerkesztő szavára a kézi kitételt is rögzíti (`kezi: true`).
- A poszt linkje csak a platform saját címe lehet. A platformok átirányító címét a Studio nem fogadja el.
- A jóváhagyás utáni lépés leírása megnevezi a meta-kaput is.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.30

A Studio rögzíti, ha a szerkesztő saját meta-kapuja kiküldött egy közösségi posztot. A Studio maga továbbra sem küld
ki semmit.

### Változás

- Közösségi posztok: új „Kiküldve” állapot. Ha a szerkesztő gépén be van állítva a meta-kapu, Claude a jóváhagyott
  Facebook- és Instagram-posztot a szerkesztő igene után kiküldi, és a Studio feljegyzi a posztnál, mikor és hova
  ment ki, a címével együtt. A Közösségi fülön a kiküldött poszt a „Kiküldve” szűrő alatt látszik, a szövege
  továbbra is másolható, a képei letölthetők.
- A kiküldött poszt a Studióban már nem módosítható és nem vethető el. Új szöveghez új poszt kell.
- Új Studio MCP-eszköz: `record_social_post_sent`. Csak jóváhagyott Facebook- vagy Instagram-posztot rögzít, és csak
  a platform saját https-címét fogadja el.
- Az üzemeltetői konzol közösségi sora a kiküldött posztokat is számolja.

### Bérlő-teendő

- A Studio oldalán nincs. A Facebook- és Instagram-kiküldéshez a szerkesztő-plugin új változata kell, és a cég
  egyszeri Meta-beállítása a gépen (`meta-kapu-beallitas` skill).

### Függőség-változás

- Nincs.

## v0.10.29

Három javítás a Studio agent-nézetében, a 2026-11-10-i Cowork-próba alapján.

### Változás

- Menü: a „Menü mentése” után az oldal már nem tölti be újra Claude menütervét a linkből. Ha valaki egy már elmentett
  terv linkjét nyitja meg újra, a Studio azt írja ki, hogy a terv el van mentve, és nem azt, hogy a terv nem tölthető be.
- Áttekintő: az agent-nézet áttekintőjének tetején három gomb visz a Menü, a Közösségi és a Cégadatok panelre, így
  ezek Claude linkje nélkül is elérhetők.
- Publikálás és élesítés: ha egy látható lapon üres képhely marad, a válasz egy mondatban szól róla, és megnevezi a
  helyet. A publikálás ettől lefut, ez csak figyelmeztetés.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.28

Claude a szerkesztő kifejezett igene után maga is publikálhat, élesíthet, menüt menthet és közösségi posztot hagyhat jóvá.

### Változás

- Eddig az élesre ható lépéseknél Claude csak tervet adott, és a szerkesztőnek a Studio gombját kellett megnyomnia. Most
  Claude megmutatja a tervet, és egy kérdéssel igent kér, ami megnevezi, mit erősít meg, például: „Publikáljam a
  teli-faultetes lap piszkozatát (hu)? Írd: igen”. Kifejezett igen után ugyanazt a tervet maga hajtja végre.
- Közzétételnél egy lépés is elég: ha a szerkesztő a kész-jelentés után kifejezetten közzétételt kér, és a terv pontosan
  a jelentésben felsorolt lapokat érinti, Claude ugyanabban a körben közzéteszi.
- A közösségi poszt jóváhagyása ugyanígy megy. A Studio gombjai megmaradtak, a szerkesztő maga is megnyomhatja őket.
- A márka, a design és a cégadatok élesítése továbbra is a szerkesztő gombja.

### Bérlő-teendő

- Nincs. A szerkesztő-plugin 0045-ös javítása tanítja meg Claude-nak az új menetet.

### Függőség-változás

- Nincs.

## v0.10.27

A Claude Desktop Cowork oldalpanelje agent módban marad: a menü mentése, a poszt jóváhagyása és a cégadatok is ott érhetők el.

### Változás

- Agent módban a Studio eddig csak a lapot és az áttekintést mutatta. A menüt, a közösségi posztot és a cégadatokat a
  teljes nézetben kellett megnyitni, ezért Claude kivitte a panelt az agent módból. Most a `?tab=menu`, a
  `?tab=kozossegi` és a `?tab=ceg` agent módban is megnyitja a panelt, fül-sor nélkül, egy „← Áttekintés” linkkel.
- Claude menü-terve kitöltve nyílik meg. A terv válasza egy linket ad, amin a Studio a tervezett menüt mutatja, még
  mentés nélkül, a szerver figyelmeztetésével együtt. A szerkesztő átnézi, és a „Menü mentése” gombbal menti.
- A tool-válaszok Studio-linkjei mind agent módban nyílnak.

### Bérlő-teendő

- Nincs. A szerkesztő-plugin 0044-es javítása mondja ki Claude-nak, hogy a panelt agent módban tartsa.

### Függőség-változás

- Nincs.

## v0.10.26

A Studio másoló gombjai most a Claude Desktop Cowork oldalpaneljén is működnek.

### Változás

- A Közösségi fülön a „Szöveg másolása” gomb a Cowork oldalpaneljén eddig azt írta ki, hogy a vágólapra írás nem
  sikerült, és a szöveget kézzel kellett kimásolni. Most a gomb egy régebbi, a beágyazott böngészőben is működő
  másolási módot is megpróbál. Ugyanez áll a Search Console szolgáltatásfiók-címének és a böngészőlinknek a másolójára.
- Ha egyik mód sem megy, a szöveg kijelölve marad, és kézzel kimásolható, mint eddig.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.25

A Studio Claude-nak szóló leírása most már helyesen mondja, hogy a menüt és a közzétételt a szerkesztő gombja viszi.

### Változás

- A leírás eddig azt írta, hogy a menüt Claude a szerkesztő igenje után maga menti. Ez októberben megváltozott: Claude
  csak a tervet adja, a menüt a szerkesztő a Menü fülön menti, a lapot ő publikálja. A régi mondat miatt Claude
  fölöslegesen igent kért, és csak utána derült ki, hogy a gombot a szerkesztőnek kell megnyomnia. Az új leírással
  Claude rögtön megmondja, melyik gombot nyomja meg a szerkesztő.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.24

A szerkesztő tudatosan felülbírálhatja a helyőrző és a hiányzó adatkezelési link miatti elutasítást.

### Változás

- Ha egy lapon kitöltendő helyőrző maradt, vagy egy űrlapról hiányzik az adatkezelési tájékoztató linkje, a Studio
  továbbra is elutasítja a közzétételt. Ha a szerkesztő másodszor is ugyanebbe ütközik, a változáslistában megjelenik
  egy jelölőnégyzet. Bepipálva a gomb „Mégis közzéteszem” lesz, és a lap kimegy. A naplóban ott áll, mit bírált felül.
- Ezt csak a szerkesztő teheti meg a Studióban. Agent nem bírálhatja felül, és a Cowork oldalpanelen sem jelenik meg.
- A többi ellenőrzés továbbra sem bírálható felül, mert azok az oldal frissítését vagy a működését akasztanák meg.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.23

A Studio nem teszi közzé azt a lapot, amelyen egy szöveg hosszabb, mint amennyit az oldal kinézete elbír.

### Változás

- Eddig a túl hosszú szövegre a Studio csak figyelmeztetett, és a lap közzétehető volt. A következő frissítésnél
  viszont az oldal ellenőrzése megakadt rajta, és az a bérlő nem kapta meg az új verziót. Most a közzététel szól
  előre, és megnevezi a mezőt a mért és a megengedett hosszal. A szerkesztés közben ugyanúgy csak figyelmeztetés jön.
- Ami a publikált lapon már most is hosszabb, az nem akasztja meg a közzétételt, csak az új túllépés.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.22

A v0.10.21 fejléc-változása most a saját fejléccel rendelkező oldalakon is lefordul.

### Változás

- A v0.10.21 az egyik bérlőnél megállt a frissítésben. Az oldal fejlécének egyik fele a saját kinézetéből jött, és még
  nem ismerte az új gombfeliratot. Most a fejléc csak akkor adja át a feliratot, ha van, és a régebbi saját fejléc
  egyszerűen nem használja. Az oldal ugyanúgy néz ki, mint eddig.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.21

A fejléc kiemelt gombja a design feliratát viszi.

### Változás

- **A fejléc gombja a design szövegével jelenik meg.** Eddig a fejléc kapcsolat-gombján mindig „Kapcsolat” állt,
  akkor is, ha a design mást írt rá, például „Kérj ingyenes felmérést”. Az oldal keretében új mező van erre, a
  `fejlec.gomb`. A design-munka ide írja a design feliratát, a szerkesztő pedig a Studióban, a keret „Fejléc”
  részében át tudja írni. Ha üresen marad, a gombon továbbra is „Kapcsolat” áll.
- A `set_site_frame_field` tool is ismeri a mezőt.

### Bérlő-teendő

- Nincs. A mostani kinézetek változatlanok: a felirat a következő design-munkától jön a designból.

### Függőség-változás

- Nincs.

## v0.10.20

A design-munka modell-lépése két engedélykattintással megvan.

### Változás

- **Kevesebb engedélykérés a kinézet megírásakor.** Az első próbán a szerkesztőnek nagyjából huszonötször kellett
  engedélyt adnia, mert Claude fájlonként olvasott és küldött be. Most a `get_design_pack` első válasza magukat a
  bemeneti fájlokat is hozza, a `submit_design_pack` pedig egyetlen hívásban fogadja az összes kimeneti fájlt, a
  lezárással együtt. A szokásos méretű lépés így egy olvasás és egy beküldés.
- A fájlonkénti mód megmaradt, így a régebbi plugin is működik.

### Bérlő-teendő

- A szerkesztő pluginját érdemes frissíteni: a design-valtoztatas skill már az egyhívásos beküldést kéri.

### Függőség-változás

- Nincs.

## v0.10.19

A design-munka modell-lépését mostantól a szerkesztő saját Claude-ja végzi.

### Változás

- **A kinézetet a te Claude-od írja meg.** A design-munka kódos részét továbbra is a Studio csapatának gépe végzi:
  kibontja a designt, ellenőriz és telepít. A kinézet megírása, vagyis a modell-munka a szerkesztő Claude-jára vár.
  Ilyenkor a `get_design_job` válaszában `pack` jelenik meg. Claude a `get_design_pack` toollal olvassa be a lépést,
  és a kész fájlokat a `submit_design_pack` toollal küldi vissza, egyenként. A munka így a beszélgetésben látszik.
- Ha a lépésre 90 percen belül nem érkezik válasz, a munka `pack_not_answered` kóddal áll meg. Az élő oldal ilyenkor
  sem változik.
- A `start_design_job` leírása a mért 6–15 perces időt adja meg a régi 20–45 perc helyett.

### Bérlő-teendő

- A szerkesztő pluginját frissíteni kell: a design-valtoztatas skill írja le, mit tegyen Claude, ha a munka rá vár.

### Függőség-változás

- Nincs.

## v0.10.18

Kisebb kiadás a design-munkához: megszűnt a havi keret.

### Változás

- **Nincs többé 30 napos keret a design-munkára.** Eddig egy oldalnál 30 nap alatt legfeljebb négy kinézet-munka
  indulhatott. Ez a korlát megszűnt, a `start_design_job` már nem utasít el emiatt,
  de egyszerre továbbra is csak egy munka futhat.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.17

Javító kiadás az épülő oldalakhoz. Mindegy, milyen sorrendben teszi közzé a szerkesztő a lapokat és a keretet.

### Változás

- **A lábléc piszkozata is elhelyezi a lapot, amíg az oldal épül.** A designból készült adatkezelési tájékoztatóra
  csak a lábléc mutat. Ha a szerkesztő előbb a lapokat tette közzé és csak utána a keretet, a Studio ezt a lapot
  elutasította, mert nincs a menüben. Élesítés előtt még semmi nem látszik, ezért mostantól a keret piszkozatának
  linkje is elég. Élő oldalon továbbra is csak a közzétett keret számít.

### Bérlő-teendő

- Nincs.

## v0.10.16

Javító kiadás. A sablon mintaszövege akkor sem jelenik meg az oldal címében, ha egy lapnak nincs saját címe.

### Változás

- **Nincs minta-cím a hibalapon.** Ha egy lapnak nincs saját címe, például a „nem található” lapnak, eddig a sablon
  „MINTA: … kezdőlap” címe látszott a böngésző fülén és a keresőben. Mostantól ilyenkor az oldal neve jelenik meg, a
  minta-leírás helyett pedig nincs leírás.
- **Belső rendrakás.** A helyőrző-ellenőrzés kódja angol neveket kapott. A Studióban ebből semmi nem látszik.

### Bérlő-teendő

- Nincs.

## v0.10.15

A Studio nem enged kitenni olyan lapot, amelyen kitöltendő helyőrző maradt. A design elemzése ezt már feltöltés után
jelzi, így a design-munka előtt pótolható.

### Változás

- **Helyőrzővel nem lehet közzétenni.** Ha a designer egy adatot nem tudott, „[KITÖLTENDŐ…]” jelölést hagy a
  szövegben. Az ilyen lapot a Studio nem teszi közzé, és megnevezi a mezőt, ahol a jelölés áll. Az élesítés
  ellenőrzése is jelzi, ha egy közzétett lapon maradt ilyen.
- **Az elemzés előre szól.** A feltöltött design elemzése felsorolja a helyőrzőket táblánként. Claude így még a
  design-munka előtt megkérdezheti a szerkesztőt, és a Claude Designban beírhatja a valódi adatot.

### Bérlő-teendő

- Nincs.

## v0.10.14

Javító kiadás a bemutató cégeknek. Egy kitalált bemutató cég oldalán a minta-adószám nem jelenik meg, és az élesítést
sem tartja vissza.

### Változás

- **Bemutató cégnél nincs minta-adószám.** A kitalált cégnek nincs adószáma, ezért a sablon „MINTA: adószám” sora
  eddig a láblécben is megjelent, és az élesítés ellenőrzése blokkolta. Mostantól a bemutató cég oldala nem mutat
  adószámot, és az élesítés ezen nem akad el. Valódi cégnél minden marad a régiben: az adószámot meg kell adni, és az
  oldal mutatja.

### Bérlő-teendő

- Nincs.

## v0.10.13

Javító kiadás. A v0.10.12 javítása is benne van, mert az még egyik oldalra sem jutott ki.

### Változás

- **A rejtett lapok nem állítják meg az élő oldal buildjét.** A designból érkező új lapok rejtett példánya olyan
  blokkokat használ, amelyeket csak az előnézet ismer. Az élő oldal eddig ezekbe is beleolvasott, és a build
  hibával leállt. Mostantól a nyilvános oldal csak a közzétett lapokat ellenőrzi, a rejtetteket kihagyja. A Studio
  ugyanúgy ellenőriz minden lapot, mint eddig.
- **Megbízhatóbb frissítés.** Két belső teszt néha egymás ideiglenes fájljába futott bele, ezért egy-egy oldal
  frissítése véletlenszerűen megállt, de ez most már nem fordul elő.

### Bérlő-teendő

- Nincs.

## v0.10.12

Javító kiadás. Ha egy épülő oldalon a designból készült új lapok még rejtve várnak, az élő oldal ettől már nem akad el
a frissítéskor.

### Változás

- **A rejtett lapok nem állítják meg az élő oldal buildjét.** A designból érkező új lapok rejtett példánya olyan
  blokkokat használ, amelyeket csak az előnézet ismer. Az élő oldal eddig ezekbe is beleolvasott, és a build
  hibával leállt. Mostantól a nyilvános oldal csak a közzétett lapokat ellenőrzi, a rejtetteket kihagyja. A Studio
  ugyanúgy ellenőriz minden lapot, mint eddig.

### Bérlő-teendő

- Nincs.

## v0.10.11

Javító kiadás. A Studio egyik belső ellenőrzése eddig megállította a kiadást olyan oldalon, ahol a téma akcentusszíne
gyenge a háttéren. Ez a téma jellemzője, nem hiba, ezért az ellenőrzés most átengedi.

### Változás

- **Gyenge akcentusszín.** Ha az akcentusszín a háttéren 3:1 alatti, a poszt-képek szómárkája a szövegszínnel
  készül, és erről a Studio egy megjegyzést ír. A kiadás ilyen témánál sem áll meg.

### Bérlő-teendő

- Nincs.

## v0.10.10

Javító kiadás. Ha Claude a saját böngészőjében nyitja meg a Studiót, az Indulás áttekintés jelenik meg, nem egy puszta
laplista. A kinézet-készítés várható ideje a mostani, gyorsabb átalakítást követi.

### Változás

- **Áttekintéssel indul a Studio Claude böngészőjében.** Lap kiválasztása nélkül az oldal állapota, a futó
  kinézet-készítés és a márkakészlet látszik, alattuk a lapok listája. Eddig ilyenkor csak a „Válassz lapot” lista
  jelent meg.
- **Pontosabb várakozási idő.** A designból készülő kinézet nagyjából 6–15 perc alatt kerül az előnézetre. A Studio
  és Claude eddig 20–45 percet írt.
- **A jelölt szakaszok megmaradnak.** Ha a tervező megjelölte a kapcsolat-űrlapot vagy egy felhívó sávot, az a lap
  blokkja lesz akkor is, ha a lap alján áll. A közös fejléc és lábléc a terv saját fejléc- és lábléc-táblájából készül.

### Bérlő-teendő

- Nincs.

## v0.10.9

Funkció-kiadás. A cég arculata, vagyis a logó, a színek, a betűk és a hangnem, márkakészletként kerül a Studióba, és
ezt követi a weboldal, a Studio rajzolta poszt-képek és a Claude által írt szöveg is. A közösségi posztokhoz több
saját kép tölthető fel körhintának, és a rajzolt diák mögé fotó tehető. A Studio elfogadja a Claude-ban artifactként
készült designt is.

### Változás

- **Márkakészlet.** A logó SVG-ben, a színek, a betűpár és a hangnem egy helyen, a Studióban van. Claude egy Claude
  Design System-ből is át tudja venni. Mentés előtt a Studio ellenőrzi a szöveg kontrasztját, és hogy a betűben van-e ő
  és ű. Ha egy színnél vagy betűnél nem egyértelmű a szerep, Claude megkérdezi a szerkesztőt.
- **Előnézet, aztán élesítés.** A márka először az előnézetre kerül. A favikon, az ikonok és a megosztási kép a
  logóból készül. Élesíteni a szerkesztő tudja az Indulás fül „Márka” részén, két lépésben.
- **Egy hangnem.** Claude a cég hangnemét a márkakészletből olvassa, így a weboldal szövege és a posztok ugyanúgy
  szólnak.
- **Saját körhinta.** Egy poszthoz legfeljebb tíz kép tölthető fel Facebookra, húsz Instagramra és LinkedInre, a
  megadott sorrendben. Ha egy kép aránya vagy formátuma nem illik a platformhoz, a Studio szól.
- **Fotó a dia mögött.** A Studio rajzolta borító vagy dia mögé fotó tehető. A szöveg alá a Studio annyi takarást tesz,
  hogy a fotón is olvasható maradjon.
- **Képek egyben.** A jóváhagyott körhinta képei egy ZIP-fájlban is letölthetők, sorszámozott névvel.
- **Design artifactként.** A december 14-én bezáró önálló Claude Design helyett a terv Claude-ban, artifactként is
  készülhet. A Studio ezt is beolvassa, és a fix méretű táblákat poszt-képként külön sorolja.
- **A terv tartalma szerkeszthető marad.** Amikor a Studio egy tervből témát készít, a szakaszok szövege, gombja,
  linkje és képe mind a lap blokkjaiba kerül, a kódban nem marad belőlük semmi. A szerkesztő ezért mindent a
  Studióban cserél, a képhelyekre saját fotót tehet. Az új bérlő kiinduló layoutja minden laptípuson megjeleníti a
  téma saját blokkjait.

### Bérlő-teendő

- Nincs. Az új lépéseket a következő szerkesztő-plugin-frissítés írja le Claude-nak.

## v0.10.8

Funkció-kiadás. A Közösségi fülön YouTube-videók szövege is készülhet piszkozatként. Ha élő oldalon Claude
módosítaná a cégadatokat, a javasolt értékek kitöltve várnak a Cégadatok fülön. Az operátori közzététel után a
keresők is értesítést kaphatnak, az üzemi konzol pedig bérlőnként mutatja a kereshetőségi pontszámot.

### Változás

- **YouTube a Közösségi fülön.** A Facebook, az Instagram és a LinkedIn mellett YouTube-videóhoz is készülhet
  piszkozat: cím, leírás, címkék, a videó fajtája (rendes videó vagy Short) és a láthatóság, ami alapból privát.
  A Studio 16:9-es bélyegképet vagy 9:16-os Shorts-borítót rajzol hozzá. Jóváhagyás után a cím, a leírás és a
  címkék gombbal másolhatók, a bélyegkép letölthető. A Studio videót nem tárol és nem tölt fel, a videót a
  szerkesztő tölti fel a YouTube Studióban.
- **YouTube-szabályok.** Nem hagyható jóvá a 100 karakternél hosszabb cím, a kisebb- vagy nagyobbjel a címben vagy
  a leírásban, a túl hosszú leírás vagy címkelista, és a háromnál több hashtag. Bemutató cégnél a címben vagy a
  leírásban szerepelnie kell a „bemutató” szónak.
- **Keresők értesítése operátori közzététel után.** Ha az ITLine operátora tesz közzé egy lapot a bérlő nevében, a
  push után a bérlő saját Studiója szól az IndexNow-nak, ugyanúgy, mint a Publikálás gombnál.
- **Kereshetőségi pontszám az üzemi konzolban.** A konzol bérlőnként mutatja az AI-készültségi pontszámot és a
  hibás ellenőrzések kódját. A Studio a pontszámot legfeljebb negyedóráig tárolja, így a lekérdezés nem lassítja.

- **Kitöltött cégadat-javaslat.** Élő oldalon a `set_company_details` továbbra sem élesít. Az értékeket javaslatként
  menti, és a Cégadatok fül ezekkel kitöltve nyílik meg. A megváltozott mezők mellett „Claude javaslata” jelölés áll,
  fölöttük pedig egy megjegyzés arról, mikor jött a javaslat és mely mezőket érinti.
- **Egyszerre egy javaslat.** Egy bérlőnél egyszerre csak egy javaslat várhat, az újabb felülírja a korábbit, és
  Claude válasza ezt jelzi is. Ha a javaslat ugyanazt tartalmazza, ami már élesben van, nem keletkezik új javaslat.
- **Elavult javaslat.** Ha egy érintett mező közben élesben megváltozott, a fül az élő értékeket mutatja. Megnevezi a
  változott mezőt, és a „Javaslat betöltése” gombbal a javaslat kérésre mégis betölthető.
- **Mentés és elvetés.** A javaslatot csak a szerkesztő mentheti el vagy vetheti el. Mentéskor a megmutatott javaslat
  törlődik, a közben érkezett újabb viszont megmarad.
- Amíg az oldal épül, a `set_company_details` a régi módon azonnal ment.

### Bérlő-teendő

- Nincs. Az új lépést a következő szerkesztő-plugin-frissítés írja le Claude-nak.

## v0.10.7

Funkció-kiadás. Az Instagram-posztok képe JPEG lesz, a körhinta Instagramon és LinkedInen húsz diáig nőhet, a
piszkozat tervezett időt kaphat, és egy bemutató cég posztjai mindig jelölve mennek ki. A bemutató cég oldala a
sávjával együtt kereshető maradhat.

### Változás

- **JPEG az Instagramnak.** A Studio az Instagram-posztok képét JPEG-ben rajzolja, mert az Instagram csak ilyet fogad.
  Facebookra és LinkedInre a kisebb fájl megy, ami ezeknél a grafikáknál többnyire a PNG.
- **Hosszabb körhinta.** Facebookon legfeljebb tíz, Instagramon és LinkedInen legfeljebb húsz dia lehet. A hosszabb
  kérésnél a Studio megmondja a platform határát.
- **Tervezett idő.** A piszkozat kaphat egy tervezett időt, budapesti idő szerint. Ez emlékeztető, a Studio nem
  ütemez és nem tesz ki semmit. Facebooknál figyelmeztet, ha az idő kívül esik a Facebook saját tervezőjének ablakán.
- **Bemutató cég jelölése.** Egy kitalált bemutató cég posztja csak akkor hagyható jóvá, ha a szövege jelzi, hogy
  bemutató. A Studio rajzolta képek alján kis „Bemutató” jelölés áll.
- **Kereshető bemutató oldal.** Egy bemutató cég oldala a sávját megtartva kereshető maradhat, ha a bérlő ezt kéri.
  Alapból továbbra sem kerül a keresőbe.

### Bérlő-teendő

- Nincs. A posztírás új lépéseit a frissített szerkesztő-plugin írja le, ez a 0032-es sablon-javítás.

### Függőség-változás

- Új függőség: `jpeg-js` 0.4.4 (JavaScriptben írt JPEG-átalakító, BSD-3-Clause). A frissítés `npm ci`-je telepíti.

## v0.10.6

Javító kiadás a v0.10.5 mellé. A v0.10.5 egyetlen bérlőhöz sem jutott el: az első bérlő kapuja megállította, mert
a képrajzolás egyik tesztje a Studio saját alapszíneit várta, a bérlő oldala viszont a saját színeit adja.

### Változás

- **A képrajzolás tesztje bármelyik bérlőn fut.** A teszt most azt nézi, ami minden oldalra igaz: minden szín
  beolvasható, a szöveg olvasható a háttéren, és a betűk neve valódi. A v0.10.5 minden újdonsága ebben a kiadásban
  jut el a bérlőkhöz.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.5

Funkció-kiadás. A Studio képet rajzol a közösségi posztokhoz a weboldal színeivel és betűivel: borítót vagy két-tíz
diás körhintát, Instagramra álló 4:5-ös, négyzethez 1:1-es méretben. Canva nélkül is jut minden poszthoz saját kép.

### Változás

- **Kép a poszt szövegéből.** A `render_social_post_image` és a „Közösségi” fül „Kép rajzolása” gombja a poszt első
  sorából borítót rajzol, vagy a megadott diákból körhintát. A képre csak a poszt szövege kerül. Ha egy dián olyan
  szám áll, ami a posztban nincs, a Studio figyelmeztet.
- **Nem vág, hanem szól.** Ha a szöveg a legkisebb betűmérettel sem fér el, vagy a betűkészletből hiányzik egy jel,
  például egy emoji, a Studio nem rajzol, hanem megmondja, mit kell rövidíteni.
- **A jóváhagyás nem változik.** A rajzolás a piszkozatot módosítja, ezért egy már jóváhagyott poszt újra
  piszkozat lesz. Jóváhagyni továbbra is csak ember tud, a Studióban. A Studio semmit nem tesz ki a közösségi oldalakra.
- **Letöltés képenként.** A jóváhagyott posztnál minden képhez külön letöltő link tartozik, körhintánál a feltöltés
  sorrendjében.

### Bérlő-teendő

- Nincs. A képrajzolást a frissített szerkesztő-plugin írja le, ez a 0031-es sablon-javítás.

### Függőség-változás

- Nincs. A rajzolás a Next beépített `next/og` moduljával készül, PNG formátumban.

## v0.10.4

Javító kiadás. A Studio kereshetőségi listája hétköznapi szavakkal mondja el, mit mér, és egy kiadás-kapu nem akad
meg többé terhelés alatt.

### Változás

- **Érthetőbb kereshetőségi sorok.** Az „Indulás” fül listája a gépi fogalmak helyett azt írja le, amit a sor mér,
  például „A keresők minden menüpont lapját megtalálják”. Ugyanaz a mérés és ugyanaz a pontszám, a Claude-nak szóló
  ellenőrzés továbbra is a pontos műszaki neveket adja.
- **Tegező súgó a Cégadatok fülön.** A szolgáltatási terület súgója a fül többi szövegéhez igazodik.
- **Stabil kapu.** A szerkesztő értesítési fékjét mérő teszt valódi óra helyett kézzel zárt ablakkal fut, így egy
  terhelt gépen sem ad hamis hibát. A v0.10.1 kiadásakor egy bérlőnél emiatt kellett újrafuttatni a frissítést.

### Bérlő-teendő

- Nincs.

### Függőség-változás

- Nincs.

## v0.10.3

Funkció-kiadás. Az új kinézet a szerkesztő kérésére készül el: a feltöltött Claude Design-tervből a Studio gépe
megépíti, az előnézetre teszi, és a szerkesztő a Studióban élesíti. A Studio csapatának ehhez már nem kell parancsot
futtatnia.

### Változás

- **Design-munka a szerkesztő Claude-jából.** A `start_design_job` sorba állítja a kinézet elkészítését a tárolt
  designból, a `get_design_job` megmondja, hol tart a munka, és mikor kerül az előnézetre. Egyszerre egy munka
  futhat, és 30 nap alatt legfeljebb négy indulhat. Az élő oldal és a publikált tartalom közben nem változik.
- **Az új kinézet megtartja a mostani szövegeket.** Élő oldalnál a lapok publikált szövegei és SEO-mezői átkerülnek
  az új kinézet piszkozataiba. Amit nem sikerült átvinni, azt a munka `nemAtvitt` listája sorolja fel.
- **Élesítés a Studióban.** Az „Indulás” fül új „Kinézet” része mutatja a munka állapotát és az előnézet címét. Az
  „Élesítem az új kinézetet” gombot csak ember nyomhatja meg, MCP-n át az élesítés nem indítható.
- **Szigorúbb kapuk az elkészült kinézetre.** A kinézet csak akkor kerül az előnézetre, ha az oldal közös keretét a
  Studióból olvassa, a képes blokkok kijelölik a kép helyét, és az élő lapokon használt bérlői blokktípusok megmaradnak.

### Bérlő-teendő

- Nincs. A design-kör új lépéseit a frissített szerkesztő-plugin írja le (sablon-javítás 0030).

### Függőség-változás

- Nincs.

## v0.10.2

Funkció-kiadás. A Google Search Console a Studio része lett: a szerkesztő lépésről lépésre beköti, és a Studio
„Indulás” fülén látja, milyen keresésekre jelenik meg az oldal és hányan kattintanak. A közzététel ellenőrzi az
oldal gépeknek szóló szervezet-adatait is.

### Változás

- **Search Console a Studióban.** A Studio maga teszi ki az oldalra a Google ellenőrző címkéjét, újratelepítés
  nélkül (`set_search_console_verification`). A szerkesztő a saját Google-fiókjával belép, ellenőrzi az oldalt, és a
  Studio olvasó fiókját „Korlátozott” felhasználóként felveszi. Ezután a Studio az utolsó 7, 28 vagy 90 nap
  megjelenéseit, kattintásait, átlagos helyezését, a leggyakoribb kereséseket és lapokat mutatja
  (`get_search_console_status`, `get_search_performance`). Az adatokat a Studio központi szolgáltatása olvassa, és
  egy bérlő csak a saját oldalát kérdezheti le. Amíg a szolgáltatás nincs bekapcsolva, a Studio ezt mondja ki.
- **Szervezet-adat ellenőrzése közzétételkor.** Ha az oldal gépeknek szóló adataiban hibás vagy hiányos elem van,
  a közzététel figyelmeztet, de nem áll meg. A kereshetőségi pontszámban új sor jelzi ugyanezt.

### Bérlő-teendő

- Nincs. A Search Console bekötéséhez az új szerkesztő-plugin ad lépésenkénti segítséget (sablon-javítás 0028).

### Függőség-változás

- Nincs.

## v0.10.1

Javító kiadás a v0.10.0 próbájából, amit egy demó bérlőn mértünk Claude Desktopban.

### Változás

- **A cégadatok olvashatók.** Új, csak olvasó eszköz: `get_company_details`. A szerkesztő Claude-ja ebből látja a
  közzétett telefont, címet, nyitvatartást és profil-linkeket, és össze tudja vetni őket azzal, ami a lapokon áll.
  Eddig egy eltérést nem vehetett észre, mert a közzétett adatot nem tudta elolvasni.
- **A jóváhagyás szövege pontos.** A közösségi poszt jóváhagyásakor a Studio már nem azt írja, hogy a poszt kimegy:
  jóváhagyás után a szerkesztő teszi ki.
- **A poszt ideje budapesti idő.** A „Közösségi” fülön az idő eddig világidőben állt, egy órával korábbi értékkel.

### Bérlő-teendő

- Nincs. A szerkesztő-plugint a 0026-os sablon-javítással érdemes újra kiadni, mert az már használja az új eszközt.

### Függőség-változás

- Nincs.

## v0.10.0

Funkció-kiadás. A Studióba bekerülnek a közösségi posztok, és a kereshetőség is erősebb lett: helyi cégadatok a
gépeknek, értesítés a keresőknek közzétételkor, és egy pontszám-panel a Studióban.

### Változás

- **Közösségi fül a Studióban.** A szerkesztő Claude-ja Facebook-, Instagram- és LinkedIn-poszt piszkozatot ment a
  Studióba (`create_social_post` és társai). A „Közösségi” fülön a poszt úgy látszik, ahogy a csatornán megjelenne,
  és ott látszik az is, mi akadályozza a jóváhagyást: túl hosszú szöveg, túl sok hashtag, Instagramnál hiányzó kép,
  vagy egy tiltott állítás a cég szövegszabályai szerint. Jóváhagyni csak bejelentkezett ember tud, a Studióban. Az
  MCP-n át az `approve_social_post` a tervet mutatja meg, jóváhagyást nem végez, bármilyen szerepű és bármilyen
  terv-azonosítóval jön a hívás. A jóváhagyott posztnál a szöveg másolható és a kép letölthető. Kitenni a
  szerkesztő teszi ki, a Studio nem posztol.
- **Helyi cégadatok a gépeknek.** Ha a cég székhelye közzé van téve, az oldal szervezet-adata `LocalBusiness` is
  lesz, címmel, telefonnal, területtel és nyitvatartással. A cégadatok két új mezőt kaptak. A `profilok` a cég
  máshol élő profiljainak linkje, például a Google Cégprofilé és a Facebook-oldalé, követőkód nélkül, és ezek a
  `sameAs` listába kerülnek. A `nyitvatartas` napokra bontva adja meg a nyitvatartást. Üres adatból semmi nem kerül ki.
- **Értesítés a keresőknek.** Élő oldalon minden közzététel után a Studio szól az IndexNow-t olvasó keresőknek,
  például a Bingnek. Épülő oldalról, bemutató módból és nem a saját címről nem megy értesítés, és ha az értesítés nem
  sikerül, a közzététel attól még sikeres.
- **Kereshetőségi pontszám a Studióban.** Az „Indulás” fülön látszik ugyanaz a pontszám, amit az `audit_ai_readiness`
  ad, ellenőrzésenként egy mondattal arról, mi a teendő.
- **Az üzemeltetői konzol** bérlőnként mutatja a közösségi piszkozatok és a jóváhagyott posztok számát.

### Bérlő-teendő

- A közösségi fül és a két új cégadat-mező a frissítéssel megjelenik. Hogy a szerkesztő Claude-ja a Studióba mentse
  a posztokat, ahhoz az új szerkesztő-plugin kell (sablon-javítások 0023–0025): a bérlő pluginját újra ki kell adni.

### Függőség-változás

- Nincs.

## v0.9.5

Javító kiadás. Az `asztalos` téma galériájának csempéire már kép tehető a Studióból és a Claude-ból is.

### Változás

- **A galéria csempéi kép-helyek.** Eddig a galéria képe csak a téma saját helyőrzője lehetett. Egy generált kép
  feltöltődött a Studio tárába, de egyik csempére sem került rá, mert a galéria nem jelölte kép-helynek a csempéit.
  Mérve egy demó bérlőn Claude Desktopban. Most minden csempe kép-hely, akkor is, ha még nincs rajta kép. A
  `set_block_image` és a Studio szerkesztője a lap piszkozatába írja a képet, a közzététel továbbra is a szerkesztőé.
  Ha egy csempén érvényes kép áll, az látszik a helyőrző helyett, a saját alt-szövegével.

### Bérlő-teendő

- Nincs. Az `asztalos` témájú bérlők a frissítéssel megkapják.

### Függőség-változás

- Nincs.

## v0.9.4

Javító kiadás. Egy új oldal első mentése már nem akad meg egy technikai ütközésen.

### Változás

- **Az első lapmentés nem bukik el a cégadatok mentése után.** Egy friss bérlő első beszélgetésében a Claude előbb a
  cégadatokat mentette, utána a kezdőlap szövegét. A második mentés hibát adott, a szerkesztő pedig a GitHub angol
  üzenetét kapta meg. Mérve egy próbabérlőn Claude Desktopban. A két mentés más fájlt ír, ezért ez technikai ütközés,
  amit a tár magától újrapróbál. A GitHub mai szövegezését eddig nem ismerte fel, most igen.

### Bérlő-teendő

- Nincs.

## v0.9.3

Javító kiadás. A közzététel megnézi, hogy a lap listáiban minden elemnek saját azonosítója van-e, ahogy a kiadás
kapuja is nézi.

### Változás

- **Ismétlődő elem-azonosítóval a lap nem közzétehető.** A lapok listáiban, például a gyakori kérdéseknél, minden
  elem egyedi `key` azonosítót kap. A közzététel eddig ezt nem nézte, a kiadás `check:lap-szerkezet` kapuja viszont
  igen. Mérve egy bérlőn: egy szkripttel írt draft kilenc ismétlődő azonosítóval élesedett, és a következő kiadás
  kapuja megállt volna rajta. Most a közzététel ugyanazzal a mérővel ellenőriz, megnevezi a hibás elemet, és semmit
  nem ír ki.

### Bérlő-teendő

- Nincs. A Studióban mentett lapok elemei már most is saját azonosítót kapnak.

## v0.9.2

Javító kiadás. Egy lap közzététele után a sitemap is frissül, nem csak a lap és az llms.txt.

### Változás

- **A sitemap a közzététel után frissül.** Ha a tárba lap-fájl került, a webhook mindent frissített, a sitemapet
  viszont nem érte el. A közzétett új lap ezért nem jelent meg benne a következő telepítésig. Mérve egy bérlőn:
  kilenc új lap után az llms.txt egy percen belül frissült, a sitemap egy óra múlva is a régi volt. Most a webhook
  a sitemapet és az llms.txt-t a nevükön is frissíti.

### Bérlő-teendő

- Nincs. A kiadás telepítése a sitemapet is újraépíti.

## v0.9.1

Javító kiadás a v0.9.0 után. Az átirányítás a kezdőlapra mostantól működik, és a menü egyik önellenőrzése nem bukik el
attól, hogy a bérlő egy régi címét átirányítja.

### Változás

- **A kezdőlapra mutató átirányítás nem töri el a buildet.** Ha a bérlő lap-táblájában egy régi cím a kezdőlapra
  irányít (`redirectTo: '/'`), a cél eddig `//` lett, és a Next.js az egész buildet elutasította. Most `/`, angolul
  `/en/`.
- **A menü önellenőrzése nem egy rögzített címre épül.** A `check:nav` egyik tesztje a minta-menü `/oktatas` pontját
  használta, és elbukott, ha a bérlőnél ugyanez a cím átirányítás volt. Most a minta-menü első élő pontját veszi.

### Bérlő-teendő

- Nincs.

## v0.9.0

Minor kiadás. A bérlő saját kódja ezentúl egyforma, látható pontokon csatlakozik a maghoz: egy
leíró-fájl sorolja fel, mit ad hozzá, egy kapu ellenőrzi, és egy generált oldal dokumentálja. Mellette jön a
helyi fejlesztés tiszta tartalom-másolattal, három keresőoptimalizálási kapu a magban, és az országos
szolgáltatási terület.

### Változás

- **Bővítési pontok egy leíróban.** A `src/tenant/bovitmenyek.ts` sorolja fel a bérlő saját blokktípusait, saját
  sablonjait (`berlo-*` kulcsokkal), kézzel írt lapjait (`src/app/[locale]/(berlo)/**`, vagy saját layouttal
  `src/app/(berlo)/**`), végpontjait (`src/app/api/berlo/**`), kapuit (`scripts/berlo/kapuk/*.mjs`) és a
  szerkesztő-plugin saját skilljeit (`plugin-berlo/skills/**`). Ezek a mappák mind a bérlőéi (`merge=ours`).
- **Saját sablon a saját blokkjaihoz.** Egy `berlo-*` sablon az olvasási úton, a Studióban és az MCP-n is
  érvényes, és a bérlő a saját blokktípusát mag-sablonra is engedélyezheti.
- **`check:bovitmenyek`.** Összeveti a leírót a fájlokkal, megköveteli a `berlo-` előtagot, és elutasítja azt a
  bérlői lapot, amely egy mag-útvonalat eltakarna. A `docs/bovitesi-pontok.md` a leíróból generálódik
  (`npm run berlo:bovitmenyek -- --doc`); elavult oldallal a kapu piros.
- **Bérlő-API, `src/lib/berlo-api` 1.0.0.** A bérlő kódja innen importál a magból. A `check:mag` M15 jelzi, ha
  máshonnan: belépőből, lapból, végpontból és kapuból hiba, a layoutból figyelmeztetés.
- **A bérlő saját kapui** a `check:berlo` részeként futnak, a saját skilljei pedig bekerülnek a generált
  szerkesztő-pluginjába.
- **Helyi fejlesztés kulcsok nélkül.** `npm run berlo:snapshot -- --tar <tár>` tiszta helyi tartalom-másolatot
  készít (szerkesztő-lista, piszkozatok és titok-gyanús sorok nélkül) a `studio:dev`-hez.
- **Keresőoptimalizálási kapuk a magban:** `check:sitemap` (minden nyilvános lapnak van helye a webhely-térképen,
  és fordítva), `check:orphans` (elérhetetlen modulok) és `check:belso-linkek` (nem létező lapra mutató link a
  tárban).
- **Meglévő oldal átvétele.** `npm run berlo:import-tar` egy meglévő tartalomtárat számolt, megismételhető futással
  alakít bérlői tárrá (blokktípus-átnevezés térkép szerint, `oldal.json`, `ceg.json`, a szerkesztő-lista nélkül).
- **Országos terület.** A cégadatok területe lehet „az ország egész területén”: ilyenkor a szöveg országos, és a
  strukturált adatban ország áll, nem város.

### Bérlő-teendő

- A következő mag-összefésülés után futtasd: `npm run berlo:bovitmenyek -- --doc`, és commitold a
  `docs/bovitesi-pontok.md`-t. Amíg ez nincs meg, a `check:bovitmenyek` BV6 piros.
- Ha a bérlőnek van kézzel írt lapja, a `check:sitemap` S1 megkéri a webhely-térképbeli helyét.
- A layout mély mag-importja figyelmeztetés, nem hiba; ráér a bérlő-API-ra átírni.

### Függőség-változás

- Nincs.

## v0.8.0

Minor kiadás. A keresők és az AI-asszisztensek a cég saját szövegét olvassák az oldalról, és sablon-mintát akkor sem
kapnak, ha egy cégadat még hiányzik. Mellette jön a sütik előzetes elfogadása, a kattintásra induló YouTube-videó és
a belső bérlők kezelése.

### Változás

- **Az llms.txt kezdőlap-sora a kezdőlap saját címét és leírását mondja.** Eddig a sablon címe állt itt, „MINTA:
  … kezdőlap” formában, akkor is, ha a böngészőben már a jó cím látszott.
- **A sablon minta-sora nem jut ki a gépnek szóló felületekre.** Ha egy cégadat, például a bemutatkozás, egy
  szolgáltatás vagy a terület, még a beállításkori minta, akkor az llms.txt, a nyilvános MCP, a JSON-LD és a lábléc
  kihagyja. Üres szakasz-cím sem marad utána. A demó bérlő továbbra is mutatja a mintát.
- **Az `audit_ai_readiness` új ellenőrzése megnevezi a minta-sort.** A `minta-gepi-felulet` mezőnként mondja meg,
  melyik cégadat vár még a cég saját szövegére, és hogy a `set_company_details` írja. Értéket nem talál ki. A cím és
  a leírás ajánlott hossza a szerkesztő plugin új `kereshetoseg` skilljének javaslata marad, nem pontszám.
- **WebSite és FAQPage strukturált adat.** Minden lapon egy WebSite objektum áll az oldal nevével és kezdő címével.
  A `landing-faq` blokkból a lap FAQPage-et kap, szóról szóra a látható kérdésekkel és válaszokkal. A
  `solution-faq` blokkét továbbra is a téma adja ki.
- **Mérés csak előzetes hozzájárulással.** Ha a bérlőnek van Google Analytics-azonosítója, a mérés csak az
  „Elfogadom” után indul, a Consent Mode v2 szerint, és a választás visszavonható. Azonosító nélkül nincs sáv és nincs gomb, a
  lap nem változik. A Vercel Web Analytics bérlőnként kapcsolható, alapból ki van kapcsolva.
- **Kattintásra induló YouTube-videó.** A videó-blokk eleme YouTube-címet is kaphat: amíg a látogató rá nem
  kattint, csak állókép látszik, és a youtube-nocookie.com nem töltődik be.
- **Belső bérlők.** Az ITLine saját oldalai belső bérlőként futhatnak, és a `STUDIO_NOINDEX_HOSTS` hosztjai nem
  kerülnek a keresőbe.

### Bérlő-teendő

- Nincs kötelező. Ahol a cégadat még minta, a szerkesztő Claude-ja a `kereshetoseg` vagy az `indulas` skill szerint
  pótolja a `set_company_details` eszközzel. Az `audit_ai_readiness` megmutatja, melyik mezőt.
- YouTube-videóhoz a bérlő CSP-jében kell a `https://www.youtube-nocookie.com` frame-forrás. Az új bérlő ezt
  magától megkapja.

### Függőség-változás

- `@vercel/analytics`, pontosan a 2.0.1-es verzió.

## v0.7.5

Javítókiadás: a v0.7.4 frissítése annál a bérlőnél megállt, ahol a beállításkori minta-lap és minta-cikk már archivált.

### Változás

- **Cikk és aloldal nélküli bérlő is átmegy a kiadás ellenőrzésein.** A mag önellenőrzései eddig feltételezték, hogy a
  bérlőnek van legalább egy cikke és egy aloldala. Egy egyoldalas oldalnál, ahol csak a kezdőlap és az MCP-lap él,
  ezek a mérések most megnevezett üzenettel kimaradnak, a cikkes tesztek pedig a beállításkori minta-cikken futnak.
  Üres tartalom-tükörnél a kapu továbbra is megáll.

### Bérlő-teendő

- Nincs.

### Függőség-változás

Nincs.

## v0.7.4

Két javítás a közzététel kapuin, az első ügyfél jogi lapjai és űrlapjai előtt.

### Változás

- **A kezdőlapra mutató adatkezelési link nem elég.** Ha egy kapcsolati űrlap adatkezelési linkje csak a kezdőlapra
  mutat, vagyis `/` vagy `/#`, a lap nem tehető közzé: ez helyőrző, mögötte nincs tájékoztató. A draft továbbra is
  menthető és javítható a Studióban. A kezdőlap egy szakaszára mutató link, például `/#adatkezeles`, elfogadott.
- **A lábléc linkje is elhelyezi a lapot.** Egy lap akkor is élesíthető, ha nincs a fejléc menüjében, de a közzétett
  oldal-keret láblécében link mutat rá: ez minden lapon látszik, ahogy a kódban rögzített lábléc-lapok. Így a jogi
  tudnivalók lapjához nem kell kampány-kivételt rögzíteni.

### Bérlő-teendő

- Nincs.

### Függőség-változás

Nincs.

## v0.7.3

Javítókiadás: a v0.7.2 bérlő-frissítése annál a bérlőnél megállt, ahol az előnézeten már új téma fut.

### Változás

- **A blokk-modell önellenőrzése a téma szerinti engedélylistát várja.** A v0.7.2 óta a lap engedélylistájában a
  bérlő-típusok a futó témáéi, az önteszt viszont még a fájl nyers listáját várta, ezért a frissítés kapuja leállt. Az
  önteszt most ugyanazt az igazítást várja, minden más mezőt változatlanul a fájllal vet össze.

### Bérlő-teendő

- Nincs.

### Függőség-változás

Nincs.

## v0.7.2

Javítókiadás a design-import első valós telepítése után: a saját blokktípust hozó téma már nem töri el az előnézet
buildjét.

### Változás

- **A téma saját blokktípusai nem törik el a másik layout buildjét.** A publikált lapokat az élesítésig két layout
  olvassa: az előnézet az új témával, az élő oldal a régivel. Ha az új téma saját blokktípust hozott, a publikált
  minta-lap engedélylistája eltért az új sablonétól, és az előnézet buildje „Hiányzó: berlo-…” hibával leállt. Most a
  bérlő-típusok listája mindig a futó témáé. A mag-típusok eltérése továbbra is megállítja a buildet, és egy blokk, amelynek
  típusát a téma nem ismeri, ugyanúgy hibát ad.
- **Az alap layout olvassa az oldal-keretet, a cégadatokat és a szakasz-horgonyokat.** Ugyanazt mutatja, amit egy
  importált téma: a fejléc sávja, a lábléc szövege és linkjei, a kapcsolat bevezetője a keretből jön.
- **A kép egy mező a lap-ellenőrzésben is.** A `check:lap-szerkezet` a `kep` értéket egészben kezeli, ahogy a Studio
  mezőfája, „Kép” felirattal: a benne lévő cím, méret és alt-szöveg nem kér külön feliratot, így a hős és a
  listaelemek képe sem buktatja a kaput.

### Bérlő-teendő

- Nincs.

### Függőség-változás

Nincs.

## v0.7.1

Javítókiadás: a v0.7.0 a csak magyar nyelvű bérlőknél nem fordult le, ezért a bérlők frissítése az első bérlőnél megállt.

### Változás

- **Az „Épül” oldal a cikk címén is lefordul egynyelvű bérlőnél.** A cikk-lap az „Épül” oldalnak a cikkek nyelvét adta át,
  amit a csak magyar bérlő nyelv-típusa nem fogadott el. Most a cikk nyelvét kapja, ha a bérlőnek van ilyen nyelve,
  különben a bérlő alapnyelvét. A kétnyelvű bérlőnél semmi nem változik.

### Bérlő-teendő

- Nincs. A v0.7.0 teendői érvényesek, ha a bérlő a v0.7.0-t még nem kapta meg.

### Függőség-változás

Nincs.

## v0.7.0

Egy új oldal az élesítésig „Épül” oldalt mutat a látogatónak. A cégadatokat a szerkesztő Claude-ja írja, és az élő oldal ezekből dolgozik. A felső sáv, a lábléc és a kapcsolat-bevezető a Studióban szerkeszthető, és a menüpont egy lap szakaszára is mutathat.

### Változás

- **„Épül” oldal az élesítésig** (`first-run-in-desktop`). A tartalom-tár `oldal.json` fájlja mondja meg, hogy az
  oldal épül vagy él. Amíg épül, a nyilvános hoszt minden lapja az „Épül” oldalt mutatja, és a gépi felületek, vagyis az
  `llms.txt`, a sitemap, a robots és a nyilvános MCP, csak a cég nevét adják ki. A Studio-hoszt közben a valódi lapokat
  mutatja. Ha a fájl hiányzik vagy hibás, az oldal épülőnek számít.
- **Cégadatok a tartalom-tárban**. A `set_company_details` eszköz és a Studio Cégadatok füle a `ceg.json`
  fájlba írja a telefont, az e-mailt, az adószámot, a székhelyet, a területet, a cég rövid leírását és a szolgáltatások
  mondatait. Az élő oldal ezeket a leíró értékei fölé teszi: a láblécben, a kapcsolat-blokkban, a JSON-LD-ben, az
  `llms.txt`-ben, a nyilvános MCP-ben és az oldal alapértelmezett leírásában. A témák az `await cegAdatok()` függvényből
  olvassák őket.
- **Élesítés a szerkesztő gombjával.** A `request_go_live` eszköz és a Studio Indulás füle ugyanazt a listát mutatja: mi
  akadályozza még az indulást, és mi csak javaslat. Mintaszöveg a közzétett lapon, a menüben vagy a cégadatok között
  blokkol. Az élesítés a közzétételi joggal rendelkező szerkesztő gombja.
- **Az első kapcsolat látszik.** Amikor a szerkesztő Claude-ja először hívja a Studio MCP-t, az `oldal.json` megjegyzi az
  időpontot, és az Indulás fül megmutatja.
- **A konzol látja az oldal állapotát.** Az üzemeltető konzolja aláírt kérdéssel kérdezi a Studiót a
  `/api/studio/oldal-allapot/` címen, és pontosan három értéket kap: épül vagy él, mikor élesítették, mikor csatlakozott
  először a Claude.
- **Az oldal kerete a Studióban** (`design-import-complete`). Az új Keret fül a felső sávot, a lábléc szövegét és
  linkjeit, valamint a kapcsolat-bevezetőt szerkeszti. A mentés piszkozatba megy, az élő oldal csak a szerkesztő
  publikálása után változik. A szerkesztő Claude-ja a `get_site_frame` és a `set_site_frame_field` eszközzel olvassa és
  írja a piszkozatot, publikálni nem tud. Keret nélkül az oldal ugyanúgy néz ki, mint eddig.
- **Menüpont egy lap szakaszára.** A menüpont célja lehet `/#kalkulator` vagy `/rolunk#ar`, ahol a „#” után a lap egyik
  blokkjának azonosítója áll. A mentés ellenőrzi, hogy a blokk létezik. Ha a blokk lekerül az élő lapról, a menüpont
  eltűnik az oldalról, a Studio menüjében pedig „sehova nem mutat” jelölést kap. Minden blokk elé horgony kerül, így a
  link oda görget.
- **A design menüje javaslatként jön.** Egy design telepítése a menüt külön javaslatba írja, és az élő menü nem változik
  tőle. A Studio Menü fülén „A design menüjének átvétele” betölti a javaslatot, és a szerkesztő mentése írja ki.
- **A téma saját blokkjainak képei.** A téma `tema.ts` fájlja a `kepMintak` mezőben megmondhatja, a saját blokktípusai
  hol hordoznak képet. Ezek a képhelyek a Studióban és a szerkesztő Claude-jával ugyanúgy cserélhetők, mint a mag blokkjaiéi.
- **A sitemap frissül.** A `sitemap.xml` útkezelő lett, ezért a Vercel nem fagyasztja be a buildkori állapotában. Tíz
  percenként, és minden tartalom-push után frissül.

### Bérlő-teendő

- **Kiadás előtt minden élő bérlő tárában legyen `oldal.json` „elo” értékkel**, különben az élő oldal az „Épül” oldal
  mögé kerül. Az üzemeltető `provision oldal-allapot` parancsa írja, és a kiadás első lépése ellenőrzi.
- Egy saját témájú bérlő a kiadás után is a leíró értékeit mutatja, amíg a témája nem az `await cegAdatok()` függvényből
  olvas. A téma egyszeri javítása a bérlő web-repójának `dev` ágán megy, az előnézeten ellenőrizve.
- A keret és a szakasz-horgony a preset és a két katalógus-téma fejlécében, láblécében, kapcsolat-blokkjában és
  lap-renderelőiben van benne. Egy saját témájú bérlő ezeket a téma következő futásakor kapja meg. A megoldás-lapok
  szakaszaihoz még nincs horgony.
- A konzol állapot-kérdéséhez az üzemeltető a `provision konzol-kulcs <id> --vegrehajt` paranccsal írja be a konzol
  nyilvános kulcsát. Enélkül a konzol azt írja, hogy az állapot nem kérdezhető, más nem változik.

### Függőség-változás

Nincs új függőség. Új, választható env: `STUDIO_KONZOL_KULCSOK`. Ebben vannak a konzol nyilvános kulcsai, és a
provisioner állítja.

## v0.6.2

A kapcsolati űrlapot mostantól a Studióban lehet beállítani, a kapcsolat-blokk alatti panelen, a blokk adatainak ismerete nélkül.

### Változás

- **Űrlap-panel a kapcsolat-blokk alatt** (`studio-form-panel`). Egy blokkhoz egy gombbal adható űrlap, és ugyanígy
  el is távolítható. Mezőnként beállítható a fajta, a felirat, hogy kötelező-e, és a választólista értékei. Mező
  felvehető, törölhető és átrendezhető. A panelen adható meg a küldés gomb szövege és az adatkezelési tájékoztató
  linkje is. Amíg a link hiányzik, a panel ugyanazt a mondatot mutatja, amivel a Studio a közzétételt elutasítja.
- **Ellenőrzött mentés.** A Studio csak olyan űrlapot ír a piszkozatba, amelyik átmegy a zárt mezőlistán, és minden
  mező tartós kulcsot kap. Fordított nyelvű lapon a mezők szerkezete zárva van, a feliratok ott is szerkeszthetők.
- Az általános mezőlista a kapcsolat-blokknál már nem mutatja az űrlap részeit, mert azokat a panel kezeli.

### Bérlő-teendő

- Nincs.

### Függőség-változás

Nincs.

## v0.6.1

Javítókiadás: a jelszavas belépés időzítés-tesztje terhelés alatt néha tévesen bukott, és ez a bérlők frissítését is megállította.

### Változás

- **Stabilabb időmérés a tesztben.** A teszt azt méri, hogy a belépés ugyanannyi ideig tart-e létező és nem létező
  címre. Eddig a három esetet egymás után mérte, így egy terhelési hullám csak az egyiket érte. Most körönként
  váltogatva mér, és ha az ál-ellenőrzés hiányzik, továbbra is tízszeres tartalékkal bukik. A belépés működése nem
  változott.

### Bérlő-teendő

- Nincs.

### Függőség-változás

Nincs.

## v0.6.0

A weboldal kapcsolati űrlapja mostantól valóban elküldi az érdeklődést a bérlő címére, és csak akkor ír sikert, ha a levél el is ment. Egy kapcsolat-blokk több kapcsolattartót is mutathat, a fejléc pedig kiírja a telefonszámot.

### Változás

- **Működő kapcsolati űrlap** (`first-tenant-fixes`). Az űrlap eddig egy külső szolgáltatónak küldött, amit az oldal
  biztonsági beállítása letiltott, és a látogató mégis sikert látott. Most az űrlap a magé: a mezőit a kapcsolat-blokk
  `urlap` mezője sorolja fel egy zárt listából (név, cég, telefon, e-mail, választólista, üzenet), és a beküldést a
  `/api/urlap/` út a közzétett lap blokkjához méri. Az elfogadott érdeklődés levélben megy a bérlő nyilvántartott
  kapcsolati címére, a válasz a látogató e-mail-címére megy, ha megadta. A weboldal a beküldést nem menti el. Ha a
  levél nem megy ki, a látogató ezt látja, a beírt szöveg megmarad, és a mondat megadja a telefonszámot.
- **Adatkezelési link nélkül nincs űrlap.** Egy lap, amelyen űrlap van, csak akkor tehető közzé, ha a kapcsolat-blokk
  megadja az adatkezelési tájékoztató linkjét. A link a küldés gomb mellett jelenik meg.
- **Kapcsolat-blokk űrlap nélkül.** Ha a blokknak nincs `urlap` mezője, a régi űrlap nem jelenik meg, csak az
  elérhetőségek.
- **Kapcsolattartók és telefon a fejlécben.** A kapcsolat-blokk `kapcsolattartok` listája személyenként egy kártyát ad
  névvel, szereppel, telefonnal és e-mail-címmel. A fejléc a telefonszámot hívható linkként mutatja asztalon és mobilon.
  Ha egy adat még a beállításkori minta-érték, és a bérlő nem bemutató cég, az a mező üresen marad.
- **A címsor nem törik szó közben.** Egy hosszú szó a címsorban egészben kerül a következő sorba.
- **Agent-kulcs a parancssorból.** Az üzemeltető `npm run studio:admin -- kulcs` paranccsal ad egy szerkesztőnek
  agent-kulcsot legfeljebb 30 napra, és `kulcs-vissza` paranccsal vonja vissza. A Studio szerkesztő-kezelő szövege
  ezt a parancsot nevezi meg.

### Bérlő-teendő

- A téma `ContactForm.tsx`-e mostantól a mag `KapcsolatUrlap` komponensét burkolja. A katalógus két témája és a preset
  már így van. Egy generált témánál ezt a fájlt, a `Contact.tsx`-et és a fejlécet egyszer át kell írni a preset
  mintájára.
- Ahol a lapon űrlap kell, a kapcsolat-blokk `urlap` mezőt kap a mezőkkel és az adatkezelési linkkel.

### Függőség-változás

Nincs új csomag. Három új, választható env a Production-ágon: `STUDIO_URLAP_RESEND_KEY` (titok),
`STUDIO_URLAP_CIMZETT` és `STUDIO_URLAP_FELADO`. A kiadás szétterítése ezeket a felállítás forrásaiból pótolja, ahol
hiányoznak. Nélkülük az űrlap azt mondja, hogy az üzenet nem ment el.

## v0.5.2

Ha egy új design az előnézeten vár, a Studio nem engedi kitenni azt a lapot, amelyik az új design blokkjait használja, amíg az élő oldal a régi designnal fut.

### Változás

- **Közzétételi védelem az új designhoz** (`design-to-site` 4.1). A Claude Designban rajzolt design először a Studio
  előnézetére kerül, a lapjai piszkozatként. Az élő oldal addig a régi designnal fut, és nem ismeri az új design saját
  blokkjait. A Studio ezért egy piszkozatot csak akkor tesz ki, ha minden saját blokkját ismeri az élő oldal. Ha nem,
  ezt mondja: „Ez a lap az új design blokkjait használja, és az élő oldal még a régi designnal fut. Előbb az új designt
  kell élesíteni, utána a lapot.” Hogy az élő oldal melyik blokkot ismeri, azt a tartalom-tár `design/elo.json` fájlja
  mondja meg. Ezt a telepítő írja, és az élesítés frissíti. Ha nincs ilyen fájl, mert nincs várakozó design, minden a
  régiben marad.

### Bérlő-teendő

- Nincs.

### Függőség-változás

Nincs.

## v0.5.1

A túl nagy design-csomagnál a Studio most olyan kiutat mond, ami létezik is.

### Változás

- **Túl nagy design-zip** (`design-upload` 5.1). A Claude Design a beszélgetéshez csatolt fotókat kétszer is a zipbe
  teheti, az `uploads/` és az `assets/` mappába, a lapok csak az utóbbit használják. Hat fotóval így lett egy 2,8 MB-os
  tervből 5,6 MB-os zip. A `create_design_upload` válasza és a `too_large` üzenet most azt kéri, hogy feltöltés előtt
  a lapok által nem használt képek kerüljenek ki a zipből. Ha így is nagy, a fotók egyenként a `create_image_upload`
  úton mennek fel. A korábbi „exportáld képek nélkül” tanács kikerült, mert ilyen export nincs.
- A 413-as „Request Entity Too Large” válaszról a `create_design_upload` most megmondja, hogy az is a túl nagy zipet
  jelenti.

### Bérlő-teendő

- Nincs.

### Függőség-változás

Nincs.

## v0.5.0

A Studióba fel lehet tölteni a Claude Designban megrajzolt kezdő designt, és egy új beszélgetésben vissza is lehet kérni. A képgenerálás kikerült.

### Változás

- **Kezdő design feltöltése** (`design-upload`). A `create_design_upload` egy 15 percig élő jegyet ad, és
  a kész `curl` parancsot. Ezzel a Claude Design „Project archive" zipje a Studióba megy. A Studio előbb ellenőrzi a
  zipet, és csak utána tárolja, egy verzióként a tartalom-repóban. A feltöltéstől a lapokon és az élő oldalon semmi nem
  változik.
- **A design visszakérése.** A `get_design` felsorolja a tárolt verziókat. Egy verzió számával a `DESIGN.md`-t, az
  átadási jegyzetet és a lapokat adja vissza szövegként, így egy új beszélgetés onnan folytatja, ahol az előző
  abbahagyta. Csak olvas, és minden előfizetési állapotban működik.
- **A design elemzése.** Az `analyze_design` a központi dobozban lefuttatja a design-elemzőt egy tárolt verzión. A válasz
  megmondja, melyik szakasz köthető meglévő blokkra, és melyikhez kell új. Modellt nem hív, és semmit nem ír.
- **Kikerült a képgenerálás**. A `generate_image` és az `image_gen_status` eszköz megszűnt. Képet továbbra is a
  `create_image_upload` és a `set_block_image` tesz a lapra.

### Bérlő-teendő

- Kézi teendő nincs. Az elemzéshez az üzemeltető állítja be a `STUDIO_DESIGN_SERVICE_URL`-t a Studio-ágon. Amíg ez
  nincs meg, az `analyze_design` `not_configured` választ ad, a feltöltés és a `get_design` enélkül is működik.

### Függőség-változás

Nincs új függőség. Új, választható env: `STUDIO_DESIGN_SERVICE_URL` (a doboz design-szolgáltatása).

## v0.4.0

A Studio MCP-n két új eszköz jelent meg a képgeneráláshoz, és a plugin frissítéséről szóló leírás a gépen futó telepítőhöz igazodik.

### Változás

- **Képgenerálás a Studio kapcsolóján át** (`studio-image-connector`). A `generate_image` egy képet készít az
  oldal beállított modelljével, és egyenesen a Studio tárába teszi. A válasz a kép címe, ezt a `set_block_image` teszi
  a lap draftjába. A generálástól a lapon semmi nem változik, és semmi nem kerül élesbe. Az `image_gen_status`
  megmondja, be van-e állítva a generálás, és mennyi maradt a napi keretből. Mindkettő Coworkban is működik, a
  szerkesztő gépén nem kell hozzá semmi. A kulcs és a napi keret a központi dobozban van, a bérlő env-jében nincs
  modell-kulcs.
- **A plugin frissítése Coworkban**. A `plugin_verzio` most azt mondja: előbb futtasd újra a telepítőt, az
  hozza le a legújabb ZIP-et, utána töltsd fel, és indítsd újra a Claude Desktopot. A gépen háttérben semmi nem fut.

### Bérlő-teendő

- A bérlőnél kézi teendő nincs. A képgenerálást az üzemeltető kapcsolja be a dobozban, a `kep-regisztral` paranccsal. Amíg ez
  nincs meg, a két eszköz `not_configured` választ ad.

### Függőség-változás

Nincs új függőség, és új env sincs: a képkérés a token-szolgáltatás meglévő beállításait használja.

## v0.3.2

A v0.3.1 kiegészítése: a csak magyar nyelvű bérlőre is kiadható.

### Változás

- **A kiadás kapuja csak magyar bérlőn is átmegy** (F29). A v0.3.1 kétnyelvű menüt mérő tesztjei a csak magyar
  bérlő fáján elbuktak, ezért a kiadás ott megállt, mielőtt bármit kitolt volna. Ezek a tesztek most csak
  kétnyelvű fán futnak, a csak magyar esetnek saját tesztje van.
- **Az agent a bérlő nyelveit kapja meg.** A menü-eszközök leírása eddig azt mondta, hogy a felirat egy string
  mindkét nyelvre, vagy magyar és angol pár. Csak magyar bérlőnél az angol felirat elutasítást kapott, és az
  elutasítás most megnevezi, milyen nyelvei vannak a bérlőnek.

### Bérlő-teendő

- Kézi teendő nincs. A csak magyar bérlő ezzel a kiadással kapja meg a v0.3.1 javítását is.

### Függőség-változás

Nincs új függőség.

## v0.3.1

Hibajavító kiadás a v0.3.0 után.

### Változás

- **A csak magyar nyelvű bérlő Studiója belépés után is megnyílik** (F29). A menü eddig mindig magyar és angol
  menüt olvasott, a csak magyar bérlő tárában viszont angol menü nincs, ezért a Studio kezdőlapja belépés után
  „Hiba történt” oldalt mutatott. A menü mostantól a bérlő saját nyelveit követi: a Menü panel angol oszlopa
  csak angol nyelvű bérlőnél jelenik meg, és mentéskor csak a bérlő nyelveinek menüje íródik ki. A kétnyelvű
  bérlőnél minden a régi marad.

### Bérlő-teendő

- Kézi teendő nincs, de a csak magyar bérlőnek ez a kiadás kell ahhoz, hogy a Studiót használni tudja.

### Függőség-változás

Nincs új függőség.

## v0.3.0

A mag a forrás-repó `main`-jéből, a v0.2.0 (`96b19bc`) óta érkezett változásokkal.

### Változás

- **Harmadik tár-hozzáférés: a token-szolgáltatás** (`content-token-service`). Két új, választható
  változó: `STUDIO_CONTENT_TOKEN_SERVICE_URL` és `STUDIO_CONTENT_TOKEN_SECRET`. Ha mindkettő be van állítva, a
  bérlő env-jében nincs App-kulcs: a Studio és az oldal a szolgáltatástól kér tokent, amely csak a bérlő saját
  tár-repójára szól. Productionben az olvasó titok áll, a Studio-ágon (Preview `dev`) az író. Ha a régi út (PAT
  vagy App) változója is ott van, a mag nem indul el, és a hibaüzenet felsorolja, mi ütközik.
- **A belépő link a rögzített Studio-címre mutat** (F27). Új változó: `STUDIO_PUBLIC_ORIGIN`, a provisioner
  `https://<studio-hoszt>` értékkel írja be. A belépő link és a képfeltöltő URL ebből épül. Ha hiányzik, a régi
  viselkedés marad: a kérés továbbított fejlécei döntenek. Ha nem puszta `http(s)` eredet, a belépés megáll, mert
  egy rossz hosztra mutató link oda küldené a szerkesztőt, ahol nincs munkamenete.
- **A belépő levél a válasz után megy ki**, legfeljebb 10 másodperces várakozással. Így a válaszidőből nem
  derül ki, van-e ilyen fiók, és egy lassú levelező nem tartja életben a függvényt.
- **`plugin_verzio`: külön lépések Chat/Cowork és Code módra.** Chat és Cowork módban a plugin csak feltöltött
  ZIP-ként jut el: Upload plugin, a telepítés `desktop` mappájából a legnagyobb verziójú ZIP, aztán Replace. Az
  új ZIP-et a bridge naponta odateszi. Code módban marad a marketplace „Check for updates” lépése, utána Update.

### Bérlő-teendő

- Semmi kötelező. A meglévő bérlő az App-kulccsal fut tovább, a token-szolgáltatásra a
  `token-szolgaltatas-atallas <id>` parancs állítja át, egy lépésben, hibánál automatikus visszaállítással.
- Ha a bérlő Studio-címe eltér a provisioner által ismerttől, a `STUDIO_PUBLIC_ORIGIN`-t a valódi címre állítsd,
  különben a belépő link a régi hosztra mutat.

### Függőség-változás

Nincs új függőség.

## v0.2.0

Az első kiadás a mostani forrás-repóból (eddig egy korábbi repó vágta). A mag a korábbi repó
`hosted-tenants` `aa6e880`-ja, ráadásul a lenti változás.

### Változás

- **Élesre a szerkesztő teszi, a Studio gombjával.** Az ajtó (`window.itStudio`, szerződés 1.18.0) élesre
  ható műveletei — `kozzetetel`, `lathatova`, `visszavonas`, `lapArchival`, `kozzetetelEsElesites`,
  `lapVisszaallit`, `menuKivetel`, `menuKivetelVissza`, `lapLathatova`, `lapVisszavon`, `draftPublikal`,
  `draftPublikalEsElesit`, `lapokArchival`, `menuSzerkeszt` — a TERVET továbbra is adják, az alkalmazó
  fázisukat (`tervAzonosito`-val) viszont `szemely_teszi_elesre` hibával elutasítják. Az MCP `edit_menu`
  ugyanígy: terv igen, az azonosítós hívásra `szemely_teszi_elesre` és a Studio Menü fülének linkje.
- **Két új, csak olvasó MCP-tool:** `audit_links` (a menü, a lap-blokkok és a cikkek belső linkjei nyelvenként, ok-kóddal
  és javítási vázlattal; külső linkek csak `kulso: true`-val, egy hatókörre, legfeljebb 20) és `audit_ai_readiness`
  (determinisztikus 0–100 pont kilenc mérésből: SEO-szöveg, sitemap, `llms.txt`, nyelvi párok, JSON-LD, `robots.txt`).
- A régi, átmeneti jelvény-kulcs és a két M3-kivétel kikerült (`sajatJelveny` az egyetlen kulcs).
- Az `asztalos` téma seedjéből kikerültek a kitöltetlen sablon-helyek (`[Megye neve]`, `[Település]`): a felállító
  ezekre írás előtt megállt. A cím „Egyedi konyhák és gardróbok · méretre gyártva".
- Új `npm test` (a mag egység-tesztjei).
- **Demó-cég mód.** Új, opcionális bérlő-mező: `demoCeg` (szöveg és egy link). Ha be van állítva, minden lap és
  cikk tetején sáv áll, és minden válasz `noindex` (meta-címke és `X-Robots-Tag`); a `robots.txt` ilyenkor nem
  hirdet sitemapot. A mező hiánya a régi viselkedés.
- **Alap szövegszabályok az új bérlőnek.** A `berlo:init` `src/tenant/copy-rules.json`-t is renderel (A1: mérés
  nélküli adatvédelmi vagy jogi állítás), így a Studio közzététele egy ilyen állítást az első naptól nem enged ki.

### Bérlő-teendő

- Egy agent, amelyik eddig az ajtón vagy az `edit_menu`-n élesített, most a tervet mutatja meg, és a
  szerkesztőt a Studio gombjához küldi. A szerkesztő a lap fölötti sáv gombjával (Publikálás…, Élesítés,
  Visszavonás, Archiválás…) és a Menü fülön a „Menü mentése" gombbal teszi élesre.
- Ha a bérlő tára még a régi jelvény-kulcsot hordoz, írd át `sajatJelveny`-re a merge előtt.
- A meglévő bérlő nem kapja meg magától az alap szövegszabályokat (a `src/tenant/**` a bérlőé). Ha kéred:
  másold a `berlo-sablon/src/tenant/copy-rules.json.sablon`-t `src/tenant/copy-rules.json`-ként, és vedd fel a
  `szovegSzabalyok` mezőt a `src/tenant/index.ts`-ben, ahogy a `berlo-sablon/src/tenant/index.ts.sablon` mutatja.

### Függőség-változás

Nincs új függőség; a `package-lock.json` újra feloldva.

## v0.1.13

Az első kiadás: egy korábbi repó `69d7237` mag-fájljai, a semleges alap-bérlő
(`pelda`) és a seed.

### Bérlő-teendő

Nincs — első kiadás.

### Függőség-változás

Nincs — első kiadás.
