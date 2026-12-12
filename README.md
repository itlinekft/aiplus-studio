# AI+ Studio

Agent-vezérelt weboldal Studióval. / An agent-driven website with a Studio.

Ebből a repóból a saját weboldaladat állítod be a saját GitHub- és Vercel-fiókodon. Az oldal egy Vercel-címen fut
(később a saját domaineden is), és a Studióban Claude-dal beszélgetve szerkeszted. / From this repository you set up
your own website on your own GitHub and Vercel accounts. It runs at a Vercel address (later at your own domain too),
and you edit it in the Studio by talking to Claude.

English: [Set up your own site with Claude](#set-up-your-own-site-with-claude).

## Nyílt forráskód, ingyen; segítünk, ha kéred

Ez a modul nyílt forráskódú (Apache-2.0, lásd [LICENSE](LICENSE)): ingyen letöltheted, használhatod, viheted.
Ha segítség kell, fizetősen vállaljuk: beüzemelés, testreszabás, a cégedre készített modul, betanítás:
[itline.hu](https://www.itline.hu/).
A Claude-pluginhoz fizetős Claude-előfizetés kell (Pro, Max, Team vagy magasabb).

## Open source and free; paid help if you want it

This module is open source (Apache-2.0, see [LICENSE](LICENSE)): free to download, use and take with you.
We offer paid help: setup, customisation, a module built for your firm, training:
[itline.hu](https://www.itline.hu/).
The Claude plugin needs a paid Claude plan (Pro, Max, Team or higher).

## Beállítás Claude-dal

### 0. Előfeltételek

1. **Fizetős Claude-csomag:** Pro, Max, Team vagy Enterprise ([a csomagok](https://claude.com/pricing)). Az ingyenes
   csomaggal nem működik.
2. **Claude, amelyben a beállítás fut:**
   - az alapút a Claude Desktop Code füle ([letöltés](https://claude.com/download), Windows és macOS), ezt mértük végig. Magához a Claude-hoz nem
     kell Node.js, a beállításhoz igen (4. pont). Linuxon a Claude Desktop béta: Ubuntu 22.04 vagy újabb, illetve Debian 12 vagy
     újabb, az Anthropic apt-tárolójából, `sudo`-val ([leírás](https://code.claude.com/docs/en/desktop-linux));
   - vagy a Claude Code egy terminálban, ezt még nem mértük ([leírás](https://code.claude.com/docs/en/setup)): macOS-en és Linuxon
     `curl -fsSL https://claude.ai/install.sh | bash`, Windows PowerShellben `irm https://claude.ai/install.ps1 | iex`.
3. **Fiókok:** [GitHub](https://github.com/signup) és [Vercel](https://vercel.com/signup). Cégnek készülő vagy pénzért
   beállított oldalhoz a Vercel Pro csomagja kell, mert a Vercel feltételei szerint a Hobby csomag csak személyes, nem
   kereskedelmi használatra való.
4. **Programok:** [Node.js](https://nodejs.org/en/download) 24 vagy újabb, [git](https://git-scm.com/downloads) és a
   [GitHub CLI](https://cli.github.com/) (`gh`). Ami hiányzik, azt Claude a beállítás elején felajánlja telepíteni,
   és csak az igened után telepíti (Windowson `winget`, macOS-en Homebrew). A telepítéshez rendszergazdai jog
   kellhet: Windowson a felugró jóváhagyást te adod meg.
   - macOS-en a [Homebrew](https://brew.sh) kell hozzá. Ha nincs, egy terminálban te telepíted, és a Mac jelszavadat
     kéri: `/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"`. Homebrew nélkül kézzel: a Node.js .pkg telepítője a nodejs.org oldalról, a `gh`
     .pkg csomagja (`gh_<verzió>_macOS_universal.pkg`) a [GitHub CLI kiadásai](https://github.com/cli/cli/releases)
     közül.
   - Linuxon (Debian, Ubuntu) ezeket te futtatod, mert `sudo` kell hozzájuk. A git a disztribúcióból jön, a `gh` a
     GitHub saját apt-tárolójából, a Node.js 24 a NodeSource-ból, mert a disztribúció saját Node.js-e régebbi a
     24-esnél. Csak a hiányzó sorát futtasd. Más disztribúción a saját csomagkezelőd megfelelőjét használd.

     ```sh
     sudo apt install -y git
     (type -p wget >/dev/null || (sudo apt update && sudo apt install wget -y)) && sudo mkdir -p -m 755 /etc/apt/keyrings && out=$(mktemp) && wget -nv -O$out https://cli.github.com/packages/githubcli-archive-keyring.gpg && cat $out | sudo tee /etc/apt/keyrings/githubcli-archive-keyring.gpg > /dev/null && sudo chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg && sudo mkdir -p -m 755 /etc/apt/sources.list.d && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" | sudo tee /etc/apt/sources.list.d/github-cli.list > /dev/null && sudo apt update && sudo apt install gh -y
     ns=$(mktemp) && curl -fsSL https://deb.nodesource.com/setup_24.x -o $ns && sudo -E bash $ns && sudo apt install -y nodejs; rm -f $ns
     ```

   Ha a beállítás később azt írja, hogy a Chromium le van töltve, de nem indul, Linuxon a klón mappájában futtasd:
   `npx playwright install-deps chromium` (a jelszavadat kéri).

   A futtatókörnyezetek Claude általi telepítése új, még nem mértük végig ([docs/MEASURED.md](docs/MEASURED.md)).

5. **A letöltéshez git kell** (1. lépés). Ha még nincs a gépeden:
   - Windows: `winget install --id Git.Git -e --source winget --accept-package-agreements --accept-source-agreements`
   - macOS: `brew install git`, vagy futtasd a `git --version` parancsot, és fogadd el a felugró ablakban a
     „command line developer tools” telepítését
   - Linux: `sudo apt install git`

   Ezt Claude is megteszi a Code fülön egy üres mappában, ha megkéred, és igent mondasz a parancsra.
6. **Újraindítás:** egy telepítés után lépj ki teljesen a Claude Desktopból, és indítsd újra, vagy nyiss új terminált.
   Addig a régi beállításokkal fut, és nem találja az új programokat.
7. **Idő és hely:** a mért beállítás Windowson 2 óra 37 percig tartott ([docs/MEASURED.md](docs/MEASURED.md)), ezért
   számolj 2–3 órával. Nagyjából 1,5 GB szabad hely kell: az oldal csomagjai kb. 620 MB, a Chromium a fejetlen
   változatával együtt kb. 700 MB (mérve, [docs/MEASURED.md](docs/MEASURED.md)).
8. **Gyors ellenőrzés** egy terminálban: `node --version; git --version; gh --version`.

### 1. A repó letöltése

A Claude Desktop Code fülén nyiss meg egy új, üres mappát (például `sajat-oldal`), és kérd: „Klónozd ebbe a mappába:
https://github.com/itlinekft/aiplus-studio.git”. Claude megmutatja a parancsot, és az igened után futtatja. Terminálban
ugyanez:

    git clone https://github.com/itlinekft/aiplus-studio.git sajat-oldal

Ne a ZIP-et töltsd le (Code › Download ZIP): abban nincs git-előzmény, és a beállítás a `repos` lépésnél megáll.

### 2. Indítás

Kezdj új munkamenetet a Claude Desktop Code fülén abban a mappában, amelyben a `README.md` van, hogy a beállítás
skillje betöltődjön (terminálban: `cd sajat-oldal`, aztán `claude`), és írd be: „Állítsd be az oldalamat.” Ha
Claude nem ismeri a beállítást, a skill nem töltődött be: kezdj új munkamenetet ugyanebben a mappában. Hogy hol tart a
beállítás, bármikor megnézheted: `node scripts/setup/check-step.mjs resume --lang hu`. A `studio-setup` skill lépésenként végigvezet a beállításon a saját GitHub- és
Vercel-fiókodon, és minden lépés után ellenőrzi, hogy rendben van-e. Ha közben abbahagyod, onnan folytatja, ahol
abbamaradt. Ha egy lépés megáll, a [TROUBLESHOOTING.md](TROUBLESHOOTING.md) segít: keresd benne az eredménysor
`key` mezőjét.

- Minden bejelentkezést és jóváhagyást te végzel: a GitHubot, a Vercelt, a két saját GitHub App létrehozását és
  telepítését (négy kattintás a GitHub oldalán, Claude nyitja meg őket), és a Studio első belépését. Tokent nem kell
  kézzel csinálnod. Claude soha nem kér jelszót vagy tokent. Ha mégis beillesztesz egy tokent a beszélgetésbe, azt nem használja: vond
  vissza, és csinálj helyette újat.
- A beállítás nem ír titkot a lemezre. Két bejelentkezés marad a gépeden, ahogy az eszközök maguk tárolják: a GitHub
  CLI-é (`gh`, a rendszer kulcstartójában) és a Vercel CLI-é (a saját bejelentkezési fájljában). A
  `gh auth logout` és a klón mappájában futtatott `node scripts/setup/vercel-login.mjs --logout` megszünteti őket.
- A beállítás angolul vagy magyarul beszél. Az oldal első nyelve a magyar, a második az angol.

A Cowork nem tudja futtatni: a parancssorában nincs `gh`, nem éri el a Vercel API-ját, és nem tudja megnyitni a
böngésződet. A sima csevegés sem, mert nincs parancssora.

### A szerkesztő-bővítmény

A Claude a Studióval a connectorán át dolgozik, ezt a beállítás `connect` lépése veszi fel (Customize › Connectors ›
Add custom connector). A szerkesztéshez ez magában elég, így mértük 2026-11-21-én. A Studio szerkesztő-bővítménye
(`aiplus-studio`) elérhető a nyilvános [itlinekft/aiplus-plugins](https://github.com/itlinekft/aiplus-plugins)
marketplace-en. A `connect` lépés minden futáskor megnézi, és megmondja, ott van-e. Így veheted fel:

- Claude Desktopban: kövesd a lenti „A Studio Claude Desktopban” rész lépéseit (a marketplace címe: `itlinekft/aiplus-plugins`);
- Claude Code-ban (2.1.292 vagy újabb): `claude plugin install aiplus-studio --marketplace itlinekft/aiplus-plugins`.

### Saját szerveren (VPS vagy irodai gép)

Ha Vercel helyett saját, bérelt Linux szerveren futtatnád az oldalt (Nginx + systemd + certbot, a tartalom továbbra is a
saját GitHub-repódban, a képek a szerver lemezén), a teljes útmutató a [deploy/vps/README.md](deploy/vps/README.md)
fájlban van. Ezt az utat bérelt Linux VPS-en végigmértük ([docs/MEASURED.md](docs/MEASURED.md)).

Irodai gépen (on-prem, saját hardveren) ugyanez a szerveres csomag fut, ha a router továbbítja a 80-as és a 443-as
portot nyilvános címre (a Claude felhőből csatlakozik a connectorhoz). Az irodai gépes esetet még nem mértük végig, a
részletek a [deploy/vps/README.md](deploy/vps/README.md) végén találhatók.

### A kapcsolati űrlap levélküldése

Az űrlap csak akkor küld levelet, ha az alábbi három beállítás megvan. Amíg bármelyik hiányzik, a kitöltő azt olvassa,
hogy az üzenet nem ment el. Ehhez [Resend](https://resend.com)-fiók és ott hitelesített saját domain kell. A kitöltő
üzenete a Resenden keresztül megy, ezt az adatkezelési tájékoztatódban is nevezd meg.

- `STUDIO_URLAP_RESEND_KEY`: a Resend csak küldésre jogosító kulcsa (titok);
- `STUDIO_URLAP_CIMZETT`: ahová az érdeklődések érkeznek;
- `STUDIO_URLAP_FELADO`: a feladó címe a hitelesített domainen.

A két címet magában írd be, név nélkül. Vercelen a projekt Production környezeti változói közé kerülnek, és új telepítés után élnek. Claude végigvezet rajta, ha
megkéred: „állítsuk be az űrlap levélküldését”. A lépés kihagyható. Saját szerveren a
[deploy/vps/README.md](deploy/vps/README.md) írja le.

### Cégnek, több szerkesztővel

Team vagy Enterprise csomagon a szervezet tulajdonosa egyszer veszi fel a Studio connectorát mindenkinek
(Organization settings › Connectors › Add › Custom › Web, ugyanazzal a címmel és OAuth-klienssel, mint a `connect`
lépésben; a menük nevét 2026-11-30-án néztük meg). A tagok a saját Customize › Connectors oldalukon csatlakoznak, a saját Studio-belépésükkel, a további
szerkesztőket pedig a Studióban hívod meg. A Claude Code felügyelt beállításaival
(`extraKnownMarketplaces`, `enabledPlugins`) a marketplace és a bővítmény mindenkinek felvehető
([leírás](https://code.claude.com/docs/en/plugins/org)).

<!-- install-guide:start (generated from studio.installGuide.desktop; edit the catalogue) -->
## A Studio Claude Desktopban

1. Nyisd meg a Claude Desktopban a Plugins oldalt. A Microsoft Store-ból telepített Windows alkalmazásban ez a bal oldali sávban Customize › Plugins, és a telepített pluginokat a Yours fül mutatja, mert az oldal a Discover fülön nyílik. A többi buildben Settings › Plugins. Az Add gombot azon az oldalon keresd; ha nincs ott, próbáld a másik útvonalat.
2. A Plugins oldalon nyomd meg az Add gombot, és válaszd az Add marketplace pontot. Régebbi buildekben ez Add from a repository néven szerepel. A „Select a repository” mezőbe ezt írd: <kiadó>/aiplus-plugins, ahol a <kiadó> az a GitHub-fiók, ahonnan ezt a repót klónoztad. Nyomd meg a Sync gombot.
3. A marketplace listájában több plugin is van: aiplus, aiplus-office, aiplus-kereso, aiplus-desktape és aiplus-studio. A Studióhoz ez kell:
   **aiplus-studio**
   Kattints rá, és nyomd meg az Add gombot. A többi a Studióhoz nem kell.
4. **Lépj ki teljesen a Claude Desktopból, és indítsd újra.** Windowson File › Exit. Ezt a bal felső sarokban a ≡ gomb menüje tartalmazza, vagy a menüsor, ha az ablak mutat ilyet. Macen Claude › Quit. ⚠ Az ablak bezárása ehhez nem elég: a plugin csak a teljes újraindítás után töltődik be.
5. Vedd fel a Studiódat connectorként: a Customize oldal Connectors fülén Add › Add custom connector. Két képernyő jön. Az elsőn a Server URL a Studiód címe /api/studio/mcp/ végződéssel, utána Continue. Ha ezt írja: „Your organization already has a connector with this URL”, a szervezetednek már van ilyen connectora: ne vedd fel újra, a Connectors listában azt használd. A másodikon a Name mezőbe írd be a Studiód nevét. Az előre kitöltött név a címből jön, ezért minden Studiónál ugyanaz, és két connectort nem tudnál megkülönböztetni. A Sign-in method OAuth, az OAuth client pedig magától „Claude's OAuth client (CIMD)”. Ezen ne változtass, Client ID-t nem kell megadni. Nyomd meg az Add gombot.
6. Nyomd meg a Connect gombot. A böngészőben megnyílik a Studiód belépő lapja, ott lépj be a szerkesztői címeddel: jelszóval, belépési linkkel vagy a levélben kapott kóddal. Ha nem nyílik meg böngésző, nyisd meg kézzel a Studiód címét /studio/belepes/ végződéssel.
7. A belépés után a Studio saját lapja kér engedélyt: azt írja, hogy a Claude a te nevedben szeretne hozzáférni a Studióhoz. Ha te kezdted a csatlakozást, nyomd meg az Engedélyezem gombot.
8. Ezután a böngésző a „Connect and open desktop app” gombot mutatja. Nyomd meg, és visszakerülsz a Claude Desktopba.
9. Nyiss egy új beszélgetést, és kérdezd meg: „Melyik Studióhoz kapcsolódsz, és friss-e a pluginom?” Az első kérdéseknél a Claude engedélyt kér, akár többször egymás után, a kártyán ez áll: „Claude wants to use …”. Az olvasó eszközöknél nyugodtan választhatod az Always allow gombot. Ha nem akarsz egyenként kattintani, nyisd meg a Studio connectorának oldalát a Customize › Connectors alatt, és a Tool permissions panelben állítsd a Read-only tools csoportot Always allow-ra. A panel az eszközöket a címükön sorolja fel, nem a nevükön. Az írás így is két lépésben megy: a Claude előbb megmutatja a tervet, és csak a kifejezett igened után ír.
10. Ha a Claude a te Studiódat nevezte meg, nyiss a Cowork fülön egy új feladatot, és írd be: „mi jön most?” A Claude megnézi, hol tart az oldalad, és megmondja a következő lépést.

### A plugin frissítése

1. Nyisd meg a plugin oldalát. A Microsoft Store-ból telepített Windows alkalmazásban ez a bal oldali sávban Customize › Plugins › Yours, mert az oldal a Discover fülön nyílik. A többi buildben Settings › Plugins › Your plugins. Kattints az AI+ Studio pluginra, és nyomd meg az Update gombot. Ha az Update szürke, nyisd meg mellette a „…” menüt, nyomd meg a Check for updates pontot, és várj nagyjából tíz másodpercet: a gomb magától aktív lesz. Ez a menü ugyanezt nézi meg akkor is, ha az Update aktív. Ha nincs újabb verzió, ezt írja: „No changes since the last release.” A válasz is tíz másodperc körül késik, és csak néhány másodpercig látszik.
2. **Lépj ki teljesen a Claude Desktopból, és indítsd újra.** Windowson File › Exit. Ezt a bal felső sarokban a ≡ gomb menüje tartalmazza, vagy a menüsor, ha az ablak mutat ilyet. Macen Claude › Quit. ⚠ Az ablak bezárása ehhez nem elég.
3. Az újraindítás után a telepített verziót a plugin oldalán a Contents fülön, a többi buildben a Files fülön, a .claude-plugin/plugin.json fájlban látod. A kilépés előtt ez még a régi verziót mutatja, és a plugin leírása is a régit mutathatja egy ideig, mert a Desktop a régit tárolja.
4. Nyiss egy új beszélgetést, és kérdezd meg: „Melyik Studióhoz kapcsolódsz, és friss-e a pluginom?” A Claude a plugin_verzio válaszából mondja meg, melyik verzió fut. Ezt nézd, ne a plugin leírását.

A bal oldali sáv alján megjelenő „Update available” a Claude Desktop saját frissítése, a pluginhoz nincs köze.
<!-- install-guide:end -->

## Set up your own site with Claude

### 0. Before you start

1. **A paid Claude plan:** Pro, Max, Team or Enterprise ([the plans](https://claude.com/pricing)). The free plan does
   not work.
2. **Claude, where the setup runs:**
   - the default route is the Code tab of Claude Desktop ([download](https://claude.com/download), Windows and macOS), the one measured end to end. Claude itself needs no
     Node.js; the setup does (item 4). On Linux, Claude Desktop is a beta: Ubuntu 22.04 or newer, or Debian 12
     or newer, from Anthropic's apt repository, with `sudo` ([guide](https://code.claude.com/docs/en/desktop-linux));
   - or Claude Code in a terminal, not measured yet ([guide](https://code.claude.com/docs/en/setup)): on macOS and Linux
     `curl -fsSL https://claude.ai/install.sh | bash`, in Windows PowerShell `irm https://claude.ai/install.ps1 | iex`.
3. **Accounts:** [GitHub](https://github.com/signup) and [Vercel](https://vercel.com/signup). A site for a business,
   or one set up for pay, needs Vercel's Pro plan: Vercel's terms allow the Hobby plan for personal, non-commercial use
   only.
4. **Programs:** [Node.js](https://nodejs.org/en/download) 24 or newer, [git](https://git-scm.com/downloads) and the
   [GitHub CLI](https://cli.github.com/) (`gh`). Claude offers to install the missing ones at the start of the setup,
   and installs them only after your yes (`winget` on Windows, Homebrew on macOS). Installing may need administrator
   rights: on Windows you answer the prompt that appears.
   - On macOS this needs [Homebrew](https://brew.sh). If it is missing, you install it in a terminal, and it asks for
     your Mac password: `/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"`. Without Homebrew, by hand: the Node.js .pkg installer from nodejs.org, the
     `gh` .pkg package (`gh_<version>_macOS_universal.pkg`) from the
     [GitHub CLI releases](https://github.com/cli/cli/releases).
   - On Linux (Debian, Ubuntu) you run these yourself, since they need `sudo`. git comes from the distribution,
     `gh` from GitHub's own apt repository, Node.js 24 from NodeSource, since the distribution's own Node.js is older
     than 24. Run only the lines of what is missing. On another distribution, use your own package manager's
     equivalent.

     ```sh
     sudo apt install -y git
     (type -p wget >/dev/null || (sudo apt update && sudo apt install wget -y)) && sudo mkdir -p -m 755 /etc/apt/keyrings && out=$(mktemp) && wget -nv -O$out https://cli.github.com/packages/githubcli-archive-keyring.gpg && cat $out | sudo tee /etc/apt/keyrings/githubcli-archive-keyring.gpg > /dev/null && sudo chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg && sudo mkdir -p -m 755 /etc/apt/sources.list.d && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" | sudo tee /etc/apt/sources.list.d/github-cli.list > /dev/null && sudo apt update && sudo apt install gh -y
     ns=$(mktemp) && curl -fsSL https://deb.nodesource.com/setup_24.x -o $ns && sudo -E bash $ns && sudo apt install -y nodejs; rm -f $ns
     ```

   If the walk later says Chromium is downloaded but does not start, run this in the clone's folder on Linux:
   `npx playwright install-deps chromium` (it asks for your password).

   Claude installing the runtimes is new and not measured end to end yet ([docs/MEASURED.md](docs/MEASURED.md)).

5. **The download needs git** (step 1). If it is not on your machine yet:
   - Windows: `winget install --id Git.Git -e --source winget --accept-package-agreements --accept-source-agreements`
   - macOS: `brew install git`, or run `git --version` and accept the window that offers the command line developer
     tools
   - Linux: `sudo apt install git`

   Claude does this too, in the Code tab in an empty folder, if you ask it and say yes to the command.
6. **Restart:** after an install, quit Claude Desktop fully and start it again, or open a new terminal. Until then it
   runs with the old settings and does not find the new programs.
7. **Time and disk:** the measured setup took 2 h 37 min on Windows ([docs/MEASURED.md](docs/MEASURED.md)), so allow
   2–3 hours. You need about 1.5 GB free: the site's packages take about 620 MB, Chromium with its headless shell about
   700 MB (measured, [docs/MEASURED.md](docs/MEASURED.md)).
8. **A quick check** in a terminal: `node --version; git --version; gh --version`.

### 1. Get the repository

In the Code tab of Claude Desktop, open a new, empty folder (for example `my-site`) and ask: "Clone
https://github.com/itlinekft/aiplus-studio.git into this folder." Claude shows the command and runs it after your yes.
The same in a terminal:

    git clone https://github.com/itlinekft/aiplus-studio.git my-site

Not the ZIP (Code › Download ZIP): it has no git history, and the setup stops at the `repos` step.

### 2. Start

Start a new session in the Code tab of Claude Desktop in the folder that holds `README.md`, so the setup's skill
loads (in a terminal: `cd my-site`, then `claude`), and type: "Set up my site." If Claude does not know the setup,
the skill did not load: start a new session in the same folder. To see where the setup stands at any time:
`node scripts/setup/check-step.mjs resume --lang en`. The `studio-setup` skill walks you through it on your own GitHub and Vercel accounts, one step at a
time, and checks each step before the next. If you stop, it goes on where it left off. If a step stops,
[TROUBLESHOOTING.md](TROUBLESHOOTING.md) helps: look up the `key` of the result line there.

- You sign in and approve everything yourself: GitHub, Vercel, creating and installing your own two GitHub Apps (four
  clicks on GitHub's pages, which Claude opens for you), and the Studio's first sign-in. You make no token by hand.
  Claude never asks for a password or a token. If you paste a token into the chat, it is not used: revoke it and make a new one.
- The walk writes no secret to disk. Two sign-ins stay on your machine, kept by the tools themselves: the GitHub CLI's
  (`gh`, in the system keyring) and the Vercel CLI's (in its own login file). `gh auth logout` and
  `node scripts/setup/vercel-login.mjs --logout`, run in the clone's folder, end them.
- The walk speaks English or Hungarian. The site's first language is Hungarian, and English is the second.

Cowork cannot run the walk: its shell has no `gh`, cannot reach Vercel's API and cannot open your browser. Chat cannot
either: it has no shell.

### The editor plugin

Claude works with the Studio through its connector, which the setup's `connect` step adds (Customize › Connectors ›
Add custom connector). That alone is enough for editing; we measured it on 2026-11-21. The Studio's editor plugin
(`aiplus-studio`) is in the public [itlinekft/aiplus-plugins](https://github.com/itlinekft/aiplus-plugins)
marketplace. The `connect` step looks each time it runs, and says whether it is there. Add it like this:

- in Claude Desktop: follow the steps in the "A Studio Claude Desktopban" section above (marketplace address: `itlinekft/aiplus-plugins`);
- in Claude Code (2.1.292 or newer): `claude plugin install aiplus-studio --marketplace itlinekft/aiplus-plugins`.

### On your own server (VPS or office machine)

To run the site on your own Linux server instead of Vercel (Nginx + systemd + certbot, content still in your own GitHub
repository, images on the server's disk), follow [deploy/vps/README.md](deploy/vps/README.md). This route has been
measured on a rented Linux VPS ([docs/MEASURED.md](docs/MEASURED.md)).

On an office machine (on-prem, your own hardware) the same server kit runs when your router forwards ports 80 and 443
to a public address (Claude connects to custom connectors from Anthropic's cloud). The office-server case is not
measured yet; see [deploy/vps/README.md](deploy/vps/README.md) for what differs.

### The contact form's mail

The form sends mail only when these three settings are made. While any of them is missing, the visitor reads that the
message was not sent. It needs a [Resend](https://resend.com) account and a domain of your own verified there. The
visitor's message passes through Resend, so name it in your privacy notice.

- `STUDIO_URLAP_RESEND_KEY`: a send-only Resend key (a secret);
- `STUDIO_URLAP_CIMZETT`: where the enquiries arrive;
- `STUDIO_URLAP_FELADO`: the sender address on the verified domain.

Write both addresses bare, without a name. On Vercel they go into the project's Production environment variables and take effect with a new deployment. Claude walks
you through it when you ask: "set up the contact form's mail". The step can be skipped. On your own server see
[deploy/vps/README.md](deploy/vps/README.md).

### For a company with several editors

On a Team or Enterprise plan the organisation's owner adds the Studio connector once for everyone (Organization
settings › Connectors › Add › Custom › Web, with the same address and OAuth client as in the `connect` step; labels
last checked on 2026-11-30). Members
connect on their own Customize › Connectors page with their own Studio sign-in, and you invite more editors in the
Studio. Claude Code's managed settings (`extraKnownMarketplaces`, `enabledPlugins`) can add the
marketplace and the plugin for everyone ([guide](https://code.claude.com/docs/en/plugins/org)).

<!-- studio-setup:tested -->
## Tested so far / Eddig tesztelve

Each line rests on an entry of [docs/MEASURED.md](docs/MEASURED.md). / Minden sor mögött a [docs/MEASURED.md](docs/MEASURED.md) egy bejegyzése áll.

| Surface / Felület | Windows | macOS | Linux |
|---|---|---|---|
| Claude Desktop, Code tab (Vercel route / Vercel út) | full walk measured to go-live three times (2026-11-21 on v0.11.0; 2026-12-01 on v0.13.30; 2026-12-07 on v0.14.17 with GitHub Apps, break-and-resume and Cowork editing) / a teljes beállítás háromszor mérve az élesítésig (2026-11-21, v0.11.0; 2026-12-01, v0.13.30; 2026-12-07, v0.14.17 GitHub Appokkal, folytatással és Cowork-szerkesztéssel) | not tested yet / még nem teszteltük | not tested yet / még nem teszteltük |
| Own server (rented Linux VPS, `deploy/vps/README.md`) / Saját bérelt Linux VPS | driven from Windows over SSH to Ubuntu 24.04 VPS (2026-12-07/08, v0.14.18 to go-live + article; v0.14.19 re-walk of kit, seed and TLS) / Windowsról SSH-n mérve Ubuntu 24.04 VPS-re (2026-12-07/08, v0.14.18 élesítésig + cikk; v0.14.19 újramérés) | not tested yet / még nem teszteltük | measured on Ubuntu 24.04 VPS (server side) / Ubuntu 24.04 VPS-en mérve (szerver oldal) |
| Office server behind a router (on-prem) / Irodai szerver router mögött | not tested yet / még nem teszteltük | not tested yet / még nem teszteltük | not tested yet / még nem teszteltük |
| Claude Code in a terminal / terminálban | not tested yet / még nem teszteltük | not tested yet / még nem teszteltük | not tested yet / még nem teszteltük |
| Node.js, git and gh installed by Claude; the Vercel sign-in helper (`vercel-login.mjs`) / a Node.js, a git és a gh telepítése Claude-dal; a Vercel-bejelentkezés segédje | measured in part (2026-12-01): the offer, the yes, the commands, the restart and the sign-in helper; the installs themselves were finished as administrator outside Claude / részben mérve (2026-12-01): az ajánlat, az igen, a parancsok, az újraindítás és a bejelentkezési segéd; magát a telepítést rendszergazdaként, Claude-on kívül fejeztük be | not tested yet / még nem teszteltük | not tested yet / még nem teszteltük |
| Cowork | measured: cannot run the setup walk; daily editing measured (2026-12-07/08) / mérve: a beállítást nem tudja futtatni; a napi szerkesztést végigmértük (2026-12-07/08) | not tested yet / még nem teszteltük | not tested yet / még nem teszteltük |
| Chat | cannot run it: no shell / nem tudja futtatni: nincs parancssora | cannot run it / nem tudja futtatni | cannot run it / nem tudja futtatni |
<!-- /studio-setup:tested -->

## What the setup downloads / Mit tölt le a beállítás

| What / Mi | From / Honnan | Who / Ki |
|---|---|---|
| Node.js 24 or newer | nodejs.org (`winget`, Homebrew) | Claude after your yes, or you / Claude az igened után, vagy te |
| git | git-scm.com (`winget`, Homebrew, apt) | you before the clone, or Claude after your yes / te a letöltés előtt, vagy Claude az igened után |
| GitHub CLI (`gh`) | cli.github.com (`winget`, Homebrew, GitHub's apt repository) | Claude after your yes, or you / Claude az igened után, vagy te |
| the site's packages (`npm ci`), about 620 MB / az oldal csomagjai, kb. 620 MB | the npm registry, registry.npmjs.org | the walk, after your yes / a beállítás, az igened után |
| Vercel CLI 66.6.0 (pinned in `scripts/setup/vercel-cli.json`) | the npm registry | the walk, after your yes / a beállítás, az igened után |
| Chromium and its headless shell, about 700 MB: the `site` step draws the site's favicons and share image with it / a Chromium és a fejetlen változata, kb. 700 MB: a `site` lépés ezzel rajzolja meg az oldal ikonjait és megosztási képét | Playwright's download: cdn.playwright.dev, playwright.download.prss.microsoft.com | the walk, after your yes / a beállítás, az igened után |

## Az oldal felépítése

Agent-vezérelt weboldal Studióval, üres projektként. Egy cég saját oldal-repója ebből a repóból indul, és a mag
kiadásait `git merge`-dzsel kapja (`upstream` remote, `vX.Y.Z` tag). A csomag neve `studio-core`.

- **Mag** (`ownership.json` → `core`, `coreOther`): a saját oldal nem módosítja, a hibája egy új kiadásban javul.
- **Bérlő-réteg** (`ownership.json` → `tenant`, a `.gitattributes`-ban `merge=ours`): `src/tenant/**`,
  `messages/tenant/**`, `berlo.json`, `public/**`, `content/**`. Ezek az oldal tulajdonosáé, a mag-merge nem írja felül őket.
- A minta-oldal a kitalált „Példa Kft."; minden `MINTA:`/`SAMPLE:` szöveget élesítés előtt ki kell cserélni.

Fejlesztőknek: [START.md](START.md). Változások: [CHANGELOG.md](CHANGELOG.md).

**Licenc.** A mag az Apache License 2.0 alatt érhető el, a szövege a [LICENSE](LICENSE) fájlban van. A
[NOTICE](NOTICE) leírja, mi tartozik egy kiadáshoz: egy valódi oldalon a minta-oldal helyére kerülő saját fájlok a
tulajdonosuké, ezekre a kiadás licence nem vonatkozik.

A saját telepítésű Studión a kinézetet a Claude Code építi be. Ezt még nem próbáltuk végig.

## Frissítés

Ha az oldalt az ITLine üzemelteti, a frissítést is az ITLine végzi.

Saját telepítésnél nyisd meg a klón mappáját a Claude Code-ban, és kérd meg Claude-ot: „van új verzió?” vagy „frissítsd
a Studiót”. A `studio-update` skill végigvezet a frissítésen. Megnézi, van-e újabb kiadás, és elmondja, mi változott
benne. Csak a kiadó kulcsával aláírt kiadást olvasztja be. Ütközésnél a mag fájljaiban a kiadás változatát veszi, a saját
fájljaidban a tiédet. Lefuttatja az ellenőrzéseket, aztán az igened után előbb a Studio ágára (`dev`) tölt fel, ahol maga a Studio fut a saját
vercel.app címén, és egy újabb igen után az élő oldalra.

A mag fájljait ne módosítsd: a saját kódod a bővítési pontokba kerül (`docs/extension-points.md`), és ha egy
mag-fájl el van térve, a frissítés megáll, a `check:mag` pedig minden futáskor figyelmeztet rá. A saját oldal-fájljaidban
(`merge=ours`) a te változatod marad meg akkor is, ha a kiadás is javított rajtuk. Az ilyen fájlokat a frissítés
egyenként megnevezi, azzal a paranccsal együtt, amelyik megmutatja a kiadás változását.

Kézzel, vagy ha a klónod még a skill előtti kiadásról jön: a nyilvános repó a klónod `upstream` remote-ja, a beállítás
`repos` lépése nevezte át erre (`git remote -v` mutatja). Ha nincs ilyen remote, vedd fel:
`git remote add upstream https://github.com/itlinekft/aiplus-studio.git`. Egy kiadás tagjét csak akkor olvaszd be,
ha a `git tag -v` elfogadta az aláírását, és a beolvasztás után telepíts és ellenőrizz:

    git config merge.ours.driver true
    git fetch upstream --tags
    git tag -v vX.Y.Z
    git merge vX.Y.Z
    npm install
    npm run check

A `git tag -v` az aláíró kulcsot egy `allowed_signers` fájlból veszi (`git config gpg.ssh.allowedSignersFile
<fájl>`). A kulcs sora a [SECURITY.md](SECURITY.md) „Verifying a release” részében van (angol nyelvű).

On a self-installed Studio the look is built in by Claude Code. We have not tried this end to end yet.

## Updating

If ITLine runs the site, ITLine does the update too.

On your own installation, open the clone's folder in Claude Code and ask Claude: "is there a new version?" or "update the
Studio". The `studio-update` skill walks you through it. It checks for a newer release and tells you what changed in
it. It merges only a release signed with the publisher's key. On a conflict it takes the release's version of core files
and yours of your own files. It runs the checks, then, after your yes, pushes first to the Studio branch (`dev`, where the
Studio runs on its own vercel.app address), and after another yes to the live site.

Do not change the core's files: your own code goes into the extension points (`docs/extension-points.md`). The update
stops on a changed core file, and `check:mag` warns about it on every run. Your own site files (`merge=ours`) keep
your version even when the release fixed something in them too. The update names each such file, with the command that
shows the release's change.

By hand, or when your clone comes from a release before the skill: the public repository is your clone's `upstream`
remote, renamed so by the setup's `repos` step (`git remote -v` shows it). Without it, add it:
`git remote add upstream https://github.com/itlinekft/aiplus-studio.git`. Merge a release tag only once `git tag -v`
accepted its signature, then install and check:

    git config merge.ours.driver true
    git fetch upstream --tags
    git tag -v vX.Y.Z
    git merge vX.Y.Z
    npm install
    npm run check

`git tag -v` reads the signing key from an `allowed_signers` file (`git config gpg.ssh.allowedSignersFile <file>`).
The key's line is in [SECURITY.md](SECURITY.md), "Verifying a release".

## Évente egyszer: a tartalom-tokenek megújítása

Ez csak a korábban, tokenekkel beállított oldalakra vonatkozik. A mostani beállítás `app` lépése két saját GitHub
Appot hoz létre, és egy App kulcsa nem jár le, így nincs mit megújítani. A tokenekkel beállított oldal át is állhat
Appokra: kérd meg Claude-ot, hogy futtassa a beállítás `app` lépését.

A tokenekkel beállított oldal két GitHub-tokenje egy évig érvényes. A lejárat napját a beállítás feljegyzi
(`.studio-setup/state.json`, `tokenExpiry`), és ha 14 napon belül újra futtatod a `check-step.mjs`-t, figyelmeztet.
Ha lejártak, az oldal nem olvassa a tartalmat, és a Studio nem ment. Tegyél egy emlékeztetőt a naptáradba a lejárat elé,
és akkor kérd meg Claude-ot: „újítsd meg a tartalom-tokeneket”. Claude végigvezet az új tokeneken és a
`check-step.mjs renew-token` parancson.

## Once a year: renew the content tokens

This applies only to sites set up earlier with tokens. Today's setup makes your own two GitHub Apps in its `app`
step, and an App's key does not expire, so there is nothing to renew. A site set up with tokens can move to Apps: ask
Claude to run the setup's `app` step.

The two GitHub tokens of a site set up with tokens are valid for one year. The setup records the expiry date
(`.studio-setup/state.json`, `tokenExpiry`) and warns when you run `check-step.mjs` again within 14 days of it.
Once they expire, the site no longer reads its content and the Studio does not save. Put a reminder in your calendar
before the date, and then ask Claude: "renew the content tokens". Claude walks you through the new tokens and the
`check-step.mjs renew-token` command.

## Az oldal megszüntetése saját telepítésnél

Saját telepítésnél semmi nem jár le és semmi nem zárolódik: az oldal és a Studio addig fut, amíg a GitHub- és a
Vercel-fiókod fenntartja, és senki nem kapcsolja ki helyetted. Ha megszüntetnéd, töröld, amit a beállítás létrehozott.
Minden lépést te végzel, Claude végigvezet rajtuk, ha megkéred, hogy szüntesse meg az oldalt.

1. A Vercelen az oldal projektjét (a projekt beállításai között: Delete Project) és a hozzá kötött Blob store-t (a
   Storage fülön).
2. A GitHubon a két tartalom-Appot (Settings › Developer settings › GitHub Apps, szervezeti repónál a szervezet
   beállításai között; az App Advanced részén Delete GitHub App), tokenekkel beállított oldalnál a két tartalom-tokent
   (Settings › Developer settings › Personal access tokens › Fine-grained tokens), és
   a Vercel GitHub-alkalmazásának hozzáférését (Settings › Applications › Installed GitHub Apps › Vercel: vedd ki a két
   repót, vagy távolítsd el az alkalmazást, ha másra nem használod a Vercelt).
3. A két privát repót, az oldalét és a tartalomét, ha a tartalomra sincs már szükséged. Előtte tölts le róluk egy
   másolatot, ha később még kellhet.
4. A Claude-ban a Studio connectorát (Customize › Connectors), és az `aiplus-studio` bővítményt, ha felvetted.
5. A gépeden a két bejelentkezést, még a klón mappájának törlése előtt: `gh auth logout`, és a klón mappájában
   `node scripts/setup/vercel-login.mjs --logout`. Ha a mappát már törölted, a Vercel CLI bejelentkezése egy fájl:
   Linuxon `~/.local/share/com.vercel.cli/auth.json`, Windowson és macOS-en a `com.vercel.cli` nevű mappában (ezt
   még nem mértük). A klón mappájával együtt törlődik a
   beállítás állapotfájlja (`.studio-setup/`) és a Claude-nak felvett tiltó szabályok is
   (`.claude/settings.local.json`). A Chromium a klónon kívül van, a Playwright mappájában: Windowson
   `%LOCALAPPDATA%\ms-playwright`, macOS-en `~/Library/Caches/ms-playwright`, Linuxon `~/.cache/ms-playwright`.
6. Az npm gyorsítótára, ha másra nem használod: `npm cache clean --force`.
7. Ha a Node.js-t, a gitet vagy a `gh`-t csak ehhez telepítetted: Windowson `winget uninstall --id <azonosító>`
   (`OpenJS.NodeJS.LTS`, `Git.Git`, `GitHub.cli`), macOS-en `brew uninstall node git gh`, Linuxon
   `sudo apt remove nodejs gh git`, és a felvett apt-források a kulcsaikkal:
   `sudo rm -f /etc/apt/sources.list.d/github-cli.list /etc/apt/sources.list.d/nodesource.sources
   /etc/apt/keyrings/githubcli-archive-keyring.gpg /usr/share/keyrings/nodesource.gpg`. A Homebrew-t a saját
   eltávolító szkriptjével veszed le ([brew.sh](https://brew.sh)), ha csak ehhez telepítetted.

## Taking your own site down

On your own installation nothing lapses and nothing locks: the site and the Studio run as long as your GitHub and
Vercel accounts keep them, and nobody switches them off for you. To take the site down, remove what the setup made.
You do each step yourself; Claude can walk you through them (ask it to take the site down).

1. On Vercel: the site's project (Delete Project, in the project's settings) and the Blob store bound to it (the
   Storage tab).
2. On GitHub: the two content Apps (Settings › Developer settings › GitHub Apps, for an organization's repository in the
   organization's settings; Delete GitHub App in each App's Advanced section), on a site set up with tokens the two
   content tokens (Settings › Developer settings › Personal access tokens › Fine-grained tokens),
   and the Vercel GitHub app's access (Settings › Applications › Installed GitHub Apps › Vercel: remove the two
   repositories, or uninstall the app if you use Vercel for nothing else).
3. The two private repositories, the site's and the content's, if you no longer need the content. Download a copy
   first if you may want it later.
4. In Claude: the Studio's connector (Customize › Connectors), and the `aiplus-studio` plugin if you added it.
5. On your machine, before you delete the clone's folder: the two sign-ins, with `gh auth logout` and, in the
   clone's folder, `node scripts/setup/vercel-login.mjs --logout`. If the folder is already gone, the Vercel CLI's
   sign-in is a file: `~/.local/share/com.vercel.cli/auth.json` on Linux, in a folder named `com.vercel.cli` on
   Windows and macOS (not measured yet). Deleting the clone's folder also
   removes the setup's state file (`.studio-setup/`) and the deny rules it added (`.claude/settings.local.json`).
   Chromium sits outside the clone, in Playwright's folder: `%LOCALAPPDATA%\ms-playwright` on Windows,
   `~/Library/Caches/ms-playwright` on macOS, `~/.cache/ms-playwright` on Linux.
6. npm's cache, if you use npm for nothing else: `npm cache clean --force`.
7. If you installed Node.js, git or `gh` only for this: `winget uninstall --id <id>` on Windows
   (`OpenJS.NodeJS.LTS`, `Git.Git`, `GitHub.cli`), `brew uninstall node git gh` on macOS, and on Linux
   `sudo apt remove nodejs gh git` plus the apt sources added and their keys:
   `sudo rm -f /etc/apt/sources.list.d/github-cli.list /etc/apt/sources.list.d/nodesource.sources
   /etc/apt/keyrings/githubcli-archive-keyring.gpg /usr/share/keyrings/nodesource.gpg`. Homebrew comes off with its own
   uninstall script ([brew.sh](https://brew.sh)) if you installed it only for this.

## Saját telepítés kézzel (referencia, nem telepítési út): egy oldal a saját GitHub- és Vercel-fiókodon

Ez nem egy második telepítési út. A fenti beállítás lépéseit írja le kézzel, fejlesztőknek és ellenőrzéshez; a
sorrendet, a Vercel-importot és a Blob store-t a `studio-setup` skill adja meg. Claude nélkül a lenti parancsok
futnak, a lépések közötti ellenőrzés és a folytatás nem. Előbb a klón mappájában: `npm ci`. Enélkül a `studio:admin`
el sem indul.

A mag üzemeltető nélkül is fut egy oldalként: a kód és a tartalom két külön, saját GitHub-repóban van, a Vercel-projekt
a sajátod. A tartalom-tárat a beállítás két saját GitHub Appja éri el, mindkettő csak a tartalom-repóra telepítve: a
Productionben az olvasó (Contents: Read-only), a Studio-ágon az író (Contents: Read and write), mellettük a
`STUDIO_OWN_LINE=true` jel. Egy finomhangolt személyes hozzáférési token (PAT) is megfelel: a Studio-ágra író PAT kell
(Contents írás), a Productionre elég egy csak olvasó.

**Milyen env-sorok kellenek.** A pontos listát a mag adja, környezetenként (a kimenete angol fejlesztői szöveg):

    node scripts/check-env.mjs --list-line all

Ez kiírja a kötelező és a választható sorokat a céljukkal és a titok-jelölésükkel, a claude.ai OAuth-kliens értékét,
és külön azokat a sorokat, amelyek csak az üzemeltetői vonalé, és a saját telepítésen nem szabad beállítani. Egy
`mind` hatókörű sor a Vercelben két sor: egy Production, és egy Preview a `dev` ágra. A `STUDIO_ENABLED` csak a
Preview-n, a `dev` ágon áll, különben a Studio a nyilvános címen nyílna meg. Titkot a Vercelben `sensitive`
típussal tárolj. A `BLOB_READ_WRITE_TOKEN` kivétel: ezt a Blob-store bekötése írja egyetlen sorba, Productionre és
minden Preview-ágra, `sensitive` típussal, és az ellenőrzés így fogadja el.

**Az env-lista ellenőrzése.** A Vercel-projekt env-listáját JSON-ban add át, soronként csak a `key`, `target`,
`type` és `gitBranch` mezővel. Egy Vercel-tokennel így kérheted le. A token egy 0600 jogú fejléc-fájlban van, egyetlen
`Authorization: Bearer …` sorral, így nem kerül a parancssorba, és a `jq` az értékeket eldobja, mielőtt bármi
lemezre kerülne:

    mkdir -m 700 -p ~/.cache/studio-env && umask 077
    curl -s -H @<fejléc-fájl> "https://api.vercel.com/v10/projects/<projekt>/env" \
      | jq '[.envs[] | {key, target, type, gitBranch}]' > ~/.cache/studio-env/env-lista.json

Csapat alatti projektnél az URL végére `?teamId=<csapat-azonosító>` kell.

    npm run selfhost:check -- --target preview ~/.cache/studio-env/env-lista.json
    npm run selfhost:check -- --target production ~/.cache/studio-env/env-lista.json

Csak azt nézi, hogy a sorok megvannak-e és jó helyen vannak-e, az értékeket soha nem olvassa. Egy nevet csak akkor ír
ki, ha változónévnek látszik. Egy névként beillesztett tokent nem ismétel meg. `--json` gépi kimenetet ad, az ellenőrzés
után pedig töröld az env-lista fájlját.

**A tartalom-tár feltöltése és az első szerkesztő.** A tár elérését egy env-fájlból olvassa, amely csak a tiéd, 0600
jogú, és nem symlink. Titkot soha ne adj át parancssori kapcsolóként.

    npm run studio:admin -- seed-content --env-file <fájl> [--locales hu,en]
    npm run studio:admin -- first-admin --env-file <fájl> --email <cím> --name <név>

A `seed-content` egy üres tartalom-repóba írja a kezdő lapokat és az oldal állapotát. Ha a tár már fel van töltve,
nem változtat semmin. A nyelveket a `--locales` vagy a `berlo.json` adja. A `first-admin` egyetlen aktív
adminisztrátort hoz létre, és a jelszót kétszer kéri a terminálban, vagy a bemenet első sorából olvassa. Ha már van
szerkesztő-lista, nem ír felül semmit, és megmondja, melyik paranccsal állíthatsz jelszót.

**Mi megy ki az oldalról.** Minden közzétételkor egy IndexNow-értesítés a keresőknek. A Google Fonts betűi a
buildkor, és a közösségi képek rajzolásakor futás közben. Más külső szolgáltatást a mag nem hív, amíg be nem állítod.

**Claude.** A Studio a Claude-ban egyéni connectorként csatlakozik, ehhez fizetős Claude-előfizetés kell.

**Kilépési kódok** (`aiplus-exit-codes v1`, a `selfhost:check` és a `studio:admin` parancsé):

| Kód | Jelentés |
|---|---|
| 0 | rendben |
| 1 | hiba: az ellenőrzés hiányt talált, vagy a tár nem volt elérhető |
| 2 | használati hiba: rossz kapcsoló, olvashatatlan bemenet vagy env-fájl |
| 4 | elutasítva: a tár állapota nem engedi, például már fel van töltve, vagy már van szerkesztő |
| 130 | megszakítva |
