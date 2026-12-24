# Hibaelhárítás (magyar)

Ez az AI+ Studio hibaelhárítási leírása: a saját telepítés lépéseinek (`scripts/setup/check-step.mjs`, a `studio-setup` skill) és a `studio:admin` parancsnak minden elutasítása, a Studio élesítési ellenőrzésének minden találata, a mag frissítésének és a v0.14-es átnevezésnek a hibái, és néhány jelenség, ami hibának látszik, de nem az. Minden hibához egy bejegyzés tartozik: a tünet szó szerint, hol jelenik meg, mi az oka, egy csak olvasó ellenőrzés, a javítás, ki végzi, és melyik kiadás óta látszik.

Keresd meg az üzenet szövegét vagy a kulcsát (Ctrl-F). Minden lépés egy JSON sorral zárul, ennek `key` mezője a bejegyzés üzenetkulcsa: `{"step":"vercel","exit":1,"key":"setup.blobRowMissing"}`.

**Szabályok.**

- Az ellenőrzések nem írnak a GitHubra és a Vercelre. A `check-step.mjs <lépés> --check` csak a beállítás saját állapotfájlját (`.studio-setup/state.json`) frissíti.
- Tokent, jelszót, e-mailes kódot vagy meghívó linket soha ne másolj a beszélgetésbe, e-mailbe vagy hibajegybe. A `gh auth token`, a `gh auth status -t` és a Vercel CLI bejelentkezési fájljai tilosak; a `prereq` lépés tiltószabályai is ezt védik.
- A kilépési kódok: 0 rendben, 1 hiba vagy hiányzó eszköz, 2 hiányzó vagy rossz válasz vagy kapcsoló, 4 szándékos elutasítás, 130 a személy megállította (az AI+ család közös kódjai).
- Egy lépés újrafuttatása biztonságos: minden lépés előbb megnézi, mi van már kész.
- Ha a javítás nem segít, kérj segítséget a lépés nevével és az eredménysorral. A biztonsági hibát a [SECURITY.md](SECURITY.md) szerint jelezd.

## Tartalom

- **A parancs és a válaszok (exit 2)**: P-1, P-2, P-3, P-4, P-5
- **Indítás, állapot és zár**: S-1, S-2, S-3, S-4, S-5, S-6, S-7
- **Előfeltételek: a `prereq` lépés**: E-1, E-2, E-3, E-4, E-5, E-6, E-7, E-8
- **GitHub: bejelentkezés, repók, szerző**: G-1, G-2, G-3, G-4, G-5, G-6
- **Vercel: projekt, védelem, telepítés**: V-1, V-2, V-3, V-4, V-5, V-6, V-7, V-8, V-9, V-10, V-11
- **Tokenek, env sorok, webhookok**: K-1, K-2, K-3, K-4, K-5, K-6, K-7, K-8, K-9
- **Az `app` lépés: a saját GitHub Appok**: H-1, H-2, H-3, H-4, H-5, H-6
- **Oldal, tartalom, admin, Claude, élesítés**: O-1, O-2, O-3, O-4, O-5, O-6, O-7
- **Frissítés egy újabb kiadásra (`update.mjs`, a `studio-update` skill)**: U-1, U-2, U-3, U-4, U-5, U-6, U-7, U-8, U-9
- **A `studio:admin` parancs: tartalom-tár, első admin, jelszó**: A-1, A-2, A-3, A-4, A-5, A-6, A-7, A-8, A-9, A-10, A-11, A-12, A-13, A-14, A-15, A-16, A-17, A-18, A-19
- **Második nyelv az oldalon**: N-1, N-2, N-3, N-4, N-5, N-6, N-7, N-8, N-9, N-10, N-11, N-12, N-13
- **Ami hibának látszik**: B-1, B-2, B-3, B-4
- **A Studio szerkesztő-ajtaja (hibakódok)**: D-1, D-2, D-3, D-4, D-5, D-6, D-7, D-8, D-9, D-10, D-11, D-12, D-13, D-14
- **A Claude Studio-eszközei és a Studio API-ja (hibakódok)**: M-1, M-2, M-3, M-4, M-5, M-6, M-7, M-8, M-9, M-10, M-11, M-12, M-13, M-14, M-15, M-16, M-17, M-18, M-19, M-20, M-21, M-22, M-23, M-24, M-25, M-26, M-27, M-28, M-29, M-30, M-31, M-32, M-33, M-34, M-35, M-36, M-37, M-38, M-39, M-40, M-41, M-42, M-43, M-44, M-45, M-46, M-47, M-48
- **A Studio paneljének műveletei (hibakódok)**: U-1, U-2, U-3, U-4, U-5, U-6, U-7, U-8, U-9, U-10, U-11, U-12
- **Belépés és meghívó (hibakódok)**: J-1, J-2, J-3, J-4, J-5, J-6, J-7, J-8
- **A mag frissítése és a v0.14-es átnevezés**: F-1, F-2
- **Élesítés a Studióban: az ellenőrzés találatai**: L-1, L-2, L-3, L-4, L-5, L-6, L-7, L-8, L-9, L-10, L-11, L-12, L-13, L-14, L-15, L-16, L-17

## A parancs és a válaszok (exit 2)

### P-1 · Exit 2 · a parancssor hibás

- **Tünet.**

  > Adj meg egy lépést: node scripts/setup/check-step.mjs <lépés>, például prereq.
  >
  > A parancs {position}. argumentuma nem ismert lépés. Nézd meg a skill lépéslistáját.
  >
  > A parancs {position}. argumentuma nem ismert kapcsoló, így semmi nem változott.
  >
  > A {flag} kapcsoló kétszer szerepel. Add meg egyszer.
  >
  > A {flag} kapcsoló után hiányzik az érték.
  >
  > A {flag} értéke nem jó. Ezek közül válassz: {values}.

- **Üzenetkulcs.** `setup.usage`, `setup.stepUnknown`, `setup.flagUnknown`, `setup.flagRepeated`, `setup.flagValueMissing`, `setup.flagInvalid`
- **Hol.** A setup walk bármelyik lépése, a `{"step","exit","key"}` eredménysor előtt.
- **Ok.** A skill rossz lépésnevet vagy kapcsolót adott át, egy kapcsolót kétszer, érték nélkül vagy a megengedett értékeken kívül. A parancs ilyenkor semmit nem változtat.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nézd meg a skill lépéslistáját (`.claude/skills/studio-setup/SKILL.md`, „The steps, in order”): a lépés neve és a kapcsolók ott vannak.
- **Javítás.** Futtasd újra a lépést a helyes lépésnévvel és kapcsolókkal. Semmit nem kell visszaállítani.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### P-2 · Exit 2 · hiányzik egy válasz vagy kapcsoló

- **Tünet.**

  > Ehhez a lépéshez kell a {flag} kapcsoló. Kérdezd meg a választ, és add át.
  >
  > Hiányzik a válasz: cégnek készül az oldal? Add át így: --business yes vagy --business no.
  >
  > Hiányzik a válasz: fizet valakinek a beállításért vagy a karbantartásért? Add át így: --paid yes vagy --paid no.
  >
  > Hiányzik a válasz: melyik Vercel-csomagon lesz az oldal? Add át így: --plan hobby vagy --plan pro.
  >
  > Hiányzik a régió. Kérdezd meg, hol van a látogatók többsége, és add át így: --region fra1.
  >
  > Előbb mondd el a Deployment Protection figyelmeztetését, és csak az igen után add át: --protection-off yes.
  >
  > A Vercel-projekt azonosítója hiányzik. Add át így: --project <azonosító>.

- **Üzenetkulcs.** `setup.flagMissing`, `setup.answerBusinessMissing`, `setup.answerPaidMissing`, `setup.answerPlanMissing`, `setup.answerRegionMissing`, `setup.answerProtectionMissing`, `setup.vercelProjectMissing`
- **Hol.** A `prereq` és a `vercel` lépés, és minden lépés, amelyiknek kell egy kapcsoló.
- **Ok.** A lépéshez a személy válasza kell (cégnek készül-e az oldal, fizet-e valakinek, melyik Vercel-csomag, melyik régió, kikapcsolható-e a védelem, mi a projekt neve), és a skill nem adta át. A szkriptek soha nem kérdeznek maguk.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Az üzenet megnevezi a hiányzó kapcsolót. A skill lépéslistája megmondja, melyik kérdés tartozik hozzá.
- **Javítás.** Claude felteszi a kérdést a beszélgetésben, és a választ a megnevezett kapcsolóval adja át. A Deployment Protectionnél előbb el kell mondania a figyelmeztetést (`setup.protectionNotice`), és csak igen után megy tovább.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### P-3 · Exit 2 · titok vagy sortörés került a parancssorba

- **Tünet.**

  > Egy kapcsoló értéke tokennek látszik, ezért leálltam. Tokent soha ne adj át parancssorban, és ezt a tokent vond vissza a GitHubon.
  >
  > Egy titok parancssori argumentumba került volna, ezért leálltam. A titok csak a bemeneten mehet át.
  >
  > A(z) {index}. argumentumban sortörés van, ezért nem adtam tovább.

- **Üzenetkulcs.** `setup.secretOnArgv`, `setup.secretInArgv`, `setup.argRefused`
- **Hol.** Bármelyik lépés, mielőtt bármit elindítana.
- **Ok.** Egy kapcsoló értéke tokennek látszott, egy generált titok parancssori argumentumba került volna, vagy egy argumentumban sortörés volt. A parancssor más programoknak is látszik, ezért a walk ilyenkor leáll, és semmit nem ad tovább.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nincs mit ellenőrizni a gépen: a leállás maga a bizonyíték. Ha egy token került a parancsba, az kiégett.
- **Javítás.** Ha token volt a parancsban, vond vissza a GitHub tokenoldalán (Settings › Developer settings › Fine-grained tokens), és csinálj újat, ami egyenesen a Vercel űrlapjába megy. Utána futtasd újra a lépést token nélkül.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### P-4 · Exit 2 · a Vercel-csapat azonosítója vagy a régió nem jó

- **Tünet.**

  > A Vercel-csapat azonosítója nem jó. Nézd meg a Vercel beállításaiban.
  >
  > Ez nem Vercel-régió. Egy ilyet adj meg: fra1.

- **Üzenetkulcs.** `setup.vercelTeamInvalid`, `setup.regionInvalid`
- **Hol.** A `vercel` lépés.
- **Ok.** A `--team` értéke nem Vercel Team ID (a csapat neve vagy címe nem az), vagy a `--region` nem Vercel-régió.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Team ID a Vercelen a csapat Settings oldalán, a General alatt látszik, `team_` kezdettel. A régiók listája a Vercel dokumentációjában van; Magyarországhoz a `fra1` (Frankfurt) a legközelebbi.
- **Javítás.** Futtasd újra a `vercel` lépést a helyes `--team` vagy `--region` értékkel.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### P-5 · Exit 2 · a walk belső védőkorlátja megállt

- **Tünet.**

  > Csak a main és a dev ágat telepítem.
  >
  > Régi dev telepítést csak egy sikeres új telepítés után törlök.
  >
  > A(z) {name} sort a beállítás nem ismeri, ezért megálltam. Frissítsd a klónt az upstreamről.
  >
  > A(z) {name} nem generált titok.
  >
  > Egy generált titok túl rövid lett, ezért nem küldtem el. Futtasd újra.
  >
  > A(z) {name} sort a beállítás soha nem írja: ez a tiéd vagy a Blob-kötésé.
  >
  > Ezt a tárfájlt a beállítás nem olvassa.
  >
  > A tartalom-repó neve hiányzik. Futtasd a repos lépést.
  >
  > A studio:admin parancsot rossz beállítással hívtam. Frissítsd a klónt az upstreamről.

- **Üzenetkulcs.** `setup.branchInvalid`, `setup.pruneWithoutRedeploy`, `setup.envRowUnmapped`, `setup.envRowNotGenerated`, `setup.generatedSecretInvalid`, `setup.envRowNeverWritten`, `setup.storePathUnknown`, `setup.contentRepoMissing`, `setup.adminCommandUsage`
- **Hol.** A `vercel`, `env`, `seed`, `admin` lépés, a `renew-token` és a `rotate` parancs.
- **Ok.** A walk egy belső szabálya megállította a lépést: csak a main és a dev ágat telepíti, régi telepítést csak sikeres új után töröl, csak az általa ismert env sorokat írja, egy generált titok nem lehet rövid, és csak a saját tárfájljait olvassa. Ez a klón régi vagy módosított szkriptjére utal, nem a személy hibájára.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git status --short scripts/setup` (üresnek kell lennie) és `git log -1 --format=%h upstream/main` a `git fetch upstream` után.
- **Javítás.** Frissítsd a klónt a nyilvános repó újabb kiadására (kérd meg Claude-ot, hogy frissítse a Studiót: a `studio-update` skill), aztán futtasd újra a lépést. Az `envRowUnmapped` azt jelenti, hogy a Vercelen olyan sor van, amit ez a verzió nem ismer: a frissítés után ismerni fogja.
- **Ki.** a gépnél ülő személy; ha nem segít, a támogatás
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

## Indítás, állapot és zár

### S-1 · Exit 4 · a forrás-repóban nem indul a beállítás

- **Tünet.**

  > Ez a forrás-repó, nem egy saját oldal klónja, ezért itt nem indul a beállítás.

- **Üzenetkulcs.** `setup.sourceRepoRefused`
- **Hol.** A `resume` parancs, az első lépés előtt.
- **Ok.** A walk a forrás-repóban fut (ott van a forrás jelölőfájlja), nem egy saját oldal klónjában. Ott nincs mit beállítani, és nem is szabad.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git remote get-url origin`: a forrás-repóra mutat, nem a saját oldal repójára.
- **Javítás.** Klónozd a nyilvános Studio-repót egy új mappába, és onnan indítsd a beállítást.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### S-2 · Exit 4 · az oldal már be van állítva

- **Tünet.**

  > Ez az oldal már be van állítva, és nincs félbehagyott beállítás. Egy szolgáltatónál futó oldalt az üzemeltetője kezel.

- **Üzenetkulcs.** `setup.treeAlreadySetUp`
- **Hol.** A `resume` parancs.
- **Ok.** A mappában már egy beállított oldal van (a `berlo.json` nem a minta), és nincs félbehagyott beállítás. Egy szolgáltatónál futó oldalt az üzemeltetője kezel, a walk nem nyúl hozzá.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `node -e "console.log(require('./berlo.json').id)"`: nem a minta azonosítója; `ls .studio-setup/state.json`: nincs.
- **Javítás.** Ha új oldalt akarsz, klónozd a nyilvános repót egy új mappába. Ha ez a te oldalad, és egy tokent cserélnél vagy titkot forgatnál, azt a `renew-token` és a `rotate` parancs végzi (a skill „Renewing and rotating” része).
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### S-3 · Exit 1 · a beállítás állapotfájlja hibás vagy nem olvasható

- **Tünet.**

  > A beállítás állapotfájlja (.studio-setup/state.json) hibás. Töröld, és futtasd a resume parancsot.
  >
  > Az állapotfájlban ismeretlen mező van. Töröld a fájlt, és futtasd a resume parancsot.
  >
  > Az állapotfájlt nem tudom olvasni. Nézd meg a .studio-setup mappa jogait.
  >
  > Az állapotfájlba titoknak látszó érték került volna, ezért nem írtam bele.

- **Üzenetkulcs.** `setup.stateInvalid`, `setup.stateUnknownField`, `setup.stateUnreadable`, `setup.stateSecretRefused`
- **Hol.** Bármelyik lépés indulásakor.
- **Ok.** A `.studio-setup/state.json` sérült, kézzel módosították, egy újabb vagy régebbi walk írta, vagy a mappa jogai nem engedik olvasni. A `stateSecretRefused` azt jelenti, hogy titoknak látszó érték került volna bele, és a walk ezt nem írta be.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `ls -la .studio-setup/` (a mappa a tiéd, 0700) és `node -e "JSON.parse(require('fs').readFileSync('.studio-setup/state.json','utf8'))"` (hiba nélkül fut le).
- **Javítás.** Töröld a `.studio-setup/state.json` fájlt, és futtasd a `resume` parancsot: a walk minden lépés ellenőrzését újra lefuttatja, és megmondja, hol folytasd. Az állapot csak segítség, nem bizonyíték; a törlése semmit nem ront el a GitHubon vagy a Vercelen.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### S-4 · Exit 1 · egy másik beállító parancs fut, vagy a mappába nem lehet írni

- **Tünet.**

  > Egy másik beállító parancs fut ebben a mappában. Várd meg, hogy végezzen. Ha biztosan nem fut másik, töröld a .studio-setup/lock fájlt, és futtasd újra.
  >
  > A .studio-setup mappába nem tudok írni. Nézd meg a jogait.

- **Üzenetkulcs.** `setup.lockHeld`, `setup.lockUnwritable`
- **Hol.** Bármelyik lépés indulásakor.
- **Ok.** Egyszerre csak egy beállító parancs futhat egy mappában. Egy másik még fut, vagy egy korábbi futás megszakadt, és a zárfájl ott maradt. A `lockUnwritable` azt jelenti, hogy a `.studio-setup` mappába nem lehet írni.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `ps -ef | grep "[c]heck-step.mjs"` (Windowson a Feladatkezelőben a `node` folyamatok) és `ls -la .studio-setup/`.
- **Javítás.** Várd meg, hogy a másik parancs végezzen. Ha biztosan nem fut másik, töröld a `.studio-setup/lock` fájlt, és futtasd újra. Ha a mappába nem lehet írni, add vissza a saját írásjogodat.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### S-5 · Exit 1 · egy korábbi lépés adata hiányzik

- **Tünet.**

  > Egy korábbi lépés adata hiányzik ({name}). Futtasd a resume parancsot, az megmondja, hol folytasd.

- **Üzenetkulcs.** `setup.earlierStepMissing`
- **Hol.** Bármelyik lépés a `prereq` után.
- **Ok.** A lépésnek kell egy adat, amit egy korábbi lépés jegyez fel (például a repó neve vagy a Vercel-projekt azonosítója), és az nincs az állapotfájlban: a korábbi lépés nem futott le, vagy az állapotfájlt törölték.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `node scripts/setup/check-step.mjs resume --lang hu`: megnevezi a lépést, ahol folytatni kell.
- **Javítás.** Futtasd a `resume` parancsot, és onnan folytasd, ahol mondja.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### S-6 · Exit 130 · a lépést megállították

- **Tünet.**

  > Megállítottad a lépést. Futtasd újra, ha folytatnád.

- **Üzenetkulcs.** `setup.interrupted`
- **Hol.** Bármelyik lépés, Ctrl-C után.
- **Ok.** A személy megállította a lépést. Amit a lépés addig feljegyzett, megmarad; titok nem marad a gépen.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `node scripts/setup/check-step.mjs resume --lang hu`.
- **Javítás.** Ha folytatnád, futtasd a `resume` parancsot.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### S-7 · Exit 1 · váratlan hiba

- **Tünet.**

  > A lépés váratlan hibán akadt el. Futtasd újra; ha megint elakad, kérj segítséget.

- **Üzenetkulcs.** `setup.stepFailed`
- **Hol.** Bármelyik lépés.
- **Ok.** A lépés olyan hibán akadt el, amire nincs saját üzenete (például a hálózat megszakadt egy kérés közben). A szöveg szándékosan nem mutatja a hiba részleteit, mert azokban titok is lehet.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Futtasd a lépés ellenőrzését: `node scripts/setup/check-step.mjs <lépés> --check --lang hu`.
- **Javítás.** Futtasd újra a lépést. Ha megint elakad, kérj segítséget, és mondd meg a lépés nevét és az eredménysort (`{"step","exit","key"}`); tokent, jelszót ne küldj.
- **Ki.** a gépnél ülő személy; ha nem segít, a támogatás
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

## Előfeltételek: a `prereq` lépés

### E-1 · Exit 1 · hiányzik egy eszköz, vagy túl régi

- **Tünet.**

  > Legalább {major}-es Node.js kell. Telepítsd az aktuális LTS-t a nodejs.org oldalról.
  >
  > Az npm nincs meg. Telepítsd újra a Node.js-t a nodejs.org oldalról.
  >
  > A git nincs telepítve. Telepítsd a git-scm.com oldalról, aztán futtasd újra.
  >
  > A GitHub CLI (gh) nincs telepítve. Telepítsd a cli.github.com oldalról, aztán futtasd újra.

- **Üzenetkulcs.** `setup.nodeTooOld`, `setup.npmMissing`, `setup.gitMissing`, `setup.ghMissing`
- **Hol.** A `prereq` lépés (a `gh` hiánya a `signin` lépésben is).
- **Ok.** A gépen nincs telepítve a Node.js (vele az npm), a git vagy a GitHub CLI, vagy a Node.js régebbi, mint amit az oldal igényel.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `node --version`, `npm --version`, `git --version`, `gh --version`.
- **Javítás.** Claude Windowson és macOS-en az igened után telepíti a hiányzót. Windowson: `winget install --id OpenJS.NodeJS.LTS -e --source winget --accept-package-agreements --accept-source-agreements` (a git: `Git.Git`, a GitHub CLI: `GitHub.cli`), macOS-en: `brew install node git gh`. Linuxon te futtatod ugyanazokat a sorokat, mint a README és a beállítás: a git `sudo apt install -y git`, a GitHub CLI a GitHub saját apt-tárolójából `(type -p wget >/dev/null || (sudo apt update && sudo apt install wget -y)) && sudo mkdir -p -m 755 /etc/apt/keyrings && out=$(mktemp) && wget -nv -O$out https://cli.github.com/packages/githubcli-archive-keyring.gpg && cat $out | sudo tee /etc/apt/keyrings/githubcli-archive-keyring.gpg > /dev/null && sudo chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg && sudo mkdir -p -m 755 /etc/apt/sources.list.d && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" | sudo tee /etc/apt/sources.list.d/github-cli.list > /dev/null && sudo apt update && sudo apt install gh -y`, a Node.js 24 a NodeSource-ból `ns=$(mktemp) && curl -fsSL https://deb.nodesource.com/setup_24.x -o $ns && sudo -E bash $ns && sudo apt install -y nodejs; rm -f $ns`, mert a disztribúció saját Node.js-e túl régi. Kézzel: nodejs.org, git-scm.com, cli.github.com. Ha a telepítő az 1625-ös hibakódot adja (MSI 1625), és közben bezártad vagy elutasítottad a Windows rendszergazdai kérdését („Nem”), az nem szervezeti szabály: futtasd újra a parancsot, és a kérdésnél nyomj Igent. Csak ha az Igen után is ez jön, tiltja a szervezeted a telepítést; akkor a gép rendszergazdája futtassa a parancsot. Rendszergazdai jog nélkül a gép rendszergazdája futtassa a parancsot, vagy a Node.js-t a nodejs.org ZIP-jéből a saját felhasználódnak telepítsd. Telepítés után lépj ki teljesen a Claude Desktopból és indítsd újra (vagy nyiss új terminált), különben a régi beállításokkal nem találja az új programokat. Aztán futtasd újra a `prereq` lépést.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### E-2 · Exit 1 · a letöltések még nincsenek meg

- **Tünet.**

  > Az oldal csomagjai még nincsenek letöltve. Claude a letöltésekre adott igened után letölti őket.
  >
  > A Chromium böngésző még nincs letöltve. Claude a letöltésekre adott igened után letölti.
  >
  > A Chromium böngésző le van töltve, de nem indul el. Linuxon ilyenkor rendszerkönyvtárak hiányoznak: ebben a mappában futtasd az npx playwright install-deps chromium parancsot, ez a jelszavadat kéri, aztán kérd Claude-ot, hogy ellenőrizze újra. Windowson és macOS-en indítsd újra a gépet, és utána ellenőriztesd újra.
  >
  > A Vercel parancssori eszköze még nincs letöltve. Claude a letöltésekre adott igened után letölti.
  >
  > A letöltött Vercel parancssori eszköz nem a rögzített {version} verzió. Claude a letöltésekre adott igened után a rögzítettet tölti le.

- **Üzenetkulcs.** `setup.nodeModulesMissing`, `setup.chromiumMissing`, `setup.chromiumWontStart`, `setup.vercelCliMissing`, `setup.vercelCliVersionWrong`
- **Hol.** A `prereq` lépés (a `vercelCliMissing` a Vercel-lépésekben is).
- **Ok.** Az oldal csomagjai, a Playwright Chromiuma vagy a Vercel CLI rögzített változata nincs letöltve, vagy a Vercel CLI más verzióban van meg. A walk csak a személy igenje után tölt le.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `node scripts/setup/check-step.mjs prereq --check --lang hu`: a megmaradt hiányokat sorolja.
- **Javítás.** Claude elmondja, mit tölt le (`setup.downloadsNotice`), és az igen után futtatja: `prereq --downloads yes`. Ha a Chromium le van töltve, de nem indul (`chromiumWontStart`): Linuxon a személy a klón mappájában futtatja az `npx playwright install-deps chromium` parancsot (a Playwright telepíti a hiányzó rendszerkönyvtárakat, ehhez a jelszót kéri); Windowson és macOS-en a gép újraindítása után `prereq` újra.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### E-3 · Exit 1 · egy letöltés nem sikerült

- **Tünet.**

  > Az npm ci nem futott le. Nézd meg a hálózatot, aztán futtasd újra.
  >
  > A Chromium letöltése nem sikerült. Nézd meg a hálózatot, aztán futtasd újra.
  >
  > A Vercel CLI telepítése nem sikerült. Nézd meg a hálózatot, aztán futtasd újra.

- **Üzenetkulcs.** `setup.npmCiFailed`, `setup.chromiumInstallFailed`, `setup.vercelInstallFailed`
- **Hol.** A `prereq` lépés, `--downloads yes` mellett.
- **Ok.** Az npm registry vagy a Playwright letöltője nem volt elérhető, a kapcsolat megszakadt, vagy egy céges proxy vagy tűzfal blokkolta.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `npm ping` (a registry elérhető) és `node --version`.
- **Javítás.** Nézd meg a hálózatot (VPN, proxy, tűzfal), aztán futtasd újra a `prereq --downloads yes` lépést. A félbemaradt letöltést a walk újrakezdi.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### E-4 · Exit 1 · a klón egy szállított fájlja hiányzik vagy hibás

- **Tünet.**

  > A Vercel CLI rögzített verziója (scripts/setup/vercel-cli.json) hiányzik. Frissítsd a klónt.
  >
  > A Vercel CLI rögzített verziója hibás. Frissítsd a klónt.
  >
  > A Vercel parancssori eszközének zárolt függőséglistája hiányzik vagy hibás a scripts/setup/vercel-cli mappában. Hozd vissza a nyilvános repóból, aztán futtasd újra.
  >
  > A tiltólista (scripts/setup/claude-deny.json) hibás. Frissítsd a klónt.
  >
  > A tulajdon.json nem olvasható, vagy a berlo listája hibás, ezért nem tudom, mit kell commitolni. Hozd vissza a fájlt a nyilvános repóból, aztán futtasd újra.

- **Üzenetkulcs.** `setup.vercelPinMissing`, `setup.vercelPinInvalid`, `setup.vercelLockMissing`, `setup.denyListInvalid`, `setup.ownershipUnreadable`
- **Hol.** A `prereq` és a `site` lépés.
- **Ok.** A walk a klón saját fájljaiból dolgozik: a Vercel CLI rögzített verziója (`scripts/setup/vercel-cli.json`), annak zárolt függőséglistája (`scripts/setup/vercel-cli/`), a tiltólista (`scripts/setup/claude-deny.json`) és az `ownership.json`. Az egyik hiányzik, vagy módosult.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git status --short scripts/setup ownership.json` (üresnek kell lennie).
- **Javítás.** Hozd vissza a fájlt a nyilvános repóból: `git checkout upstream/main -- <fájl>` a `git fetch upstream` után, vagy frissítsd a klónt. Aztán futtasd újra a lépést.
- **Ki.** a gépnél ülő személy; ha nem segít, a támogatás
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### E-5 · Exit 1 · a tiltószabályok nincsenek a helyükön

- **Tünet.**

  > A .claude/settings.local.json nem érvényes JSON, ezért nem nyúltam hozzá. Javítsd ki, aztán futtasd újra.
  >
  > A .claude/settings.local.json nem olvasható. Nézd meg a jogait.
  >
  > A Claude tiltó szabályai még nincsenek a .claude/settings.local.json fájlban. Claude a prereq lépés következő futtatásával felveszi őket, neked ehhez nem kell semmit tenned.

- **Üzenetkulcs.** `setup.settingsMalformed`, `setup.settingsUnreadable`, `setup.denyRulesMissing`
- **Hol.** A `prereq` lépés.
- **Ok.** A `prereq` a tiltószabályokat a `.claude/settings.local.json` fájlba írja, hogy Claude ne futtathassa a bejelentkezéseket kiolvasó parancsokat. A fájl nem érvényes JSON, nem olvasható, vagy a szabályok még hiányoznak belőle. Hibás fájlhoz a walk nem nyúl.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `node -e "JSON.parse(require('fs').readFileSync('.claude/settings.local.json','utf8'))"` (hiba nélkül fut le).
- **Javítás.** Javítsd ki a fájlt (a walk a régiről egy mentést tart a `.studio-setup/` mappában), vagy töröld, ha nem volt benne saját beállításod. Aztán futtasd újra a `prereq` lépést.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### E-6 · Exit 1 · a csomagra vonatkozó válaszok nincsenek rögzítve

- **Tünet.**

  > Még nem válaszoltál a Vercel-csomagról szóló kérdésekre. Claude felteszi őket, és a válaszaiddal futtatja tovább.

- **Üzenetkulcs.** `setup.planAnswersMissing`
- **Hol.** A `prereq` lépés ellenőrzése, a `resume` is.
- **Ok.** A `prereq` még nem futott le a három válasszal (cégnek készül-e, fizet-e valakinek, melyik Vercel-csomag), vagy az állapotfájlt törölték.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `node scripts/setup/check-step.mjs prereq --check --lang hu`.
- **Javítás.** Claude felteszi a kérdéseket, és futtatja: `prereq --business yes|no --paid yes|no --plan hobby|pro`.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### E-7 · Exit 4 · cégnek vagy pénzért készülő oldalhoz Pro csomag kell

- **Tünet.**

  > Cégnek készülő vagy pénzért beállított oldalhoz a Vercel Pro csomagja kell. Ha a fiók vagy a csapat Pro csomagon van, add át: --plan pro. Ha nem, egy hosztolt szolgáltatás a másik út.

- **Üzenetkulcs.** `setup.proPlanRequired`
- **Hol.** A `prereq` lépés.
- **Ok.** A válaszok szerint az oldal cégnek készül, vagy valaki pénzt kap a beállításért vagy a karbantartásért, a Vercel-csomag pedig Hobby. A Vercel feltételei szerint a Hobby csomag csak személyes, nem kereskedelmi használatra való (`setup.vercelPlanTerms`). Ez szándékos elutasítás.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Vercelen a fiók vagy a csapat Settings › Billing oldala mutatja a csomagot.
- **Javítás.** Ha a fiók vagy a csapat Pro csomagon van, futtasd újra: `--plan pro`. Ha nem, válts Pro csomagra, vagy válassz hosztolt szolgáltatást. Ezt a walk nem kerüli meg.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### E-8 · Exit 1 · egy eszköz nem indítható

- **Tünet.**

  > Ezt az eszközt a beállítás nem indítja.
  >
  > Egy eszközt csak teljes útvonallal indítok, ez most nem volt meg.
  >
  > Egy .cmd vagy .bat fájlt nem indítok el.
  >
  > Az eszköz nem indult el. Nézd meg, hogy telepítve van-e.

- **Üzenetkulcs.** `setup.unknownTool`, `setup.spawnNotAbsolute`, `setup.spawnShim`, `setup.spawnFailed`
- **Hol.** Bármelyik lépés, amelyik a gitet, a `gh`-t, az npm-et, a Node.js-t vagy a Vercel CLI-t indítja.
- **Ok.** A walk csak ismert eszközt indít, teljes útvonallal, shell nélkül, és `.cmd` vagy `.bat` fájlt soha. Az eszköz nincs a PATH-on, csak `.cmd` alakban van meg (Windowson egy régi telepítés), vagy nem indult el.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** macOS-en és Linuxon `command -v git gh npm node`; Windowson `where.exe git gh npm node`. Mindegyikhez egy `.exe` vagy futtatható fájl kell.
- **Javítás.** Telepítsd újra az eszközt a hivatalos telepítővel (E-1), nyiss új terminált, és futtasd újra a lépést.
- **Ki.** a gépnél ülő személy; ha nem segít, a támogatás
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

## GitHub: bejelentkezés, repók, szerző

### G-1 · Exit 1 · nincs GitHub-bejelentkezés, vagy hiányzik egy jog

- **Tünet.**

  > Nem vagy bejelentkezve a GitHubra. Futtasd ezt: gh auth login -h github.com -p https -s user:email --web. A GitHub kérhet egy e-mailben küldött kódot. A végén a „Authenticate Git with your GitHub credentials?” kérdésre válaszolj nemmel.
  >
  > A GitHub-bejelentkezésből hiányzik ez a jog: {scopes}. Jelentkezz be újra a gh auth login paranccsal.

- **Üzenetkulcs.** `setup.ghLoginMissing`, `setup.ghScopesMissing`
- **Hol.** A `signin` lépés.
- **Ok.** A `gh` nincs bejelentkezve a github.com-ra, vagy a bejelentkezésből hiányzik a `repo` vagy a `user:email` jog.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `gh api user --jq .login` (a fiók neve) és `gh api -i user 2>/dev/null | grep -i x-oauth-scopes` (a jogok). Tokent ne írass ki: a `gh auth token` és a `gh auth status -t` tilos.
- **Javítás.** A személy a saját termináljában futtatja: `gh auth login -h github.com -p https -s user:email --web`, jóváhagyja a böngészőben, és a „Authenticate Git with your GitHub credentials?” kérdésre nemmel válaszol. Aztán futtasd újra a `signin` lépést.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### G-2 · Exit 1 · a git nem a gh bejelentkezésével tol fel

- **Tünet.**

  > A git még nem a gh bejelentkezésével tol fel ebben a mappában. Futtasd újra a signin lépést.
  >
  > A git hitelesítőjét nem tudtam beállítani ebben a mappában.

- **Üzenetkulcs.** `setup.credentialHelperMissing`, `setup.credentialHelperNotSet`
- **Hol.** A `signin` lépés.
- **Ok.** A `signin` ebben a mappában a gitet a `gh` bejelentkezésére állítja (`credential.helper`), hogy a feltöltés a te fiókoddal menjen, a gép többi beállítása nélkül. A beállítás hiányzik, vagy nem sikerült.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git config --local --get credential.helper`: `!gh auth git-credential`.
- **Javítás.** Futtasd újra a `signin` lépést. Ha megint nem sikerül, nézd meg, hogy a `.git/config` írható-e.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### G-3 · Exit 1 · a klón távoli repói nincsenek rendben

- **Tünet.**

  > A klónnak nincs origin távoli repója. Klónozd újra a nyilvános repót.
  >
  > Az origin távoli repót nem tudtam upstream névre cserélni.
  >
  > Az oldal repóját nem tudtam origin néven felvenni.
  >
  > Az upstream távoli repó nem az, ahonnan a klón jött. Nevezd vissza, vagy klónozd újra a nyilvános repót.

- **Üzenetkulcs.** `setup.originMissing`, `setup.remoteRenameFailed`, `setup.remoteAddFailed`, `setup.upstreamWrong`
- **Hol.** A `repos` lépés.
- **Ok.** A `repos` a klón eredeti `origin` repóját `upstream` névre cseréli, és a saját oldal repóját veszi fel `origin` néven. A klónnak nincs `origin` repója, a csere nem sikerült, vagy az `upstream` nem oda mutat, ahonnan a klón jött.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git remote -v`: az `upstream` a nyilvános Studio-repó, az `origin` a saját oldal repója.
- **Javítás.** Ha az `upstream` rossz, nevezd vissza (`git remote rename`), vagy klónozd újra a nyilvános repót egy új mappába, és onnan kezdd: a parancsot a README „1. A repó letöltése” része adja. Ne a ZIP-et töltsd le (Code › Download ZIP), mert abban nincs git-előzmény és `origin` sem. Aztán futtasd újra a `repos` lépést.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### G-4 · Exit 1 · a két privát repó nincs rendben

- **Tünet.**

  > A(z) {repo} repó nem érhető el. Futtasd újra a repos lépést.
  >
  > A(z) {repo} repó nyilvános. Állítsd privátra a GitHubon (Settings, Danger Zone).
  >
  > A(z) {repo} tartalom-repóban még nincs commit. Adj hozzá egy README-t a GitHubon, aztán futtasd újra.

- **Üzenetkulcs.** `setup.repoMissing`, `setup.repoNotPrivate`, `setup.contentRepoEmpty`
- **Hol.** A `repos` lépés.
- **Ok.** Az oldal repója vagy a tartalom-repó nem érhető el a bejelentkezett fiókkal, nyilvános, vagy a tartalom-repóban még nincs egy commit sem (a Studio egy üres repóba nem tud írni).
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `gh repo view <tulajdonos>/<repó> --json visibility,isEmpty`: `PRIVATE`, és a tartalom-repónál `isEmpty: false`.
- **Javítás.** Hozd létre a repót a GitHubon privátként, állítsd privátra (Settings, Danger Zone), vagy adj a tartalom-repóhoz egy README-t. Aztán futtasd újra a `repos` lépést.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### G-5 · Exit 1 · a commitok nem a te nevedben vannak a GitHubon

- **Tünet.**

  > A git szerzőjét nem tudtam beállítani ebben a mappában.
  >
  > A git szerzőjének címe nem egy ellenőrzött GitHub-címed. Futtasd újra az author lépést.
  >
  > A(z) {branch} ág utolsó commitja nem a te nevedben készült. Futtasd újra az author lépést.
  >
  > A commit nem sikerült. Nézd meg a git állapotát, aztán futtasd újra.
  >
  > A feltöltés a GitHubra nem sikerült. Nézd meg a hálózatot és a bejelentkezést, aztán futtasd újra.

- **Üzenetkulcs.** `setup.authorNotSet`, `setup.authorNotVerified`, `setup.headNotAuthored`, `setup.commitFailed`, `setup.pushFailed`
- **Hol.** Az `author` lépés (a `commitFailed` és a `pushFailed` a `site` lépésben is).
- **Ok.** A Vercel csak a fiók tulajdonosának commitját telepíti. Az `author` ebben a mappában a gitet a neved és egy ellenőrzött GitHub-címed (vagy a noreply címed) nevére állítja, egy üres commitot tesz a main és a dev ágra, és feltölti. Ezek egyike nem sikerült.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git config --get user.email` (egy ellenőrzött GitHub-címed vagy a `…@users.noreply.github.com` címed), `git log -1 --format=%ae main dev`, `git status`.
- **Javítás.** Futtasd újra az `author` lépést. Ha a feltöltés akad el, nézd meg a hálózatot és a `signin` lépést (G-1, G-2).
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### G-6 · Exit 1 · a GitHub nem fogadta el a kérést

- **Tünet.**

  > A gh parancs nem futott le. Futtasd újra.
  >
  > A GitHub nem fogadta el a kérést ({code}). Nézd meg a jogokat, aztán futtasd újra.
  >
  > A GitHub válaszát nem tudtam olvasni. Futtasd újra.

- **Üzenetkulcs.** `setup.ghFailed`, `setup.ghApiFailed`, `setup.ghOutputUnreadable`
- **Hol.** Minden lépés, amelyik a GitHubot hívja.
- **Ok.** A `gh` parancs nem futott le, a GitHub hibakóddal válaszolt (a kód az üzenetben van: 401 a bejelentkezés, 403 a jog, 404 a repó, 422 a kérés), vagy a válasza nem volt olvasható.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `gh api user --jq .login` (a bejelentkezés él) és a GitHub állapotoldala (githubstatus.com).
- **Javítás.** A kódtól függően: 401 esetén jelentkezz be újra (G-1); 403 vagy 404 esetén nézd meg, hogy a fiókod eléri-e a repót; egyébként futtasd újra a lépést.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

## Vercel: projekt, védelem, telepítés

### V-1 · Exit 1 · nincs Vercel-bejelentkezés

- **Tünet.**

  > Nem vagy bejelentkezve a Vercelre. A saját terminálodban futtasd ezt: node scripts/setup/vercel-login.mjs, a böngészőben hagyd jóvá, aztán szólj.
  >
  > A Vercel-bejelentkezés nem fejeződött be. Ha a böngészőben nem hagytad jóvá elég gyorsan, a kód lejárt. Futtasd újra a parancsot, és a megnyíló oldalon rögtön hagyd jóvá.
  >
  > A Vercel CLI még be van jelentkezve. Futtasd újra a parancsot ebben a mappában. Ha akkor sem sikerül, a TROUBLESHOOTING.md V-1 pontja megmondja, melyik fájlt töröld.

- **Üzenetkulcs.** `setup.vercelLoginMissing`, `setup.vercelLoginNotFinished`, `setup.vercelLogoutNotFinished`
- **Hol.** A `vercel` lépés.
- **Ok.** A rögzített Vercel CLI nincs bejelentkezve ezen a gépen.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `node scripts/setup/check-step.mjs vercel --check --lang hu`.
- **Javítás.** A személy a saját termináljában futtatja a `node scripts/setup/vercel-login.mjs` parancsot, és jóváhagyja a böngészőben (a Vercel e-mailben küldhet egy kódot). A parancs `node`-dal indul, így a PowerShell végrehajtási szabálya sem állítja meg, és kiírja, hogy befejeződött-e a bejelentkezés. Ha a kód lejárt, futtassa újra, és rögtön hagyja jóvá. Claude nem futtat `vercel` parancsot maga. Aztán futtasd újra a `vercel` lépést. Kijelentkezni a `node scripts/setup/vercel-login.mjs --logout` paranccsal lehet; ha a CLI ezután is bejelentkezve marad, töröld a bejelentkezési fájlját: Linuxon `~/.local/share/com.vercel.cli/auth.json`, Windowson és macOS-en a `com.vercel.cli` nevű mappában van (ezt még nem mértük).
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### V-2 · Exit 1 · a Vercel nem fogadta el a kérést

- **Tünet.**

  > A Vercel CLI nem futott le. Futtasd újra a lépést.
  >
  > A Vercel nem fogadta el a kérést ({code}). Futtasd újra a lépést; ha megint elakad, nézd meg a projekt beállításait.
  >
  > A Vercel-lépés elakadt. Futtasd újra.
  >
  > A Vercel válaszát nem tudtam olvasni. Futtasd újra a lépést.

- **Üzenetkulcs.** `setup.vercelCliFailed`, `setup.vercelApiFailed`, `setup.vercelFailed`, `setup.vercelOutputUnreadable`
- **Hol.** Minden lépés, amelyik a Vercelt hívja.
- **Ok.** A Vercel CLI nem futott le, a Vercel API hibakóddal válaszolt (a kód az üzenetben van), vagy a válasza nem volt olvasható. Gyakori ok: lejárt bejelentkezés, rossz Team ID, vagy a projekt nem abban a fiókban vagy csapatban van.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `node scripts/setup/check-step.mjs vercel --check --lang hu`, és a Vercel állapotoldala (vercel-status.com).
- **Javítás.** Futtasd újra a lépést. Ha megint elakad: jelentkezz be újra (`vercel login`), és nézd meg, hogy a projekt abban a fiókban vagy csapatban van-e, amelyiket a `--team` megnevez (P-4).
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### V-3 · Exit 1 · a projekt régiója nincs beállítva

- **Tünet.**

  > A projekt régiója nincs beállítva. Futtasd újra a vercel lépést.

- **Üzenetkulcs.** `setup.regionNotSet`
- **Hol.** A `vercel` lépés.
- **Ok.** A walk a megadott régiót a projekt függvényeire állítja; a Vercel nem azt az értéket adta vissza, vagy a beállítás azóta megváltozott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Vercelen a projekt Settings › Functions oldala mutatja a régiót.
- **Javítás.** Futtasd újra a `vercel` lépést a `--region` kapcsolóval.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### V-4 · Exit 4 · a Deployment Protection bekapcsolva maradt

- **Tünet.**

  > A Deployment Protection bekapcsolva maradt, ezért itt megállok. Kapcsold ki a projekt beállításaiban (Settings, Deployment Protection), vagy válassz hosztolt szolgáltatást.

- **Üzenetkulcs.** `setup.protectionLeftOn`
- **Hol.** A `vercel` lépés és az ellenőrzése.
- **Ok.** A Studio a dev ág címén fut, ehhez a Deployment Protectiont ki kell kapcsolni. A személy nem mondott rá igent, vagy a védelmet azóta visszakapcsolták. Ez szándékos megállás.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Vercelen a projekt Settings › Deployment Protection oldala.
- **Javítás.** Claude elmondja, mivel jár a kikapcsolás (`setup.protectionNotice`); igen esetén `--protection-off yes` kapcsolóval futtatja újra a `vercel` lépést. Ha a személy nem akarja kikapcsolni, a hosztolt szolgáltatás a másik út.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### V-5 · Exit 1 · az oldal repójának neve hiányzik

- **Tünet.**

  > Az oldal repójának neve hiányzik. Futtasd a repos lépést.

- **Üzenetkulcs.** `setup.siteRepoMissing`
- **Hol.** A `vercel` lépés.
- **Ok.** A `repos` lépés még nem jegyezte fel az oldal repóját, vagy az állapotfájlt törölték.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `node scripts/setup/check-step.mjs resume --lang hu`.
- **Javítás.** Futtasd a `repos` lépést, aztán a `vercel` lépést újra.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### V-6 · Exit 1 · a Vercel nem indította el a telepítést

- **Tünet.**

  > A Vercel nem indította el a telepítést. Nézd meg, hogy a Vercel GitHub-alkalmazás látja-e a repót, aztán futtasd újra.

- **Üzenetkulcs.** `setup.deployNotFound`
- **Hol.** A `vercel` és az `env` lépés.
- **Ok.** A feltöltés után nem indult telepítés. Leggyakrabban a Vercel GitHub-alkalmazás csak kiválasztott repókat lát, és ez nincs köztük, vagy a projekt nem ehhez a repóhoz van kötve.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A GitHubon: Settings › Applications › Vercel › Repository access. A Vercelen: a projekt Settings › Git oldala a kötött repót mutatja.
- **Javítás.** Add hozzá a repót a Vercel GitHub-alkalmazás hozzáféréséhez (vagy kösd a projektet a repóhoz), aztán futtasd újra a lépést.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### V-7 · Exit 1 · a Vercel blokkolta a telepítést a commit szerzője miatt

- **Tünet.**

  > A Vercel blokkolta a telepítést, mert a commit szerzője nem a fiók tulajdonosa. Futtasd az author lépést, aztán ezt újra.

- **Üzenetkulcs.** `setup.deployBlocked`
- **Hol.** A `vercel` és az `env` lépés.
- **Ok.** A legutóbbi commit szerzője nem a Vercel-fiók tulajdonosa (például a nyilvános repó utolsó commitja maradt a csúcson). A Vercel ilyenkor nem telepít.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git log -1 --format=%ae main dev`: a te címed.
- **Javítás.** Futtasd az `author` lépést (G-5), aztán ezt a lépést újra.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### V-8 · Exit 1 · a telepítés hibával állt le, vagy nem lett kész időben

- **Tünet.**

  > A telepítés hibával állt le. Nézd meg a build naplóját a Vercelen, aztán futtasd újra.
  >
  > A telepítés nem lett kész a várakozási időn belül. Futtasd újra a lépést.

- **Üzenetkulcs.** `setup.deployFailed`, `setup.deployTimeout`
- **Hol.** A `vercel`, `env` és `site` lépés, a `renew-token` és a `rotate` parancs.
- **Ok.** A Vercel buildje hibát talált (például egy hiányzó env sor vagy egy kézzel módosított fájl miatt), vagy a telepítés a várakozási időn belül nem lett kész.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Vercelen a projekt Deployments listája: a legutóbbi telepítés állapota és a build naplója.
- **Javítás.** Ha a build hibát mutat, javítsd (egy kézi módosítást vonj vissza, a hiányzó env sort az `env` lépés pótolja), aztán futtasd újra a lépést. Időtúllépésnél elég újrafuttatni.
- **Ki.** a gépnél ülő személy; ha nem segít, a támogatás
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### V-9 · Exit 1 · a dev cím vagy a nyilvános cím nincs meg

- **Tünet.**

  > A dev ág címe nem található. Futtasd újra a vercel lépést.
  >
  > A dev ág címe még nem az új telepítésre mutat. Várj egy percet, aztán futtasd újra.
  >
  > A projektnek még nincs vercel.app címe. Nézd meg a Domains beállítást a Vercelen.
  >
  > A dev cím vagy a nyilvános cím még nincs rögzítve. Futtasd a vercel lépést.
  >
  > Nincs kész dev telepítés. Futtasd a vercel lépést.
  >
  > A feljegyzett Studio-cím vagy oldalcím nem az, amit a Vercel most mutat, ezért nem küldök rá semmit. Futtasd újra a vercel lépést, az frissíti a címeket.

- **Üzenetkulcs.** `setup.devAliasMissing`, `setup.devAliasNotReady`, `setup.productionHostMissing`, `setup.vercelHostsMissing`, `setup.devDeploymentMissing`, `setup.hostsChanged`
- **Hol.** A `vercel` lépés, és minden későbbi lépés, amelyik a címekre küld.
- **Ok.** A Studio a dev ág címén fut, az oldal a projekt vercel.app címén. A dev ágnak még nincs kész telepítése vagy címe, a cím még a régi telepítésre mutat, a projektnek nincs vercel.app címe, vagy a feljegyzett cím nem az, amit a Vercel most mutat. Eltérő címre a walk nem küld semmit.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Vercelen a projekt Domains oldala és a Deployments lista `dev` szűrővel. `node scripts/setup/check-step.mjs vercel --check --lang hu`.
- **Javítás.** Várj egy percet, aztán futtasd újra a `vercel` lépést: az frissíti a címeket. Ha a projektnek nincs vercel.app címe, add hozzá a Domains oldalon.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### V-10 · Exit 1 · a régi dev telepítések törlése nem sikerült teljesen

- **Tünet.**

  > A régi dev telepítések törlése nem sikerült teljesen. Futtasd újra a lépést.

- **Üzenetkulcs.** `setup.pruneNotDone`
- **Hol.** A `vercel` és az `env` lépés, a `renew-token` és a `rotate` parancs.
- **Ok.** Kikapcsolt Deployment Protection mellett minden dev telepítés címe nyilvános, ezért a walk minden új telepítés után törli a régieket. Egy törlés nem sikerült.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Vercelen a Deployments lista `dev` szűrővel: a legutóbbin kívül nem maradhat kész dev telepítés.
- **Javítás.** Futtasd újra a lépést, vagy töröld a régi dev telepítéseket kézzel a Vercelen.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### V-11 · Exit 1 · a Blob-tár nincs a projekthez kötve

- **Tünet.**

  > A Blob-tár nincs a projekthez kötve ({name} hiányzik). A Vercelen a Storage fülön köss hozzá egy nyilvános Blob-tárat (a neve legfeljebb 32 karakter), és kapcsold be az „Add a read-write token env var to this connection” kapcsolót: alapból ki van kapcsolva.

- **Üzenetkulcs.** `setup.blobRowMissing`
- **Hol.** A `vercel` lépés ellenőrzése.
- **Ok.** A képek a projekt Vercel Blob-tárába mennek. A tár még nincs a projekthez kötve, ezért a `BLOB_READ_WRITE_TOKEN` sor hiányzik.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Vercelen a projekt Storage füle: egy Blob-tár kötve. A Settings › Environment Variables listában ott a `BLOB_READ_WRITE_TOKEN` sor (az értékét ne nyisd meg).
- **Javítás.** A projekt Storage fülén hozz létre és köss hozzá egy nyilvános Blob-tárat, aztán futtasd újra a `vercel` lépést.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

## Tokenek, env sorok, webhookok

### K-1 · Exit 1 · egy env sorhoz hiányzik egy korábbi lépés adata

- **Tünet.**

  > A(z) {name} sor értékéhez hiányzik egy korábbi lépés adata. Futtasd a resume parancsot.

- **Üzenetkulcs.** `setup.envInputMissing`
- **Hol.** Az `env` lépés, a `renew-token` és a `rotate` parancs.
- **Ok.** Egy env sor értéke egy korábbi lépés adatából áll össze (a tartalom-repó neve, a Studio címe), és az nincs az állapotfájlban.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `node scripts/setup/check-step.mjs resume --lang hu`.
- **Javítás.** Futtasd a `resume` parancsot, és onnan folytasd, ahol mondja.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### K-2 · Exit 1 · egy env sor hiányzik, kétszer szerepel vagy rossz

- **Tünet.**

  > A(z) {name} sor nem jelent meg a Vercelen. Futtasd újra az env lépést.
  >
  > A(z) {name} sor kétszer szerepel ({target}). Töröld az egyiket a Vercel Environment Variables oldalán.
  >
  > A(z) {name} sor típusa nem az, aminek lennie kell. Töröld a Vercelen, és futtasd újra az env lépést.
  >
  > A(z) {target} környezet ellenőrzése hibát talált: {name} ({code}).

- **Üzenetkulcs.** `setup.envRowMissing`, `setup.envRowDuplicated`, `setup.envRowTypeWrong`, `setup.selfhostFinding`
- **Hol.** Az `env` lépés ellenőrzése.
- **Ok.** A walk által írt sor nem jelent meg a Vercelen, egy sor kétszer szerepel ugyanabban a környezetben, egy sor típusa nem az, aminek lennie kell, vagy a saját telepítés szabályai hibát találtak egy környezetben (a `selfhostFinding` megnevezi a sort és a kódot).
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Vercelen a projekt Settings › Environment Variables listája, környezetenként (Production, Preview `dev`). Értéket ne nyiss meg. `node scripts/setup/check-step.mjs env --check --lang hu`.
- **Javítás.** A kétszer szereplő vagy rossz típusú sort töröld a Vercelen, aztán futtasd újra az `env` lépést: az a hiányzót megírja.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### K-3 · Exit 1 · egy titkos sor hiányzik, vagy nem Sensitive

- **Tünet.**

  > A(z) {name} sor ({target}) nem Sensitive. Töröld, és vedd fel újra a Sensitive bejelöléssel.
  >
  > Hiányzik a(z) {name} sor ({target}).
  >
  > Néhány titkos sor hiányzik vagy nem Sensitive.

- **Üzenetkulcs.** `setup.secretNotSensitive`, `setup.secretRowMissing`, `setup.secretRowsWrong`
- **Hol.** A `tokens` és az `env` lépés ellenőrzése.
- **Ok.** A tartalom-tokenek és a generált titkok sorainak Sensitive típusúnak kell lenniük, hogy a Vercel később senkinek ne mutassa meg az értéküket. Egy sor hiányzik, vagy Sensitive nélkül vették fel.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Vercelen a Settings › Environment Variables listában a sor mellett a Sensitive jelölés.
- **Javítás.** A nem Sensitive sort töröld, és vedd fel újra a Sensitive négyzet bepipálásával (`setup.sensitiveBox`). A tokent a GitHub oldaláról egyenesen a Vercel űrlapjába másold, aztán ürítsd ki a vágólapot. Utána futtasd újra a lépést.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### K-4 · Exit 1 · a két tartalom-token fel van cserélve

- **Tünet.**

  > A Production környezetben az írási token van. Töröld a sort, és vedd fel újra a Vercel Add űrlapján az olvasási tokennel (Secret), aztán futtasd a renew-token parancsot --target production kapcsolóval.
  >
  > A dev ág Preview környezetében az olvasási token van. Töröld a sort, és vedd fel újra a Vercel Add űrlapján az írási tokennel (Secret), aztán futtasd a renew-token parancsot --target preview kapcsolóval.

- **Üzenetkulcs.** `setup.writeTokenOnProduction`, `setup.readTokenOnPreview`
- **Hol.** Az `env` lépés ellenőrzése, a `renew-token` parancs.
- **Ok.** A nyilvános oldal (Production) csak olvas, ezért ott az olvasási token kell; a Studio a dev ág Preview környezetében ír, ott az írási token kell. A két token fel van cserélve. A walk ezt a tokenpróbából látja, az értéket nem olvassa ki.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `node scripts/setup/check-step.mjs env --check --lang hu`: megnevezi, melyik környezetben melyik token van.
- **Javítás.** Töröld a sort a Vercelen, és vedd fel újra az Add űrlapon a megfelelő tokennel (Secret), aztán futtasd a `renew-token` parancsot a megnevezett `--target` kapcsolóval.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### K-5 · Exit 1 · egy tartalom-token nem olvassa a tartalom-repót

- **Tünet.**

  > A(z) {target} tokenje nem olvassa a tartalom-repót ({code}). Csinálj új tokent csak erre a repóra, töröld a régi sort a Vercelen, vedd fel újra az Add űrlapon az új tokennel, aztán futtasd a renew-token parancsot.
  >
  > A(z) {target} tokenpróbája nem ment át ({code}). Futtasd újra az env lépést.

- **Üzenetkulcs.** `setup.tokenUnusable`, `setup.probeFailed`
- **Hol.** Az `env` lépés ellenőrzése, a `renew-token` parancs.
- **Ok.** A walk minden telepítés után kipróbálja, hogy a környezet tokenje olvassa-e a tartalom-repót. A token lejárt, visszavonták, nem erre a repóra szól, vagy nincs meg a tartalom-olvasási joga (a kód az üzenetben van); vagy a próba maga nem futott le.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A GitHubon a Settings › Developer settings › Fine-grained tokens oldalon a token lejárata, repója és jogai.
- **Javítás.** Csinálj új fine-grained tokent csak a tartalom-repóra (olvasási, illetve olvasási és írási joggal), töröld a régi sort a Vercelen, vedd fel újra az Add űrlapon (Secret), aztán futtasd a `renew-token --target production|preview` parancsot. Ha átment, vond vissza a régit.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### K-6 · Figyelmeztetés · a tartalom-tokenek hamarosan lejárnak (figyelmeztetés)

- **Tünet.**

  > A tartalom-tokenek {date} napon lejárnak. Csinálj újat, és futtasd a renew-token parancsot.

- **Üzenetkulcs.** `setup.tokenExpirySoon`
- **Hol.** Bármelyik lépés vagy a `resume` indulásakor, a feljegyzett lejárat előtt.
- **Ok.** Egy tokenekkel beállított oldalon a beállítás feljegyezte a tokenek lejáratát (alapból egy év, vagy a `--token-expiry` értéke), és az közel van. Az Appokkal beállított oldalon nincs lejárat. Lejárt token után az oldal nem olvassa a tartalmat, a Studio nem ír.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A GitHubon a Fine-grained tokens oldalon a két token lejárata.
- **Javítás.** Csinálj új tokent, töröld a régi sort a Vercelen, vedd fel újra az Add űrlapon (Secret), és futtasd a `renew-token --target production|preview` parancsot; ha átment, vond vissza a régit (K-5).
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### K-7 · Exit 1 · a tartalom-repó webhookja hiányzik, vagy a próba nem ment át

- **Tünet.**

  > A(z) {target} webhookja nincs meg a tartalom-repón. Futtasd újra az env lépést.
  >
  > A GitHub nem kézbesítette a próba-pinget. Várj egy percet, aztán futtasd újra.
  >
  > A ping válaszát nem tudtam kiolvasni. Futtasd újra.

- **Üzenetkulcs.** `setup.hookMissing`, `setup.pingNotDelivered`, `setup.deliveryUnreadable`
- **Hol.** Az `env` lépés, a `rotate --secret webhook` parancs.
- **Ok.** A tartalom-repó két webhookja (a nyilvános oldalé és a Studióé) jelzi az oldalnak, ha a tartalom változott. Egy webhook hiányzik, a GitHub nem kézbesítette a próba-pinget, vagy a ping válasza nem olvasható.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A GitHubon a tartalom-repó Settings › Webhooks oldala: két webhook, a Recent Deliveries alatt a legutóbbi zöld.
- **Javítás.** Várj egy percet, aztán futtasd újra az `env` lépést: a hiányzó webhookot felveszi, és újra pingel.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### K-8 · Exit 1 · egy token a beszélgetésbe került

- **Tünet.**

  > Ez a token a beszélgetésbe került, ezért nem használom. Vond vissza a GitHub tokenoldalán, és csinálj helyette újat.

- **Üzenetkulcs.** `setup.tokenPastedInChat`
- **Hol.** A Claude-beszélgetés, bármelyik lépésnél.
- **Ok.** Ami a beszélgetésbe kerül, az a beszélgetés része marad. Egy oda bemásolt token kiégett.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nincs mit ellenőrizni: a token kiégett, nem használjuk.
- **Javítás.** Vond vissza a tokent a GitHub tokenoldalán, csinálj újat, és azt a GitHub oldaláról egyenesen a Vercel űrlapjába másold (`setup.secretRule`). Utána ürítsd ki a vágólapot.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### K-9 · Figyelmeztetés · a kapcsolati űrlap levélküldése nincs beállítva

- **Tünet.**

  > Az oldaladon van kapcsolati űrlap, de a Vercel Production környezetéből hiányzik: {names}. Amíg hiányzik, az űrlap azt írja a kitöltőnek, hogy az üzenet nem ment el. A beállításhoz kérd meg Claude-ot: „állítsuk be az űrlap levélküldését”.

- **Üzenetkulcs.** `setup.formMailMissing`
- **Hol.** A `golive` lépés és a `resume` végén.
- **Ok.** Egy lapon van kapcsolati űrlap, de a `STUDIO_URLAP_RESEND_KEY`, `STUDIO_URLAP_CIMZETT`, `STUDIO_URLAP_FELADO` közül valamelyik hiányzik a Production környezetből.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Vercel-projekt környezeti változói között a három név (az értékeket nem kell megnyitni).
- **Javítás.** Resend-fiók, hitelesített domain, a három beállítás a Production környezetben, majd új telepítés. Claude végigvezet rajta; saját szerveren a `deploy/vps/README.md` írja le.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.14.8

## Az `app` lépés: a saját GitHub Appok

### H-1 · Exit 1 · az App létrehozása vagy telepítése nem érkezett meg időben

- **Tünet.**

  > Tíz perc alatt nem érkezett meg az App létrehozása. Futtasd újra az app lépést, új címet kapsz.
  >
  > Tíz perc alatt nem látszott az App telepítése a tartalom-repón. Szervezeti repónál a szervezet tulajdonosának kell jóváhagynia a telepítést. Utána futtasd újra az app lépést.

- **Üzenetkulcs.** `setup.appCreateTimeout`, `setup.appInstallTimeout`
- **Hol.** Az `app` lépés, amíg a GitHub oldalán a személy kattintására vár.
- **Ok.** A lépés mindkét várakozásnál tíz percet ad. A GitHub oldalán senki nem kattintott a Create GitHub App vagy az Install gombra, vagy szervezeti repónál a telepítés a szervezet tulajdonosának jóváhagyására vár. Az is lehet, hogy a GitHub előbb a Confirm access oldalon megerősítést kért passkeyjel vagy kóddal, és utána ezt írta: „We didn't find an App Manifest for your request”. A megerősítés elejti az űrlapot, így a lépés címe elhasználódott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A GitHubon a fiók vagy a szervezet Settings › Developer settings › GitHub Apps oldala: megvan-e az App. Szervezetnél a Settings › GitHub Apps oldalon a függő telepítési kérések.
- **Javítás.** Futtasd újra az `app` lépést: új, egyszer használatos címet kap, és egy megerősítés után egy ideig nem kér újat. Ha egy App már elkészült, a lépés kiírja a beállítási oldalát, ott töröld. Szervezeti repónál előbb a tulajdonos hagyja jóvá a telepítést.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.14.14

### H-2 · Exit 4 · a lépés szándékosan leállt: hibás kérések, vagy túl széles telepítés

- **Tünet.**

  > A helyi visszahívási cím háromszor kapott hibás kérést, ezért lezártam. Futtasd újra az app lépést, új, egyszer használatos címet kapsz.
  >
  > Az App telepítése a határidőig sem szűkült le a tartalom-repóra, ezért semmit nem írtam be a Vercelbe. Töröld ezt az Appot (a címét fentebb írtam), és futtasd újra az app lépést.

- **Üzenetkulcs.** `setup.appCallbackRefused`, `setup.appInstallTooWideTimeout`
- **Hol.** Az `app` lépés helyi visszahívási címe, vagy a telepítés ellenőrzése.
- **Ok.** A helyi cím (`127.0.0.1`) háromszor kapott rossz állapotkódú vagy rossz gazdanevű kérést, ezért lezárult; vagy az App a határidőig több repót ért el, mint a tartalom-repó. Egy túl széles App kulcsa nem kerül a Vercelbe.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A GitHubon az App telepítésének beállítási oldala (a lépés kiírta): Repository access, Only select repositories, és csak a tartalom-repó.
- **Javítás.** Töröld a megnevezett Appot a beállítási oldalán (Advanced, Delete GitHub App), és futtasd újra az `app` lépést. A telepítésnél válaszd az Only select repositories lehetőséget, és csak a tartalom-repót.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.14.14

### H-3 · Exit 1 · az elkészült App adatai nem jöttek át

- **Tünet.**

  > A GitHub nem adta vissza az App adatait (HTTP {status}). Futtasd újra az app lépést.
  >
  > A GitHub nem adta vissza az App adatait (HTTP {status}), pedig az App valószínűleg elkészült. Az Appjaid listájában ({url}) töröld a(z) {name} nevűt, aztán futtasd újra az app lépést.
  >
  > A GitHub válasza az App létrehozására nem olvasható, pedig az App valószínűleg elkészült. Az Appjaid listájában ({url}) töröld a(z) {name} nevűt, aztán futtasd újra az app lépést. Ha megint ezt látod, kérj segítséget.
  >
  > Az App ({name}) nem a tartalom-repó tulajdonosánál készült el. Töröld abban a fiókban, ahol elkészült, és futtasd újra az app lépést. A GitHub oldalán ne válts fiókot.
  >
  > Belső hiba: ismeretlen App-szerep. Kérj segítséget.

- **Üzenetkulcs.** `setup.appConversionFailed`, `setup.appConversionFailedDelete`, `setup.appConversionUnreadable`, `setup.appOwnerWrong`, `setup.appRoleUnknown`
- **Hol.** Az `app` lépés, közvetlenül a Create GitHub App kattintás után.
- **Ok.** A GitHub egy egyszer használatos kódot küld vissza, amiből a lépés átveszi az App azonosítóját és kulcsát. A GitHub nem válaszolt, olvashatatlan választ adott, vagy az App nem a tartalom-repó tulajdonosánál készült el (a GitHub oldalán fiókot váltottak). A kód egy óráig él, és egyszer használható.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A GitHubon az Appjaid listája (a lépés kiírta a címét): megvan-e a megnevezett App.
- **Javítás.** Töröld a megnevezett Appot, ha elkészült, és futtasd újra az `app` lépést. A GitHub oldalán ne válts fiókot. Ha újra ugyanez jön, kérj segítséget a lépés eredménysorával.
- **Ki.** a gépnél ülő személy; ha nem segít, a támogatás
- **Mióta / javítva.** v0.14.14

### H-4 · Exit 1 · az App telepítése nem ellenőrizhető, vagy a próbája nem ment át

- **Tünet.**

  > Az App telepítését nem tudtam ellenőrizni (HTTP {status}). Futtasd újra az app lépést.
  >
  > A GitHub nem adott tokent az Appnak (HTTP {status}). Nézd meg, hogy az App telepítve van-e a tartalom-repón, aztán futtasd újra az app lépést.
  >
  > Az App próbája nem ment át ({code}), ezért nem írtam be a Vercelbe. Töröld ezt az Appot, és futtasd újra az app lépést.

- **Üzenetkulcs.** `setup.appInstallUnreadable`, `setup.appTokenRefused`, `setup.appProbeFailed`
- **Hol.** Az `app` lépés, a telepítés után, mielőtt bármit a Vercelbe írna.
- **Ok.** A lépés a kulccsal megnézi, hogy az App a tartalom-repón van, a saját jogai a szerepének megfelelőek (olvasó vagy író), és egy ideiglenes tokennel kipróbálja: az olvasó App olvas és nem ír, az író App írna. A GitHub nem adott választ vagy tokent, vagy a próba más kódot adott (a kód az üzenetben van).
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A GitHubon az App beállítási oldala: Permissions (Contents: Read-only az olvasónál, Read and write az írónál), és a telepítés repója.
- **Javítás.** Töröld az Appot (a lépés kiírta a beállítási oldalát), és futtasd újra az `app` lépést. A GitHub létrehozó oldalán a jogokat ne módosítsd.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.14.14

### H-5 · Exit 1 · a Vercel App-sorai hiányosak, felcserélődtek, vagy a régi token is ott maradt

- **Tünet.**

  > A(z) {target} környezetben a másik App kulcsa van: az olvasó helyett az író, vagy fordítva. Futtasd az app lépést így: app --replace {role}.
  >
  > A(z) {target} környezetben a régi token és az App sorai is megvannak, így az oldal nem indul el. Futtasd újra az app lépést, az befejezi az átállást.
  >
  > A régi token sorai már nincsenek a Vercelen, de az oldal még nem épült újra, ezért a régi tokenekkel fut. Futtasd újra az app lépést: újraépíti mindkét ágat, és megmondja, hol vond vissza a régi tokeneket.
  >
  > Egy App cseréje félbemaradt: még nem készült el minden új App, vagy az oldal még nem épült újra az új Appokkal. Futtasd újra az app lépést: befejezi a cserét, újraépíti mindkét ágat, és megmondja, melyik régi Appot töröld.
  >
  > Hiányzik a(z) {name} sor a(z) {target} környezetből. Futtasd az app lépést.
  >
  > A(z) {name} sor a törlés után is megvan a Vercelben. Futtasd újra az app lépést.

- **Üzenetkulcs.** `setup.appWrongPermission`, `setup.appMoveUnfinished`, `setup.appMoveNotRedeployed`, `setup.appReplaceUnfinished`, `setup.appRowsMissing`, `setup.envRowNotRemoved`
- **Hol.** Az `app` lépés ellenőrzése, az `env` lépés próbája, a `resume`.
- **Ok.** A Productionben az olvasó, a Studio ágán (Preview, `dev`) az író App azonosítója, kulcsa (Sensitive) és a `STUDIO_OWN_LINE` jel kell. Egy sor hiányzik; a két App kulcsa felcserélődött; vagy egy tokenekkel beállított oldal átállása félbemaradt: a régi token sora is megvan, amivel az oldal nem indul el, vagy a sorai már nincsenek meg, de az oldal még nem épült újra. Egy `app --replace` is félbemaradhat: nem készült el minden új App, vagy az oldal még nem épült újra az újakkal.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Vercelen a projekt Settings › Environment Variables oldala: a sorok neve és környezete (az értéket nem kell megnézni).
- **Javítás.** Futtasd újra az `app` lépést: pótolja a hiányzó Appot, és befejezi az átállást vagy a cserét (a régi token sorait törli, újraépít, és megnevezi a törlendő régi Appot). Felcserélt kulcsnál a hibás szerepet cseréld le: `app --replace read` (Production) vagy `app --replace write` (Studio). Kézzel ne vegyél fel App-sort.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** v0.14.14

### H-6 · Exit 1 · egy környezet Appja már nem olvassa a tartalom-repót

- **Tünet.**

  > A(z) {target} környezet Appja nem olvassa a tartalom-repót ({code}): törölték, eltávolították a telepítését, vagy levették róla a repót. Futtasd az app lépést így: app --replace {role}. Új Appot készít ennek a környezetnek, és megmondja, melyik régit töröld.

- **Üzenetkulcs.** `setup.appUnusable`
- **Hol.** Az `env` lépés próbája, a `resume`, és a Studio kártyája („a GitHub már nem fogadja el az oldalad tartalom-Appját”).
- **Ok.** Az Appot törölték a GitHubon, eltávolították a telepítését, vagy a telepítésről levették a tartalom-repót. A Vercelen a sorai megvannak, de a GitHub nem ad vele tokent, ezért az oldal az utolsó jó állapotát mutatja.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A GitHubon a tartalom-repó tulajdonosánál a Settings › GitHub Apps (telepítések) oldal: ott van-e a környezet Appja, és a tartalom-repón van-e.
- **Javítás.** Ha csak a telepítés hiányzik, telepítsd újra ugyanazt az Appot a tartalom-repóra. Különben futtasd az `app --replace read` (Production) vagy `app --replace write` (Studio) parancsot: új Appot készít, kicseréli a sorait, mindkét ágat újraépíti, és kiírja, melyik régit töröld.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** v0.14.14

## Oldal, tartalom, admin, Claude, élesítés

### O-1 · Exit 1 · az oldal adataiból nem áll össze érvényes leíró

- **Tünet.**

  > Az oldal adataiból nem állt össze érvényes leíró. Ezeket kérdezd meg újra: {fields}.
  >
  > A berlo.json nem olvasható. Futtasd újra a site lépést.

- **Üzenetkulcs.** `setup.descriptorInvalid`, `setup.descriptorUnreadable`
- **Hol.** A `site` lépés.
- **Ok.** A `site` a személy válaszaiból (név, cégnév, e-mail, telefon, adószám, admin) írja a `berlo.json` leírót. Egy válasz nem felel meg a szabályoknak (az üzenet megnevezi a mezőket), vagy a kész `berlo.json` nem olvasható.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `node -e "JSON.parse(require('fs').readFileSync('berlo.json','utf8'))"` (hiba nélkül fut le).
- **Javítás.** Claude újra megkérdezi a megnevezett mezőket, és futtatja a `site` lépést.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### O-2 · Exit 1 · az oldal nem készült el a saját adatokkal

- **Tünet.**

  > Az oldal renderelése (berlo:init) nem sikerült. Futtasd újra a site lépést.
  >
  > Az arculati képek (berlo:arculat) nem készültek el. Futtasd újra a site lépést.
  >
  > Az oldal ellenőrzése hibát talált ({script}). Futtasd újra a site lépést.
  >
  > A(z) {file} nem tölthető be. Futtasd újra a site lépést.
  >
  > A(z) {file} még mintaszöveget tartalmaz. Futtasd újra a site lépést a cégadatokkal.
  >
  > Az oldal kanonikus címe nem az a cím, amelyen a projekt szolgál. Futtasd újra a site lépést.
  >
  > A main és a dev ág nem a helyi állapoton áll a GitHubon. Futtasd újra a site lépést.

- **Üzenetkulcs.** `setup.renderFailed`, `setup.brandFailed`, `setup.berloCheckFailed`, `setup.tenantModuleUnreadable`, `setup.sampleLeft`, `setup.siteUrlHostWrong`, `setup.branchesNotPushed`
- **Hol.** A `site` lépés.
- **Ok.** A `site` a leíróból elkészíti az oldal saját fájljait (`src/tenant/`), az arculati képeket, lefuttatja az oldal ellenőrzéseit, és feltölti a main és a dev ágat. Ezek egyike nem sikerült, egy fájlban mintaszöveg maradt, az oldal kanonikus címe nem a projekt címe, vagy a két ág nem a helyi állapoton áll a GitHubon.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `node scripts/setup/check-step.mjs site --check --lang hu` és `git status --short`.
- **Javítás.** Futtasd újra a `site` lépést (a cégadatokkal, ha minta maradt). Ha a `berloCheckFailed` egy szkriptet nevez meg, annak a kimenete mondja meg, melyik fájl hibás.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### O-3 · Exit 1 · a tartalom-tár nem olvasható, vagy még üres

- **Tünet.**

  > A tartalom-tár egy fájlja nem olvasható. Futtasd újra.
  >
  > A tartalom-tárban még nincs oldal-állapot. Futtasd a seed lépést.
  >
  > A studio:admin parancs elakadt. Nézd meg a hálózatot és a GitHub-bejelentkezést, aztán futtasd újra.

- **Üzenetkulcs.** `setup.storeFileUnreadable`, `setup.storeNotSeeded`, `setup.adminCommandFailed`
- **Hol.** A `seed`, `admin`, `connect` és `golive` lépés.
- **Ok.** A walk a tartalom-repóból olvassa az oldal állapotát, a szerkesztőket és az első kapcsolatot. Egy fájl nem olvasható, a `seed` még nem töltötte fel a tárat, vagy a `studio:admin` parancs elakadt (hálózat vagy GitHub-bejelentkezés).
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `gh api repos/<tulajdonos>/<tartalom-repó>/contents --jq ".[].name"` (a tár fájljai) és `gh api user --jq .login`.
- **Javítás.** Ha a tár üres, futtasd a `seed` lépést. Egyébként nézd meg a hálózatot és a GitHub-bejelentkezést (G-1), aztán futtasd újra a lépést.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### O-4 · Exit 1 · a meghívó linkje nem nyílt meg

- **Tünet.**

  > A meghívó linkjét nem tudtam megnyitni. Futtasd a beállítást a Claude Desktop Code fülén, ott a böngésző megnyílik.
  >
  > Nem találok böngészőnyitót ezen a gépen. Futtasd a beállítást a Claude Desktop Code fülén.
  >
  > A böngészőt nem tudtam megnyitni. Futtasd a beállítást a Claude Desktop Code fülén.

- **Üzenetkulcs.** `setup.inviteNotOpened`, `setup.openerMissing`, `setup.openerFailed`
- **Hol.** Az `admin` lépés.
- **Ok.** A walk a meghívó linkjét a gép alapértelmezett böngészőjében nyitja meg, és soha nem mutatja meg Claude-nak. Ezen a gépen nincs böngészőnyitó (például egy távoli terminálban), vagy a böngésző nem nyílt meg.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** macOS-en `command -v open`, Linuxon `command -v xdg-open`, Windowson a `start` parancs mindig megvan.
- **Javítás.** Futtasd a beállítást a Claude Desktop Code fülén a saját gépeden, ott a böngésző megnyílik. Ha a link rossz böngészőben nyílt meg, futtasd újra az `admin` lépést: az új link a régit érvényteleníti.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### O-5 · Exit 1 · még nincs aktív admin, vagy a Studio nem válaszol

- **Tünet.**

  > Még nincs aktív admin. Nyisd meg a meghívót, állíts be jelszót, és jelentkezz be; ha a link lejárt, futtasd újra az admin lépést.
  >
  > A Studio belépőoldala nem válaszol ({status}). Várj egy percet, aztán futtasd újra.

- **Üzenetkulcs.** `setup.noActiveAdmin`, `setup.studioUnreachable`
- **Hol.** Az `admin` lépés ellenőrzése.
- **Ok.** Az első admin akkor aktív, ha a meghívóval jelszót állított be, és bejelentkezett. Ez még nem történt meg, a link lejárt (7 napig érvényes), vagy a Studio belépőoldala nem 200-zal válaszolt (a kód az üzenetben van).
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nyisd meg a Studio címét (a `vercel` lépés pass sora nevezi meg) és a `/studio/belepes/` oldalt.
- **Javítás.** Nyisd meg a meghívót, állíts be jelszót, és jelentkezz be. Ha a link lejárt, futtasd újra az `admin` lépést. Ha a Studio nem válaszol, várj egy percet, és nézd meg a dev telepítést (V-8, V-9).
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### O-6 · Exit 1 · a Claude még nem csatlakozott a Studióhoz

- **Tünet.**

  > A Claude még nem csatlakozott a Studióhoz. Csatlakoztasd a Claude-ot a Studióhoz, aztán futtasd újra. Team- vagy Enterprise-csomagon, ha nem tudsz egyéni connectort felvenni, a szervezet tulajdonosa veszi fel az Organization settings › Connectors alatt, te pedig a saját Connectors oldaladon csatlakozol.

- **Üzenetkulcs.** `setup.notConnected`
- **Hol.** A `connect` lépés ellenőrzése.
- **Ok.** A Studio az első MCP-kapcsolatkor jegyzi fel, hogy a Claude csatlakozott. Ez még nem történt meg: a connector nincs felvéve, vagy még nem használták.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Claude-ban a Customize › Connectors listában ott van a Studio connectora, a Studio címével és `/api/studio/mcp/` végződéssel.
- **Javítás.** Vedd fel a connectort a telepítési útmutató szerint: Add › Add custom connector, a Server URL a Studio címe `/api/studio/mcp/` végződéssel. A Sign-in method OAuth, az OAuth client pedig magától „Claude's OAuth client (CIMD)”: ezen ne változtass, Client ID-t nem kell megadni. Utána Connect, lépj be a Studio belépő lapján, a végén nyomd meg a „Connect and open desktop app” gombot, használd egyszer a connectort, és futtasd újra a `connect` lépést. Team- vagy Enterprise-csomagon, ha nem tudsz egyéni connectort felvenni, a szervezet tulajdonosa veszi fel (Organization settings › Connectors, a menük nevét 2026-11-30-án néztük meg), te pedig a saját Connectors oldaladon csatlakozol. Ha a connector fel van véve, de a kapcsolata hibát ad, lásd az M-1 bejegyzést.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

### O-7 · Exit 1 · az oldal még nem élő, vagy nem a saját címével válaszol

- **Tünet.**

  > Az oldal még nem élő. A Studióban töltsd ki a cégadatokat, készítsd el az első lapot, javítsd a jelzett hibákat, és élesítsd.
  >
  > A nyilvános oldal nem az oldal címével válaszol ({status}). Várj egy percet, aztán futtasd újra.

- **Üzenetkulcs.** `setup.notLive`, `setup.siteNotServing`
- **Hol.** A `golive` lépés ellenőrzése.
- **Ok.** Az oldal akkor élő, ha a Studióban élesítették (L-csoport: az élesítés minden hibát megnevez), és a nyilvános címe 200-zal, az oldal nevét viselő címmel válaszol. Az élesítés még nem történt meg, vagy a nyilvános cím más tartalmat mutat (a kód az üzenetben van).
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje (mit jelez még), és a nyilvános cím a böngészőben.
- **Javítás.** A Studióban töltsd ki a cégadatokat, készítsd el az első lapot, javítsd a jelzett hibákat (L-1–L-16), és élesítsd. Ha élesítés után a cím nem az oldalt mutatja, várj egy percet, és futtasd újra.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.11.0 (a saját telepítés első kiadása)

## Frissítés egy újabb kiadásra (`update.mjs`, a `studio-update` skill)

### U-1 · Exit 1 · a git merge-meghajtója nincs beállítva

- **Tünet.**

  > A git merge-meghajtója (merge.ours.driver) nincs beállítva ebben a klónban, így egy frissítés a saját fájljaidat is ütköztetné. Futtasd újra a repos lépést, az beállítja.

- **Üzenetkulcs.** `setup.mergeDriverMissing`
- **Hol.** A `repos` lépés ellenőrzése, és a `resume`.
- **Ok.** A `.gitattributes` a saját oldal fájljait `merge=ours` sorral jelöli, de ez csak akkor hat, ha a klón helyi git-beállításában `merge.ours.driver` értéke `true`. A beállítás gépenként és klónonként külön van, a git nem viszi magával.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git config --local --get merge.ours.driver` (a válasz `true` kell legyen).
- **Javítás.** Futtasd újra a `repos` lépést, az beállítja. Egy frissítésnél az `update.mjs merge` is beállítja magától.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** a `studio-update` skill első kiadása óta

### U-2 · Exit 2 · a frissítés nem tudja, honnan és mire frissítsen

- **Tünet.**

  > Adj meg egy parancsot: status, merge, resolve, abort, after vagy push. A --help elmondja, melyik mit csinál.
  >
  > Ennek a klónnak nincs upstream nevű távoli repója, ezért nem tudja, honnan jönnek a kiadások. Vedd fel a README „Frissítés” részében álló paranccsal, aztán futtasd újra.
  >
  > Nem találom, melyik kiadáson áll az oldalad: a main ág egyik nyilvános kiadás-tagot sem tartalmazza. Ha a klónt nem a nyilvános repóból készítetted, a frissítés innen nem megy; kérj segítséget.
  >
  > A .studio-setup/update.json fájl formáját nem ismerem fel, valószínűleg egy másik verzió írta. Ha nincs folyamatban frissítés, töröld a fájlt, és kezdd újra a status paranccsal.
  >
  > A(z) {tag} nem a nyilvános repó kiadása. A status parancs megmutatja, melyik kiadások vannak.

- **Üzenetkulcs.** `setup.updateUsage`, `setup.updateNoUpstream`, `setup.updateNoBaseTag`, `setup.updateStateUnknown`, `setup.updateTagUnknown`
- **Hol.** Bármelyik `update.mjs` parancs.
- **Ok.** Hiányzik a parancs, a klónnak nincs `upstream` távoli repója, a `main` ág egyik nyilvános kiadást sem tartalmazza, a `.studio-setup/update.json` egy másik verzió formájában van, vagy a `--tag` nem a nyilvános repó kiadása.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git remote -v` (van-e `upstream`), `git ls-remote --tags upstream` (a kiadások), `node scripts/setup/update.mjs status --lang hu`.
- **Javítás.** Az `upstream` remote-ot a README „Frissítés” részének sora veszi fel. Egy idegen formájú állapotfájlt, ha nincs folyamatban frissítés, törölj, és kezdd újra a `status` paranccsal. A `--tag` értéke a `status` által mutatott kiadások egyike legyen.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** a `studio-update` skill első kiadása óta

### U-3 · Exit 4 · a frissítés ebben az állapotban nem indul

- **Tünet.**

  > Vannak még nem mentett (commitolatlan) változások a mappában. Előbb commitold vagy tedd félre őket, aztán futtasd újra.
  >
  > Egy beolvasztás félbemaradt. Fejezd be a resolve paranccsal, vagy vond vissza az abort paranccsal.
  >
  > A frissítés a main ágon fut, most a(z) {branch} ág van kint. Válts a main ágra (git switch main), aztán futtasd újra.
  >
  > A saját repódban a main ág újabb, mint ez a mappa. Előbb hozd le (git pull), aztán futtasd újra.
  >
  > A(z) {tag} nem újabb, mint amin az oldalad áll ({current}), ezért nem olvasztom be.
  >
  > Nincs folyamatban beolvasztás, így nincs mit feloldani vagy visszavonni.
  >
  > A folyamatban lévő beolvasztást nem a frissítés indította. Vond vissza az abort paranccsal, és kezdd újra a merge paranccsal.
  >
  > Nincs beolvasztott, még nem ellenőrzött frissítés. Előbb a merge parancs jön.

- **Üzenetkulcs.** `setup.updateTreeDirty`, `setup.updateMergeInProgress`, `setup.updateNotOnMain`, `setup.updateBehindOrigin`, `setup.updateTagNotNewer`, `setup.updateNoMergeInProgress`, `setup.updateMergeNotOurs`, `setup.updateNothingMerged`
- **Hol.** Az `update.mjs merge`, `resolve`, `abort` és `after` parancs.
- **Ok.** A frissítés csak tiszta munkafán, a `main` ágon, a saját repóval egy szinten indul, és csak újabb kiadásra. A `resolve` és az `abort` egy általa indított, folyamatban lévő beolvasztáson dolgozik, az `after` egy beolvasztott kiadáson.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git status`, `git branch --show-current`, `git log --oneline -1 origin/main`.
- **Javítás.** Commitold vagy tedd félre a változásokat, válts a `main` ágra, hozd le a saját repód újabb állapotát (`git pull`), aztán futtasd újra. Egy félbemaradt beolvasztást a `resolve` fejez be, az `abort` von vissza.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** a `studio-update` skill első kiadása óta

### U-4 · Exit 4 · a kiadás aláírása nem ellenőrizhető

- **Tünet.**

  > A mostani kiadás ({current}) SECURITY.md fájljában nem találom a kiadások aláíró kulcsát, így nem tudom ellenőrizni az újat. Nem olvasztom be. Kérdezd meg a kiadót, hol olvasható a kulcs.
  >
  > A(z) {tag} aláírása nem egyezik a kiadások kulcsával, ezért nem olvasztom be. Lehet, hogy a gitnek nincs SSH-aláírás ellenőrzése (2.34 vagy újabb git kell), vagy a tag nem a kiadótól jön. Ne olvaszd be kézzel sem; kérdezd meg a kiadót.
  >
  > Ha a kiadások kulcsa közben cserélődött, előbb a következő kiadást olvaszd be: merge --tag {next}. A kulcsot cserélő kiadást még a régi kulcs írja alá.

- **Üzenetkulcs.** `setup.updateSignerMissing`, `setup.updateTagUnverified`, `setup.updateTagStepHint`
- **Hol.** Az `update.mjs merge` parancs, a beolvasztás előtt.
- **Ok.** Minden nyilvános kiadás SSH-kulccsal aláírt tag. A frissítés a kulcsot annak a kiadásnak a `SECURITY.md` fájljából veszi, amelyen az oldal most áll, és csak az ezzel ellenőrzött taget olvasztja be. A kulcs hiányzik, vagy a tag aláíratlan, más kulccsal aláírt, más nevű kiadásé, vagy a git túl régi az SSH-aláírások ellenőrzéséhez (2.34 előtti).
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git --version`, és a `SECURITY.md` „Verifying a release” részének parancsa a tagre.
- **Javítás.** Ne olvaszd be a taget más úton. Régi gitnél frissítsd a gitet, és futtasd újra. Ha több kiadással vagy lemaradva, és közben kulcscsere volt, lépj a következő kiadásra (`merge --tag <következő>`): azt még a régi kulcs írja alá. Ha a tag akkor sem ellenőrizhető, kérdezd meg a kiadót.
- **Ki.** a gépnél ülő személy; ha nem segít, a támogatás
- **Mióta / javítva.** a `studio-update` skill első kiadása óta

### U-5 · Exit 4 · a mag fájljai el vannak térve

- **Tünet.**

  > Megálltam: ezek a mag fájljai, és eltérnek a kiadástól: {files}. Ha így olvasztom be, a módosításod megmarad, de ha a kiadás ugyanott változtat, az ő változata győz. Költöztesd a módosítást bővítési pontba, vagy mondd, hogy így is mehet (--core-edits keep).

- **Üzenetkulcs.** `setup.updateCoreEditsRefused`
- **Hol.** Az `update.mjs merge` parancs.
- **Ok.** A mag a Studio közös része; ha egy mag-fájl el van térve a kiadástól, a beolvasztás csendben továbbvinné a módosítást, amíg a kiadás ugyanott nem változtat. Ezért a frissítés itt megáll, és megnevezi a fájlokat. A `check:mag` minden futása ugyanezt figyelmeztetésként mondja.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `node scripts/check-core-edits.mjs` (fájlonként egy sor).
- **Javítás.** Költöztesd a módosítást egy bővítési pontba (`docs/extension-points.md`), commitold, és futtasd újra. Ha a módosítás így maradjon, a személy igenje után a `merge --core-edits keep` beolvaszt; ütközésnél a kiadás változata győz.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** a `studio-update` skill első kiadása óta

### U-6 · Exit 1 · a beolvasztás nem ment végig

- **Tünet.**

  > A beolvasztás ütközésen akadt meg, ezekben a fájlokban: mag {core}, saját oldal {tenant}, egyéb saját {own}. A resolve a mag-fájloknál a kiadás változatát veszi, a saját oldal-fájloknál a tiédet, az egyéb saját fájlokat viszont előbb kézzel kell feloldani.
  >
  > Ezek a saját fájljaid még ütköznek: {files}. Oldd fel őket (a git add jelzi, hogy kész), aztán futtasd újra a resolve parancsot.
  >
  > A git nem kezdte el a beolvasztást, semmi nem változott. Az oka az alábbi git-kimenetben van (például egy nem követett fájl útban van).
  >
  > A beolvasztás visszavonása nem sikerült. A git status megmutatja, mi maradt; kérj segítséget a kimenetével.
  >
  > A commit nem sikerült. Nézd meg, be van-e állítva a git neved és e-mail-címed (git config user.name, user.email), aztán futtasd újra.
  >
  > Egy git-parancs váratlanul hibát adott. Futtasd újra; ha megint elakad, kérj segítséget a git status kimenetével.

- **Üzenetkulcs.** `setup.updateConflicts`, `setup.updateOwnConflictsLeft`, `setup.updateMergeFailed`, `setup.updateAbortFailed`, `setup.updateCommitFailed`, `setup.updateGitFailed`
- **Hol.** Az `update.mjs merge`, `resolve` és `abort` parancs.
- **Ok.** A kiadás és a te változásod ugyanazt a fájlt érintette, a git nem kezdte el a beolvasztást (az okát a kimenete mondja), vagy egy git-lépés, például a commit, nem sikerült (hiányzó git-név vagy e-mail-cím).
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git status` (az ütköző fájlok), `git config user.name`, `git config user.email`.
- **Javítás.** A `resolve` a mag-fájloknál a kiadás, a saját oldal-fájloknál a te változatodat veszi; az egyéb saját fájlokat Claude veled együtt oldja fel (`git add`), aztán újra `resolve`. Feladni az `abort` paranccsal lehet.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** a `studio-update` skill első kiadása óta

### U-7 · Exit 1 · a beolvasztott kiadás nem megy át az ellenőrzésen

- **Tünet.**

  > A csomagok telepítése (npm install) nem sikerült. Az ok az alábbi kimenetben van; javítsd, és futtasd újra az after parancsot.
  >
  > Az ellenőrzés nem ment át: {command}. A hiba az alábbi kimenetben van. A saját kódodat javítsd, a mag fájljait ne; aztán commitold, és futtasd újra az after parancsot.
  >
  > Az ellenőrzés után ezek a fájlok változtak, és nem tudom, kell-e őket menteni: {files}. Nézd át, commitold vagy állítsd vissza őket, aztán futtasd újra az after parancsot.

- **Üzenetkulcs.** `setup.updateInstallFailed`, `setup.updateChecksFailed`, `setup.updateLeftChanges`
- **Hol.** Az `update.mjs after` parancs.
- **Ok.** A csomagok telepítése, a generált fájlok vagy a bővítési pontok leírásának újragenerálása, az `npm run check` vagy a típusellenőrzés hibát adott, a generált fájlok három kör után sem álltak be, vagy a lockfájlon és a generált fájlokon kívül más is változott. Gyakori ok: a saját kódod a mag egy olyan részét használja, ami a kiadásban változott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A parancs által idézett kimenet (a `  | ` kezdetű sorok), és `git status`.
- **Javítás.** A saját kódodat javítsd, a mag fájljait ne. Commitold, és futtasd újra az `after` parancsot.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** a `studio-update` skill első kiadása óta

### U-8 · Exit 4 · csak ellenőrzött állapot tölthető fel, előbb a Studio ágára

- **Tünet.**

  > Ez az állapot nincs ellenőrizve: az after parancs óta változott, vagy még nem futott. Futtasd az after parancsot, utána tölts fel.
  >
  > Az élő oldal előtt a Studio ága jön, hogy a Studio ugyanazt a magot futtassa, mint az oldal: előbb push --target preview, nézd meg a saját címén, hogy a Studio működik, utána jöhet az élő oldal.

- **Üzenetkulcs.** `setup.updateNotChecked`, `setup.updatePreviewFirst`
- **Hol.** Az `update.mjs push` parancs.
- **Ok.** A feltöltés csak azt a commitot küldi, amelyiken az `after` átment, és az élő oldalra csak a Studio ága (`dev`) után, hogy a Studio és az oldal ugyanazt a magot futtassa.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git log --oneline -1`, és a `.studio-setup/update.json` `checkedHead` értéke.
- **Javítás.** Futtasd az `after` parancsot, aztán `push --target preview`; az élő oldal (`push --target production`) ezután jön.
- **Ki.** Claude (a skill), a személy válaszával
- **Mióta / javítva.** a `studio-update` skill első kiadása óta

### U-9 · Exit 1 · a letöltés vagy a feltöltés nem sikerült

- **Tünet.**

  > A feltöltést a repód visszautasította, mert a(z) {target} ágon olyan változás van, ami itt nincs meg. Nem írom felül. Nézd meg, mi van ott, mielőtt továbbmegyünk.
  >
  > A feltöltés ({target}) nem sikerült. Nézd meg, be vagy-e jelentkezve a GitHubra (gh auth status), és van-e internet, aztán futtasd újra.
  >
  > Nem sikerült letölteni a(z) {remote} távoli repó adatait. Nézd meg, van-e internet, és hogy a git remote -v jó címet mutat-e, aztán futtasd újra.

- **Üzenetkulcs.** `setup.updatePushRejected`, `setup.updatePushFailed`, `setup.updateFetchFailed`
- **Hol.** Az `update.mjs status`, `merge` és `push` parancs.
- **Ok.** Nincs internet, a GitHub-bejelentkezés lejárt, egy távoli tag másra mutat, mint a helyi azonos nevű, vagy a saját repód ágán olyan commit van, ami helyben nincs meg (a feltöltést a repó ezért visszautasítja).
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `gh auth status`, `git remote -v`, `git log --oneline -3 origin/dev`.
- **Javítás.** Jelentkezz be újra (`gh auth login`), és futtasd újra. Visszautasított feltöltésnél nézd meg, mi van az ágon; felülírni nem szabad.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** a `studio-update` skill első kiadása óta

## A `studio:admin` parancs: tartalom-tár, első admin, jelszó

### A-1 · Exit 2 · a parancssor hiányos vagy ellentmondásos

- **Tünet.**

  > Add meg a tartalom-tár hozzáférését egy env fájlban: --env-file <fájl>. A fájlban álljon a STUDIO_CONTENT_BACKEND sor és a hozzá tartozók (git esetén a repó, az ág és a GitHub-token).
  >
  > A --store-env és az --env-file együtt nem adható meg: a tár hozzáférése vagy a környezetből jön, vagy a fájlból. Hagyd el az egyiket, és futtasd újra.
  >
  > A(z) {command} parancshoz meg kell adni: {option}.
  >
  > Az --invite csak a first-admin parancshoz tartozik, a --studio-host pedig a first-admin --invite, az invite-editor és a restore-editor parancshoz. Semmi nem változott.
  >
  > A --studio-host értéke nem gépnév. Csak a címet add meg, https:// és útvonal nélkül, például studio.pelda.hu. Semmi nem változott.

- **Üzenetkulcs.** `studioAdmin.envFileNeeded`, `studioAdmin.storeEnvWithEnvFile`, `studioAdmin.missingOption`, `studioAdmin.inviteOnlyFirstAdmin`, `studioAdmin.studioHostInvalid`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** A tár hozzáférése vagy egy env fájlból (`--env-file`), vagy a környezetből (`--store-env`, ezt a setup walk használja) jön, és pontosan az egyikből. Egy parancs kötelező kapcsolója hiányzik, vagy az `--invite` nem a `first-admin` parancshoz került, a `--studio-host` pedig olyan parancshoz, amely nem nyit meg meghívót (`first-admin --invite`, `invite-editor`, `restore-editor`).
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Az üzenet megnevezi a hiányzó vagy rossz kapcsolót; a `scripts/studio-admin.mjs` fejléce sorolja a parancsokat.
- **Javítás.** Futtasd újra a helyes kapcsolókkal. A `--studio-host` csak a gépnév, `https://` és útvonal nélkül. A setup walkból indítva futtasd újra a lépést.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** a saját vonal admin parancsai óta (v0.11.0 előtt)

### A-2 · Exit 2 · titok került a parancssorba

- **Tünet.**

  > A(z) {flag} értéke nem adható meg parancssorban, mert a parancssor a gép más felhasználóinak is látszik, és a shell-historyba is bekerül. A tár hozzáférése az --env-file fájlba kerül, a jelszót a parancs maga kéri be. Amit most beírtál, azt tekintsd kiszivárogtnak.
  >
  > A parancssor {index}. értéke tokennek látszik. Token nem adható meg parancssorban, mert a gép más felhasználói is látják, és a shell-historyba is bekerül. Semmi nem változott. Ezt a tokent tekintsd kiszivárogtnak: vond vissza a GitHubon, és csinálj újat.

- **Üzenetkulcs.** `studioAdmin.secretOnArgv`, `studioAdmin.tokenOnArgv`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** A tár hozzáférése, a token vagy a jelszó parancssori argumentumként érkezett. A parancssort a gép más felhasználói is látják, és a shell-historyba is bekerül, ezért a parancs leáll, és semmit nem változtat.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nincs mit ellenőrizni: ami a parancssorba került, kiszivárgottnak számít.
- **Javítás.** Egy tokent vonj vissza a GitHubon, és csinálj újat; a hozzáférést tedd egy 0600-as env fájlba (`--env-file`). A jelszót a parancs maga kéri be, rejtett bevitellel. Ha a shell-historyban ott maradt, töröld onnan.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** a saját vonal admin parancsai óta (v0.11.0 előtt)

### A-3 · Exit 2 · az env fájl vagy a környezet hozzáférése nem használható

- **Tünet.**

  > Az env fájlt nem tudom használni: {reason}. Semmi nem változott.
  >
  > A környezetből kapott tár-hozzáférést nem tudom használni: {reason}. Semmi nem változott. Futtasd újra a beállítás lépését, az átadja a helyes értékeket.
  >
  > a fájl nem létezik
  >
  > a fájl szimbolikus link, ezt nem követem
  >
  > a fájl nem a te felhasználódé
  >
  > nem közönséges fájl
  >
  > nem nyitható meg
  >
  > van benne olyan sor, ami nem NÉV=érték alakú
  >
  > a tokenje mintaértéknek látszik, nem valódi kulcsnak

- **Üzenetkulcs.** `studioAdmin.envFileUnusable`, `studioAdmin.storeEnvUnusable`, `studioAdmin.reason_absent`, `studioAdmin.reason_symlink`, `studioAdmin.reason_owner`, `studioAdmin.reason_not-a-file`, `studioAdmin.reason_unreadable`, `studioAdmin.reason_shape`, `studioAdmin.reason_placeholder`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** A parancs a hozzáférést csak ellenőrzött helyről olvassa: egy létező, közönséges, a te felhasználódé lévő, nem szimbolikus link fájlból, `NÉV=érték` sorokkal, valódi (nem minta) tokennel. Az üzenet a megnevezett okot mondja; a setup walkból indítva a környezet adatai hibásak.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `ls -l <env fájl>` (a tulajdonos te vagy, `-rw-------`, nem link), és `grep -c "=" <env fájl>`. Az értékeket ne írasd ki.
- **Javítás.** Javítsd a megnevezett okot (hozd létre a fájlt, cseréld a linket a valódi fájlra, állítsd a tulajdonost és a 0600-as jogot, írd át a sorokat, tegyél be valódi tokent), aztán futtasd újra. A setup walkból indítva futtasd újra a lépést.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** a saját vonal admin parancsai óta (v0.11.0 előtt)

### A-4 · Figyelmeztetés · az env fájl jogai szigorítva (figyelmeztetés)

- **Tünet.**

  > Az env fájlt a gép más felhasználói is olvashatták ({oldMode}). A jogát 0600-ra szigorítottam.

- **Üzenetkulcs.** `studioAdmin.envFileWidened`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** Az env fájlt a gép más felhasználói is olvashatták. A parancs 0600-ra szigorította, és folytatta.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `ls -l <env fájl>`: `-rw-------`.
- **Javítás.** Ha a gépen más is dolgozik, kezeld úgy, hogy a tokent láthatták: vond vissza, és csinálj újat.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** a saját vonal admin parancsai óta (v0.11.0 előtt)

### A-5 · Exit 2 · a tartalom-tár beállítása hiányos vagy rossz helyre mutat

- **Tünet.**

  > A tartalom-tár beállítása hiányos vagy hibás az env fájlban: {detail}
  >
  > A STUDIO_CONTENT_DIR a repó content/ mappájára mutat. Az csak generált tükör, a telepítés nem onnan olvas. Mutass a tartalom-repó klónjára.

- **Üzenetkulcs.** `studioAdmin.storeConfig`, `studioAdmin.mirrorRefused`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** Az env fájlban a `STUDIO_CONTENT_BACKEND` nem `git` vagy `file`, egy hozzá tartozó sor hiányzik (git esetén a repó, az ág és a token, file esetén a `STUDIO_CONTENT_DIR`), vagy a `STUDIO_CONTENT_DIR` a repó `content/` mappájára mutat, ami csak generált tükör.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `grep -o "^[A-Z_]*=" <env fájl>`: a sorok nevei, értékek nélkül.
- **Javítás.** Pótold a megnevezett sort, vagy mutass a tartalom-repó klónjára, aztán futtasd újra.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** a saját vonal admin parancsai óta (v0.11.0 előtt)

### A-6 · Exit 1 · a tartalom-tár nem érhető el

- **Tünet.**

  > A tartalom-tárat nem értem el, semmi nem változott. Ellenőrizd a hálózatot és a token jogait, aztán futtasd újra.

- **Üzenetkulcs.** `studioAdmin.storeFailed`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** A hálózat vagy a GitHub nem válaszolt, vagy a token nem éri el a tartalom-repót (lejárt, visszavonták, más repóra szól, kevés a joga). Semmi nem változott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `gh api repos/<tulajdonos>/<tartalom-repó> --jq .full_name` a saját bejelentkezéseddel, és a GitHub Fine-grained tokens oldalán a token lejárata és repója.
- **Javítás.** Nézd meg a hálózatot, és ha a token a hibás, csinálj újat (K-5). Aztán futtasd újra.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** a saját vonal admin parancsai óta (v0.11.0 előtt)

### A-7 · Exit 4 · a tartalom-repó üres

- **Tünet.**

  > A tartalom-repó „{branch}” ágán még nincs egyetlen commit sem. Hozz létre benne egy README-t a GitHubon (Add a README), aztán futtasd újra.

- **Üzenetkulcs.** `studioAdmin.emptyRepo`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** A tartalom-repó ágán még nincs egy commit sem, és egy üres repóba a tár nem tud írni.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `gh repo view <tulajdonos>/<tartalom-repó> --json isEmpty`: `true`.
- **Javítás.** Hozz létre egy README-t a GitHubon (Add a README), aztán futtasd újra.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** a saját vonal admin parancsai óta (v0.11.0 előtt)

### A-8 · Exit 2 · nem derül ki az oldal nyelve, vagy nincs lap a nyelvre

- **Tünet.**

  > Nem derül ki, milyen nyelveken fut az oldal. Add meg így: --locales hu,en, vagy töltsd ki a berlo.json „locales” mezőjét.
  >
  > A kezdő tartalomban nincs lap a(z) {locales} nyelvre, ezért nem írtam semmit.

- **Üzenetkulcs.** `studioAdmin.noLocales`, `studioAdmin.noPages`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** A `seed-content` a `berlo.json` „locales” mezőjéből vagy a `--locales` kapcsolóból tudja az oldal nyelveit, és a kezdő tartalomban mindegyikhez lap kell. Egyik sincs megadva, vagy a megadott nyelvhez nincs lap.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `node -e "console.log(require('./berlo.json').locales)"`.
- **Javítás.** Add meg a nyelveket (`--locales hu,en`), vagy töltsd ki a `berlo.json` „locales” mezőjét; a kezdő tartalom magyar és angol lapot hoz.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** a saját vonal admin parancsai óta (v0.11.0 előtt)

### A-9 · Exit 4 · a tartalom-tár már fel van töltve

- **Tünet.**

  > A tartalom-tárban már van oldal-állapot (oldal.json), ezért nem írtam bele semmit. Egy feltöltött tárat nem kell újra feltölteni.

- **Üzenetkulcs.** `studioAdmin.seedExists`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** A tárban már van oldal-állapot (`oldal.json`). A `seed-content` egy feltöltött tárat nem ír felül, hogy semmi ne vesszen el. Szándékos elutasítás.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `gh api repos/<tulajdonos>/<tartalom-repó>/contents/oldal.json --jq .path`.
- **Javítás.** Nincs teendő: a tár kész. A setup walk ezt a `seed` lépés sikerének veszi.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** a saját vonal admin parancsai óta (v0.11.0 előtt)

### A-10 · Exit 4 · már van szerkesztő-lista, vagy más címre szólt a meghívó

- **Tünet.**

  > Ebben a tárban már van szerkesztő-lista, ezért nem hoztam létre új admint, és semmi nem változott. Meglévő szerkesztő jelszavát így állíthatod be: npm run studio:admin -- jelszo --env-file <fájl> --email <cím>
  >
  > A tárban már van egy meghívott admin, de másik e-mail-címmel, ezért nem adtam ki új meghívót, és semmi nem változott. Futtasd újra azzal a címmel, amelyre az első meghívó szólt.

- **Üzenetkulcs.** `studioAdmin.editorsExist`, `studioAdmin.inviteOtherEditor`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** Első admint csak egy üres szerkesztő-listába lehet felvenni. Ha már van lista, vagy egy meghívott admin más e-mail-címmel áll benne, a parancs semmit nem változtat. Szándékos elutasítás.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studióban a Szerkesztők lista, vagy `gh api repos/<tulajdonos>/<tartalom-repó>/contents/editors.json --jq .path`.
- **Javítás.** Egy meglévő szerkesztő jelszavát a `jelszo` parancs állítja be. Új meghívóhoz futtasd újra azzal a címmel, amelyre az első meghívó szólt.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** a saját vonal admin parancsai óta (v0.11.0 előtt)

### A-11 · Exit 2 · a jelszó nem egyezik, üres vagy gyenge

- **Tünet.**

  > A két jelszó nem egyezik. Semmi nem változott.
  >
  > Nem kaptam jelszót a bemeneten. Semmi nem változott.
  >
  > A jelszó nem elég erős, semmi nem változott:

- **Üzenetkulcs.** `studioAdmin.passwordMismatch`, `studioAdmin.passwordEmpty`, `studioAdmin.passwordWeak`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** A két begépelt jelszó eltér, a bemeneten nem jött jelszó, vagy a jelszó nem felel meg az erősségi szabálynak (az üzenet felsorolja, mi hiányzik). Semmi nem változott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nincs mit ellenőrizni; a jelszót soha ne írasd ki.
- **Javítás.** Futtasd újra, és gépelj be kétszer ugyanazt az erős jelszót. A meghívós út (`first-admin --invite`) jelszó helyett a böngészőben kéri be.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** a saját vonal admin parancsai óta (v0.11.0 előtt)

### A-12 · Exit 1 · a meghívó elkészült, de a böngésző nem nyílt meg

- **Tünet.**

  > A meghívó elkészült ({expires}-ig érvényes), de a böngészőt nem tudtam megnyitni, és a linket biztonsági okból nem írom ki. Futtasd a beállítást a Claude Code-ban, a Claude Desktop Code lapján, ott a böngésző megnyílik. Az újrafuttatás új linket ad, és a mostani megszűnik.

- **Üzenetkulcs.** `studioAdmin.inviteOpenerFailed`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** A meghívó linkje biztonsági okból csak a böngészőben nyílik meg, és soha nem íródik ki. Ezen a gépen a böngészőt nem lehetett megnyitni (O-4).
- **Ellenőrzés (csak olvas, titkot nem ír ki).** macOS-en `command -v open`, Linuxon `command -v xdg-open`.
- **Javítás.** Futtasd a beállítást a Claude Desktop Code lapján a saját gépeden. Az újrafuttatás új linket ad, a mostani megszűnik.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** a saját vonal admin parancsai óta (v0.11.0 előtt)

### A-13 · Exit 2 · ismeretlen parancs vagy kapcsoló

- **Tünet.**

  > A parancssor {index}. értéke nem ismert kapcsoló, vagy egy értékkel több a kelleténél, ezért semmi nem változott. A parancsok és a kapcsolóik:
  >
  > Ezt a parancsot nem ismerem, ezért semmi nem változott. A parancsok és a kapcsolóik:

- **Üzenetkulcs.** `studioAdmin.flagUnknown`, `studioAdmin.commandUnknown`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** A parancs neve vagy egy kapcsoló elírás, vagy egy értéknek nincs kapcsolója (például a `--email` után két szó áll). Az üzenet csak a sorszámot mondja meg, a beírt szöveget nem ismétli, hiszen az akár titok is lehet. Utána a súgó következik.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `npm run studio:admin -- --help` kiírja a parancsokat és a kapcsolóikat.
- **Javítás.** Javítsd a sorszámmal megnevezett értéket a súgó szerint, és futtasd újra. A setup walkból indítva futtasd újra a lépést.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** v0.11.3 óta ezzel a szöveggel; előtte ugyanez a hiba a katalóguson kívüli magyar szöveggel jelent meg

### A-14 · Exit 2 · nincs szerkesztő ezzel a címmel

- **Tünet.**

  > Ebben a tárban nincs szerkesztő a megadott e-mail-címmel ({store}). Nézd meg, jól írtad-e a címet, és futtasd újra. Semmi nem változott.

- **Üzenetkulcs.** `studioAdmin.editorNotFound`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** A `jelszo`, `kulcs`, `kulcs-vissza`, `revoke-editor` vagy `restore-editor` parancs a megadott e-mail-címhez nem talált szerkesztőt ebben a tárban. A kis- és nagybetű nem számít. Jelszót ilyenkor nem is kér, hogy egy elírt címre senki ne gépeljen be jelszót.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Az üzenet megnevezi a tárat. Nézd meg, hogy jó tárra mutat-e az env fájl. A tartalom-tár klónjában a `jq -r '.editors[].email' editors.json` csak a szerkesztők címét írja ki; a fájlt egészben ne másold a beszélgetésbe, mert jelszó-hash is áll benne.
- **Javítás.** Futtasd újra a helyes címmel vagy a helyes env fájllal. Ha a tárban még nincs szerkesztő, előbb a `first-admin` parancs kell.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** v0.11.3 óta ezzel a szöveggel; előtte ugyanez a hiba a katalóguson kívüli magyar szöveggel jelent meg

### A-15 · Exit 4 · a szerkesztő hozzáférése vissza van vonva

- **Tünet.**

  > A(z) {id} szerkesztő hozzáférése vissza van vonva, ezért nem kap jelszót. Ha a személynek újra dolgoznia kell, a restore-editor paranccsal kap új meghívót, és ott állít be új jelszót. Semmi nem változott.
  >
  > A(z) {id} szerkesztő hozzáférése vissza van vonva, ezért nem kap kulcsot. Ha a személynek újra dolgoznia kell, előbb a restore-editor paranccsal állítsd vissza. Semmi nem változott.

- **Üzenetkulcs.** `studioAdmin.editorRevokedNoPassword`, `studioAdmin.editorRevokedNoKey`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** A szerkesztő rekordja `revoked` állapotú. A rekord a napló miatt megmarad, de jelszót és agent-kulcsot nem kaphat, mert a belépése és a hívásai úgyis elbuknának. A visszavonást a `revoke-editor` parancs végzi (v0.11.6 előtt csak a tár kézi szerkesztése).
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A tartalom-tár klónjában: `jq -r '.editors[] | [.id, .status] | @tsv' editors.json`.
- **Javítás.** Ha a személynek újra dolgoznia kell: `npm run studio:admin -- restore-editor --env-file <fájl> --email <cím> --studio-host <gépnév>`. Új meghívót kap, ott új jelszót állít be; a régi jelszava, munkamenetei és kulcsai nem élednek fel. Agent-kulcsot utána a `kulcs` parancs ad.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** v0.11.3 óta ezzel a szöveggel; előtte ugyanez a hiba a katalóguson kívüli magyar szöveggel jelent meg

### A-16 · Exit 2 · a kulcs parancs értéke rossz

- **Tünet.**

  > A --nap értéke 1 és {max} közötti egész szám legyen. Semmi nem változott.
  >
  > A(z) {id} szerkesztőnek nincs élő kulcsa a megadott azonosítóval. Semmi nem változott.

- **Üzenetkulcs.** `studioAdmin.keyDaysInvalid`, `studioAdmin.noLiveKeyWithId`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** A `kulcs` parancs `--nap` értéke nem 1 és 30 közötti egész szám, vagy a `kulcs-vissza` parancs `--id` értékével a szerkesztőnek nincs élő kulcsa (elírt azonosító, vagy a kulcsot már visszavonták).
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A tartalom-tár klónjában a `jq -r '.editors[] | select(.email == "<cím>") | .secrets[] | select(.revokedAt == null) | .id' editors.json` csak az élő kulcsok azonosítóját írja ki, a hash-üket nem.
- **Javítás.** Futtasd újra 1 és 30 közötti `--nap` értékkel, vagy a helyes `--id` értékkel. Az `--id` elhagyásával a szerkesztő minden élő kulcsa visszavonódik.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** v0.11.3 óta ezzel a szöveggel; előtte ugyanez a hiba a katalóguson kívüli magyar szöveggel jelent meg

### A-17 · Exit 2 · a szerepkör értéke rossz, vagy rossz parancshoz került

- **Tünet.**

  > A --role értéke ezek közül lehet: {roles}. Semmi nem változott.
  >
  > A --role csak az invite-editor parancshoz tartozik. Semmi nem változott.

- **Üzenetkulcs.** `studioAdmin.roleInvalid`, `studioAdmin.roleOnlyInviteEditor`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** A `--role` csak az `invite-editor` parancshoz tartozik, és csak a Studio szerepköreinek egyike lehet: `admin`, `publikalo`, `szerkeszto`, `olvaso`. Elhagyva `szerkeszto`.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `npm run studio:admin -- --help` kiírja a parancsokat és a kapcsolóikat.
- **Javítás.** Futtasd újra a felsorolt szerepkörök egyikével, vagy a `--role` nélkül.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** v0.11.6 óta

### A-18 · Exit 4 · a szerkesztő állapota nem illik a parancshoz

- **Tünet.**

  > Ezzel a címmel már van szerkesztő ({id}), aktív vagy visszavont, ezért új meghívó nem készült. Jelszót a jelszo parancs állít be, a visszavont szerkesztőt a restore-editor hozza vissza. Semmi nem változott.
  >
  > A(z) {id} szerkesztő hozzáférése nincs visszavonva, ezért nincs mit visszaállítani. Elfelejtett jelszóra a jelszo parancs való. Semmi nem változott.

- **Üzenetkulcs.** `studioAdmin.editorExists`, `studioAdmin.editorNotRevoked`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** Az `invite-editor` csak új vagy még meghívott címre ad meghívót: egy aktív vagy visszavont szerkesztőt nem hív meg újra, mert a rekordja a napló miatt megmarad. A `restore-editor` csak visszavont szerkesztőt állít vissza. Szándékos elutasítás, semmi nem változott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A tartalom-tár klónjában: `jq -r '.editors[] | [.id, .email, .status] | @tsv' editors.json`.
- **Javítás.** Aktív szerkesztő elfelejtett jelszavára a `jelszo` parancs való, visszavont szerkesztőre a `restore-editor`.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** v0.11.6 óta

### A-19 · Exit 4 · az utolsó aktív admin nem vonható vissza

- **Tünet.**

  > A(z) {id} az oldal egyetlen aktív adminisztrátora. Ha visszavonnád, senki nem tudná kezelni a szerkesztőket, ezért a parancs nem vonja vissza. Előbb hívj meg egy másik admint (invite-editor --role admin), és fogadja el a meghívót. Semmi nem változott.

- **Üzenetkulcs.** `studioAdmin.lastActiveAdmin`
- **Hol.** Az `npm run studio:admin` parancs (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), és a setup walk `seed` és `admin` lépése, amely ezt futtatja.
- **Ok.** A `revoke-editor` az oldal egyetlen aktív adminját nem vonja vissza, mert utána senki nem tudná a szerkesztőket kezelni a Studióban. Szándékos elutasítás, semmi nem változott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A tartalom-tár klónjában: `jq -r '.editors[] | select(.role == "admin" and .status == "active") | .id' editors.json`.
- **Javítás.** Előbb hívj meg egy másik admint (`invite-editor --role admin`), várd meg, hogy beállítsa a jelszavát, és utána futtasd újra a visszavonást.
- **Ki.** aki a parancsot futtatja (a saját oldal gazdája vagy az üzemeltető)
- **Mióta / javítva.** v0.11.6 óta

## Második nyelv az oldalon

### N-1 · Nincs hibaüzenet · a Studio nem épül újra, miután a kódban nyelvet adtak hozzá

- **Tünet.**

  Az oldal a korábbi állapotán marad, a módosítások nem jelennek meg. Az új build hibával áll le, a Studióból pedig nem látszik, miért.

- **Hol.** A Vercel (vagy a saját szerver) build-naplója, az oldal kódtárának utolsó commitja.
- **Ok.** Valaki, többnyire Claude Code, egy másik nyelvet kapcsolt be kézzel, a `src/tenant/nyelvek.ts` vagy a `berlo.json` nyelvlistájában. A build minden felsorolt nyelvet legenerál, és a kezdőlapja vagy a menüje hiányzó nyelvnél hibát dob, mert annak a nyelvnek nincs tartalma a tárban.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git log -3 --stat -- src/tenant/nyelvek.ts berlo.json`: egy friss commit, amely ezek egyikét módosítja, és a build-napló a kezdőlapra vagy a menüre hivatkozik.
- **Javítás.** Vond vissza azt a commitot a `git revert <commit>` paranccsal, és told fel, akkor a következő build lefut. A hiányzó tartalmat ne kézzel pótold. A második nyelv két lépésben készül: előbb Claude a Studio beszélgetésében előkészíti a nyelv tartalmát (`studio_prepare_site_language`), utána a nyelvet az oldal mappájában az `npm run site:language -- enable` kapcsolja be, a Claude Code vezetésével.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** javítva a v0.14.76 utáni kiadásban: a nyelv tartalma előkészíthető, és a build előtt ellenőrzés áll meg a tartalom nélküli nyelven

### N-2 · Nincs hibaüzenet · az ellenőrzés megáll: egy nyelvnek nincs meg a tartalma a tárban

- **Tünet.**

  Az `npm run check` vagy az `npm run build` első lépése (`check:locale-content`) ERROR sorral áll meg, amely megnevezi a nyelvet, a hiányzó dokumentumot (a kezdőlapot vagy a menüt) és az állapotát.

- **Hol.** Az oldal kódmappája: az `npm run check`, az `npm run build` első lépése, a frissítés és a dizájn-beépítés ellenőrzései, és a Vercel build-naplója.
- **Ok.** A kód olyan nyelvet sorol fel, amelynek a tartalomtárban nincs publikált kezdőlapja vagy érvényes menüje, vagy a menüje már nem egyezik az alapnyelvivel. Az ellenőrzés a tárat olvassa, amelyből az oldal épül, nem a kód `content/` mappáját.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `npm run site:language -- status`: nyelvenként megmutatja, mi van előkészítve.
- **Javítás.** Kérd meg Claude-ot a Studio beszélgetésében, hogy készítse elő a nyelvet (`studio_prepare_site_language`), aztán futtasd újra az ellenőrzést. Ha a nyelvet kézzel írták a kódba, előbb vond vissza azt a commitot (N-1).
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### N-3 · Nincs hibaüzenet · az ellenőrzés megáll: a leíró és a nyelvek fájlja mást mond

- **Tünet.**

  A `check:locale-content` ERROR sora azt írja, hogy a `berlo.json` és a `src/tenant/nyelvek.ts` más nyelveket sorol fel, és megnevezi a `sync` parancsot.

- **Hol.** Az oldal kódmappája: az `npm run check`, az `npm run build` első lépése, a frissítés és a dizájn-beépítés ellenőrzései, és a Vercel build-naplója.
- **Ok.** A két fájl közül az egyiket kézzel írták át. A nyelvek fájlja a leíróból készül, kézzel nem szerkeszthető.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git diff -- berlo.json src/tenant/nyelvek.ts` és `git log -3 --stat -- berlo.json src/tenant/nyelvek.ts`.
- **Javítás.** `npm run site:language -- sync`: a leíróból újraírja a nyelvek fájlját. Ha a leíróba került kézzel olyan nyelv, amelynek nincs tartalma, előbb azt vond vissza.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### N-4 · Nincs hibaüzenet · az ellenőrzés megáll: nincs olvasható tartalomtár

- **Tünet.**

  A `check:locale-content` ERROR sora azt írja, hogy a második nyelvet nem tudja igazolni, mert nem ér el tárat, és megnevezi a tár beállításait és a `gh auth login` parancsot.

- **Hol.** Az oldal kódmappája: az `npm run check`, az `npm run build` első lépése, a frissítés és a dizájn-beépítés ellenőrzései, és a Vercel build-naplója.
- **Ok.** Az oldalnak második nyelve van, és a klónban nincs se tár-beállítás a környezetben, se beállítási állapot a tartalom-repóval. Az ellenőrzés ilyenkor szándékosan megáll, és nem a kód `content/` mappájából olvas.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `gh auth status` (tokent nem ír ki), és a `.studio-setup/state.json` megléte.
- **Javítás.** Saját telepítésen jelentkezz be: `gh auth login`, aztán futtasd újra. Üzemeltetői gépen a tár beállításai a környezetből jönnek, a parancssorba soha ne írd őket.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### N-5 · Nincs hibaüzenet · az ellenőrzés megáll: a tár olvasása nem sikerült

- **Tünet.**

  A `check:locale-content` ERROR sora hálózati vagy jogosultsági hibát nevez meg a tartalomtár olvasásakor.

- **Hol.** Az oldal kódmappája: az `npm run check`, az `npm run build` első lépése, a frissítés és a dizájn-beépítés ellenőrzései, és a Vercel build-naplója.
- **Ok.** Nincs internet, a GitHub nem válaszolt, vagy a belépő lejárt, illetve nem látja a tartalom-repót. Az ellenőrzés ilyenkor nem vált másik forrásra.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `gh auth status`, és hogy a tartalom-repó megnyílik-e a GitHubon a saját fiókoddal.
- **Javítás.** Állítsd helyre a kapcsolatot vagy a bejelentkezést (`gh auth login`), aztán futtasd újra.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### N-6 · Exit 2 · a site:language parancs hiányos, vagy a nyelv nem választható

- **Tünet.**

  > Adj meg egy parancsot: npm run site:language -- status, enable és a nyelv kódja (például enable en), vagy sync. A status megmutatja, mi van előkészítve, az enable bekapcsolja az előkészített nyelvet, a sync pedig a leíróból újraírja a nyelvek fájlját. Egyik parancs sem commitol, és nem tölt fel semmit.
  >
  > Ezt a nyelvet a Studio nem tudja bekapcsolni. A választható nyelvek: {allowed}.

- **Üzenetkulcs.** `setup.siteLanguageUsage`, `setup.siteLanguageUnsupported`
- **Hol.** Az `npm run site:language` parancs az oldal kódmappájában, és a `studio-language` skill, amely a Claude Code-ban végigvezet rajta.
- **Ok.** A parancs nem kapott parancsszót, vagy olyan nyelvkódot kapott, amit a Studio nem ismer oldalnyelvként. Semmi nem változott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Az üzenet felsorolja a parancsokat és a választható nyelveket.
- **Javítás.** Futtasd újra a helyes parancsszóval és nyelvkóddal, például `npm run site:language -- status`.
- **Ki.** Claude (a skill)
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### N-7 · Exit 4 · a nyelv nem kapcsolható be, mert a tartalma nincs kész

- **Tünet.**

  > Az oldal {language} nyelvű tartalma még nincs előkészítve a tárban, ezért a nyelv nem kapcsolható be, és egyetlen fájl sem változott. Kérd meg Claude-ot a Studio beszélgetésében: „Készítsd elő az oldal {language} változatát”. Ha elkészült, futtasd újra.
  >
  > Az oldal {language} nyelvű tartalma nem teljes: a kezdőlap vagy a menü hiányzik, vagy a menü már nem egyezik az alapnyelvivel. Kérd meg Claude-ot a Studio beszélgetésében, hogy készítse elő újra a nyelvet.
  >
  > Az alapnyelvi kezdőlap megváltozott, mióta az oldal {language} nyelvű tartalma elkészült, ezért a két kezdőlap blokkjai már nem egyeznek. Kérd meg Claude-ot a Studio beszélgetésében, hogy készítse elő újra a nyelvet, aztán futtasd újra.

- **Üzenetkulcs.** `setup.siteLanguageNotPrepared`, `setup.siteLanguageStatusIncomplete`, `setup.siteLanguageLandingDiffers`
- **Hol.** Az `npm run site:language` parancs az oldal kódmappájában, és a `studio-language` skill, amely a Claude Code-ban végigvezet rajta.
- **Ok.** A tárban nincs meg az új nyelv publikált kezdőlapja vagy menüje, a menü már nem egyezik az alapnyelvivel, vagy az alapnyelvi kezdőlap az előkészítés óta új blokkot kapott. Az `enable` ilyenkor egyetlen fájlt sem ír.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `npm run site:language -- status`.
- **Javítás.** Kérd meg Claude-ot a Studio beszélgetésében, hogy készítse elő (újra) a nyelvet, mondj igent a tervére, aztán futtasd újra az `enable` parancsot.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### N-8 · Exit 4 · a bekapcsolás a kód állapota miatt áll meg

- **Tünet.**

  > Az oldal {language} nyelve már be van kapcsolva, ezért nincs mit tenni.
  >
  > Ebben a fájlban mentetlen (commitolatlan) változás van: {file}. Commitold vagy vond vissza, aztán futtasd újra.
  >
  > Az oldal leírója nem fogadja el az új nyelvet, mert ez a mezője hiányzik vagy hibás ehhez a nyelvhez: {field}. Pótold a leíróban, aztán futtasd újra. Egyetlen fájl sem változott.
  >
  > Az oldal leírója és a nyelvek fájlja más nyelveket sorol fel. Az npm run site:language -- sync parancs a leíróból újraírja a nyelvek fájlját.

- **Üzenetkulcs.** `setup.siteLanguageAlreadyOn`, `setup.siteLanguageDirty`, `setup.siteLanguageDescriptorRefused`, `setup.siteLanguageListsDiffer`
- **Hol.** Az `npm run site:language` parancs az oldal kódmappájában, és a `studio-language` skill, amely a Claude Code-ban végigvezet rajta.
- **Ok.** A nyelv már be van kapcsolva; a leíróban vagy a nyelvek fájljában mentetlen változás van; a leíró egy nyelvenkénti mezője hiányzik az új nyelvhez; vagy a leíró és a nyelvek fájlja mást sorol fel. A parancs egyik esetben sem írt fájlt.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git status --short -- berlo.json src/tenant/nyelvek.ts`, és az üzenetben megnevezett mező a `berlo.json` fájlban.
- **Javítás.** Commitold vagy vond vissza a mentetlen változást; pótold a megnevezett mezőt az új nyelvre; eltérő listáknál futtasd a `sync` parancsot. Utána jöhet újra az `enable`.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### N-9 · Exit 1 · a site:language nem éri el a tárat, vagy a bekapcsolás utáni ellenőrzés hibát talált

- **Tünet.**

  > Nem érem el az oldal tartalomtárát, ezért nem látom, mi van előkészítve. Jelentkezz be a GitHubra (gh auth login), vagy add meg a tár beállításait a környezetben, aztán futtasd újra.
  >
  > A tartalomtár olvasása nem sikerült. Nézd meg, van-e internet, és érvényes-e a GitHub-bejelentkezésed (gh auth status), aztán futtasd újra.
  >
  > A bekapcsolás utáni ellenőrzés hibát talált, ezért mindkét fájl visszakerült az eredeti állapotába. A hiba a fenti sorokban olvasható.

- **Üzenetkulcs.** `setup.siteLanguageNoStore`, `setup.siteLanguageStoreFailed`, `setup.siteLanguageGateFailed`
- **Hol.** Az `npm run site:language` parancs az oldal kódmappájában, és a `studio-language` skill, amely a Claude Code-ban végigvezet rajta.
- **Ok.** A parancs a tárból olvassa, mi van előkészítve, és a bekapcsolás után újra ellenőriz. Ha a tár nem érhető el, vagy az ellenőrzés hibát talál, megáll, és a két fájlt visszateszi az eredeti állapotába.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `gh auth status`, és a parancs kimenetének ERROR sorai (N-2-től N-5-ig).
- **Javítás.** Állítsd helyre a bejelentkezést vagy a kapcsolatot, illetve javítsd, amit az ERROR sor megnevez, aztán futtasd újra.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### N-10 · Exit 3 · a site:language parancsnak a gh eszköz vagy a bejelentkezés hiányzik

- **Tünet.**

  > A tartalomtár olvasásához a GitHub parancssori eszköze (gh) kell, és ezen a gépen nincs telepítve. Telepítsd (https://cli.github.com), jelentkezz be vele (gh auth login), aztán futtasd újra.
  >
  > A tartalomtár olvasásához be kell jelentkezned a GitHubra. Futtasd a gh auth login parancsot, aztán indítsd újra ezt.

- **Üzenetkulcs.** `setup.siteLanguageGhMissing`, `setup.siteLanguageSignIn`
- **Hol.** Az `npm run site:language` parancs az oldal kódmappájában, és a `studio-language` skill, amely a Claude Code-ban végigvezet rajta.
- **Ok.** Saját telepítésen a parancs a GitHub parancssori eszközével éri el a tartalom-repót. Ha a `gh` nincs telepítve, a kilépési kód 3; ha telepítve van, de nincs bejelentkezve, a kód 6. Semmi nem változott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `gh --version` és `gh auth status`.
- **Javítás.** Telepítsd a `gh` eszközt (E-1), jelentkezz be a `gh auth login` paranccsal, aztán futtasd újra.
- **Ki.** a gépnél ülő személy
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### N-11 · Figyelmeztetés · az új nyelven még befejezetlen részek látszanak

- **Tünet.**

  > Ezek a menüpontok link nélkül látszanak majd az új nyelven, mert a lapjuknak még nincs változata: {labels}.
  >
  > A kezdőlap ezen linkjei az új nyelven nem találnak lapot, mert a céljuknak még nincs változata: {links}.
  >
  > A keret (fejléc és lábléc) {language} nyelven még nincs lefordítva, addig az alapnyelven látszik. A bekapcsolás után a Studióban fordítható le.

- **Üzenetkulcs.** `setup.siteLanguageUnlinked`, `setup.siteLanguageLinks`, `setup.siteLanguageFrameInherited`
- **Hol.** Az `npm run site:language` parancs az oldal kódmappájában, és a `studio-language` skill, amely a Claude Code-ban végigvezet rajta.
- **Ok.** A `status` felsorolja, mi látszik majd befejezetlenül: a változat nélküli lapok menüpontja link nélkül jelenik meg, a kezdőlap rájuk mutató linkje nem talál lapot, a keret pedig az alapnyelven marad, amíg le nem fordítják. Ez nem hiba, a build lefut.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `npm run site:language -- status`, és a Studio-ágon az új nyelv címe.
- **Javítás.** A bekapcsolás után a Studióban készítsd el a hiányzó lapok nyelvi változatát („Nyelvi változat…”), és fordítsd le a keretet, még az élő oldal előtt.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### N-12 · Exit 4 · az új nyelv nem mehet élőbe az adatkezelési tájékoztató miatt

- **Tünet.**

  > Az oldal {language} nyelve még nem mehet élőbe, mert a kezdőlap űrlapjának vagy hírlevél-feliratkozásának adatkezelési tájékoztatója az új nyelven nincs publikálva.
  >
  > A kezdőlap adatkezelési linkje olyan lapra mutat, aminek nincs publikált változata az új nyelven. Két kiút van. Ha az oldalnak van külön Studio-ága vagy előnézete, a lap változata a bekapcsolás után a Studióban készül el, és ott publikálod. A Studio saját sablon-tájékoztatóját Claude még a bekapcsolás előtt is elő tudja készíteni rejtve, és miután a teljes szövegét elolvastad, az igened után publikálja.
  >
  > Az adatkezelési tájékoztató új nyelvű változata rejtve már megvan a tárban. Kérd meg Claude-ot a Studio beszélgetésében, hogy mutassa meg a teljes szövegét, és az igened után publikálja, mert a nyelv csak utána mehet élőbe.
  >
  > Az adatkezelési tájékoztató új nyelvű változata rejtve megvan. Olvasd át a Studióban, és publikáld, mert a nyelv csak utána mehet élőbe.
  >
  > Az adatkezelési tájékoztató a cég saját megfogalmazása, ezért az új nyelvű szövegét a Studio nem írja meg. Előbb a cég saját szövege kell az új nyelven, a lap nyelvi változataként publikálva a Studióban. Ez a bekapcsolás után készíthető el, olyan szakaszon, amit a látogatók nem érnek el (Studio-ág vagy előnézet). Ha az oldalnak egyetlen szakasza van, ilyen szakasza nincs, és a nyelv így nem kapcsolható be.

- **Üzenetkulcs.** `setup.siteLanguageNotLiveReady`, `setup.siteLanguagePrivacyLink`, `setup.siteLanguagePrivacyHiddenOff`, `setup.siteLanguagePrivacyHiddenOn`, `setup.siteLanguageOwnNotice`
- **Hol.** Az `npm run site:language` parancs az oldal kódmappájában, és a `studio-language` skill, amely a Claude Code-ban végigvezet rajta.
- **Ok.** A kezdőlapon űrlap vagy hírlevél-feliratkozás van, és az adatkezelési tájékoztatójának nincs publikált változata az új nyelven. Űrlap a tájékoztatója nélkül nem kerülhet látogató elé, ezért ilyenkor nincs feltöltés olyan szakaszra, amit látogatók elérnek. A rejtve előkészített változat sem számít, amíg nincs publikálva.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `npm run site:language -- status`: megnevezi, melyik kiút érvényes erre az oldalra és erre a tájékoztatóra.
- **Javítás.** A Studio sablon-tájékoztatóját Claude előkészíti rejtve, megmutatja a teljes szövegét, és az igened után publikálja. Ha a nyelv már be van kapcsolva a Studio-ágon vagy az előnézeten, a rejtett lapot a Studióban olvasd át és publikáld. Saját megfogalmazású tájékoztatónál a cég saját szövege kell az új nyelven, a lap nyelvi változataként; egyszakaszos oldalon erre nincs hely, ott kérj segítséget.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### N-13 · Exit 4 · a frissítés vagy a dizájn-beépítés megáll a check parancs alakja miatt

- **Tünet.**

  > Az oldalnak második nyelve van, és a package.json check parancsa nem ellenőrzések egyszerű láncolata, ezért a nyelvi ellenőrzés nem kaphat tárat, és az ellenőrzés el sem indult. A check parancs a mag része: állítsd vissza a kiadás szerinti változatát, aztán futtasd újra.

- **Üzenetkulcs.** `setup.siteLanguageCheckNotSplit`
- **Hol.** Az `npm run site:language` parancs az oldal kódmappájában, és a `studio-language` skill, amely a Claude Code-ban végigvezet rajta.
- **Ok.** Kétnyelvű oldalon a walk az ellenőrzéseket egyenként futtatja, hogy csak a nyelvi ellenőrzés kapja meg a tárat. Ha a `package.json` `check` parancsa nem `npm run` lépések egyszerű láncolata, ezt nem tudja megtenni, és el sem indítja az ellenőrzést.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git diff <a kiadás tagje> -- package.json`: megmutatja, miben tér el a `check` parancs a kiadásétól.
- **Javítás.** Állítsd vissza a `check` parancsot a kiadás szerinti alakjára, a saját ellenőrzésedet pedig tedd külön parancsba, aztán futtasd újra.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

## Ami hibának látszik

### B-1 · Nincs hibaüzenet · a cikk közzé van téve, de a nyilvános címen az „épül” lap látszik

- **Tünet.**

  A Studio szerint a cikk közzétéve, a nyilvános oldal minden címe mégis az „épül” lapot mutatja.

- **Hol.** A nyilvános oldal, egy új oldal első napjaiban.
- **Ok.** Az oldal egésze még nincs élesítve. A `seed` „épül” állapotban indítja, és amíg a Studióban nem nyomják meg az „Élesítem az oldalt” gombot, a nyilvános cím csak ezt mutatja, akármennyi lapot vagy cikket tesznek közzé.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje: ha még listát mutat, az oldal nem élő.
- **Javítás.** Javítsd a panel találatait (L-csoport), és élesítsd az oldalt.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a saját telepítés óta

### B-2 · Nincs hibaüzenet · jelszócsere után a Claude nem éri el a Studiót

- **Tünet.**

  A Claude Studio-eszközei hibát adnak, vagy a Claude újracsatlakozást kér, közvetlenül egy jelszócsere után.

- **Hol.** A Claude (Desktop, Cowork, claude.ai) a Studio connectorával.
- **Ok.** A jelszó cseréje (a Studióban vagy a `studio:admin -- jelszo` paranccsal) szándékosan érvényteleníti a szerkesztő minden korábbi Claude-hozzáférését. Így egy kiszivárgott jelszóval szerzett hozzáférés is megszűnik.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Claude Customize › Connectors listájában a Studio connectora.
- **Javítás.** Bontsd és csatlakoztasd újra a connectort (Disconnect, Connect), jelentkezz be az új jelszóval, és hagyd jóvá.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a Studio OAuth-kapcsolata óta (szándékos működés)

### B-3 · Nincs hibaüzenet · a Cowork oldalpanelben újra be kell jelentkezni

- **Tünet.**

  A Studio a böngészőben be van jelentkezve, a Claude oldalpaneljében mégis a belépőoldal jön.

- **Hol.** A Claude Desktop Cowork oldalpanelje.
- **Ok.** Az oldalpanelnek saját sütijei vannak, a böngésző bejelentkezését nem látja.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nincs mit ellenőrizni.
- **Javítás.** Jelentkezz be a panelben is. A jelszót te írd be a panel mezőjébe; Claude-ot ne kérd meg rá.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a Cowork oldalpanel óta

### B-4 · Nincs hibaüzenet · élesítés után a sitemap üres vagy régi

- **Tünet.**

  Az oldal élő, a `/sitemap.xml` mégis üres listát vagy régi állapotot mutat.

- **Hol.** A nyilvános oldal `/sitemap.xml` címe.
- **Ok.** Régebbi kiadásokban a Vercel a sitemap gyorsítótárazott példányát nem frissítette egy közzététel után.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `curl -sI https://<oldal>/sitemap.xml | grep -i age`: 10 másodperc körüli érték a javított kiadásban.
- **Javítás.** Frissíts legalább a v0.10.47-re: azóta a sitemap minden kérésre készül, 10 másodperces gyorsítótárral.
- **Ki.** az oldal gazdája vagy az üzemeltető
- **Mióta / javítva.** javítva: v0.10.47

## A Studio szerkesztő-ajtaja (hibakódok)

### D-1 · Nincs hibaüzenet · nincs megnyitott lapszerkesztő

- **Tünet.**

  Claude azt írja, hogy nem tud a lapon dolgozni, mert nincs nyitva a szerkesztő.

- **Hibakód.** `nincs_szerkeszto`
- **Hol.** A Studio szerkesztője (a Claude oldalpaneljében vagy a böngészőben): Claude a lap-szerkesztő ajtaján (`window.itStudio`) dolgozik, és a válasz `hiba` mezőjében kapja a kódot.
- **Ok.** A Studióban nincs megnyitva lap, más lap van nyitva, vagy a lap szerkesztője még nem töltődött be.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nézd meg a Studióban, melyik lap van nyitva: a neve a szerkesztő fejlécében áll.
- **Javítás.** Nyisd meg a kívánt lapot a Studióban, várd meg, míg betölt, és kérd Claude-ot, hogy próbálja újra.
- **Ki.** Claude, a Studio szerkesztőjével
- **Mióta / javítva.** a szerkesztő-ajtó 1.0.0 óta

### D-2 · Nincs hibaüzenet · a megnevezett blokk, mező vagy kártya nincs a lapon

- **Tünet.**

  Claude egy blokkot, mezőt vagy sarokkártyát akart módosítani, és azt a választ kapta, hogy ilyen nincs, vagy az nem szerkeszthető.

- **Hibakód.** `ismeretlen_blokk`, `ismeretlen_mezo`, `nem_szerkesztheto_mezo`, `ismeretlen_kartya`
- **Hol.** A Studio szerkesztője (a Claude oldalpaneljében vagy a böngészőben): Claude a lap-szerkesztő ajtaján (`window.itStudio`) dolgozik, és a válasz `hiba` mezőjében kapja a kódot.
- **Ok.** Claude régebbi állapotból dolgozott (a lapot közben átrendezték), elírta az azonosítót, vagy olyan mezőt célzott, amelyik nem szöveg (például egy kép útvonala). Az ismeretlen kártyánál a válasz felsorolja a választhatókat. A lap nem változott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Kérd meg Claude-ot, hogy olvassa újra a lapot (`window.itStudio.allapot()`): ez csak olvas, és megmutatja a lap blokkjait és mezőit.
- **Javítás.** Claude olvassa újra a lapot, és a friss blokk- és mezőazonosítókkal próbálja újra. Képet a képcsere eszközével lehet cserélni, nem szövegmezőként.
- **Ki.** Claude, a Studio szerkesztőjével
- **Mióta / javítva.** a szerkesztő-ajtó 1.0.0 óta

### D-3 · Nincs hibaüzenet · a hívás alakja rossz, vagy a művelet itt nem végezhető el

- **Tünet.**

  Claude azt jelzi, hogy a szerkesztő elutasította a kérését, és a válasz megnevezi, mi a baj a hívással.

- **Hibakód.** `rossz_argumentum`, `nem_tamogatott`, `nem_szerializalhato`
- **Hol.** A Studio szerkesztője (a Claude oldalpaneljében vagy a böngészőben): Claude a lap-szerkesztő ajtaján (`window.itStudio`) dolgozik, és a válasz `hiba` mezőjében kapja a kódot.
- **Ok.** Claude rossz alakú adatot küldött, olyan műveletet kért, amelyik ebben a helyzetben nem építhető meg, vagy a válasz nem volt átadható. Ez Claude vagy a szerkesztő-plugin hibája, nem a tartalomé. A lap nem változott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Olvasd el a válasz `uzenet` mezőjét: megnevezi a hibás részt.
- **Javítás.** Claude javítsa a hívást az üzenet szerint. Ha ugyanaz a hívás újra elbukik, kérj segítséget az üzenet szövegével; a szerkesztő-plugin frissítése segíthet.
- **Ki.** Claude; ha nem segít, a támogatás
- **Mióta / javítva.** a szerkesztő-ajtó 1.0.0 óta

### D-4 · Nincs hibaüzenet · ez a blokktípus erre a lapra nem tehető

- **Tünet.**

  Claude új blokkot akart felvenni, és a szerkesztő azt válaszolta, hogy ez a típus itt nem engedett.

- **Hibakód.** `nem_engedett_blokktipus`
- **Hol.** A Studio szerkesztője (a Claude oldalpaneljében vagy a böngészőben): Claude a lap-szerkesztő ajtaján (`window.itStudio`) dolgozik, és a válasz `hiba` mezőjében kapja a kódot.
- **Ok.** A lap sablonja felsorolja, milyen blokkok kerülhetnek rá, és a kért típus nincs a listán, vagy nincs hozzá minta. A lap nem változott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Kérd meg Claude-ot, hogy olvassa újra a lapot (`window.itStudio.allapot()`): ez csak olvas, és megmutatja a lap blokkjait és mezőit.
- **Javítás.** Válassz a lapon engedett blokkok közül. Ha valóban új blokktípus kell erre a lapra, az a sablon módosítása, és az üzemeltetőhöz tartozik.
- **Ki.** Claude, a Studio szerkesztőjével
- **Mióta / javítva.** a szerkesztő-ajtó 1.0.0 óta

### D-5 · Nincs hibaüzenet · a lap szerkezetét csak az alapnyelven lehet módosítani

- **Tünet.**

  Claude blokkot vagy kártyát akart felvenni, törölni vagy mozgatni egy idegen nyelvű lapon, és a szerkesztő elutasította.

- **Hibakód.** `szerkezet_zarolva`
- **Hol.** A Studio szerkesztője (a Claude oldalpaneljében vagy a böngészőben): Claude a lap-szerkesztő ajtaján (`window.itStudio`) dolgozik, és a válasz `hiba` mezőjében kapja a kódot.
- **Ok.** A blokkok sorrendje és száma minden nyelven ugyanaz, és az alapnyelvi (magyar) lap mentése igazítja a többit. Idegen nyelvű lapon csak a szöveg szerkeszthető.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nézd meg a szerkesztő fejlécében, melyik nyelvű lap van nyitva.
- **Javítás.** Nyisd meg a lap magyar változatát, ott végezd el a szerkezeti módosítást, ments, aztán fordítsd le az új szöveget a többi nyelven.
- **Ki.** Claude, a Studio szerkesztőjével
- **Mióta / javítva.** a nyelvenkénti szerkesztés óta

### D-6 · Nincs hibaüzenet · a mentés nem sikerült

- **Tünet.**

  Claude azt írja, hogy a módosítást nem tudta elmenteni, és idézi a szerver mondatát.

- **Hibakód.** `mentes_sikertelen`
- **Hol.** A Studio szerkesztője (a Claude oldalpaneljében vagy a böngészőben): Claude a lap-szerkesztő ajtaján (`window.itStudio`) dolgozik, és a válasz `hiba` mezőjében kapja a kódot.
- **Ok.** A szerver nem fogadta el a mentést: a tartalom nem ment át az ellenőrzésen, vagy a tartalomtár (a GitHub-repó) épp nem volt elérhető. Az ok a válasz `uzenet` mezőjében áll.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Olvasd el az üzenetet. Ha elérhetőségről szól, nézd meg a GitHub állapotlapját (githubstatus.com).
- **Javítás.** Javítsd, amit az üzenet megnevez, és mentsd újra. Elérhetetlenség esetén várj pár percet, és próbáld újra; a szerkesztőben a módosítás addig megmarad.
- **Ki.** Claude, a Studio szerkesztőjével
- **Mióta / javítva.** a szerkesztő-ajtó 1.0.0 óta

### D-7 · Nincs hibaüzenet · nincs mit közzétenni vagy elvetni

- **Tünet.**

  Claude közzé akart tenni vagy el akart vetni egy módosítást, és azt a választ kapta, hogy a lapnak nincs piszkozata.

- **Hibakód.** `nincs_draft`
- **Hol.** A Studio szerkesztője (a Claude oldalpaneljében vagy a böngészőben): Claude a lap-szerkesztő ajtaján (`window.itStudio`) dolgozik, és a válasz `hiba` mezőjében kapja a kódot.
- **Ok.** A lapon nincs elmentett, még közzé nem tett módosítás: vagy már közzétették, vagy el sem mentették.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio lapjainak listája jelöli, melyik lapnak van piszkozata.
- **Javítás.** Ha a módosítás még a szerkesztőben van, előbb mentsd. Ha már közzé van téve, nincs teendő.
- **Ki.** Claude, a Studio szerkesztőjével
- **Mióta / javítva.** a lap-piszkozatok óta

### D-8 · Nincs hibaüzenet · az új lapnak nincs helye a menüben

- **Tünet.**

  A lap élesítése nem futott le: Claude azt jelzi, hogy előbb el kell helyezni a lapot a menüben.

- **Hibakód.** `menu_hely_kell`
- **Hol.** A Studio szerkesztője (a Claude oldalpaneljében vagy a böngészőben): Claude a lap-szerkesztő ajtaján (`window.itStudio`) dolgozik, és a válasz `hiba` mezőjében kapja a kódot.
- **Ok.** A lapra se menüpont nem mutat, se kampány-kivételként nincs megjelölve, így élesítés után senki nem találná meg. Az élesítés nem futott le.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Menü fülén nézd meg, szerepel-e a lap.
- **Javítás.** Válassz neki helyet a menüben, vagy jelöld kampánylapnak, ha szándékosan nincs a menüben. Utána Claude készítsen új tervet, és élesítsd újra.
- **Ki.** Claude, a Studio szerkesztőjével
- **Mióta / javítva.** a szerkesztő-ajtó 1.16.0 óta

### D-9 · Nincs hibaüzenet · a lap címe (útvonala) nem használható

- **Tünet.**

  Claude új lapot akart létrehozni vagy egy lapot átnevezni, és a szerkesztő elutasította az útvonalat.

- **Hibakód.** `ervenytelen_ut`
- **Hol.** A Studio szerkesztője (a Claude oldalpaneljében vagy a böngészőben): Claude a lap-szerkesztő ajtaján (`window.itStudio`) dolgozik, és a válasz `hiba` mezőjében kapja a kódot.
- **Ok.** Az útvonal alakja rossz, már foglalt, ütközik az oldal egy beépített lapjával, vagy a megnevezett lap nem létezik. A válasz megnevezi, melyik. Semmi nem változott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Olvasd el az üzenetet, és nézd meg a Studio lapjainak listáját.
- **Javítás.** Válassz másik, kisbetűs, ékezet nélküli útvonalat, vagy a meglévő lapot szerkeszd.
- **Ki.** Claude, a Studio szerkesztőjével
- **Mióta / javítva.** a laplétrehozás óta

### D-10 · Nincs hibaüzenet · a szerkesztőnek nincs joga ehhez

- **Tünet.**

  Claude azt írja, hogy a bejelentkezés érvényes, de a művelethez hiányzik egy jog, és megnevezi, melyik.

- **Hibakód.** `nincs_jogosultsag`
- **Hol.** A Studio szerkesztője, a Claude Studio-eszközei és a Studio panelje: mindenhol, ahol egy művelet jogot kér.
- **Ok.** A bejelentkezett szerkesztő szerepköre nem engedi a műveletet (például csak az oldal gazdája tehet közzé). Az újrapróbálás nem segít. A Claude-kapcsolat gép-azonosítója sosem tehet közzé: azt mindig a személy teszi.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A szerepköröket a Studio Szerkesztők listája mutatja, vagy a tartalom-tár klónjában: `jq -r '.editors[] | [.email, .role] | @tsv' editors.json`.
- **Javítás.** Kérd meg az oldal gazdáját, hogy végezze el a műveletet, vagy adjon nagyobb szerepkört. Közzétételt a Studióban a személy nyom meg, nem Claude.
- **Ki.** az oldal gazdája
- **Mióta / javítva.** a szerkesztő-ajtó 1.0.0 óta

### D-11 · Nincs hibaüzenet · az előfizetés lejárt: kivezetett kód

- **Tünet.**

  Claude vagy egy régebbi napló az `elofizetes_lejart` kódot említi.

- **Hibakód.** `elofizetes_lejart`
- **Hol.** A Studio szerkesztője, a Claude Studio-eszközei és a Studio panelje.
- **Ok.** A Studio 2026. november 30. óta nem zárolja a szerkesztést előfizetés miatt, és ezt a kódot egyetlen út sem adja. Ha mégis megjelenik, a Studio vagy a szerkesztő-plugin régebbi változata fut.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nézd meg a Studio és a szerkesztő-plugin verzióját.
- **Javítás.** Frissítsd a Studiót és a szerkesztő-plugint a legújabb kiadásra. Egy régi naplósorral nincs teendő.
- **Ki.** az oldal gazdája
- **Mióta / javítva.** a szerkesztő-ajtó 1.17.0 óta, kivezetve az 1.25.0-ban

### D-12 · Nincs hibaüzenet · élesíteni és új kinézetet elvetni a személy tud, Claude nem

- **Tünet.**

  Claude elkészítette az élesítés tervét, de azt írja, hogy alkalmazni nem tudja, és megnevezi a gombot a Studióban.

- **Hibakód.** `szemely_teszi_elesre`, `szemely_veti_el`
- **Hol.** A Studio szerkesztője és a Claude Studio-eszközei, amikor egy művelet az élő oldalra hatna.
- **Ok.** Ez szándékos működés: ami az élő oldalt módosítja, azt a személy hagyja jóvá a Studióban. Claude a tervet elkészíti és megmutatja, a gombot a személy nyomja meg.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nézd meg Claude válaszában a tervet és a gomb nevét.
- **Javítás.** Nyisd meg a Studióban a megnevezett panelt, nézd át a tervet, és nyomd meg a gombot (például „Élesítés”, „Publikálás…” vagy „Elvetem az új kinézetet…”).
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a szerkesztő-ajtó 1.18.0 óta

### D-13 · Nincs hibaüzenet · a lapot közben más is módosította

- **Tünet.**

  Claude azt írja, hogy a mentés ütközött: a lapot közben más is módosította.

- **Hibakód.** `konfliktus`
- **Hol.** A Studio szerkesztője, a Claude Studio-eszközei és a Studio panelje, mindenhol, ahol tartalmat mentenek.
- **Ok.** Ugyanazt a dokumentumot két helyről mentették: egy másik szerkesztő, egy másik Claude-beszélgetés vagy egy másik böngészőfül. A második mentés nem írta felül az elsőt.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Kérd meg Claude-ot, hogy olvassa újra a lapot (`window.itStudio.allapot()`): ez csak olvas, és megmutatja a lap blokkjait és mezőit.
- **Javítás.** Claude olvassa újra a lapot, nézzétek meg a másik módosítást, és a sajátot a friss változatra tegye rá. Vakon ne küldje újra, mert az felülírná a másik munkáját.
- **Ki.** Claude, a Studio szerkesztőjével
- **Mióta / javítva.** a szerkesztő-ajtó 1.0.0 óta

### D-14 · Nincs hibaüzenet · az élesítés időpontja nem használható

- **Tünet.**

  Claude vagy a Studio panelje azt írja, hogy az időzített élesítés időpontja már elmúlt, túl közel van, vagy egy évnél messzebb esik.

- **Hibakód.** `idopont_mult`, `idopont_tul_messze`
- **Hol.** A lap vagy a cikk időzített élesítése: Claude terve és a Studio panel „Időzítve…” gombja.
- **Ok.** Az időpontnak legalább egy perccel későbbinek kell lennie a mostaninál, és legfeljebb 366 nappal későbbinek. Ha a terv jóváhagyása az időpont után történt, az időpont addigra elmúlt. Semmi nem íródott ki, a lap vagy a cikk állapota nem változott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nézd meg a válaszban az időpontot, budapesti idő szerint.
- **Javítás.** Válassz új időpontot, vagy élesítsd most az „Élesítés” gombbal.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** az időzített élesítés óta

## A Claude Studio-eszközei és a Studio API-ja (hibakódok)

### M-1 · Nincs hibaüzenet · a Claude-kapcsolat bejelentkezése nem érvényes

- **Tünet.**

  A Claude Studio-eszközei hibát adnak, vagy a Claude újracsatlakozást kér.

- **Hibakód.** `unauthenticated`, `invalid_grant`, `unsupported_grant_type`, `unsupported_challenge_method`, `invalid_request`
- **Hol.** A Claude Studio-eszközei (a Studio MCP-connectora) és a Studio API-útjai: a válasz `error` mezőjében áll a kód, mellette a `message` (mi a baj) és a `nextStep` (mi a teendő).
- **Ok.** A kérés nem hordoz érvényes belépőt: a connector bejelentkezése lejárt, vagy a szerkesztő jelszavát közben lecserélték, illetve a hozzáférését visszavonták (ez szándékosan érvényteleníti a korábbi Claude-kapcsolatokat). A többi kód a connector és a Studio OAuth-párbeszédének hibája.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Claude Customize › Connectors listájában nézd meg a Studio connectorát.
- **Javítás.** Bontsd és csatlakoztasd újra a Studio connectorát a Claude-ban (Customize › Connectors: Disconnect, majd Connect), jelentkezz be, és hagyd jóvá.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a Studio OAuth-kapcsolata óta

### M-2 · Nincs hibaüzenet · a belépés érvényes, de hiányzik egy jog

- **Tünet.**

  Claude azt írja, hogy a belépés rendben, de a művelethez hiányzik egy jog, és megnevezi.

- **Hibakód.** `missing_capability`
- **Hol.** A Claude Studio-eszközei (a Studio MCP-connectora) és a Studio API-útjai: a válasz `error` mezőjében áll a kód, mellette a `message` (mi a baj) és a `nextStep` (mi a teendő).
- **Ok.** A connector bejelentkezése mögötti szerkesztő szerepköre nem engedi a műveletet. Ugyanaz a helyzet, mint a D-10-ben.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A szerepköröket a Studio Szerkesztők listája mutatja.
- **Javítás.** Kérd meg az oldal gazdáját, hogy végezze el a műveletet, vagy adjon nagyobb szerepkört.
- **Ki.** az oldal gazdája
- **Mióta / javítva.** a Studio MCP-connectora óta

### M-3 · Nincs hibaüzenet · a kérés alakja rossz

- **Tünet.**

  A Studio API vagy egy eszköz azt válaszolja, hogy a kérés nem a várt alakú, túl nagy, vagy ilyen elem nincs.

- **Hibakód.** `bad_request`, `not_found`, `method_not_allowed`, `rossz_keres`, `json_kell`, `tul_nagy`
- **Hol.** A Claude Studio-eszközei (a Studio MCP-connectora) és a Studio API-útjai: a válasz `error` mezőjében áll a kód, mellette a `message` (mi a baj) és a `nextStep` (mi a teendő).
- **Ok.** A hívó rossz utat, rossz metódust vagy rossz alakú törzset küldött, vagy nem létező azonosítóra hivatkozott. Ez a hívó (Claude, a plugin vagy egy saját script) hibája, nem a tartalomé.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Olvasd el a válasz `message` és `nextStep` mezőjét: megnevezik a hibás részt és a teendőt. Ezek az elutasítások semmit nem írnak a tárba.
- **Javítás.** A hívó javítsa a kérést az üzenet szerint. Ha a Studio saját gombja adja, frissítsd az oldalt; ha utána is, kérj segítséget az üzenet szövegével.
- **Ki.** Claude; ha nem segít, a támogatás
- **Mióta / javítva.** a Studio MCP-connectora óta

### M-4 · Nincs hibaüzenet · ez a szolgáltatás ezen a telepítésen nem érhető el

- **Tünet.**

  Claude azt írja, hogy a Studio egy szolgáltatása (például a logó-feltöltés, a design elemzése, a plugin verziója vagy a bejelentkezés kiadása) itt nem érhető el.

- **Hibakód.** `service_unavailable`, `not_configured`, `server_error`, `no_plugin_repo`, `analysis_refused`, `analysis_unavailable`
- **Hol.** A Claude Studio-eszközei (a Studio MCP-connectora) és a Studio API-útjai: a válasz `error` mezőjében áll a kód, mellette a `message` (mi a baj) és a `nextStep` (mi a teendő).
- **Ok.** A szolgáltatáshoz szükséges beállítás hiányzik ezen a telepítésen, vagy a mögötte álló szolgáltatás épp nem válaszol. A saját telepítésen néhány üzemeltetői szolgáltatás szándékosan nincs bekapcsolva.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A `node scripts/setup/check-step.mjs env --check` sorolja, melyik beállítás hiányzik (csak a nevét, értéket nem ír ki).
- **Javítás.** Ha a beállítás kell, pótold a Vercel projekt környezeti változói között, és telepítsd újra. Ha a szolgáltatás csak átmenetileg nem válaszol, próbáld újra pár perc múlva.
- **Ki.** az oldal gazdája vagy az üzemeltető
- **Mióta / javítva.** a Studio MCP-connectora óta

### M-5 · Nincs hibaüzenet · túl sok kérés rövid idő alatt

- **Tünet.**

  A Studio azt válaszolja, hogy túl sok kérés érkezett rövid idő alatt erről a címről.

- **Hibakód.** `rate_limited`
- **Hol.** A Claude Studio-eszközei (a Studio MCP-connectora) és a Studio API-útjai: a válasz `error` mezőjében áll a kód, mellette a `message` (mi a baj) és a `nextStep` (mi a teendő).
- **Ok.** A Studio fékezi az egy címről jövő túl sűrű kéréseket, hogy egy elszabadult ciklus vagy egy támadás ne terhelje.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nincs mit ellenőrizni: a fék magától felenged.
- **Javítás.** Várj egy percet, és próbáld újra. Ha Claude ugyanazt a hívást ismétli, kérd meg, hogy álljon meg.
- **Ki.** Claude, a szerkesztő válaszával
- **Mióta / javítva.** a Studio MCP-connectora óta

### M-6 · Nincs hibaüzenet · a cikk nem található, már létezik, vagy nem írható

- **Tünet.**

  Claude cikket akart olvasni, létrehozni vagy írni, és a Studio azt válaszolta, hogy ilyen cikk nincs, már van ilyen, a szlug rossz alakú, vagy az írás nem sikerült.

- **Hibakód.** `unknown_article`, `unknown_part`, `article_exists`, `invalid_slug`, `iras_sikertelen`
- **Hol.** A Claude Studio-eszközei (a Studio MCP-connectora) és a Studio API-útjai: a válasz `error` mezőjében áll a kód, mellette a `message` (mi a baj) és a `nextStep` (mi a teendő).
- **Ok.** A szlug (a cikk címének útrésze) elírt vagy foglalt, a kért cikkrész nem létezik, vagy a tartalomtár épp nem fogadta az írást. A `studio_get_guide` útmutató-eszköz ugyanezt a kódot adja, ha nem ismeri a kért témát; a válasz `validTopics` listája sorolja a választhatókat.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Cikkek listája mutatja a meglévő cikkeket és a szlugjukat.
- **Javítás.** Claude a meglévő szluggal dolgozzon, vagy válasszon új, kisbetűs, ékezet nélküli szlugot. Sikertelen írásnál várj pár percet, és próbáld újra.
- **Ki.** Claude, a szerkesztő válaszával
- **Mióta / javítva.** a cikkszerkesztés óta

### M-7 · Nincs hibaüzenet · a cikk szövegblokkja nem írható így

- **Tünet.**

  Claude egy cikk blokkját akarta átírni, és a Studio elutasította: ilyen blokk nincs, a szövegben üres sor vagy `#` címsor van, vagy képet érintett.

- **Hibakód.** `unknown_block`, `blank_line`, `empty_text`, `h1_heading`, `image_block`, `image_text`
- **Hol.** A Claude Studio-eszközei (a Studio MCP-connectora) és a Studio API-útjai: a válasz `error` mezőjében áll a kód, mellette a `message` (mi a baj) és a `nextStep` (mi a teendő).
- **Ok.** A cikk blokkjait szabályok védik: egy blokk egy bekezdés (üres sor kettévágná), üres szöveg nem töröl, a cikk H1 címét a lap adja, képet szövegírással nem lehet betenni vagy átírni.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Olvasd el a válasz `message` és `nextStep` mezőjét: megnevezik a hibás részt és a teendőt. Ezek az elutasítások semmit nem írnak a tárba.
- **Javítás.** Claude olvassa újra a cikket, és a szabály szerint írja újra a blokkot: egy bekezdés, `##` vagy mélyebb címsor, a képhez a képcsere eszköze.
- **Ki.** Claude, a szerkesztő válaszával
- **Mióta / javítva.** a cikkszerkesztés óta

### M-8 · Nincs hibaüzenet · a lap nem található, nem olvasható, vagy nem hozható létre

- **Tünet.**

  Claude egy lapot akart olvasni vagy létrehozni, és azt a választ kapta, hogy ilyen lap vagy nyelv nincs, a lap dokumentuma hibás, vagy a létrehozás nem sikerült.

- **Hibakód.** `nincs_lap`, `no_such_page`, `ismeretlen_nyelv`, `hibas_dokumentum`, `page_create_failed`, `template_create_failed`
- **Hol.** A Claude Studio-eszközei (a Studio MCP-connectora) és a Studio API-útjai: a válasz `error` mezőjében áll a kód, mellette a `message` (mi a baj) és a `nextStep` (mi a teendő).
- **Ok.** Az útvonal vagy a nyelvkód elírt, a lap dokumentuma a tárban nem olvasható (például kézi szerkesztés után), vagy a létrehozás egy ellenőrzésen bukott el.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio lapjainak listája mutatja a meglévő lapokat; a `npm run check:pages` a tár lapjait ellenőrzi, csak olvas.
- **Javítás.** Claude a lista szerinti útvonallal és nyelvvel dolgozzon. Hibás dokumentumnál kérj segítséget az ellenőrzés kimenetével.
- **Ki.** Claude, a szerkesztő válaszával
- **Mióta / javítva.** a lapolvasás és laplétrehozás óta

### M-9 · Nincs hibaüzenet · a lap nyelvi változata nem hozható létre

- **Tünet.**

  Claude egy lap idegen nyelvű változatát akarta létrehozni, és a Studio elutasította.

- **Hibakód.** `ervenytelen-keres`, `foglalt-valtozat`, `nincs-jog`, `nincs-lap`, `utkozes`
- **Hol.** A Claude Studio-eszközei (a Studio MCP-connectora) és a Studio API-útjai: a válasz `error` mezőjében áll a kód, mellette a `message` (mi a baj) és a `nextStep` (mi a teendő).
- **Ok.** A kérés hiányos, a változat már létezik, a szerkesztőnek nincs joga hozzá, az alaplap nem létezik, vagy a változat útvonala egy meglévő lappal ütközik. Az üzenet megnevezi, melyik.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Olvasd el a válasz `message` és `nextStep` mezőjét: megnevezik a hibás részt és a teendőt. Ezek az elutasítások semmit nem írnak a tárba.
- **Javítás.** Javítsd, amit az üzenet megnevez: létező változatnál azt szerkeszd, ütközésnél válassz más útvonalat.
- **Ki.** Claude, a szerkesztő válaszával
- **Mióta / javítva.** a nyelvi változatok óta

### M-10 · Nincs hibaüzenet · a terv megerősítésre vár, vagy közben elavult

- **Tünet.**

  Claude tervet mutat, és azt írja, hogy megerősítés kell, vagy hogy a terv azóta elavult.

- **Hibakód.** `terv-megerositest-var`, `elavult-terv`, `terv_elavult`
- **Hol.** A Claude Studio-eszközei (a Studio MCP-connectora) és a Studio API-útjai: a válasz `error` mezőjében áll a kód, mellette a `message` (mi a baj) és a `nextStep` (mi a teendő).
- **Ok.** A több lapot vagy az élő oldalt érintő műveletek két lépésben futnak: előbb terv, aztán annak az azonosítójával az alkalmazás. Ha közben a tartalom változott, a régi terv nem alkalmazható.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nézd meg Claude válaszában a tervet és az érintett lapokat.
- **Javítás.** Nézd át a tervet, és ha rendben van, mondd Claude-nak, hogy alkalmazza. Elavult tervnél kérj újat.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a kétlépéses műveletek óta

### M-11 · Nincs hibaüzenet · a kép nem tölthető fel vagy nem tehető a lapra

- **Tünet.**

  Claude képet akart feltölteni vagy egy lapra tenni, és a Studio elutasította: hiányzik, túl nagy, nem támogatott típus, a mérete nem állapítható meg, vagy a lapon nincs ilyen képhely.

- **Hibakód.** `kep_kell`, `kep_vagy_kepek`, `bad_base64`, `too_large`, `unsupported_type`, `bad_url`, `meret_ismeretlen`, `no_such_slot`, `draft_conflict`
- **Hol.** A Claude Studio-eszközei (a Studio MCP-connectora) és a Studio API-útjai: a válasz `error` mezőjében áll a kód, mellette a `message` (mi a baj) és a `nextStep` (mi a teendő).
- **Ok.** A Studio PNG, JPEG, GIF, WebP és AVIF képet fogad (SVG-t nem), a megadott méretkorlátig, és a típust a bájtok döntik el. A képhelyet a lap sablonja adja. Ha a lapnak közben más mentett piszkozatot, a kép nem kerül rá.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Olvasd el a válasz `message` és `nextStep` mezőjét: megnevezik a hibás részt és a teendőt. Ezek az elutasítások semmit nem írnak a tárba.
- **Javítás.** Használj támogatott, kisebb képet; a képhelyet Claude a lap újraolvasásával válassza ki; ütközésnél előbb olvassa újra a lapot.
- **Ki.** Claude, a szerkesztő válaszával
- **Mióta / javítva.** a képfeltöltés óta

### M-12 · Nincs hibaüzenet · a közösségi kép nem rajzolható meg

- **Tünet.**

  A „Kép rajzolása” gomb vagy Claude azt jelzi, hogy a poszt képe nem készült el: a szöveg nem fér el, a betűtípus nem töltődött be, vagy egy karaktert a betű nem tud.

- **Hibakód.** `betu_nem_toltheto`, `hianyzo_betu`, `rajzolas_sikertelen`, `szoveg_nem_fer`, `tul_sok_dia`, `hatterkep_formatum`
- **Hol.** A Studio közösségi posztjainak képrajzolása (a Közösségi fül, és Claude képkészítő eszköze).
- **Ok.** A dia címe vagy szövege túl hosszú a választott méretre, a weboldal betűje most nem tölthető be, a betűből hiányzik egy karakter, vagy a videóhoz több dia vagy rossz méretű háttérkép tartozik, mint amit a platform elfogad. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Az üzenet megnevezi a diát és a hibás részt.
- **Javítás.** Rövidítsd a megnevezett dia szövegét, cseréld a hiányzó karaktert, vagy válassz más képméretet. Betöltési hibánál próbáld újra pár perc múlva.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a közösségi képek óta

### M-13 · Nincs hibaüzenet · a márkakészlet nem menthető vagy nem élesíthető

- **Tünet.**

  Claude a logót vagy a márkakészletet akarta feltölteni, menteni vagy élesíteni, és a Studio elutasította.

- **Hibakód.** `bad_ticket`, `nem_svg`, `nincs_viewbox`, `svg_tiltott`, `ervenytelen_keszlet`, `nincs_keszlet`, `lekepezes_ketseges`, `marka_munka_fut`, `kinezet_fut`, `kinezet_elonezeten`, `nincs_elonezeten`
- **Hol.** A Studio Márka fülje és Claude márka-eszközei.
- **Ok.** A logó nem tiszta SVG (nincs `viewBox`, vagy tiltott elemet, például scriptet tartalmaz), a feltöltési jegy lejárt, a készlet hiányos vagy kétes, már fut egy márka- vagy kinézet-munka, vagy nincs előnézeten élesíthető változat. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Márka fül mutatja a készlet és az előnézet állapotát; az üzenet megnevezi az okot.
- **Javítás.** Tisztítsd meg az SVG-t (viewBox, script nélkül) és töltsd fel újra, várd meg a futó munka végét, vagy előbb tegyél előnézetre egy változatot.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a márkakészlet óta

### M-14 · Nincs hibaüzenet · a design feltöltése vagy olvasása nem sikerült

- **Tünet.**

  Claude vagy a Design fül azt jelzi, hogy a feltöltött design-csomag nem fogadható el, vagy a kért verzió vagy fájl nincs meg.

- **Hibakód.** `no_design_page`, `not_a_zip`, `too_many_files`, `unsafe_path`, `conflict`, `ticket_used`, `artifact_layout`, `bad_blob_manifest`, `bad_canvas`, `missing_blob`, `missing_board`, `not_in_whitelist`, `no_such_version`, `no_such_file`, `not_text`
- **Hol.** A Studio Design fülje és Claude design-eszközei.
- **Ok.** A csomag nem ZIP, túl sok fájlt vagy nem engedett útvonalat tartalmaz, egy Claude Design artifact csomag szerkezete hiányos (a fájloknak a `project/` mappában kell lenniük), a feltöltési jegy már felhasznált, vagy a kért verzió vagy fájl nincs tárolva. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Az üzenet megnevezi a hibás fájlt vagy verziót; a Design fül sorolja a tárolt verziókat.
- **Javítás.** Exportáld újra a designt egyetlen ZIP-be a leírt szerkezettel, és töltsd fel új jeggyel, vagy válassz a tárolt verziók közül.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a design-feltöltés óta

### M-15 · Nincs hibaüzenet · a design-munka nem indul el, vagy a lépésének válasza nem fogadható el

- **Tünet.**

  Claude azt jelzi, hogy a design-munka nem indítható, vagy a munka egy lépésére küldött fájlokat a Studio elutasította.

- **Hibakód.** `design_not_buildable`, `ervenytelen_id`, `job_running`, `no_job`, `no_pack`, `pack_done`, `pack_mismatch`, `no_such_batch`, `no_such_part`, `not_an_output`, `duplicate_file`, `empty_content`, `file_too_large`, `answer_too_large`, `batch_and_file`, `nothing_received`, `nothing_to_submit`
- **Hol.** A Studio Design fülje és Claude design-munka eszközei.
- **Ok.** Az elemzés szerint a designból nem építhető oldal, már fut egy munka, nincs munka vagy váró lépés, vagy a lépésre küldött válasz nem illik a lépéshez (rossz köteg vagy rész, nem kért, ismétlődő, üres vagy túl hosszú fájl, vagy semmi nem érkezett). Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Design fül mutatja a munka állapotát és a váró lépést; az üzenet megnevezi a hibás fájlt.
- **Javítás.** Claude kérje le újra a váró lépést, és pontosan a kért fájlokat küldje, kötegenként. Ha az elemzés szerint a design nem építhető, módosítsd a designt.
- **Ki.** Claude, a szerkesztő válaszával
- **Mióta / javítva.** a design-munka óta

### M-16 · Nincs hibaüzenet · a Search Console adatai nem olvashatók

- **Tünet.**

  Claude azt írja, hogy a Google Search Console adatait most nem tudja megmutatni, és megnevezi a teendőt.

- **Hibakód.** `nincs_bekapcsolva`, `nem_erheto_el`, `kotes_nem_igazolt`, `nincs_ellenorzo_kod`, `nincs_hozzaferes`
- **Hol.** Claude Search Console eszköze (keresési teljesítmény).
- **Ok.** A Search Console kapcsolat ezen a telepítésen nincs bekapcsolva, az olvasó szolgáltatás nem válaszolt, az oldal még nem igazolta a hozzátartozását, nincs ellenőrző kódja, vagy a szolgáltatásfióknak nincs hozzáférése a tulajdonhoz.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A válasz `nextStep` mezője az adott állapot teendőjét mondja.
- **Javítás.** Kövesd a `nextStep` mondatát. A bekapcsolás és a hozzáférés megadása az üzemeltető dolga; elérhetetlenségnél próbáld újra pár perc múlva.
- **Ki.** az üzemeltető vagy az oldal gazdája
- **Mióta / javítva.** a Search Console kapcsolat óta

### M-17 · Nincs hibaüzenet · a közösségi poszt egy mezője hibás

- **Tünet.**

  Claude posztot akart létrehozni vagy módosítani, és a Studio elutasította, mert egy mező üres, rossz alakú vagy a platformhoz nem illik.

- **Hibakód.** `ures_szoveg`, `ures_cim`, `ures_kepek`, `ures_valtozas`, `cim_kell`, `yt_cim_kell`, `csak_youtube`, `ismeretlen_platform`, `mas_platform`, `ido_mult`, `tul_sok_kep`, `ismetlodo_kep`, `kep_nem_talalhato`, `alt_hossz`, `alt_ismeretlen_kep`, `ervenytelen_alt`, `ervenytelen_cel`, `ervenytelen_cimke`, `ervenytelen_fajta`, `ervenytelen_formatum`, `ervenytelen_hashtag`, `ervenytelen_ido`, `ervenytelen_kampany`, `ervenytelen_kategoria`, `ervenytelen_kep`, `ervenytelen_lathatosag`, `ervenytelen_permalink`, `ervenytelen_post_id`, `ervenytelen_video`, `ervenytelen_visszajelzes`
- **Hol.** A Studio Közösségi fülje és Claude közösségiposzt-eszközei.
- **Ok.** A poszt mezőit szabályok védik: nem üres szöveg és cím, ismert platform és YouTube-kategória, jövőbeli és Budapesten létező időpont, egyszavas hashtag, vesszőtlen címke, a poszton lévő képekhez tartozó alt szöveg, az oldal egy útjára mutató cél. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Az üzenet megnevezi a hibás mezőt, és ahol számít, a hibás elemek számát.
- **Javítás.** Javítsd a megnevezett mezőt, és küldd újra a posztot.
- **Ki.** Claude, a szerkesztő válaszával
- **Mióta / javítva.** a közösségi posztok óta

### M-18 · Nincs hibaüzenet · a poszt állapota nem engedi a műveletet

- **Tünet.**

  Claude azt írja, hogy a poszttal ezt most nem lehet megtenni: elvetették, már piszkozat, már ki van küldve, még nincs jóváhagyva, vagy ez a személy saját lépése.

- **Hibakód.** `elvetett`, `mar_piszkozat`, `mar_letezik`, `kikuldve`, `mar_kikuldve`, `nincs_kikuldve`, `nincs_jovahagyva`, `nem_kikuldheto`, `csak_ember`
- **Hol.** A Studio Közösségi fülje és Claude közösségiposzt-eszközei.
- **Ok.** Minden poszt egy állapotsoron halad (piszkozat, jóváhagyva, kiküldve), és egy művelet csak a megfelelő állapotban végezhető. A kiküldés visszavonása a Studio adminisztrátorának saját lépése. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Közösségi fül mutatja a poszt állapotát.
- **Javítás.** Az állapotnak megfelelő műveletet válaszd: előbb jóváhagyás, aztán letöltés vagy kiküldés. A visszavonást a Studióban az adminisztrátor végzi.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a közösségi posztok óta

### M-19 · Nincs hibaüzenet · a poszt ellenőrzése blokkolja a jóváhagyást

- **Tünet.**

  A poszt nem hagyható jóvá: a Studio a poszt mellett megnevezi a blokkoló találatot.

- **Hibakód.** `atiras-kert`, `szovegszabaly`, `szoveg-hossz`, `hashtag-szam`, `ido-elmult`, `ido-ablak`, `kep-hianyzik`, `kep-szam`, `kep-darab`, `kep-formatum`, `kep-arany`, `demo-jeloles`, `demo-kep`, `demo-kep-feltoltott`, `yt-cim-hianyzik`, `yt-cim-hossz`, `yt-cimke-hossz`, `yt-tiltott-jel`, `yt-video-hianyzik`, `yt-kep-arany`, `yt-kep-meret`, `yt-ido-lathatosag`
- **Hol.** A Studio Közösségi fülje (a poszt ellenőrzése) és Claude közösségiposzt-eszközei.
- **Ok.** A poszt sérti a platform vagy a cég egy szabályát: túl hosszú szöveg vagy cím, túl sok hashtag vagy kép, rossz képarány vagy méret, elmúlt vagy a platform ütemezési ablakán kívüli idő, hiányzó kép vagy videó, tiltott jel, egy szövegszabály, a bemutató cég hiányzó jelölése, vagy a szerkesztő átírást kért. Az első blokkoló találat kódja a válasz `error` mezője.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Közösségi fülön a poszt ellenőrzése sorolja az összes találatot.
- **Javítás.** Javítsd a találatokat, amíg az ellenőrzés tiszta nem lesz, aztán hagyd jóvá újra.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a közösségi posztok óta

### M-20 · Nincs hibaüzenet · a nyilvános keresés nem talált semmit

- **Tünet.**

  Az oldal nyilvános MCP-keresője azt válaszolja, hogy a gondozott tartalomban nincs találat.

- **Hibakód.** `nincs-talalat`
- **Hol.** Az oldal nyilvános MCP-végpontja (`/api/mcp`), amit bármely AI-asszisztens kérdezhet.
- **Ok.** A keresett kifejezés nem szerepel a nyilvános, közzétett tartalomban. Ez nem hiba: a szerver kimondja, hogy nem tudja, ahelyett hogy kitalálna valamit.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Keresd meg a kifejezést az oldalon.
- **Javítás.** Próbálj tágabb kulcsszót. Ha a tartalomnak szerepelnie kellene, írd meg és tedd közzé a Studióban.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a nyilvános MCP-végpont óta

### M-21 · Nincs hibaüzenet · a mérés nem kapcsolható be adatkezelési tájékoztató nélkül

- **Tünet.**

  A mérés (például az analitika) nem kapcsolható be, amíg az oldalon nincs közzétett adatkezelési tájékoztató.

- **Hibakód.** `privacy_notice_missing`
- **Hol.** A Studio Integrációk beállítása és Claude integráció-eszköze.
- **Ok.** A mérés személyes adatot érinthet, ezért a Studio csak akkor kapcsolja be, ha az oldalon közzétett adatkezelési tájékoztató van. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nézd meg, van-e közzétett adatkezelési tájékoztató ezen utak egyikén: /adatkezeles, /adatkezelesi-tajekoztato, /adatvedelem vagy /jogi.
- **Javítás.** Írd meg és tedd közzé az adatkezelési tájékoztatót, aztán kapcsold be újra a mérést.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** az integrációk óta

### M-22 · Nincs hibaüzenet · a lap korábbi változatai nem érhetők el

- **Tünet.**

  Claude azt válaszolja, hogy ennek az oldalnak a korábbi változatai nem érhetők el, mert a tartalma nem Git-tárban van.

- **Hibakód.** `nincs_elozmeny_tar`
- **Hol.** Claude lap-előzmény eszköze (`studio_get_page_history`, `studio_restore_page_version`).
- **Ok.** A változatokat a tartalom Git-tára őrzi. Egy helyi, fájlba írt tartalom-tárnak (fejlesztői gépen) nincs előzménye. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Kérd meg Claude-ot, hogy kérje le egy másik lap változatait is: ha ugyanezt a választ kapja, az oldal tartalma helyi fájlokban van, nem Git-tárban.
- **Javítás.** Egy éles oldalon, akár saját telepítésű, akár üzemeltetett, a Git-alapú tár az alapbeállítás, ott a változatok elérhetők. Helyi tárral ez a funkció nem működik.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a lap-előzmény óta

### M-23 · Nincs hibaüzenet · a korábbi változat ma már nem állítható vissza

- **Tünet.**

  Claude azt válaszolja, hogy a választott korábbi változat a mai oldalon már nem állítható vissza.

- **Hibakód.** `regi_valtozat_ervenytelen`
- **Hol.** Claude lap-előzmény eszköze (`studio_restore_page_version`, és egy változat eltéréseinél a `studio_get_page_history`).
- **Ok.** A változat olyan blokkot vagy beállítást tartalmaz, ami az oldalon ma már nincs, ezért a mai ellenőrzésen nem menne át. A piszkozat és az élő oldal nem változott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Kérd meg Claude-ot, hogy mutassa meg a változat eltéréseit (`studio_get_page_history` a változat azonosítójával).
- **Javítás.** Válassz egy újabb változatot, vagy kérd meg Claude-ot, hogy a régi szöveget a mai blokkokba írja át.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a lap-előzmény óta

### M-24 · Nincs hibaüzenet · a kép alt szövege nem menthető

- **Tünet.**

  Claude azt válaszolja, hogy a kép alt szövege túl hosszú, üres, vagy csak a fájl neve.

- **Hibakód.** `kep_alt_ervenytelen`
- **Hol.** Claude képlista-eszköze (`studio_set_image_alt`).
- **Ok.** Az alt szöveg a képet írja le a látássérült látogatónak és a keresőnek, ezért egy rövid mondat kell, nem a fájl neve. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Kérd meg Claude-ot, hogy mutassa meg a kép mostani alt szövegeit (`studio_list_images`).
- **Javítás.** Írd le egy mondatban, mi látható a képen, és kérd meg Claude-ot, hogy ezt mentse el.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a képlista óta

### M-25 · Nincs hibaüzenet · egy link célja nem menthető

- **Tünet.**

  Claude azt válaszolja, hogy a link nem menthető, és megnevezi a mezőt és az okát.

- **Hibakód.** `link_ervenytelen`
- **Hol.** Egy lap mentése a Studióban, egy kártya, gomb vagy listaelem linkjének átírása után.
- **Ok.** A mentés minden megváltozott linket ellenőriz: a cél lapnak, cikknek vagy fájlnak léteznie kell, és csak oldalon belüli út, https://, mailto: vagy tel: cím lehet. A régi, már tárolt linkeket nem nézi. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Kérd meg Claude-ot, hogy sorolja fel a lap linkjeit és a hibásakat (`audit_links`).
- **Javítás.** Adj meg egy létező lapot, vagy előbb hozd létre a cél lapot, és utána írd át a linket.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a link-szerkesztés óta

### M-26 · Nincs hibaüzenet · egy térkép nem menthető

- **Tünet.**

  Claude azt válaszolja, hogy a térkép nem menthető, és megnevezi a mezőt és az okát.

- **Hibakód.** `embed_ervenytelen`
- **Hol.** Egy lap mentése a Studióban, miután egy térkép-blokkba beágyazó kód került.
- **Ok.** A mentés csak Google Térkép vagy OpenStreetMap térképet enged be, https:// címmel. A beillesztett kódból csak a térkép címét tartja meg. Más cím, egy hiányos cím vagy egy kód cím nélkül nem menthető. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nyisd meg a térképet a Google Térképen vagy az OpenStreetMapen, és nézd meg, hogy a Megosztás alatt a beágyazó kódot másoltad-e ki.
- **Javítás.** Google Térkép: Megosztás, majd Térkép beágyazása, majd HTML másolása. OpenStreetMap: Megosztás, majd HTML. A teljes kódot add oda Claude-nak.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a térkép-beágyazás óta

### M-27 · Nincs hibaüzenet · a cikk címkéi nem menthetők

- **Tünet.**

  Claude azt válaszolja, hogy a címkék nem menthetők, és megnevezi az okát.

- **Hibakód.** `invalid_tags`
- **Hol.** Egy cikk létrehozása címkékkel, vagy egy cikk címkéinek átírása.
- **Ok.** Egy cikken legfeljebb 8 címke lehet, egy címke legfeljebb 40 karakter, és nem lehet benne # vagy sortörés. Ha egy címke ezt megszegi, a lista egyik eleme sem íródik be. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A válasz megnevezi, melyik szabályt sértette a lista, és melyik címkét.
- **Javítás.** Kérd Claude-ot, hogy rövidítse vagy vonja össze a címkéket, és a teljes listát küldje el újra. A meglévő címkéket az oldal szerkezete mutatja, azokat érdemes újra használni.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a cikk-címkék óta

### M-28 · Nincs hibaüzenet · egy átirányítás nem menthető

- **Tünet.**

  Claude azt válaszolja, hogy az átirányítások listája nem menthető, és megnevezi a sort és az okát.

- **Hibakód.** `redirect_from_unservable`
- **Hol.** Az oldal keretében a régi címek átirányítása, a redirects.list mező írása.
- **Ok.** Egy sor sosem lépne működésbe: a régi címen most is élő lap van, a címet maga az oldal használja egy kódbeli laphoz vagy foglalt előtagként, vagy a cím nyelvkóddal kezdődik. Az is ide tartozik, ha az új cím elején nyelvkód áll. A lista egyik sora sem íródott be.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A válasz megnevezi a sort és az okát. Az oldal keretének olvasása (get_site_frame) mutatja a mentett listát.
- **Javítás.** Élő lapnál előbb rejtsd el vagy archiváld a lapot, utána kérd Claude-ot, hogy mentse újra a listát. Nyelvkódnál a címet nyelvkód nélkül írd, a nyelvet külön add meg. Az oldal saját címéről nem lehet átirányítani: azt a sort hagyd ki.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** az átirányítások óta

### M-29 · Nincs hibaüzenet · a megnevezett mentés nem található

- **Tünet.**

  Claude azt válaszolja, hogy nincs ilyen azonosítójú mentés az oldalról.

- **Hibakód.** `snapshot_not_found`
- **Hol.** Claude oldalmentés-eszköze (`studio_create_site_snapshot`, `studio_list_site_snapshots`, `studio_restore_site_snapshot`).
- **Ok.** A visszaállítás a mentés azonosítójával dolgozik, és ilyen azonosítójú mentés nincs. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Kérd meg Claude-ot, hogy sorolja fel a mentéseket (`studio_list_site_snapshots`).
- **Javítás.** Válaszd ki a mentést a listából a neve alapján, és kérd újra a visszaállítást.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** az oldalmentés óta

### M-30 · Nincs hibaüzenet · a mentés neve nem jó

- **Tünet.**

  Claude azt válaszolja, hogy a mentés neve üres, túl hosszú, vagy több sorból áll.

- **Hibakód.** `snapshot_name_invalid`
- **Hol.** Claude oldalmentés-eszköze (`studio_create_site_snapshot`, `studio_list_site_snapshots`, `studio_restore_site_snapshot`).
- **Ok.** A mentés neve 1–80 karakter lehet, egy sorban. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Számold meg, hány karakter a név, és nincs-e benne sortörés.
- **Javítás.** Adj meg egy rövid nevet, például „karácsony előtt”, és kérd újra a mentést.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** az oldalmentés óta

### M-31 · Nincs hibaüzenet · a mentés tartalma már nem olvasható

- **Tünet.**

  Claude azt válaszolja, hogy a mentés tartalma nem olvasható a tartalom-tárból, ezért nem állítható vissza.

- **Hibakód.** `snapshot_unreachable`
- **Hol.** Claude oldalmentés-eszköze (`studio_create_site_snapshot`, `studio_list_site_snapshots`, `studio_restore_site_snapshot`).
- **Ok.** A mentés a tartalom-tár egy korábbi állapotára mutat, és az az állapot már nem érhető el, például mert a tár történetét kézzel átírták. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Kérd meg Claude-ot, hogy próbáljon egy másik, újabb mentést visszaállítani.
- **Javítás.** Válassz egy újabb mentést, vagy szólj az oldal üzemeltetőjének, aki a tár történetéből kézzel helyreállíthatja az állapotot.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** az oldalmentés óta

### M-32 · Nincs hibaüzenet · a visszaállítás túl sok dokumentumot érintene

- **Tünet.**

  Claude azt válaszolja, hogy a visszaállítás egyszerre túl sok dokumentumot változtatna meg.

- **Hibakód.** `snapshot_too_large`
- **Hol.** Claude oldalmentés-eszköze (`studio_create_site_snapshot`, `studio_list_site_snapshots`, `studio_restore_site_snapshot`).
- **Ok.** Egy visszaállítás legfeljebb 100 dokumentumot változtat meg egy lépésben, mert minden dokumentumot egy kérésen belül olvas és ellenőriz. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Kérd meg Claude-ot, hogy mondja meg, hány dokumentum változna (a válasz megnevezi).
- **Javítás.** Ekkora visszaállítást az oldal üzemeltetője végez el kézzel. Kisebb változásnál egy-egy lapot a lap korábbi változataiból is vissza lehet hozni.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** az oldalmentés óta

### M-33 · Nincs hibaüzenet · a mentés egyik dokumentuma ma már nem érvényes

- **Tünet.**

  Claude azt válaszolja, hogy a mentés egyik dokumentuma a mai oldalon már nem érvényes, és megnevezi.

- **Hibakód.** `snapshot_invalid_document`
- **Hol.** Claude oldalmentés-eszköze (`studio_create_site_snapshot`, `studio_list_site_snapshots`, `studio_restore_site_snapshot`).
- **Ok.** A visszaállítás minden dokumentumot ellenőriz, mielőtt bármit írna. A megnevezett dokumentum olyan blokkot vagy mezőt tartalmaz, ami az oldalon ma már nincs. Semmi nem íródott, az élő oldal nem változott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Kérd meg Claude-ot, hogy mutassa meg a lap korábbi változatának eltéréseit (`studio_get_page_history`).
- **Javítás.** Válassz egy újabb mentést, vagy kérd meg Claude-ot, hogy a régi szöveget a mai blokkokba írja át.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** az oldalmentés óta

### M-34 · Nincs hibaüzenet · egy skill kiegészítése nem menthető

- **Tünet.**

  Claude azt válaszolja, hogy a skill kiegészítése nem menthető, és megnevezi az okát.

- **Hibakód.** `ervenytelen-skill`, `nincs-valtozas`, `tiltott-karakter`, `tul-hosszu`, `tul-sok-kiegeszites`
- **Hol.** Claude kiegészítő eszköze (`studio_set_skill_supplement`), vagy a szabályok lekérése egy skill nevével (`szabalyok`).
- **Ok.** A skill neve rossz alakú, a szöveg hosszabb 2000 karakternél vagy vezérlőkaraktert tartalmaz, ugyanez a szöveg már el van mentve, vagy már 40 skillnek van kiegészítése. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Kérd meg Claude-ot, hogy mutassa meg a skill mostani kiegészítését (`szabalyok`, a skill nevével).
- **Javítás.** Javítsd, amit a válasz megnevez: rövidítsd a szöveget, vagy egy már nem kellő kiegészítést törölj üres szöveggel. Ha a szöveg már így van mentve, nincs teendő.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a skill-kiegészítések óta

### M-35 · Nincs hibaüzenet · egy bejegyzés nem kerül fel a szabálylistára

- **Tünet.**

  Claude azt válaszolja, hogy a bejegyzés nem kerül fel a listára, és megnevezi az okát.

- **Hibakód.** `duplikalt-bejegyzes`, `ervenytelen-lista`, `lista-olvashatatlan`, `ures-szoveg`
- **Hol.** Claude listaíró eszköze (`studio_add_rule_entry`).
- **Ok.** A lista neve nem a három közül való, a bejegyzés szövege üres, ugyanez a bejegyzés már rajta van a listán, vagy a lista dokumentuma hiányzik vagy nem olvasható. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Kérd meg Claude-ot, hogy mutassa meg a szabályokat és a listákat (`szabalyok`).
- **Javítás.** Javítsd, amit a válasz megnevez. Ha a bejegyzés már a listán van, nincs teendő. Hiányzó vagy olvashatatlan listát az oldal üzemeltetője állít helyre.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a szabálylisták írása óta

### M-36 · Nincs hibaüzenet · egy cikk vagy poszt nem kerül mentésre vagy jóváhagyásra egy nevesített ügyfél miatt

- **Tünet.**

  Claude azt válaszolja, hogy a szövegben egy nevesített ügyfél neve szerepel, aki nincs a jóváhagyott referenciák között, és nem mentette el.

  Egy közösségi poszt nem hagyható jóvá, mert egy nevesített ügyfelet említ.

  Claude azt válaszolja, hogy a szabálylisták hiányoznak vagy nem olvashatók, ezért nem ment cikket.

- **Hibakód.** `named_client`, `named_client_warning`, `rule_lists_unreadable`
- **Hol.** Claude cikkíró eszközei (`cikk_letrehoz`, `cikk_blokk_ir`, `studio_set_article_fields`, `studio_set_article_tags`) és a közösségi posztok jóváhagyása.
- **Ok.** A szöveg olyan ügyfelet nevez meg, aki rajta van a nevesített ügyfelek listáján, a jóváhagyott referenciák között viszont nincs. A közös pluginra áttért oldalon ez elutasítás, a saját plugint használó oldalon figyelmeztetés. Ha a három szabálylista közül valamelyik hiányzik vagy nem olvasható, a közös pluginra áttért oldal semmilyen cikket nem ment. A válasz soha nem írja ki a nevet.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Kérd meg Claude-ot, hogy mutassa meg a szabályokat és a listákat (`szabalyok`).
- **Javítás.** Ha a név kiadható, az oldal publikálója vagy adminja felveszi a jóváhagyott referenciák közé (`studio_add_rule_entry`), és Claude újra írja a szöveget. Ha nem, Claude fogalmazza át a név nélkül. Hiányzó vagy olvashatatlan listát az oldal üzemeltetője állít helyre.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a cikkek szerveroldali ellenőrzése óta

### M-37 · Nincs hibaüzenet · a szöveg rejtett karakter miatt nem kerül mentésre

- **Tünet.**

  Claude azt válaszolja, hogy a szövegben rejtett vagy vezérlő karakter van, és nem mentette el.

- **Hibakód.** `hidden_character`
- **Hol.** Claude cikkíró eszközei és a kép alt szövegének mentése (`studio_set_image_alt`, `set_block_image`).
- **Ok.** A szövegben nulla szélességű, irányváltó vagy más vezérlőkarakter van. Ezek a képernyőn nem látszanak, de egy későbbi modell beolvassa őket, ezért a Studio nem menti el. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Másold a szöveget egy egyszerű szövegszerkesztőbe, ahol a rejtett karakterek láthatók.
- **Javítás.** Kérd meg Claude-ot, hogy írja újra a szöveget ezek nélkül a karakterek nélkül.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a cikkek szerveroldali ellenőrzése óta

### M-38 · Nincs hibaüzenet · az automatikus csatlakozás egy szerkesztőt nem enged be

- **Tünet.**

  Claude a Studio connectorát nem kapcsolja össze automatikusan, és a bejelentkezést kéri. A szervezet kapcsolatpróbája, a Test connection gomb ezt írja: „The signed-in Claude account is not an active editor of this Studio.”, vagy „The requested resource is not this Studio’s MCP server.”

- **Hibakód.** `access_denied`, `invalid_target`
- **Hol.** Claude Team vagy Enterprise szervezetben, ahol a tulajdonos bekapcsolta az Auto-connect „Claude-issued” módját: a Studio token-végpontja, `/api/studio/oauth/token/`.
- **Ok.** `access_denied`: a Claude-fiók e-mail-címe ebben a Studióban nem aktív szerkesztőé. Ismeretlen, meghívott, de még be nem lépett, vagy visszavont címre a Studio ugyanezt válaszolja, a címet nem írja ki, és szerkesztőt sem hoz létre. `invalid_target`: Claude egy másik szerver címét kérte. A többi elutasítás `invalid_grant`, és a mondata megnevezi az okot, például a nem megbízható kiadót, a rossz címzettet vagy a lejáratot.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Szerkesztők részében nézd meg, hogy a személy címe szerepel-e, és aktív-e. A kapcsolatpróba megmutatja, melyik lépés bukott el.
- **Javítás.** Egy Studio-admin meghívja a személyt szerkesztőnek. Az első bejelentkezése után az automatikus csatlakozás neki is működik. Addig a szokásos bejelentkezéssel, a Connect gombbal ugyanúgy csatlakozhat.
- **Ki.** a Studio adminja, a szervezet Claude-tulajdonosával
- **Mióta / javítva.** az automatikus csatlakozás óta

### M-39 · Nincs hibaüzenet · a Connect gombos beállítás nem kapcsolja be az automatikus csatlakozást

- **Tünet.**

  A szervezet Claude-tulajdonosa az Auto-connect beállításánál a Connect gombra kattint, egy Studio-admin jóváhagyja a lapot, de Claude hibát mutat, és az automatikus csatlakozás nem kapcsol be. Claude ezt írja ki: „The setup token is not valid: it has expired, was already used, or was not issued for the setup.”, vagy „The approver no longer administers this Studio; a Studio admin approves the setup again.”

- **Hibakód.** `invalid_token`, `access_denied`
- **Hol.** Claude Team vagy Enterprise szervezetben, az Auto-connect „Claude-issued” módjának Connect gombjánál: a Studio beállító végpontja, `/api/studio/oauth/ema-issuer/`.
- **Ok.** `invalid_token`: a beállító token öt percig él, és ez az idő letelt, vagy már felhasználták, vagy nem ehhez a beállításhoz adták ki. Ugyanezt kapod akkor is, ha a jóváhagyó admint azóta kiléptették vagy visszavonták. `access_denied`: aki a lapot jóváhagyta, azóta már nem admin. A Studio ilyenkor semmit nem ír, a megbízható kiadók listája változatlan marad.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Szerkesztők részében nézd meg, hogy a jóváhagyó aktív admin-e. Az automatikus csatlakozás sora megmutatja, be van-e kapcsolva, és ki módosította utoljára.
- **Javítás.** Indítsd újra a beállítást a Claude-ban a Connect gombbal, és egy aktív Studio-admin hagyja jóvá. A kiadó címét a Studio adminja a Studióban kézzel is beírhatja.
- **Ki.** a szervezet Claude-tulajdonosa a Studio adminjával
- **Mióta / javítva.** a Connect gombos beállítás óta

### M-40 · Nincs hibaüzenet · a hírlevél-feliratkozást tartalmazó lap nem tehető közzé

- **Tünet.**

  Claude azt írja, hogy a lapon hírlevél-feliratkozás van, de a hírlevél ki van kapcsolva vagy még nincs készen, és megnevezi, mi hiányzik. Vagy azt, hogy a feliratkozás mellől hiányzik az adatkezelési tájékoztató linkje.

- **Hol.** A lap közzététele, élesítése és láthatóvá tétele: a Studio gombjai és Claude lap-eszközei.
- **Ok.** A feliratkozás csak akkor kerülhet nyilvános lapra, ha a látogató címe el is jut a listára: a hírlevél be van kapcsolva, a beállításai megvannak, és az oldal környezetében ott a STUDIO_NEWSLETTER_API_KEY kulcs. A feliratkozáshoz saját adatkezelési link is kell. A piszkozat mentését ez nem akadályozza, és semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Kérd meg Claude-ot, hogy kérdezze le a hírlevél állapotát: a válasz megnevezi a hiányzó beállítást vagy kulcsot.
- **Javítás.** Kapcsold be a hírlevelet a set_integration eszközzel a newsletter modulon, töltsd ki a hiányzó mezőket, és tedd a kulcsot az oldal környezetébe, vagy vedd le a feliratkozást a blokkról. Utána tedd közzé újra a lapot.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a hírlevél óta

### M-41 · Nincs hibaüzenet · egy jogi lap nem készül el

- **Tünet.**

  Claude azt válaszolja, hogy az Impresszumot vagy az adatkezelési tájékoztatót nem tudja elkészíteni, és megnevezi az okát.

- **Hibakód.** `legal_page_exists`, `company_details_missing`, `no_explainer_page`, `legal_page_too_long`, `page_set_refused`
- **Hol.** Claude jogi lap eszköze (`create_legal_page`).
- **Ok.** `legal_page_exists`: a lap már megvan az oldalon (`impresszum`, `adatkezeles`, vagy a régebbi, közös `jogi` lap). `company_details_missing`: a cégadatokból hiányzik a székhely vagy az e-mail cím. `no_explainer_page`: az oldalon még egyetlen lap sincs, amelyre a jogi lap épülhetne. `legal_page_too_long`: a szöveg egyik mondata nem fér el a dizájn mezőkeretében. `page_set_refused`: a tartalom-tár nem fogadta el az új lapot. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A válasz megnevezi az okot. A cégadatokat a get_company_details mutatja, a lapokat a get_site_structure.
- **Javítás.** Meglévő lapnál nézd át azt a lapot a Studióban. Hiányzó cégadatnál add meg a székhelyet és egy e-mail címet (set_company_details), és kérd újra. Lap nélkül előbb hozd létre az oldal első lapját a Studióban, és kérd újra. Túl hosszú szövegnél vagy a tár elutasításánál szólj a Studio csapatának.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a jogi lapok óta

### M-42 · Nincs hibaüzenet · az új nyelv előkészítéséből szöveg vagy menücímke hiányzik, vagy fölösleges van benne

- **Tünet.**

  Claude azt írja, hogy az új nyelv kezdőlapjához vagy menüjéhez nem stimmel a fordítás: szöveg vagy címke hiányzik, vagy olyat küldött, amit az eszköz nem ír.

- **Hibakód.** `untranslated-fields`, `unknown-fields`, `missing-labels`, `unknown-labels`
- **Hol.** Claude új nyelvet előkészítő eszköze (`studio_prepare_site_language`): a válasz `error` mezőjében áll a kód, mellette a `message` és a `nextStep`.
- **Ok.** Az előkészítés csak teljes fordítást fogad el, mert a kezdőlap egy lépésben, publikáltként kerül a tárba. Minden lefordítható szöveg és minden menüpont címkéje kell. Linkcímet, képmezőt, beágyazási címet és zárt választékú mezőt az eszköz nem ír, ezek az alapnyelvé maradnak. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A válasz `rejected`, `missingLabels` vagy `unknownLabels` mezője felsorolja, mi hiányzik vagy mi fölösleges.
- **Javítás.** Claude olvassa be újra a kezdőlapot (get_page_layout) és a menüt (get_site_structure), pótolja vagy vegye ki a felsorolt elemeket, és kérjen új tervet.
- **Ki.** Claude, a szerkesztő válaszával
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### M-43 · Nincs hibaüzenet · ezt a nyelvet nem lehet vagy már nem kell előkészíteni

- **Tünet.**

  Claude azt írja, hogy a kért nyelvet a Studio nem tudja előkészíteni, hogy az alapnyelv nem kérhető, vagy hogy a nyelv tartalma már elkészült.

- **Hibakód.** `unsupported-language`, `base-language`, `already-prepared`
- **Hol.** Claude új nyelvet előkészítő eszköze (`studio_prepare_site_language`): a válasz `error` mezőjében áll a kód, mellette a `message` és a `nextStep`.
- **Ok.** A Studio ma a magyart és az angolt ismeri oldalnyelvként, az alapnyelv a fordítás forrása, és egy már előkészített nyelvnél nincs mit írni. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Áttekintés lapja mutatja, ha egy nyelv elő van készítve, és még nincs bekapcsolva.
- **Javítás.** Előkészített nyelvnél a következő lépés a bekapcsolás az oldal kódjában (N-6-tól). Más nyelvhez szólj a Studio szolgáltatójának vagy az oldal üzemeltetőjének.
- **Ki.** Claude, a szerkesztő válaszával
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### M-44 · Nincs hibaüzenet · az új nyelv előkészítéséhez hiányzik a publikálói jog

- **Tünet.**

  Claude azt írja, hogy az új nyelv előkészítéséhez publikálói jog kell.

- **Hibakód.** `no-permission`
- **Hol.** Claude új nyelvet előkészítő eszköze (`studio_prepare_site_language`): a válasz `error` mezőjében áll a kód, mellette a `message` és a `nextStep`.
- **Ok.** Az előkészített kezdőlap a nyelv bekapcsolásakor nyilvános lesz, ezért ugyanaz a jog kell hozzá, mint a publikáláshoz. A connector mögötti szerkesztő szerepköre ezt nem engedi. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A szerepköröket a Studio Szerkesztők listája mutatja.
- **Javítás.** Kérd meg az oldal gazdáját, hogy ő kérje Claude-tól az előkészítést, vagy adjon publikálói jogot.
- **Ki.** az oldal gazdája
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### M-45 · Nincs hibaüzenet · az új nyelv terve elavult, vagy a tár közben változott

- **Tünet.**

  Claude azt írja, hogy a terv elavult, vagy hogy a tár a terv és az írás között megváltozott, és új tervet mutat.

- **Hibakód.** `stale-plan`, `conflict`
- **Hol.** Claude új nyelvet előkészítő eszköze (`studio_prepare_site_language`): a válasz `error` mezőjében áll a kód, mellette a `message` és a `nextStep`.
- **Ok.** A terv óta valaki szerkesztette az alapnyelvi kezdőlapot vagy a menüt, megváltozott a fordítás, vagy más írt a tárba. Elavult a terv akkor is, ha a tájékoztató publikálásához nem a teljes szöveget mutató terv azonosítója érkezett. Semmi nem íródott, és semmi nem lett publikálva.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nézd meg Claude válaszában az új tervet.
- **Javítás.** Olvasd el az új tervet, és ha rendben van, arra mondj igent.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### M-46 · Nincs hibaüzenet · az új nyelv lapja nem megy át a publikálás ellenőrzésein

- **Tünet.**

  Claude azt írja, hogy az új nyelv kezdőlapja vagy adatkezelési tájékoztatója nem írható ki, és megnevezi az ellenőrzést: túl hosszú szöveg, helykitöltő, szövegszabály, hiányzó SEO-mező, hiányzó adatkezelési link, a hírlevél állapota vagy a lap szerkezete.

- **Hibakód.** `publish-gate`
- **Hol.** Claude új nyelvet előkészítő eszköze (`studio_prepare_site_language`): a válasz `error` mezőjében áll a kód, mellette a `message` és a `nextStep`.
- **Ok.** Az új nyelv lapja publikáltként kerül a tárba, ezért ugyanazokon az ellenőrzéseken megy át, mint bármelyik lap publikálása, és itt nincs felülbírálás. Ha az alapnyelvi lapot korábban felülbírálással publikálták (űrlap adatkezelési link nélkül, helykitöltő szöveg), az új nyelven ez megállítja. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A válasz `gate` mezője megnevezi az ellenőrzést, a `gateFindings` a mezőt és a szabályt.
- **Javítás.** Claude javítsa a megnevezett fordítást, és kérjen új tervet. Hiányzó adatkezelési linket vagy helykitöltőt az alapnyelvi lapon kell rendbe tenni és publikálni, utána jöhet az új terv.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### M-47 · Nincs hibaüzenet · az adatkezelési tájékoztató nem készül el az új nyelven

- **Tünet.**

  Claude azt írja, hogy a megnevezett adatkezelési tájékoztatót az új nyelven nem tudja megírni vagy publikálni, és megmondja, miért.

- **Hibakód.** `privacy-page-not-expected`, `privacy-page-own-wording`, `privacy-page-over-limit`, `privacy-page-fallback`
- **Hol.** Claude új nyelvet előkészítő eszköze (`studio_prepare_site_language`): a válasz `error` mezőjében áll a kód, mellette a `message` és a `nextStep`.
- **Ok.** `privacy-page-not-expected`: a lap nem a kezdőlap űrlapjának vagy feliratkozásának adatkezelési lapja, már van változata, vagy publikáláskor nincs rejtett változata. `privacy-page-own-wording`: a tájékoztató a cég saját megfogalmazása, vagy a cégadatok a készítése óta változtak; ilyet az eszköz nem ír meg más nyelven, mert jogi szöveget csak a Studio sablonjából ad. `privacy-page-over-limit`: a sablon szövege az új nyelven nem fér el a mezőkorlátokban. `privacy-page-fallback`: az új nyelven más blokkszerkezetet kapna, mint az alapnyelvi lap. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A válasz `pages` mezője megnevezi a lapokat.
- **Javítás.** Saját megfogalmazású tájékoztatónál a cég saját szövege kerüljön fel az új nyelven a lap nyelvi változataként a Studióban, a nyelv bekapcsolása után, és ott publikáld. Túl hosszú szövegnél rövidítsd az érintett cégadatot (set_company_details), és kérj új tervet. A többi esetben a lap változata a bekapcsolás után a Studióban készül el.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

### M-48 · Nincs hibaüzenet · a rejtett tájékoztatót már a Studio publikálása teszi közzé

- **Tünet.**

  Claude azt írja, hogy a nyelv már be van kapcsolva, ezért az előkészítő eszköz a rejtett adatkezelési tájékoztatót már nem publikálja.

- **Hibakód.** `language-already-on`
- **Hol.** Claude új nyelvet előkészítő eszköze (`studio_prepare_site_language`): a válasz `error` mezőjében áll a kód, mellette a `message` és a `nextStep`.
- **Ok.** Az eszköz publikáló módja addig él, amíg a nyelv nincs bekapcsolva. Bekapcsolás után a tájékoztató az új nyelv rendes, rejtett lapja, és úgy kerül ki, mint bármelyik lap. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio laplistája az új nyelven rejtettként mutatja a tájékoztatót.
- **Javítás.** Nyisd meg a lapot az új nyelven a Studióban, olvasd végig, és publikáld.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a második nyelv előkészítése óta (a v0.14.76 utáni kiadás)

## A Studio paneljének műveletei (hibakódok)

### U-1 · Nincs hibaüzenet · az élesítést egy ellenőrzés blokkolja

- **Tünet.**

  A Studio Élesítés panelje nem élesít, és felsorolja a blokkoló találatokat.

- **Hibakód.** `blokkolva`
- **Hol.** A Studio Élesítés panelje, az „Élesítem az oldalt” gomb.
- **Ok.** Az oldal egy élesítés előtti ellenőrzésen elbukott (lásd az L-csoportot). Az élesítés nem futott le, semmi nem változott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Az Élesítés panel sorolja a találatokat.
- **Javítás.** Javítsd a blokkoló találatokat az L-csoport bejegyzései szerint, és nyomd meg újra a gombot.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** az Élesítés panel óta

### U-2 · Nincs hibaüzenet · a cégadat-javaslat közben megváltozott

- **Tünet.**

  A Studio azt írja, hogy a cégadat-javaslat azóta megváltozott, hogy megnézted, és nem alkalmazta.

- **Hibakód.** `javaslat_valtozott`
- **Hol.** A Studio Cégadatok panelje, egy javaslat elfogadása vagy elvetése.
- **Ok.** Amíg a javaslatot nézted, Claude vagy egy másik szerkesztő módosította. A Studio nem alkalmaz olyat, amit nem láttál.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Frissítsd a panelt: a friss javaslat jelenik meg.
- **Javítás.** Nézd át a friss javaslatot, és döntsd el újra.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a cégadat-javaslatok óta

### U-3 · Nincs hibaüzenet · a meghívást csak admin indíthatja

- **Tünet.**

  A Studio azt írja, hogy szerkesztőt csak admin hívhat meg, és nem készült link.

- **Hibakód.** `not_allowed`
- **Hol.** A Studio Szerkesztők része: a meghívó link készítése, az „Új link” vagy a „Visszavonás…” gomb.
- **Ok.** A belépett szerkesztő nem admin, vagy a kérés nem a Studio paneljéből jött, hanem Claude-tól. Meghívót csak a panelben, admin készíthet, mert a link belépést ad. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nézd meg, ki van belépve a Studióba, és milyen szerepe van.
- **Javítás.** Kérd meg az oldal egyik adminját, hogy ő hívja meg a kollégát.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a kolléga meghívása óta

### U-4 · Nincs hibaüzenet · a meghívó adatai hibásak

- **Tünet.**

  A Studio azt írja, hogy a név, az e-mail-cím vagy a szerep nem jó, és nem készült link.

- **Hibakód.** `invalid_name`, `invalid_email`, `invalid_role`
- **Hol.** A Studio Szerkesztők része: a meghívó link készítése, az „Új link” vagy a „Visszavonás…” gomb.
- **Ok.** A név üres vagy túl hosszú, az e-mail-cím nem cím alakú, vagy a szerep nem a négy közül való. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A panel megnevezi, melyik mező a hibás.
- **Javítás.** Javítsd a mezőt, és nyomd meg újra a gombot.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a kolléga meghívása óta

### U-5 · Nincs hibaüzenet · ezzel a címmel már van szerkesztő

- **Tünet.**

  A Studio azt írja, hogy ezzel az e-mail-címmel már van szerkesztő, és nem készült új meghívó.

- **Hibakód.** `editor_exists`
- **Hol.** A Studio Szerkesztők része: a meghívó link készítése, az „Új link” vagy a „Visszavonás…” gomb.
- **Ok.** A kolléga már aktív szerkesztő, vagy korábban visszavonták a hozzáférését. Egy visszavont szerkesztőt a panel nem hív meg újra. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Keresd meg a címet a szerkesztők listájában, és nézd meg az állapotát.
- **Javítás.** Aktív szerkesztőnek nem kell meghívó. Egy visszavont szerkesztő visszaállítását a Studio szolgáltatója végzi.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a kolléga meghívása óta

### U-6 · Nincs hibaüzenet · ennek a szerkesztőnek nincs nyitott meghívója

- **Tünet.**

  A Studio azt írja, hogy a szerkesztő nem található, vagy már nem meghívott állapotú.

- **Hibakód.** `not_invited`, `unknown_editor`
- **Hol.** A Studio Szerkesztők része: a meghívó link készítése, az „Új link” vagy a „Visszavonás…” gomb.
- **Ok.** Közben a kolléga beváltotta a meghívót, vagy egy másik admin visszavonta. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Frissítsd a panelt: a lista a mai állapotot mutatja.
- **Javítás.** Ha a kolléga már aktív, nincs teendő. Ha visszavonták, az U-5 szerint járj el.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a kolléga meghívása óta

### U-7 · Nincs hibaüzenet · az utolsó admin nem vonható vissza

- **Tünet.**

  A Studio azt írja, hogy az oldal utolsó aktív adminját nem lehet visszavonni.

- **Hibakód.** `last_active_admin`
- **Hol.** A Studio Szerkesztők része: a meghívó link készítése, az „Új link” vagy a „Visszavonás…” gomb.
- **Ok.** Az oldalnak mindig kell egy admin, különben senki nem kezelhetné a szerkesztőket. Semmi nem változott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nézd meg a listában, van-e másik aktív admin.
- **Javítás.** Kérd meg a Studio szolgáltatóját, hogy vegyen fel egy másik admint, és amikor az belépett, utána vond vissza a régit.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a kolléga meghívása óta

### U-8 · Nincs hibaüzenet · túl sok a nyitott meghívó

- **Tünet.**

  A Studio azt írja, hogy túl sok a nyitott meghívó, és nem készült új link.

- **Hibakód.** `too_many_invitations`
- **Hol.** A Studio Szerkesztők része: a meghívó link készítése, az „Új link” vagy a „Visszavonás…” gomb.
- **Ok.** Egy oldalon egyszerre legfeljebb 20 meghívott, még be nem lépett szerkesztő lehet. A lejárt meghívó is beleszámít, magától nem szabadul fel a helye. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nézd meg a listában a meghívott, még nem belépett szerkesztőket.
- **Javítás.** A „Visszavonás…” gombbal vond vissza azokat a meghívókat, amelyekre már nincs szükség, a lejártakat is, és próbáld újra.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a kolléga meghívása óta

### U-9 · Nincs hibaüzenet · admint a panelről nem lehet meghívni

- **Tünet.**

  A Studio azt írja, hogy admin meghívó linkje a panelről nem készül.

- **Hibakód.** `admin_not_from_pane`
- **Hol.** A Studio Szerkesztők része: a meghívó link készítése admin szereppel, vagy az „Új link” egy meghívott admin során.
- **Ok.** Az admin link teljes hozzáférést ad, a szerkesztők kezelését is. A panelt a Claude is kezelheti, ezért ilyen link nem a panelről készül. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nézd meg, milyen szerepet választottál, vagy melyik sor „Új link” gombját nyomtad meg.
- **Javítás.** Szerkesztőt, publikálót vagy olvasót a panelről is meghívhatsz. Egy második admint a Studio szolgáltatója vesz fel.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a kolléga meghívása óta

### U-10 · Nincs hibaüzenet · a jelszó nem egyezik, link nem készült

- **Tünet.**

  A Studio azt írja, hogy a jelszó nem egyezik, és nem készült meghívó link.

- **Hibakód.** `wrong_password`
- **Hol.** A Studio Szerkesztők része: a meghívó link vagy az „Új link” megerősítése a saját jelszavaddal.
- **Ok.** Meghívó link csak a belépett admin saját jelszavával készül, mert a panelt a Claude is kezelheti. Néhány rossz próba után a Studio pár percig minden próbát elutasít, a helyeset is. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nézd meg, hogy a saját belépési jelszavadat írtad-e be, és nem a kollégáét.
- **Javítás.** Írd be újra a saját jelszavadat. Ha többször elrontottad, várj öt percet, és próbáld újra.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a meghívó jelszavas megerősítése óta

### U-11 · Nincs hibaüzenet · nincs jelszavad, link nem készült

- **Tünet.**

  A Studio azt írja, hogy neked még nincs jelszavad, ezért meghívó link nem készülhet.

- **Hibakód.** `password_required`
- **Hol.** A Studio Szerkesztők része: a meghívó link vagy az „Új link” megerősítése.
- **Ok.** Meghívó link csak jelszóval készül, és te eddig belépő linkkel léptél be, jelszót nem állítottál. Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nézd meg, hogy a belépőlapon jelszóval is be tudsz-e lépni.
- **Javítás.** Kérd meg a Studio szolgáltatóját, hogy állítson be neked jelszót, és utána próbáld újra.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a meghívó jelszavas megerősítése óta

### U-12 · Nincs hibaüzenet · az automatikus csatlakozás beállítását a Studio nem fogadta el

- **Tünet.**

  A Studio azt írja, hogy a kibocsátó-cím nem jó, túl sok a szervezet, nincs rögzített nyilvános cím, nincs mit menteni, vagy hogy bekapcsolni és szervezetet felvenni a Studio panelben lehet, és a beállítás nem változott.

- **Hibakód.** `invalid_issuer`, `too_many_issuers`, `no_pinned_origin`, `nothing_to_change`, `needs_pane`
- **Hol.** A Studio Szerkesztők része: az Automatikus csatlakozás sor, adminnak.
- **Ok.** Csak Claude-kibocsátó cím fogadható el (https://identity.anthropic.com/issuers/ és egy azonosító), legfeljebb öt, és bekapcsolni csak akkor lehet, ha a Studio nyilvános címe rögzítve van. A Claude-ból hívott eszköz csak kikapcsolni vagy szervezetet kivenni tud (`needs_pane`). Semmi nem íródott.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Másold ki újra a kibocsátó-címet a Claude szervezeti beállításaiból, és nézd meg, hogy soronként egy cím áll-e a mezőben.
- **Javítás.** Javítsd a címet, és nyomd meg újra a Mentés gombot. Bekapcsolni és szervezetet felvenni az Automatikus csatlakozás sorban lehet, nem a Claude-ból. Ha a rögzített cím hiányzik, az oldal üzemeltetője állítsa be a STUDIO_PUBLIC_ORIGIN értékét.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** az automatikus csatlakozás óta

## Belépés és meghívó (hibakódok)

### J-1 · Nincs hibaüzenet · a belépési link nem használható

- **Tünet.**

  > A link nem tartalmaz belépési tokent. Kérj újat lent.
  >
  > Ez a belépési link nem érvényes — lejárt, vagy már felhasználtad. Kérj újat lent.

- **Üzenetkulcs.** `studio.signIn.error.hianyzo-token`, `studio.signIn.error.ervenytelen-link`
- **Hibakód.** `hianyzo-token`, `ervenytelen-link`
- **Hol.** A Studio belépőlapja (`/studio/belepes`): a kódot az átirányítás `hiba` paramétere viszi, a lap mondatot mutat belőle.
- **Ok.** A linkből hiányzik a belépési token, vagy a link lejárt, illetve már felhasználták: egy link egyszer és rövid ideig érvényes.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nincs mit ellenőrizni: a link nem újrahasználható.
- **Javítás.** Kérj új linket a belépőlapon, és azt nyisd meg, lehetőleg ugyanabban a böngészőben.
- **Ki.** a belépő személy
- **Mióta / javítva.** a Studio belépőlapja óta

### J-2 · Nincs hibaüzenet · a megadott adatokkal nem lehet belépni

- **Tünet.**

  > A megadott adatokkal nem tudunk beléptetni. Nézd meg a címet és a jelszót, vagy kérj lent belépési linket.

- **Üzenetkulcs.** `studio.signIn.error.nincs-belepes`
- **Hibakód.** `nincs-belepes`
- **Hol.** A Studio belépőlapja (`/studio/belepes`): a kódot az átirányítás `hiba` paramétere viszi, a lap mondatot mutat belőle.
- **Ok.** Négy okot fed szándékosan: ismeretlen cím, visszavont hozzáférés, a szerkesztőnek nincs jelszava, vagy rossz jelszó. Ha a lap megkülönböztetné őket, kiderülne belőle, kinek van hozzáférése.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Az oldal gazdája a tartalom-tár klónjában megnézheti a cím állapotát: `jq -r '.editors[] | [.email, .status] | @tsv' editors.json`.
- **Javítás.** Ellenőrizd a címet és a jelszót. Ha nem tudod a jelszót, vagy a hozzáférésed visszavonták, kérj új meghívót az oldal gazdájától.
- **Ki.** a belépő személy; ha nem segít, az oldal gazdája
- **Mióta / javítva.** a jelszavas belépés óta

### J-3 · Nincs hibaüzenet · hiányzik a cím vagy a jelszó

- **Tünet.**

  > Add meg a címet és a jelszót is.

- **Üzenetkulcs.** `studio.signIn.error.hianyzo-mezo`
- **Hibakód.** `hianyzo-mezo`
- **Hol.** A Studio belépőlapja (`/studio/belepes`): a kódot az átirányítás `hiba` paramétere viszi, a lap mondatot mutat belőle.
- **Ok.** A belépőlap űrlapja üres mezővel ment el.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nincs mit ellenőrizni.
- **Javítás.** Töltsd ki mindkét mezőt, és lépj be újra.
- **Ki.** a belépő személy
- **Mióta / javítva.** a jelszavas belépés óta

### J-4 · Nincs hibaüzenet · a meghívó link nem érvényes

- **Tünet.**

  > A meghívó-link érvénytelen vagy lejárt — kérj újat.

- **Üzenetkulcs.** `studio.invite.error.ervenytelen`
- **Hibakód.** `ervenytelen`
- **Hol.** A meghívó lapja (a meghívó linkje): a kódot az átirányítás `hiba` paramétere viszi.
- **Ok.** A meghívó ismeretlen, lejárt, már felhasználták, vagy a linkje hibás. Szándékosan egy kód fedi mindet.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Az oldal gazdája a tartalom-tár klónjában megnézheti a szerkesztő állapotát: `jq -r '.editors[] | [.email, .status] | @tsv' editors.json`.
- **Javítás.** Kérj új meghívót az oldal gazdájától (`studio:admin -- invite-editor`).
- **Ki.** a meghívott személy és az oldal gazdája
- **Mióta / javítva.** a meghívók óta

### J-5 · Nincs hibaüzenet · a választott jelszó nem fogadható el

- **Tünet.**

  > Add meg a jelszót mindkét mezőben.
  >
  > A két jelszó nem egyezik.
  >
  > A jelszó nem felel meg a lenti szabályoknak.

- **Üzenetkulcs.** `studio.invite.error.hianyzo-mezo`, `studio.invite.error.nem-egyezik`, `studio.invite.error.gyenge-jelszo`
- **Hibakód.** `hianyzo-mezo`, `nem-egyezik`, `gyenge-jelszo`
- **Hol.** A meghívó lapja (a meghívó linkje): a kódot az átirányítás `hiba` paramétere viszi.
- **Ok.** A jelszó egyik mezője üres, a két mező nem egyezik, vagy a jelszó nem felel meg a lapon írt szabályoknak.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nincs mit ellenőrizni: a lap alatta sorolja a szabályokat.
- **Javítás.** Írd be ugyanazt a szabályoknak megfelelő jelszót mindkét mezőbe.
- **Ki.** a meghívott személy
- **Mióta / javítva.** a meghívók óta

### J-6 · Nincs hibaüzenet · túl sok próbálkozás

- **Tünet.**

  > Túl sok próbálkozás — várj néhány percet, és próbáld újra.

- **Üzenetkulcs.** `studio.invite.error.tul-sok`
- **Hibakód.** `tul-sok`
- **Hol.** A meghívó lapja (a meghívó linkje): a kódot az átirányítás `hiba` paramétere viszi.
- **Ok.** A Studio fékezi a sűrű próbálkozást, hogy a meghívó linkjét ne lehessen végigpróbálgatni.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nincs mit ellenőrizni: a fék magától felenged.
- **Javítás.** Várj néhány percet, és próbáld újra.
- **Ki.** a meghívott személy
- **Mióta / javítva.** a meghívók óta

### J-7 · Nincs hibaüzenet · a link érvényes volt, de a böngésző nem tartotta meg a belépést

- **Tünet.**

  > A link érvényes volt, de ez a böngésző nem tartotta meg a belépést. Írd be lent a címedet és a levélben kapott kódot, vagy engedélyezd a sütiket ennél az oldalnál, és nyisd meg újra a linket.

- **Üzenetkulcs.** `studio.signIn.error.session-not-kept`
- **Hibakód.** `session-not-kept`
- **Hol.** A Studio belépőlapja (`/studio/belepes`): a kódot az átirányítás `hiba` paramétere viszi, a lap mondatot mutat belőle.
- **Ok.** A Studio beváltotta a linket és beállította a belépési sütit, de a következő kérésnél a böngésző nem küldte vissza. Gyakori ok: a böngésző letiltja a sütiket ennél az oldalnál, vagy a link egy levelezőprogram vagy a Claude előnézet beépített böngészőjében nyílt meg, nem ott, ahol belépnél.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Nézd meg a böngésző süti-beállítását ennél az oldalnál.
- **Javítás.** Írd be a belépőlapon a címedet és a levélben kapott kódot, abban a böngészőben, ahol dolgoznál. Vagy engedélyezd a sütiket, és nyisd meg újra a linket.
- **Ki.** a belépő személy
- **Mióta / javítva.** a belépési kód óta

### J-8 · Nincs hibaüzenet · a címmel és a kóddal nem lehet belépni

- **Tünet.**

  > Ezzel a címmel és kóddal nem tudunk beléptetni. A kód 10 percig él, és egyszer használható. Ha lejárt, kérj új linket.

- **Üzenetkulcs.** `studio.signIn.error.invalid-code`
- **Hibakód.** `invalid-code`
- **Hol.** A Studio belépőlapja (`/studio/belepes`): a kódot az átirányítás `hiba` paramétere viszi, a lap mondatot mutat belőle.
- **Ok.** Egy kód fedi szándékosan az összes okot: ismeretlen cím, visszavont hozzáférés, elgépelt, tíz percnél régebbi vagy már felhasznált kód, illetve túl sok próbálkozás. Ha a lap megkülönböztetné őket, kiderülne belőle, kinek van hozzáférése.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Ellenőrizd, hogy a legutóbbi levél kódját írtad-e be, ugyanazzal a címmel, amelyre a levél jött.
- **Javítás.** Kérj új linket a belépőlapon, és a friss levél kódját írd be. Ha többször sem megy, várj néhány percet.
- **Ki.** a belépő személy
- **Mióta / javítva.** a belépési kód óta

## A mag frissítése és a v0.14-es átnevezés

### F-1 · Exit 1 · a frissítő merge ütközik, és a git „deleted by them" sorokat ír

- **Tünet.**

  `CONFLICT (modify/delete): src/tenant/bovitmenyek.ts deleted in v0.14.0 and modified in HEAD. Version HEAD of src/tenant/bovitmenyek.ts left in tree.`

  Ugyanez jöhet a `messages/berlo/hu.json`-re és a bérlő-réteg többi fájljára is.

- **Hol.** A bérlő-tár klónjában, a mag v0.14-es (vagy későbbi) tagjére futtatott `git merge` közben. A tárolt bérlőknél a frissítést végző walk magától így oldja meg, annak nem kell ezzel a bejegyzéssel foglalkoznia.
- **Ok.** A v0.14.0 átnevezi a bérlő-réteg mintafájljait (`src/tenant/bovitmenyek.ts` → `src/tenant/extensions.ts`, `messages/berlo/` → `messages/tenant/`). A régi úton a te saját tartalmad áll, és a kiadás ezt az utat törli, ezért a git ütközést jelez: az egyik oldal törölt, a tiéd módosított. A tartalom a tiéd, ezért a tiéd marad; az új útra a migráció viszi át. A merge ezt átnevezés-felismerés nélkül futtatja (`-s recursive -X no-renames`), mert a felismeréssel a git csendben, ütközés nélkül a minta tartalmát tehetné az új útra, és a saját tartalmad elveszne a frissítésből.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `git status`: az ütköző utak „deleted by them" felirattal állnak, és a fájlok a lemezen a saját tartalmadat viszik.
- **Javítás.** Futtasd a merge-t átnevezés-felismerés nélkül: `git merge -s recursive -X no-renames <tag>`. Minden „deleted by them" ütközésnél maradjon a saját fájlod: `git add <fájl>`. Másfajta ütközést a megszokott módon oldj meg, aztán zárd le a merge-t (`git commit`). Utána futtasd a `npm run tenant:migrate-names` parancsot, nézd át, amit írt (`git diff`), commitold, és futtass egy `npm run check`-et.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.14.0 (a bérlői nevek angolra váltása)

### F-2 · Exit 1 · a kapu azt írja, a tár még a régi magyar bérlői neveket használja

- **Tünet.**

  ERROR EX0 src/tenant/bovitmenyek.ts: this tree still uses the old (Hungarian) tenant names: run `npm run tenant:migrate-names`, review and commit its changes, then run this gate again

  Ugyanezt a `npm run check` is kiírja, mert a `check:extensions` benne van a sorban.

- **Hol.** A bérlő-tárban, a `npm run check:extensions` vagy a `npm run check` kimenetében, a v0.14-es mag-kiadás beérkezése után.
- **Ok.** A v0.14 a bérlői bővítés szerződését angol nevekre váltotta: a manifest `src/tenant/extensions.ts`, a mappák, az npm parancsok és az `ownership.json` újak. A tárban még áll fájl a régi magyar úton — általában a merge-nél megtartott saját fájlod, vagy egy tár, ahol a migráció még nem futott. A kapu szándékosan már az első, csak a fájlrendszert néző ellenőrzéskor leáll, hogy ne az új, üres minta-manifesten ellenőrizzön.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** `ls src/tenant/bovitmenyek.ts src/tenant/extensions.ts`: mindkettő megvan — a régi úton a tiéd, az újon a kiadás üres mintája.
- **Javítás.** Futasd le a `npm run tenant:migrate-names` parancsot, ahogy a hibaüzenet mondja. Nézd át, amit írt (`git diff`), commitold, és futtasd újra a kaput. A parancs szennyezett tárra nem fut: elől commitold, ami nála van. Ha még a merge előtt jársz (F-1), akkor csak annak lépései után futtasd.
- **Ki.** a gépnél ülő személy, Claude segítségével
- **Mióta / javítva.** v0.14.0 (a bérlői nevek angolra váltása)

## Élesítés a Studióban: az ellenőrzés találatai

### L-1 · Blokkolja az élesítést · nincs közzétett főoldal

- **Tünet.**

  > Nincs közzétett főoldal. Tedd közzé a főoldalt a Studióban.

- **Üzenetkulcs.** `studio.golive.findings.nincs_fooldal`
- **Hol.** A Studio Élesítés panelje és gombja; a Claude `request_go_live` eszközének válasza is.
- **Ok.** Az alapnyelv főoldala nincs közzétéve; élesítés után a látogató üres oldalt kapna.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje felsorolja a megtalált helyeket.
- **Javítás.** Tedd közzé a főoldalt a Studióban, aztán élesíts.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a Studio élesítési ellenőrzése óta (v0.11.0 előtt)

### L-2 · Blokkolja az élesítést · mintaszöveg közzétett lapon

- **Tünet.**

  > Közzétett lapon mintaszöveg („MINTA:”) maradt. A lap neve után a mező is ott áll, például a seo.title a lap keresőben látszó címe. A seo.title és a seo.description a lap SEO fülén van: nyisd meg a lapot a Lapok között, és válaszd a SEO fület; a többi mező a lap szerkesztőjében, a blokkjánál van. Írd át, és tedd közzé újra.

- **Üzenetkulcs.** `studio.golive.findings.minta_lapon`
- **Hol.** A Studio Élesítés panelje és gombja; a Claude `request_go_live` eszközének válasza is.
- **Ok.** Egy közzétett lapon „MINTA:” kezdetű szöveg maradt a minta-tartalomból.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje felsorolja a megtalált helyeket.
- **Javítás.** Írd át a mintaszöveget a megnevezett lapok megnevezett mezőiben, és tedd közzé újra. A seo.title és a seo.description a lap keresőben látszó címe és leírása: ezek a lap szövegének átírása után is mintán maradhatnak.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a Studio élesítési ellenőrzése óta (v0.11.0 előtt)

### L-3 · Blokkolja az élesítést · kitöltendő helyőrző közzétett lapon

- **Tünet.**

  > Közzétett lapon kitöltendő helyőrző („[KITÖLTENDŐ…]”) maradt. Írd be a valódi adatot, és tedd közzé újra.

- **Üzenetkulcs.** `studio.golive.findings.placeholder_on_page`
- **Hol.** A Studio Élesítés panelje és gombja; a Claude `request_go_live` eszközének válasza is.
- **Ok.** Egy közzétett lapon „[KITÖLTENDŐ…]” helyőrző maradt, ahová valódi adat kell (például egy cím vagy egy név).
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje felsorolja a megtalált helyeket.
- **Javítás.** Írd be a valódi adatot a megnevezett lapokon, és tedd közzé újra.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a Studio élesítési ellenőrzése óta (v0.11.0 előtt)

### L-4 · Blokkolja az élesítést · mintaszöveg a menüben

- **Tünet.**

  > A menüben mintaszöveg („MINTA:”) maradt. Javítsd a Menü fülön.

- **Üzenetkulcs.** `studio.golive.findings.minta_menuben`
- **Hol.** A Studio Élesítés panelje és gombja; a Claude `request_go_live` eszközének válasza is.
- **Ok.** A menü egy pontja „MINTA:” kezdetű szöveget visel.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje felsorolja a megtalált helyeket.
- **Javítás.** Javítsd a Menü fülön, és mentsd a menüt.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a Studio élesítési ellenőrzése óta (v0.11.0 előtt)

### L-5 · Blokkolja az élesítést · halott belső link

- **Tünet.**

  > Van belső link vagy gomb, amelyik nem létező, rejtett vagy archivált lapra, vagy hiányzó kapcsolat-szakaszra visz. Javítsd a linket, vagy tedd közzé a céllapot.

- **Üzenetkulcs.** `studio.golive.findings.halott_link`
- **Hol.** A Studio Élesítés panelje és gombja; a Claude `request_go_live` eszközének válasza is.
- **Ok.** Egy belső link vagy gomb nem létező, rejtett vagy archivált lapra, vagy hiányzó kapcsolat-szakaszra visz.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje felsorolja a megtalált helyeket.
- **Javítás.** Javítsd a linket, vagy tedd közzé a céllapot.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a Studio élesítési ellenőrzése óta (v0.11.0 előtt)

### L-6 · Blokkolja az élesítést · nincs elérhetőség

- **Tünet.**

  > Nincs megadva telefonszám vagy e-mail cím. Add meg a cégadatoknál.

- **Üzenetkulcs.** `studio.golive.findings.nincs_elerhetoseg`
- **Hol.** A Studio Élesítés panelje és gombja; a Claude `request_go_live` eszközének válasza is.
- **Ok.** A cégadatoknál nincs se telefonszám, se e-mail cím.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje felsorolja a megtalált helyeket.
- **Javítás.** Add meg legalább az egyiket a Cégadatok fülön.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a Studio élesítési ellenőrzése óta (v0.11.0 előtt)

### L-7 · Blokkolja az élesítést · mintaszöveg a cégadatokban

- **Tünet.**

  > A cégadatok között még mintaszöveg van. Add meg a megnevezett mezőket a Cégadatok fülön, vagy kérd meg rá Claude-ot. Ha nincs nyilvános telefonszám, Claude üresen menti el, és az oldalon nem lesz telefon. Az adószámot csak cég vagy vállalkozás esetén kell megadni. Ha nincs adószám, jelöld be a Cégadatok fülön a „Nincs adószám” négyzetet, vagy mondd meg Claude-nak.

- **Üzenetkulcs.** `studio.golive.findings.minta_cegadatban`
- **Hol.** A Studio Élesítés panelje és gombja; a Claude `request_go_live` eszközének válasza is.
- **Ok.** A cégadatok egy mezője még a minta értékét viseli. Egy üres Studio-mező az oldal saját fájljának (`src/tenant/org.ts`) értékére esik vissza, ezért ha ott „MINTA:” áll (például a telefonszámnál vagy az adószámnál), a Studióban hiába törlöd.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje felsorolja a megtalált helyeket.
- **Javítás.** Add meg a megnevezett mezőket a Cégadatok fülön, vagy kérd meg rá Claude-ot. Ha nincs adószám, jelöld be ott a „Nincs adószám” négyzetet. Ha a mező a Studióban üres, és a találat mégis marad: saját telepítésnél írd át vagy ürítsd ki a mezőt az `src/tenant/org.ts` fájlban (vagy futtasd újra a setup `site` lépését a helyes adatokkal), commitold, és töltsd fel a main és a dev ágat; szolgáltatónál futó oldalnál szólj az üzemeltetőnek.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a Studio élesítési ellenőrzése óta (v0.11.0 előtt)

### L-8 · Blokkolja az élesítést · mintaszöveg a cikkek keretében

- **Tünet.**

  > A cikkek keretében mintaszöveg maradt. Írd át a megnevezett mezőket az src/tenant/cikk-keret.ts fájlban, vagy kérd meg rá Claude-ot, aztán töltsd fel újra az oldalt.
  >
  > A cikkek keretében mintaszöveg maradt. Ezt a Studióban nem tudod átírni, ezért szólj az üzemeltetőnek, ő kicseréli.

- **Üzenetkulcs.** `studio.golive.findings.minta_cikk_keretben`
- **Hol.** A Studio Élesítés panelje és gombja; a Claude `request_go_live` eszközének válasza is.
- **Ok.** A cikkek kerete (a cikkoldal szerzői és kapcsolódó részei) a minta-oldal „MINTA:” szövegét viseli. Saját telepítésnél ez a `src/tenant/cikk-keret.ts` fájlban van, amit a Studio nem ír; szolgáltatónál futó oldalnál az üzemeltető cseréli. Az érintetlen mintájú kapcsolódó doboz és cégsor nem jelenik meg a cikken, és nem is blokkol.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje felsorolja a megtalált helyeket.
- **Javítás.** Saját telepítésnél: írd át a megnevezett mezőket az `src/tenant/cikk-keret.ts` fájlban (vagy kérd meg rá Claude-ot), commitold, és töltsd fel a main és a dev ágat; aztán élesíts. Szolgáltatónál: szólj az üzemeltetőnek.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** v0.11.0

### L-9 · Tanács · csak piszkozatban lévő lapok (tanács)

- **Tünet.**

  > Ezek a lapok még csak piszkozatban vannak, a látogató nem látja őket.

- **Üzenetkulcs.** `studio.golive.findings.csak_piszkozat`
- **Hol.** A Studio Élesítés panelje és gombja; a Claude `request_go_live` eszközének válasza is.
- **Ok.** Egy lap piszkozata megvan, de még soha nem tették közzé; a látogató nem látja. Ez nem akadályozza az élesítést.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje felsorolja a megtalált helyeket.
- **Javítás.** Ha a lapnak látszania kell, tedd közzé.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a Studio élesítési ellenőrzése óta (v0.11.0 előtt)

### L-10 · Tanács · nincs rövid leírás a cégről (tanács)

- **Tünet.**

  > Nincs rövid leírás a cégről. A keresők és az AI-asszisztensek ebből mutatják be a céget.

- **Üzenetkulcs.** `studio.golive.findings.nincs_leiras`
- **Hol.** A Studio Élesítés panelje és gombja; a Claude `request_go_live` eszközének válasza is.
- **Ok.** A cégadatoknál nincs rövid leírás. A keresők és az AI-asszisztensek ebből mutatják be a céget. Ez nem akadályozza az élesítést.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje felsorolja a megtalált helyeket.
- **Javítás.** Írj rövid leírást a Cégadatok fülön, vagy kérd meg rá Claude-ot.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** a Studio élesítési ellenőrzése óta (v0.11.0 előtt)

### L-11 · Tanács · Kapcsolat menüpont a fejléc Kapcsolat gombja mellett (tanács)

- **Tünet.**

  > A menü felső szintjén van egy menüpont, amelyik a Kapcsolat lapra vagy a kapcsolat-szakaszra visz. Ha a fejlécben Kapcsolat gomb is van, a Kapcsolat kétszer látszik. Vedd ki ezt a menüpontot a Menü fülön, vagy kérd meg rá Claude-ot.

- **Üzenetkulcs.** `studio.golive.findings.contact_twice_in_menu`
- **Hol.** A Studio Élesítés panelje és gombja; a Claude `request_go_live` eszközének válasza is.
- **Ok.** A menü felső szintjén van egy menüpont, amelyik a Kapcsolat lapra, akár annak egy szakaszára, vagy a főoldal kapcsolat-szakaszára visz. A fejléc Kapcsolat gombja ugyanoda visz, így a Kapcsolat kétszer látszik. Ez nem akadályozza az élesítést.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje felsorolja a megtalált helyeket.
- **Javítás.** Vedd ki a menüpontot a felső szintről a Menü fülön, vagy kérd meg rá Claude-ot. A találat a menüfájlt és a menüpont címét nevezi meg.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** v0.14.1

### L-12 · Blokkolja az élesítést · kapcsolati űrlap levélküldés nélkül

- **Tünet.**

  > Egy közzétett lapon kapcsolati űrlap van, de az oldal még nem tud levelet küldeni, ezért a látogató azt látná, hogy az üzenet nem ment el. Kérd meg Claude-ot: „állítsuk be az űrlap levélküldését”, vagy vedd le az űrlapot a megnevezett lapokról, és tedd közzé újra.
  >
  > Egy közzétett lapon kapcsolati űrlap van, de az oldal még nem tud levelet küldeni. Szólj az üzemeltetőnek, vagy vedd le az űrlapot a megnevezett lapokról, és tedd közzé újra.

- **Üzenetkulcs.** `studio.golive.findings.form_without_mail`
- **Hol.** A Studio Élesítés panelje és gombja; a Claude `request_go_live` eszközének válasza is.
- **Ok.** Egy közzétett lapon kapcsolati űrlap van, de a nyilvános oldalon hiányzik a `STUDIO_URLAP_RESEND_KEY`, a `STUDIO_URLAP_CIMZETT` vagy a `STUDIO_URLAP_FELADO` beállítás, ezért az űrlap minden kitöltőnek azt írja, hogy az üzenet nem ment el.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje felsorolja a megtalált helyeket.
- **Javítás.** Saját telepítésnél: kérd meg Claude-ot: „állítsuk be az űrlap levélküldését” (a három sor a Vercel Production környezetébe, saját szerveren a `public.env` fájlba kerül), telepítsd újra, aztán élesíts. Vagy vedd le az űrlapot a lapról, és tedd közzé újra. Szolgáltatónál futó oldalnál szólj az üzemeltetőnek.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** v0.14.17

### L-13 · Tanács · nem tudni, tud-e levelet küldeni az űrlap (tanács)

- **Tünet.**

  > Egy közzétett lapon kapcsolati űrlap van, de nem sikerült megkérdezni az oldaltól, hogy tud-e levelet küldeni. Élesítés után küldj magadnak egy próbaüzenetet az űrlapon.

- **Üzenetkulcs.** `studio.golive.findings.form_mail_unknown`
- **Hol.** A Studio Élesítés panelje és gombja; a Claude `request_go_live` eszközének válasza is.
- **Ok.** Egy közzétett lapon kapcsolati űrlap van, de a Studio nem kapott választ a nyilvános oldaltól (hálózati hiba, vagy a nyilvános oldalon még régebbi kiadás fut). Ez nem akadályozza az élesítést.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje felsorolja a megtalált helyeket.
- **Javítás.** Telepítsd újra a nyilvános oldalt, és élesítés után küldj magadnak egy próbaüzenetet az űrlapon.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** v0.14.17

### L-14 · Blokkolja az élesítést · nincs közzétett Impresszum

- **Tünet.**

  > Nincs közzétett Impresszum. Ha a lap már megvan, nézd át, és tedd közzé. Ha nincs, kérd meg Claude-ot, hogy készítse el a cégadatokból.

- **Üzenetkulcs.** `studio.golive.findings.no_imprint`
- **Hol.** A Studio Élesítés panelje és gombja; a Claude `request_go_live` eszközének válasza is.
- **Ok.** Az oldalon nincs közzétett `impresszum` (vagy `jogi`) lap. Az elektronikus kereskedelemről szóló törvény (Ekertv. 4. §) szerint egy üzleti oldalnak mutatnia kell az üzemeltető nevét, székhelyét, elérhetőségét és a tárhely-szolgáltatóját.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje felsorolja a megtalált helyeket.
- **Javítás.** Ha az Impresszum lap már megvan rejtetten, nézd át, és tedd közzé. Ha nincs, kérd meg Claude-ot, hogy készítse el a cégadatokból (`create_legal_page`). Ha hiányzik egy cégadat, Claude megnevezi. A lábléc linkjét Claude a keret piszkozatába írja: a keretet is tedd közzé, épülő oldalon az élesítés előtt, élő oldalon a lap előtt.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** v0.14.17

### L-15 · Blokkolja az élesítést · űrlap van, adatkezelési tájékoztató nincs

- **Tünet.**

  > Az oldalon űrlap van, de nincs közzétett adatkezelési tájékoztató. Ha a lap már megvan, nézd át, és tedd közzé. Ha nincs, kérd meg Claude-ot, hogy készítse el.

- **Üzenetkulcs.** `studio.golive.findings.no_privacy_notice`
- **Hol.** A Studio Élesítés panelje és gombja; a Claude `request_go_live` eszközének válasza is.
- **Ok.** Egy közzétett lapon kapcsolati űrlap van, de az oldalon nincs közzétett adatkezelési tájékoztató (`adatkezeles`, `adatkezelesi-tajekoztato`, `adatvedelem` vagy `jogi`).
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje felsorolja a megtalált helyeket.
- **Javítás.** Ha a tájékoztató lap már megvan rejtetten, nézd át, és tedd közzé. Ha nincs, kérd meg Claude-ot, hogy készítse el (`create_legal_page`). A keretet is tedd közzé, mert a lábléc linkje abban van, épülő oldalon az élesítés előtt, élő oldalon a lap előtt.
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** v0.14.17

### L-16 · Tanács · a jogi lap nincs a közzétett láblécben (tanács)

- **Tünet.**

  > Ezek a jogi lapok közzé vannak téve, de a közzétett lábléc nem linkel rájuk, ezért a látogató nem éri el őket minden lapról. A link valószínűleg még a keret piszkozatában van: tedd közzé a keretet a Studióban.

- **Üzenetkulcs.** `studio.golive.findings.legal_page_not_in_footer`
- **Hol.** A Studio Élesítés panelje és gombja; a Claude `request_go_live` eszközének válasza is.
- **Ok.** Az Impresszum vagy az adatkezelési tájékoztató közzé van téve, de a közzétett lábléc nem linkel rá, és a menüben sincs. A `create_legal_page` a linket a keret piszkozatába írja, az élesítés pedig a keretet nem teszi közzé. Ez nem akadályozza az élesítést, mert egy oldal saját lábléce kódból is linkelhet.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** A Studio Élesítés panelje felsorolja a megtalált helyeket.
- **Javítás.** Tedd közzé a keretet a Studióban. Ha a lábléc linkje hiányzik a piszkozatból is, kérd meg Claude-ot, hogy tegye be (`set_site_frame_field`, lablec.linkek).
- **Ki.** a Studio szerkesztője, Claude segítségével
- **Mióta / javítva.** v0.14.17

### L-17 · Blokkolja az élesítést · látható lapon vagy cikken piszkozat vár

- **Tünet.**

  > A megnevezett, látható lapokon és cikkeken nem publikált piszkozat vár, ezért a látogató a régebbi változatot látná. Nyisd meg őket, és nyomd meg a Publikálás… gombot, vagy jelöld be alul, hogy a piszkozatok nélkül élesíted az oldalt.

- **Üzenetkulcs.** `studio.golive.findings.draft_waiting`
- **Hol.** A Studio „Indulás” lapja és az „Élesítem az oldalt” gomb.
- **Ok.** Egy látható lapnak vagy cikknek a közzétettnél újabb piszkozata van, és az élesítés azt nem viszi ki.
- **Ellenőrzés (csak olvas, titkot nem ír ki).** Az „Indulás” lap felsorolja az érintett lapokat és cikkeket.
- **Javítás.** Nyisd meg a felsoroltakat, és nyomd meg a Publikálás… gombot. Ha a piszkozat még nem mehet ki, jelöld be alul, hogy a várakozó piszkozatok nélkül élesíted az oldalt.
- **Ki.** a Studio szerkesztője
- **Mióta / javítva.** v0.14.22

---

# Troubleshooting (English)

This is AI+ Studio's troubleshooting guide: every refusal of the self-install steps (`scripts/setup/check-step.mjs`, the `studio-setup` skill) and of the `studio:admin` command, every finding of the Studio's go-live check, the faults of updating the core and of the v0.14 rename, and a few things that look like faults but are not. Each fault has one entry: the symptom verbatim, where it shows, its cause, a read-only check, the fix, who does it, and the release that can show it.

Search for the message's text or its key (Ctrl-F). Every step ends with one JSON line, whose `key` is the entry's message key: `{"step":"vercel","exit":1,"key":"setup.blobRowMissing"}`.

**Rules.**

- The checks never write to GitHub or Vercel. `check-step.mjs <step> --check` updates only the setup's own state file (`.studio-setup/state.json`).
- Never copy a token, a password, an e-mail code or an invitation link into the conversation, an e-mail or a ticket. `gh auth token`, `gh auth status -t` and the Vercel CLI's sign-in files are off limits; the deny rules of the `prereq` step guard them too.
- Exit codes: 0 passed, 1 a problem or a missing tool, 2 a missing or wrong answer or flag, 4 refused on purpose, 130 stopped by the person (the AI+ family's shared codes).
- Running a step again is safe: each step first looks at what is already done.
- If the fix does not help, ask for help with the step's name and the result line. Report a security problem as [SECURITY.md](SECURITY.md) says.

## Contents

- **The command and the answers (exit 2)**: P-1, P-2, P-3, P-4, P-5
- **Start, state and lock**: S-1, S-2, S-3, S-4, S-5, S-6, S-7
- **Prerequisites: the `prereq` step**: E-1, E-2, E-3, E-4, E-5, E-6, E-7, E-8
- **GitHub: sign-in, repositories, author**: G-1, G-2, G-3, G-4, G-5, G-6
- **Vercel: project, protection, deployment**: V-1, V-2, V-3, V-4, V-5, V-6, V-7, V-8, V-9, V-10, V-11
- **Tokens, env rows, webhooks**: K-1, K-2, K-3, K-4, K-5, K-6, K-7, K-8, K-9
- **The `app` step: your own GitHub Apps**: H-1, H-2, H-3, H-4, H-5, H-6
- **Site, content, admin, Claude, go-live**: O-1, O-2, O-3, O-4, O-5, O-6, O-7
- **Updating to a newer release (`update.mjs`, the `studio-update` skill)**: U-1, U-2, U-3, U-4, U-5, U-6, U-7, U-8, U-9
- **The `studio:admin` command: content store, first admin, password**: A-1, A-2, A-3, A-4, A-5, A-6, A-7, A-8, A-9, A-10, A-11, A-12, A-13, A-14, A-15, A-16, A-17, A-18, A-19
- **A second language on the site**: N-1, N-2, N-3, N-4, N-5, N-6, N-7, N-8, N-9, N-10, N-11, N-12, N-13
- **What looks like a fault**: B-1, B-2, B-3, B-4
- **The Studio editor door (error codes)**: D-1, D-2, D-3, D-4, D-5, D-6, D-7, D-8, D-9, D-10, D-11, D-12, D-13, D-14
- **Claude's Studio tools and the Studio API (error codes)**: M-1, M-2, M-3, M-4, M-5, M-6, M-7, M-8, M-9, M-10, M-11, M-12, M-13, M-14, M-15, M-16, M-17, M-18, M-19, M-20, M-21, M-22, M-23, M-24, M-25, M-26, M-27, M-28, M-29, M-30, M-31, M-32, M-33, M-34, M-35, M-36, M-37, M-38, M-39, M-40, M-41, M-42, M-43, M-44, M-45, M-46, M-47, M-48
- **The Studio pane's actions (error codes)**: U-1, U-2, U-3, U-4, U-5, U-6, U-7, U-8, U-9, U-10, U-11, U-12
- **Sign-in and invitation (error codes)**: J-1, J-2, J-3, J-4, J-5, J-6, J-7, J-8
- **Updating the core and the v0.14 rename**: F-1, F-2
- **Going live in the Studio: the check's findings**: L-1, L-2, L-3, L-4, L-5, L-6, L-7, L-8, L-9, L-10, L-11, L-12, L-13, L-14, L-15, L-16, L-17

## The command and the answers (exit 2)

### P-1 · Exit 2 · the command line is wrong

- **Symptom.**

  > Name a step: node scripts/setup/check-step.mjs <step>, for example prereq.
  >
  > Argument {position} is not a known step. Check the skill's list of steps.
  >
  > Argument {position} is not a known flag. Nothing changed.
  >
  > The flag {flag} is given twice. Give it once.
  >
  > The flag {flag} needs a value after it.
  >
  > The value of {flag} is not valid. Use one of: {values}.

- **Message key.** `setup.usage`, `setup.stepUnknown`, `setup.flagUnknown`, `setup.flagRepeated`, `setup.flagValueMissing`, `setup.flagInvalid`
- **Where.** Any step of the setup walk, before the `{"step","exit","key"}` result line.
- **Cause.** The skill passed an unknown step or flag, a flag twice, a flag without a value, or a value outside the allowed ones. The command changed nothing.
- **Check (read-only, never prints a secret).** Read the skill's step list (`.claude/skills/studio-setup/SKILL.md`, "The steps, in order"): it names each step and its flags.
- **Fix.** Run the step again with the right step name and flags. Nothing needs undoing.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### P-2 · Exit 2 · an answer or a flag is missing

- **Symptom.**

  > This step needs the {flag} flag. Ask for the answer and pass it.
  >
  > The answer is missing: is the site for a business? Pass it as --business yes or --business no.
  >
  > The answer is missing: is anyone paid to set the site up or keep it up? Pass it as --paid yes or --paid no.
  >
  > The answer is missing: which Vercel plan will the site be on? Pass it as --plan hobby or --plan pro.
  >
  > The region is missing. Ask where most visitors are and pass it as --region fra1.
  >
  > Give the Deployment Protection notice first, and pass --protection-off yes only after the person agrees.
  >
  > The Vercel project's id is missing. Pass it as --project <id>.

- **Message key.** `setup.flagMissing`, `setup.answerBusinessMissing`, `setup.answerPaidMissing`, `setup.answerPlanMissing`, `setup.answerRegionMissing`, `setup.answerProtectionMissing`, `setup.vercelProjectMissing`
- **Where.** The `prereq` and `vercel` steps, and every step that needs a flag.
- **Cause.** The step needs the person's answer (a business site or not, anyone paid, which Vercel plan, which region, whether protection may be switched off, the project's name), and the skill did not pass it. The scripts never ask by themselves.
- **Check (read-only, never prints a secret).** The message names the missing flag. The skill's step list says which question belongs to it.
- **Fix.** Claude asks the question in the conversation and passes the answer as the named flag. For Deployment Protection it says the notice first (`setup.protectionNotice`) and goes on only after a yes.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### P-3 · Exit 2 · a secret or a line break reached the command line

- **Symptom.**

  > An argument looks like a token, so the script stopped. Never pass a token on the command line, and revoke this token on GitHub.
  >
  > A secret would have gone into a command-line argument, so the step stopped. A secret travels on stdin only.
  >
  > Argument {index} holds a line break, so it was not passed on.

- **Message key.** `setup.secretOnArgv`, `setup.secretInArgv`, `setup.argRefused`
- **Where.** Any step, before it starts anything.
- **Cause.** A flag's value looked like a token, a generated secret would have gone into a command-line argument, or an argument held a line break. Other programs can see a command line, so the walk stops and passes nothing on.
- **Check (read-only, never prints a secret).** Nothing to check on the machine: the stop itself is the proof. A token that reached the command is burnt.
- **Fix.** If a token was in the command, revoke it on GitHub's token page (Settings › Developer settings › Fine-grained tokens) and make a new one that goes straight into Vercel's form. Then run the step again without it.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### P-4 · Exit 2 · the Vercel team id or the region is wrong

- **Symptom.**

  > The Vercel team id is not valid. Check it in Vercel's settings.
  >
  > That is not a Vercel region. Give one like fra1.

- **Message key.** `setup.vercelTeamInvalid`, `setup.regionInvalid`
- **Where.** The `vercel` step.
- **Cause.** The `--team` value is not a Vercel Team ID (the team's name or URL slug is not one), or `--region` is not a Vercel region.
- **Check (read-only, never prints a secret).** Vercel shows the Team ID on the team's Settings page, under General, starting with `team_`. Vercel's documentation lists the regions; `fra1` (Frankfurt) is the nearest one for Hungary.
- **Fix.** Run the `vercel` step again with the right `--team` or `--region`.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### P-5 · Exit 2 · one of the walk's own guards stopped

- **Symptom.**

  > Only the main and dev branches are deployed.
  >
  > Older dev deployments are removed only after a successful new one.
  >
  > The setup does not know the row {name}, so it stopped. Update the clone from upstream.
  >
  > {name} is not a generated secret.
  >
  > A generated secret came out too short, so it was not sent. Run this again.
  >
  > The setup never writes the row {name}: it is yours, or the Blob binding's.
  >
  > The setup does not read this store file.
  >
  > The content repo's name is missing. Run the repos step.
  >
  > The studio:admin command got the wrong settings. Update the clone from upstream.

- **Message key.** `setup.branchInvalid`, `setup.pruneWithoutRedeploy`, `setup.envRowUnmapped`, `setup.envRowNotGenerated`, `setup.generatedSecretInvalid`, `setup.envRowNeverWritten`, `setup.storePathUnknown`, `setup.contentRepoMissing`, `setup.adminCommandUsage`
- **Where.** The `vercel`, `env`, `seed` and `admin` steps, and the `renew-token` and `rotate` commands.
- **Cause.** One of the walk's own rules stopped the step: it deploys only `main` and `dev`, deletes an old deployment only after a successful new one, writes only the env rows it knows, never sends a short generated secret, and reads only its own store files. This points to an old or edited script in the clone, not to a mistake of the person.
- **Check (read-only, never prints a secret).** `git status --short scripts/setup` (expect nothing) and, after `git fetch upstream`, `git log -1 --format=%h upstream/main`.
- **Fix.** Update the clone to the public repository's newer release (ask Claude to update the Studio: the `studio-update` skill), then run the step again. `envRowUnmapped` means Vercel holds a row this version does not know; after the update it will.
- **Who.** the person at the machine; if that does not help, support
- **Since / fixed in.** v0.11.0 (the first release with self-install)

## Start, state and lock

### S-1 · Exit 4 · the setup does not start in the source repository

- **Symptom.**

  > This is the source repo, not a clone for your own site, so the setup does not run here.

- **Message key.** `setup.sourceRepoRefused`
- **Where.** The `resume` command, before the first step.
- **Cause.** The walk runs in the source repository (its marker file is there), not in a clone for a site of your own. There is nothing to set up there, and it must not be.
- **Check (read-only, never prints a secret).** `git remote get-url origin`: it points at the source repository, not at a site repository of yours.
- **Fix.** Clone the public Studio repository into a new folder and start the setup there.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### S-2 · Exit 4 · the site is already set up

- **Symptom.**

  > This site is already set up, and no setup is in progress. A hosted site is run by its operator.

- **Message key.** `setup.treeAlreadySetUp`
- **Where.** The `resume` command.
- **Cause.** The folder already holds a site that was set up (its `berlo.json` is not the sample), and no setup is half done. A site run by a provider is managed by its operator; the walk does not touch it.
- **Check (read-only, never prints a secret).** `node -e "console.log(require('./berlo.json').id)"`: not the sample's id; `ls .studio-setup/state.json`: absent.
- **Fix.** For a new site, clone the public repository into a new folder. If this is your site and you want to renew a token or rotate a secret, the `renew-token` and `rotate` commands do that (the skill's "Renewing and rotating").
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### S-3 · Exit 1 · the setup's state file is broken or unreadable

- **Symptom.**

  > The setup's state file (.studio-setup/state.json) is not valid. Delete it and run resume.
  >
  > The state file has a field it should not have. Delete the file and run resume.
  >
  > The state file cannot be read. Check the permissions of the .studio-setup folder.
  >
  > A value that looks like a secret would have gone into the state file, so nothing was written.

- **Message key.** `setup.stateInvalid`, `setup.stateUnknownField`, `setup.stateUnreadable`, `setup.stateSecretRefused`
- **Where.** At the start of any step.
- **Cause.** `.studio-setup/state.json` is damaged, was edited by hand, was written by a newer or older walk, or the folder's permissions stop it being read. `stateSecretRefused` means a value that looked like a secret would have gone into it, and the walk did not write it.
- **Check (read-only, never prints a secret).** `ls -la .studio-setup/` (the folder is yours, 0700) and `node -e "JSON.parse(require('fs').readFileSync('.studio-setup/state.json','utf8'))"` (runs without an error).
- **Fix.** Delete `.studio-setup/state.json` and run `resume`: the walk re-runs every step's check and names where to go on. The state is a hint, not proof; deleting it breaks nothing on GitHub or Vercel.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### S-4 · Exit 1 · another setup command runs, or the folder is not writable

- **Symptom.**

  > Another setup command is running in this folder. Wait for it to finish. If you are sure none runs, delete the file .studio-setup/lock and run this again.
  >
  > The .studio-setup folder cannot be written. Check its permissions.

- **Message key.** `setup.lockHeld`, `setup.lockUnwritable`
- **Where.** At the start of any step.
- **Cause.** Only one setup command runs in a folder at a time. Another one still runs, or an earlier run was cut off and left its lock file. `lockUnwritable` means the `.studio-setup` folder cannot be written.
- **Check (read-only, never prints a secret).** `ps -ef | grep "[c]heck-step.mjs"` (on Windows, the `node` processes in Task Manager) and `ls -la .studio-setup/`.
- **Fix.** Wait for the other command to finish. If none runs for sure, delete `.studio-setup/lock` and run again. If the folder is not writable, give yourself write access back.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### S-5 · Exit 1 · an earlier step's data is missing

- **Symptom.**

  > A record of an earlier step is missing ({name}). Run resume; it names the step to go on with.

- **Message key.** `setup.earlierStepMissing`
- **Where.** Any step after `prereq`.
- **Cause.** The step needs a value an earlier step records (the repository's name or the Vercel project's id, for example), and the state file does not hold it: that step did not run, or the state file was deleted.
- **Check (read-only, never prints a secret).** `node scripts/setup/check-step.mjs resume --lang en`: it names the step to go on with.
- **Fix.** Run `resume` and go on from the step it names.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### S-6 · Exit 130 · the step was stopped

- **Symptom.**

  > You stopped the step. Run it again to go on.

- **Message key.** `setup.interrupted`
- **Where.** Any step, after Ctrl-C.
- **Cause.** The person stopped the step. What it had recorded is kept; no secret stays on the machine.
- **Check (read-only, never prints a secret).** `node scripts/setup/check-step.mjs resume --lang en`.
- **Fix.** To go on, run `resume`.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### S-7 · Exit 1 · an unexpected failure

- **Symptom.**

  > The step stopped on an unexpected error. Run it again; if it stops again, ask for help.

- **Message key.** `setup.stepFailed`
- **Where.** Any step.
- **Cause.** The step hit a failure it has no message of its own for (the network dropped during a request, for example). The text leaves the details out on purpose, since they could hold a secret.
- **Check (read-only, never prints a secret).** Run the step's check: `node scripts/setup/check-step.mjs <step> --check --lang en`.
- **Fix.** Run the step again. If it stops again, ask for help, and give the step's name and the result line (`{"step","exit","key"}`); never a token or a password.
- **Who.** the person at the machine; if that does not help, support
- **Since / fixed in.** v0.11.0 (the first release with self-install)

## Prerequisites: the `prereq` step

### E-1 · Exit 1 · a tool is missing or too old

- **Symptom.**

  > Node.js {major} or newer is needed. Install the current LTS from nodejs.org.
  >
  > npm is missing. Install Node.js again from nodejs.org.
  >
  > git is not installed. Install it from git-scm.com, then run this again.
  >
  > The GitHub CLI (gh) is not installed. Install it from cli.github.com, then run this again.

- **Message key.** `setup.nodeTooOld`, `setup.npmMissing`, `setup.gitMissing`, `setup.ghMissing`
- **Where.** The `prereq` step (a missing `gh` also in `signin`).
- **Cause.** Node.js (and npm with it), git or the GitHub CLI is not installed, or Node.js is older than the site needs.
- **Check (read-only, never prints a secret).** `node --version`, `npm --version`, `git --version`, `gh --version`.
- **Fix.** On Windows and macOS Claude installs the missing one after your yes. Windows: `winget install --id OpenJS.NodeJS.LTS -e --source winget --accept-package-agreements --accept-source-agreements` (git: `Git.Git`, the GitHub CLI: `GitHub.cli`); macOS: `brew install node git gh`. On Linux you run the same lines as the README and the setup: git `sudo apt install -y git`, the GitHub CLI from GitHub's own apt repository `(type -p wget >/dev/null || (sudo apt update && sudo apt install wget -y)) && sudo mkdir -p -m 755 /etc/apt/keyrings && out=$(mktemp) && wget -nv -O$out https://cli.github.com/packages/githubcli-archive-keyring.gpg && cat $out | sudo tee /etc/apt/keyrings/githubcli-archive-keyring.gpg > /dev/null && sudo chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg && sudo mkdir -p -m 755 /etc/apt/sources.list.d && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" | sudo tee /etc/apt/sources.list.d/github-cli.list > /dev/null && sudo apt update && sudo apt install gh -y`, Node.js 24 from NodeSource `ns=$(mktemp) && curl -fsSL https://deb.nodesource.com/setup_24.x -o $ns && sudo -E bash $ns && sudo apt install -y nodejs; rm -f $ns`, since a distribution's own Node.js is too old. By hand: nodejs.org, git-scm.com, cli.github.com. If the installer reports error 1625 (MSI 1625) after you closed or declined Windows' administrator prompt ("No"), that is not an organisation policy: run the command again and press Yes at the prompt. Only if it still fails after a Yes does your organisation block the install; then the machine's administrator runs the command. Without administrator rights, the machine's administrator runs the command, or you install Node.js for your own user from the nodejs.org ZIP. After an install, quit Claude Desktop fully and start it again (or open a new terminal); until then it runs with the old settings and does not find the new programs. Then run `prereq` again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### E-2 · Exit 1 · the downloads are not there yet

- **Symptom.**

  > The site's packages are not downloaded yet. Claude downloads them after you say yes to the downloads.
  >
  > The Chromium browser is not downloaded yet. Claude downloads it after you say yes to the downloads.
  >
  > The Chromium browser is downloaded but does not start. On Linux this means system libraries are missing: in this folder run npx playwright install-deps chromium, which asks for your password, then ask Claude to check again. On Windows and macOS, restart the machine, then have it checked again.
  >
  > The Vercel command-line tool is not downloaded yet. Claude downloads it after you say yes to the downloads.
  >
  > The downloaded Vercel command-line tool is not the pinned version {version}. Claude downloads the pinned one after you say yes to the downloads.

- **Message key.** `setup.nodeModulesMissing`, `setup.chromiumMissing`, `setup.chromiumWontStart`, `setup.vercelCliMissing`, `setup.vercelCliVersionWrong`
- **Where.** The `prereq` step (`vercelCliMissing` also in the Vercel steps).
- **Cause.** The site's packages, Playwright's Chromium or the pinned Vercel CLI are not downloaded, or another Vercel CLI version is there. The walk downloads only after the person says yes.
- **Check (read-only, never prints a secret).** `node scripts/setup/check-step.mjs prereq --check --lang en`: it lists what is still missing.
- **Fix.** Claude says what it downloads (`setup.downloadsNotice`) and, after a yes, runs `prereq --downloads yes`. When Chromium is downloaded but does not start (`chromiumWontStart`): on Linux the person runs `npx playwright install-deps chromium` in the clone's folder (Playwright installs the missing system libraries and asks for the password); on Windows and macOS, `prereq` again after a restart.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### E-3 · Exit 1 · a download failed

- **Symptom.**

  > npm ci did not finish. Check the network, then run this again.
  >
  > The Chromium download failed. Check the network, then run this again.
  >
  > The Vercel CLI install failed. Check the network, then run this again.

- **Message key.** `setup.npmCiFailed`, `setup.chromiumInstallFailed`, `setup.vercelInstallFailed`
- **Where.** The `prereq` step with `--downloads yes`.
- **Cause.** The npm registry or Playwright's downloader was not reachable, the connection dropped, or a company proxy or firewall blocked it.
- **Check (read-only, never prints a secret).** `npm ping` (the registry answers) and `node --version`.
- **Fix.** Check the network (VPN, proxy, firewall), then run `prereq --downloads yes` again. The walk starts a half-done download over.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### E-4 · Exit 1 · a file shipped with the clone is missing or broken

- **Symptom.**

  > The pinned Vercel CLI version (scripts/setup/vercel-cli.json) is missing. Update the clone.
  >
  > The pinned Vercel CLI version is not valid. Update the clone.
  >
  > The Vercel CLI's locked dependency list (scripts/setup/vercel-cli) is missing or malformed. Restore it from the public repo, then run this again.
  >
  > The deny list (scripts/setup/claude-deny.json) is not valid. Update the clone.
  >
  > tulajdon.json cannot be read, or its berlo list is malformed, so the files to commit are not known. Restore the file from the public repo, then run this again.

- **Message key.** `setup.vercelPinMissing`, `setup.vercelPinInvalid`, `setup.vercelLockMissing`, `setup.denyListInvalid`, `setup.ownershipUnreadable`
- **Where.** The `prereq` and `site` steps.
- **Cause.** The walk works from the clone's own files: the pinned Vercel CLI version (`scripts/setup/vercel-cli.json`), its locked dependency list (`scripts/setup/vercel-cli/`), the deny list (`scripts/setup/claude-deny.json`) and `ownership.json`. One is missing or was changed.
- **Check (read-only, never prints a secret).** `git status --short scripts/setup ownership.json` (expect nothing).
- **Fix.** Restore the file from the public repository (`git checkout upstream/main -- <file>` after `git fetch upstream`), or update the clone. Then run the step again.
- **Who.** the person at the machine; if that does not help, support
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### E-5 · Exit 1 · the deny rules are not in place

- **Symptom.**

  > .claude/settings.local.json is not valid JSON, so it was left alone. Fix it, then run this again.
  >
  > .claude/settings.local.json cannot be read. Check its permissions.
  >
  > Claude's deny rules are not in .claude/settings.local.json yet. Claude adds them the next time it runs the prereq step; you need to do nothing for it.

- **Message key.** `setup.settingsMalformed`, `setup.settingsUnreadable`, `setup.denyRulesMissing`
- **Where.** The `prereq` step.
- **Cause.** `prereq` writes the deny rules into `.claude/settings.local.json`, so Claude cannot run the commands that read the sign-ins. The file is not valid JSON, cannot be read, or does not hold the rules yet. The walk does not touch a broken file.
- **Check (read-only, never prints a secret).** `node -e "JSON.parse(require('fs').readFileSync('.claude/settings.local.json','utf8'))"` (runs without an error).
- **Fix.** Fix the file (the walk keeps one backup of the old one in `.studio-setup/`), or delete it if it held nothing of yours. Then run `prereq` again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### E-6 · Exit 1 · the plan answers are not recorded

- **Symptom.**

  > You have not answered the questions about the Vercel plan yet. Claude asks them and goes on with your answers.

- **Message key.** `setup.planAnswersMissing`
- **Where.** The `prereq` check, and `resume`.
- **Cause.** `prereq` has not run with its three answers (a business site or not, anyone paid, which Vercel plan), or the state file was deleted.
- **Check (read-only, never prints a secret).** `node scripts/setup/check-step.mjs prereq --check --lang en`.
- **Fix.** Claude asks the questions and runs `prereq --business yes|no --paid yes|no --plan hobby|pro`.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### E-7 · Exit 4 · a business or paid site needs the Pro plan

- **Symptom.**

  > A site for a business, or one set up for pay, needs Vercel's Pro plan. If the account or team is on Pro, pass --plan pro. If not, a hosted service is the other way.

- **Message key.** `setup.proPlanRequired`
- **Where.** The `prereq` step.
- **Cause.** The answers say the site is for a business, or someone is paid to set it up or keep it up, and the Vercel plan is Hobby. Vercel's terms allow the Hobby plan for personal, non-commercial use only (`setup.vercelPlanTerms`). The refusal is on purpose.
- **Check (read-only, never prints a secret).** Vercel shows the plan on the account's or team's Settings › Billing page.
- **Fix.** If the account or team is on Pro, run again with `--plan pro`. If not, move to Pro or choose a hosted service. The walk does not work around it.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### E-8 · Exit 1 · a tool cannot be started

- **Symptom.**

  > The setup does not start this tool.
  >
  > A tool is started by its full path only, and that path was missing.
  >
  > A .cmd or .bat file is never started.
  >
  > The tool did not start. Check that it is installed.

- **Message key.** `setup.unknownTool`, `setup.spawnNotAbsolute`, `setup.spawnShim`, `setup.spawnFailed`
- **Where.** Any step that starts git, `gh`, npm, Node.js or the Vercel CLI.
- **Cause.** The walk starts only known tools, by full path, without a shell, and never a `.cmd` or `.bat` file. The tool is not on PATH, exists only as a `.cmd` (an old install on Windows), or did not start.
- **Check (read-only, never prints a secret).** On macOS and Linux `command -v git gh npm node`; on Windows `where.exe git gh npm node`. Each needs an `.exe` or an executable file.
- **Fix.** Reinstall the tool with its official installer (E-1), open a new terminal and run the step again.
- **Who.** the person at the machine; if that does not help, support
- **Since / fixed in.** v0.11.0 (the first release with self-install)

## GitHub: sign-in, repositories, author

### G-1 · Exit 1 · no GitHub sign-in, or a scope is missing

- **Symptom.**

  > You are not signed in to GitHub. Run: gh auth login -h github.com -p https -s user:email --web. GitHub may ask for a code it sends by e-mail. At the end, answer no to „Authenticate Git with your GitHub credentials?”.
  >
  > The GitHub sign-in lacks this permission: {scopes}. Sign in again with gh auth login.

- **Message key.** `setup.ghLoginMissing`, `setup.ghScopesMissing`
- **Where.** The `signin` step.
- **Cause.** `gh` is not signed in to github.com, or the sign-in lacks the `repo` or `user:email` scope.
- **Check (read-only, never prints a secret).** `gh api user --jq .login` (the account) and `gh api -i user 2>/dev/null | grep -i x-oauth-scopes` (the scopes). Never print the token: `gh auth token` and `gh auth status -t` are off limits.
- **Fix.** The person runs `gh auth login -h github.com -p https -s user:email --web` in their own terminal, approves it in the browser, and answers no to "Authenticate Git with your GitHub credentials?". Then run `signin` again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### G-2 · Exit 1 · git does not push with the gh sign-in

- **Symptom.**

  > git does not push with the gh sign-in in this folder yet. Run the signin step again.
  >
  > The git credential helper could not be set in this folder.

- **Message key.** `setup.credentialHelperMissing`, `setup.credentialHelperNotSet`
- **Where.** The `signin` step.
- **Cause.** `signin` sets git in this folder to use the `gh` sign-in (`credential.helper`), so pushes go with your account and nothing else on the machine changes. The setting is missing or could not be written.
- **Check (read-only, never prints a secret).** `git config --local --get credential.helper`: `!gh auth git-credential`.
- **Fix.** Run `signin` again. If it fails again, check that `.git/config` is writable.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### G-3 · Exit 1 · the clone's remotes are not right

- **Symptom.**

  > The clone has no origin remote. Clone the public repo again.
  >
  > The origin remote could not be renamed to upstream.
  >
  > The site repo could not be added as origin.
  >
  > The upstream remote is not the repo the clone came from. Rename it back, or clone the public repo again.

- **Message key.** `setup.originMissing`, `setup.remoteRenameFailed`, `setup.remoteAddFailed`, `setup.upstreamWrong`
- **Where.** The `repos` step.
- **Cause.** `repos` renames the clone's original `origin` to `upstream` and adds your site repository as `origin`. The clone has no `origin`, the rename failed, or `upstream` does not point where the clone came from.
- **Check (read-only, never prints a secret).** `git remote -v`: `upstream` is the public Studio repository, `origin` is your site repository.
- **Fix.** If `upstream` is wrong, rename it back (`git remote rename`), or clone the public repository into a new folder and start there: the README's "1. Get the repository" gives the command. Not the ZIP (Code › Download ZIP): it has no git history and no `origin`. Then run `repos` again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### G-4 · Exit 1 · the two private repositories are not right

- **Symptom.**

  > The repo {repo} cannot be reached. Run the repos step again.
  >
  > The repo {repo} is public. Make it private on GitHub (Settings, Danger Zone).
  >
  > The content repo {repo} has no commit yet. Add a README to it on GitHub, then run this again.

- **Message key.** `setup.repoMissing`, `setup.repoNotPrivate`, `setup.contentRepoEmpty`
- **Where.** The `repos` step.
- **Cause.** The site repository or the content repository cannot be reached with the signed-in account, is public, or the content repository has no commit yet (the Studio cannot write into an empty one).
- **Check (read-only, never prints a secret).** `gh repo view <owner>/<repo> --json visibility,isEmpty`: `PRIVATE`, and `isEmpty: false` for the content repository.
- **Fix.** Create the repository on GitHub as private, make it private (Settings, Danger Zone), or add a README to the content repository. Then run `repos` again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### G-5 · Exit 1 · the commits on GitHub are not in your name

- **Symptom.**

  > The git author could not be set in this folder.
  >
  > The git author's address is not one of your verified GitHub addresses. Run the author step again.
  >
  > The last commit on {branch} is not yours. Run the author step again.
  >
  > The commit failed. Check git's state, then run this again.
  >
  > The push to GitHub failed. Check the network and the sign-in, then run this again.

- **Message key.** `setup.authorNotSet`, `setup.authorNotVerified`, `setup.headNotAuthored`, `setup.commitFailed`, `setup.pushFailed`
- **Where.** The `author` step (`commitFailed` and `pushFailed` also in `site`).
- **Cause.** Vercel deploys only a commit by the account's owner. `author` sets git in this folder to your name and a verified GitHub address of yours (or your noreply address), makes one empty commit on `main` and `dev`, and pushes it. One of these failed.
- **Check (read-only, never prints a secret).** `git config --get user.email` (a verified GitHub address of yours or your `…@users.noreply.github.com`), `git log -1 --format=%ae main dev`, `git status`.
- **Fix.** Run `author` again. If the push fails, check the network and the `signin` step (G-1, G-2).
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### G-6 · Exit 1 · GitHub did not accept the request

- **Symptom.**

  > The gh command did not run. Run it again.
  >
  > GitHub refused the request ({code}). Check the permissions, then run this again.
  >
  > GitHub's answer could not be read. Run this again.

- **Message key.** `setup.ghFailed`, `setup.ghApiFailed`, `setup.ghOutputUnreadable`
- **Where.** Every step that calls GitHub.
- **Cause.** The `gh` command did not run, GitHub answered with an error code (the message carries it: 401 the sign-in, 403 a permission, 404 the repository, 422 the request), or its answer could not be read.
- **Check (read-only, never prints a secret).** `gh api user --jq .login` (the sign-in is alive) and GitHub's status page (githubstatus.com).
- **Fix.** By the code: on 401 sign in again (G-1); on 403 or 404 check that your account reaches the repository; otherwise run the step again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

## Vercel: project, protection, deployment

### V-1 · Exit 1 · no Vercel sign-in

- **Symptom.**

  > You are not signed in to Vercel. Run this in your own terminal: node scripts/setup/vercel-login.mjs, approve it in the browser, then say so.
  >
  > The Vercel sign-in did not finish. If you did not approve it in the browser quickly enough, the code expired. Run the command again and approve it on the page that opens right away.
  >
  > The Vercel CLI is still signed in. Run the command again in this folder. If that does not work either, TROUBLESHOOTING.md V-1 names the file to delete.

- **Message key.** `setup.vercelLoginMissing`, `setup.vercelLoginNotFinished`, `setup.vercelLogoutNotFinished`
- **Where.** The `vercel` step.
- **Cause.** The pinned Vercel CLI is not signed in on this machine.
- **Check (read-only, never prints a secret).** `node scripts/setup/check-step.mjs vercel --check --lang en`.
- **Fix.** The person runs `node scripts/setup/vercel-login.mjs` in their own terminal and approves it in the browser (Vercel may send a code by e-mail). It starts with `node`, so PowerShell's execution policy does not stop it, and it says whether the sign-in finished. If the code expired, they run it again and approve it right away. Claude never runs a `vercel` command itself. Then run `vercel` again. To sign out, run `node scripts/setup/vercel-login.mjs --logout`; if the CLI stays signed in after that, delete its sign-in file: `~/.local/share/com.vercel.cli/auth.json` on Linux, in a folder named `com.vercel.cli` on Windows and macOS (not measured yet).
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### V-2 · Exit 1 · Vercel did not accept the request

- **Symptom.**

  > The Vercel CLI did not run. Run the step again.
  >
  > Vercel refused the request ({code}). Run the step again; if it stops again, check the project's settings.
  >
  > The Vercel step stopped. Run it again.
  >
  > Vercel's answer could not be read. Run the step again.

- **Message key.** `setup.vercelCliFailed`, `setup.vercelApiFailed`, `setup.vercelFailed`, `setup.vercelOutputUnreadable`
- **Where.** Every step that calls Vercel.
- **Cause.** The Vercel CLI did not run, Vercel's API answered with an error code (the message carries it), or its answer could not be read. Common causes: an expired sign-in, a wrong Team ID, or the project is not in that account or team.
- **Check (read-only, never prints a secret).** `node scripts/setup/check-step.mjs vercel --check --lang en`, and Vercel's status page (vercel-status.com).
- **Fix.** Run the step again. If it stops again, sign in again (`vercel login`) and check that the project is in the account or team that `--team` names (P-4).
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### V-3 · Exit 1 · the project's region is not set

- **Symptom.**

  > The project's region is not set. Run the vercel step again.

- **Message key.** `setup.regionNotSet`
- **Where.** The `vercel` step.
- **Cause.** The walk sets the given region on the project's functions; Vercel did not return that value, or it was changed since.
- **Check (read-only, never prints a secret).** Vercel shows the region on the project's Settings › Functions page.
- **Fix.** Run `vercel` again with `--region`.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### V-4 · Exit 4 · Deployment Protection was left on

- **Symptom.**

  > Deployment Protection is still on, so the step stops here. Turn it off in the project's settings (Settings, Deployment Protection), or use a hosted service.

- **Message key.** `setup.protectionLeftOn`
- **Where.** The `vercel` step and its check.
- **Cause.** The Studio runs at the `dev` branch's address, which needs Deployment Protection off. The person did not say yes, or protection was switched back on since. The stop is on purpose.
- **Check (read-only, never prints a secret).** Vercel's project Settings › Deployment Protection page.
- **Fix.** Claude says what switching it off means (`setup.protectionNotice`); after a yes it runs `vercel` again with `--protection-off yes`. If the person does not want it off, a hosted service is the other way.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### V-5 · Exit 1 · the site repository's name is missing

- **Symptom.**

  > The site repo's name is missing. Run the repos step.

- **Message key.** `setup.siteRepoMissing`
- **Where.** The `vercel` step.
- **Cause.** `repos` has not recorded the site repository yet, or the state file was deleted.
- **Check (read-only, never prints a secret).** `node scripts/setup/check-step.mjs resume --lang en`.
- **Fix.** Run `repos`, then `vercel` again.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### V-6 · Exit 1 · Vercel did not start the deployment

- **Symptom.**

  > Vercel did not start the deployment. Check that the Vercel GitHub app can see the repo, then run this again.

- **Message key.** `setup.deployNotFound`
- **Where.** The `vercel` and `env` steps.
- **Cause.** No deployment started after the push. Most often the Vercel GitHub app sees only selected repositories and this is not one of them, or the project is linked to another repository.
- **Check (read-only, never prints a secret).** On GitHub: Settings › Applications › Vercel › Repository access. On Vercel: the project's Settings › Git page shows the linked repository.
- **Fix.** Add the repository to the Vercel GitHub app's access (or link the project to it), then run the step again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### V-7 · Exit 1 · Vercel blocked the deployment because of the commit's author

- **Symptom.**

  > Vercel blocked the deployment because the commit's author is not the account's owner. Run the author step, then this one again.

- **Message key.** `setup.deployBlocked`
- **Where.** The `vercel` and `env` steps.
- **Cause.** The latest commit's author is not the Vercel account's owner (the public repository's last commit is still on top, for example). Vercel does not deploy it.
- **Check (read-only, never prints a secret).** `git log -1 --format=%ae main dev`: your address.
- **Fix.** Run `author` (G-5), then this step again.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### V-8 · Exit 1 · the deployment failed or did not finish in time

- **Symptom.**

  > The deployment stopped with an error. Check the build log on Vercel, then run this again.
  >
  > The deployment was not ready in time. Run the step again.

- **Message key.** `setup.deployFailed`, `setup.deployTimeout`
- **Where.** The `vercel`, `env` and `site` steps, and the `renew-token` and `rotate` commands.
- **Cause.** Vercel's build found an error (a missing env row or a file edited by hand, for example), or the deployment did not finish within the wait.
- **Check (read-only, never prints a secret).** Vercel's project Deployments list: the latest deployment's state and its build log.
- **Fix.** If the build shows an error, fix it (undo a hand edit; the `env` step adds a missing row), then run the step again. On a timeout, running it again is enough.
- **Who.** the person at the machine; if that does not help, support
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### V-9 · Exit 1 · the dev address or the public address is missing

- **Symptom.**

  > The dev branch's address was not found. Run the vercel step again.
  >
  > The dev branch's address does not point at the new deployment yet. Wait a minute, then run this again.
  >
  > The project has no vercel.app address yet. Check its Domains settings on Vercel.
  >
  > The dev address or the public address is not recorded yet. Run the vercel step.
  >
  > There is no ready dev deployment. Run the vercel step.
  >
  > The recorded Studio or site address is not the one Vercel shows now, so nothing is sent to it. Run the vercel step again; it records the addresses afresh.

- **Message key.** `setup.devAliasMissing`, `setup.devAliasNotReady`, `setup.productionHostMissing`, `setup.vercelHostsMissing`, `setup.devDeploymentMissing`, `setup.hostsChanged`
- **Where.** The `vercel` step, and every later step that sends to the addresses.
- **Cause.** The Studio runs at the `dev` branch's address, the site at the project's vercel.app address. The `dev` branch has no ready deployment or address yet, the address still points at the old deployment, the project has no vercel.app address, or the recorded address is not the one Vercel shows now. The walk sends nothing to an address that differs.
- **Check (read-only, never prints a secret).** Vercel's project Domains page and the Deployments list filtered to `dev`. `node scripts/setup/check-step.mjs vercel --check --lang en`.
- **Fix.** Wait a minute, then run `vercel` again: it refreshes the addresses. If the project has no vercel.app address, add one on the Domains page.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### V-10 · Exit 1 · deleting the old dev deployments did not fully succeed

- **Symptom.**

  > Not every older dev deployment was removed. Run the step again.

- **Message key.** `setup.pruneNotDone`
- **Where.** The `vercel` and `env` steps, and the `renew-token` and `rotate` commands.
- **Cause.** With Deployment Protection off every `dev` deployment's address is public, so the walk deletes the old ones after each new deployment. One deletion failed.
- **Check (read-only, never prints a secret).** Vercel's Deployments list filtered to `dev`: no ready `dev` deployment may remain besides the latest.
- **Fix.** Run the step again, or delete the old `dev` deployments by hand on Vercel.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### V-11 · Exit 1 · no Blob store is linked to the project

- **Symptom.**

  > No Blob store is bound to the project ({name} is missing). Bind a public Blob store on Vercel's Storage tab (the name is at most 32 characters) and turn on "Add a read-write token env var to this connection": it is off by default.

- **Message key.** `setup.blobRowMissing`
- **Where.** The `vercel` check.
- **Cause.** Images go to the project's Vercel Blob store. No store is linked yet, so the `BLOB_READ_WRITE_TOKEN` row is missing.
- **Check (read-only, never prints a secret).** Vercel's project Storage tab: a Blob store linked. Settings › Environment Variables lists `BLOB_READ_WRITE_TOKEN` (do not reveal its value).
- **Fix.** Create and link a public Blob store on the project's Storage tab, then run `vercel` again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

## Tokens, env rows, webhooks

### K-1 · Exit 1 · an env row lacks an earlier step's data

- **Symptom.**

  > An earlier step's record is missing for the row {name}. Run resume.

- **Message key.** `setup.envInputMissing`
- **Where.** The `env` step, and the `renew-token` and `rotate` commands.
- **Cause.** An env row's value is built from an earlier step's data (the content repository's name, the Studio's address), and the state file does not hold it.
- **Check (read-only, never prints a secret).** `node scripts/setup/check-step.mjs resume --lang en`.
- **Fix.** Run `resume` and go on from the step it names.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### K-2 · Exit 1 · an env row is missing, doubled or wrong

- **Symptom.**

  > The row {name} did not show up on Vercel. Run the env step again.
  >
  > The row {name} is there twice ({target}). Remove one on Vercel's Environment Variables page.
  >
  > The row {name} has the wrong type. Remove it on Vercel and run the env step again.
  >
  > The check of {target} found a problem: {name} ({code}).

- **Message key.** `setup.envRowMissing`, `setup.envRowDuplicated`, `setup.envRowTypeWrong`, `setup.selfhostFinding`
- **Where.** The `env` check.
- **Cause.** A row the walk wrote did not appear on Vercel, a row appears twice in one environment, a row's type is not the one it must have, or the self-host rules found an error in an environment (`selfhostFinding` names the row and the code).
- **Check (read-only, never prints a secret).** Vercel's project Settings › Environment Variables, per environment (Production, Preview `dev`). Do not reveal any value. `node scripts/setup/check-step.mjs env --check --lang en`.
- **Fix.** Delete the doubled or wrongly typed row on Vercel, then run `env` again: it writes what is missing.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### K-3 · Exit 1 · a secret row is missing or not Sensitive

- **Symptom.**

  > The row {name} ({target}) is not Sensitive. Remove it and add it again with Sensitive ticked.
  >
  > The row {name} ({target}) is missing.
  >
  > Some secret rows are missing or not Sensitive.

- **Message key.** `setup.secretNotSensitive`, `setup.secretRowMissing`, `setup.secretRowsWrong`
- **Where.** The `tokens` and `env` checks.
- **Cause.** The rows of the content tokens and the generated secrets must be Sensitive, so Vercel never shows their value to anyone later. A row is missing, or it was added without Sensitive.
- **Check (read-only, never prints a secret).** Vercel's Settings › Environment Variables: the Sensitive mark beside the row.
- **Fix.** Delete the row that is not Sensitive and add it again with the Sensitive box ticked (`setup.sensitiveBox`). Copy the token straight from GitHub's page into Vercel's form, then clear the clipboard. Then run the step again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### K-4 · Exit 1 · the two content tokens are swapped

- **Symptom.**

  > Production holds the write token. Remove the row and add it again on Vercel's Add form with the read token (Secret), then run renew-token with --target production.
  >
  > Preview for dev holds the read token. Remove the row and add it again on Vercel's Add form with the write token (Secret), then run renew-token with --target preview.

- **Message key.** `setup.writeTokenOnProduction`, `setup.readTokenOnPreview`
- **Where.** The `env` check and the `renew-token` command.
- **Cause.** The public site (Production) only reads, so it needs the read token; the Studio writes from the `dev` branch's Preview environment, so that needs the write token. The two are swapped. The walk sees it from the token probe and never reads the value.
- **Check (read-only, never prints a secret).** `node scripts/setup/check-step.mjs env --check --lang en`: it names which token sits in which environment.
- **Fix.** Remove the row on Vercel and add it again on the Add form with the right token (Secret), then run `renew-token` with the named `--target`.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### K-5 · Exit 1 · a content token cannot read the content repository

- **Symptom.**

  > The {target} token cannot read the content repo ({code}). Make a new token for this repo only, remove the old row on Vercel, add it again on the Add form with the new token, then run renew-token.
  >
  > The {target} token probe did not pass ({code}). Run the env step again.

- **Message key.** `setup.tokenUnusable`, `setup.probeFailed`
- **Where.** The `env` check and the `renew-token` command.
- **Cause.** After each deployment the walk tests whether the environment's token reads the content repository. The token expired, was revoked, is for another repository, or lacks contents read access (the message carries the code); or the probe itself did not run.
- **Check (read-only, never prints a secret).** GitHub's Settings › Developer settings › Fine-grained tokens page: the token's expiry, repository and permissions.
- **Fix.** Make a new fine-grained token for the content repository only (read, or read and write), remove the old row on Vercel and add it again on the Add form as Secret, then run `renew-token --target production|preview`. When it passes, revoke the old one.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### K-6 · Warning · the content tokens expire soon (a warning)

- **Symptom.**

  > The content tokens expire on {date}. Make new ones and run renew-token.

- **Message key.** `setup.tokenExpirySoon`
- **Where.** At the start of any step or `resume`, before the recorded expiry.
- **Cause.** On a site set up with tokens the setup recorded their expiry (one year by default, or `--token-expiry`), and it is near. A site set up with Apps has no expiry. After expiry the site cannot read its content and the Studio cannot write.
- **Check (read-only, never prints a secret).** GitHub's Fine-grained tokens page: the two tokens' expiry.
- **Fix.** Make a new token, remove the old row on Vercel, add it again on the Add form (Secret), and run `renew-token --target production|preview`; when it passes, revoke the old one (K-5).
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### K-7 · Exit 1 · a content repository webhook is missing, or its probe failed

- **Symptom.**

  > The {target} webhook is missing on the content repo. Run the env step again.
  >
  > GitHub did not deliver the test ping. Wait a minute, then run this again.
  >
  > The ping's answer could not be read. Run this again.

- **Message key.** `setup.hookMissing`, `setup.pingNotDelivered`, `setup.deliveryUnreadable`
- **Where.** The `env` step and `rotate --secret webhook`.
- **Cause.** The content repository's two webhooks (the public site's and the Studio's) tell the site when content changed. One is missing, GitHub did not deliver the test ping, or the ping's answer could not be read.
- **Check (read-only, never prints a secret).** GitHub's content repository Settings › Webhooks: two webhooks, the latest Recent Delivery green.
- **Fix.** Wait a minute, then run `env` again: it adds a missing webhook and pings again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### K-8 · Exit 1 · a token reached the conversation

- **Symptom.**

  > This token reached the conversation, so it is not used. Revoke it on GitHub's token page and make a new one.

- **Message key.** `setup.tokenPastedInChat`
- **Where.** The Claude conversation, at any step.
- **Cause.** What goes into the conversation stays part of it. A token pasted there is burnt.
- **Check (read-only, never prints a secret).** Nothing to check: the token is burnt and is not used.
- **Fix.** Revoke it on GitHub's token page, make a new one, and copy that straight from GitHub's page into Vercel's form (`setup.secretRule`). Then clear the clipboard.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### K-9 · Warning · the contact form's mail is not set up

- **Symptom.**

  > Your site has a contact form, but Vercel's Production environment lacks: {names}. Until they are set, the form tells the visitor that the message was not sent. To set them up, ask Claude: "set up the contact form's mail".

- **Message key.** `setup.formMailMissing`
- **Where.** At the end of `golive` and `resume`.
- **Cause.** A page carries a contact form, and one of `STUDIO_URLAP_RESEND_KEY`, `STUDIO_URLAP_CIMZETT`, `STUDIO_URLAP_FELADO` is missing from the Production environment.
- **Check (read-only, never prints a secret).** The three names among the Vercel project's environment variables (no need to open a value).
- **Fix.** A Resend account, a verified domain, the three settings in the Production environment, then a new deployment. Claude walks you through it; on your own server `deploy/vps/README.md` describes it.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.14.8

## The `app` step: your own GitHub Apps

### H-1 · Exit 1 · the App's creation or installation did not arrive in time

- **Symptom.**

  > The App's creation did not arrive within ten minutes. Run the app step again; you get a new address.
  >
  > The App's installation on the content repository did not show within ten minutes. For an organization's repository an owner of the organization has to approve the installation. Then run the app step again.

- **Message key.** `setup.appCreateTimeout`, `setup.appInstallTimeout`
- **Where.** The `app` step, while it waits for the person's click on GitHub's page.
- **Cause.** The step gives each wait ten minutes. Nobody clicked Create GitHub App or Install on GitHub's page, or, for an organization's repository, the installation waits for an owner of the organization to approve it. GitHub may also have asked for a confirmation first, on its Confirm access page with a passkey or a code, and then answered „We didn't find an App Manifest for your request”: the confirmation drops the form, so the step's address is spent.
- **Check (read-only, never prints a secret).** GitHub's Settings › Developer settings › GitHub Apps page of the account or the organization: whether the App exists. For an organization, the pending installation requests under Settings › GitHub Apps.
- **Fix.** Run the `app` step again: it gets a new one-time address, and after a confirmation GitHub does not ask again for a while. If an App was already created, the step prints its settings page; delete it there. For an organization's repository an owner approves the installation first.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.14.14

### H-2 · Exit 4 · the step stopped on purpose: wrong requests, or a too-wide installation

- **Symptom.**

  > The local callback address got a wrong request three times, so it was closed. Run the app step again; you get a new one-time address.
  >
  > The App's installation was not narrowed to the content repository before the deadline, so nothing was written to Vercel. Delete this App (its address is above) and run the app step again.

- **Message key.** `setup.appCallbackRefused`, `setup.appInstallTooWideTimeout`
- **Where.** The `app` step's local callback address, or its installation check.
- **Cause.** The local address (`127.0.0.1`) got a request with a wrong state or a wrong host name three times, so it closed; or the App reached more than the content repository until the deadline. A too-wide App's key never reaches Vercel.
- **Check (read-only, never prints a secret).** On GitHub, the App installation's settings page (the step printed it): Repository access, Only select repositories, the content repository alone.
- **Fix.** Delete the named App on its settings page (Advanced, Delete GitHub App) and run the `app` step again. At the installation choose Only select repositories and only the content repository.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.14.14

### H-3 · Exit 1 · the created App's details did not come through

- **Symptom.**

  > GitHub did not return the App's details (HTTP {status}). Run the app step again.
  >
  > GitHub did not return the App's details (HTTP {status}), though the App was probably created. In your list of Apps ({url}) delete the one named {name}, then run the app step again.
  >
  > GitHub's answer to the App's creation cannot be read, though the App was probably created. In your list of Apps ({url}) delete the one named {name}, then run the app step again; if you see this again, ask for help.
  >
  > The App ({name}) was not created under the content repository's owner. Delete it in the account where it was created, and run the app step again; do not switch accounts on GitHub's page.
  >
  > Internal error: an unknown App role. Ask for help.

- **Message key.** `setup.appConversionFailed`, `setup.appConversionFailedDelete`, `setup.appConversionUnreadable`, `setup.appOwnerWrong`, `setup.appRoleUnknown`
- **Where.** The `app` step, right after the Create GitHub App click.
- **Cause.** GitHub sends back a one-time code, from which the step takes the App's id and key. GitHub did not answer, gave an unreadable answer, or the App was created under another account than the content repository's owner (the account was switched on GitHub's page). The code lives one hour and works once.
- **Check (read-only, never prints a secret).** On GitHub, your list of Apps (the step printed its address): whether the named App exists.
- **Fix.** Delete the named App if it was created, and run the `app` step again. Do not switch accounts on GitHub's page. If it happens again, ask for help with the step's result line.
- **Who.** the person at the machine; if that does not help, support
- **Since / fixed in.** v0.14.14

### H-4 · Exit 1 · the App's installation cannot be checked, or its probe failed

- **Symptom.**

  > The App's installation could not be checked (HTTP {status}). Run the app step again.
  >
  > GitHub gave the App no token (HTTP {status}). Check that the App is installed on the content repository, then run the app step again.
  >
  > The App's probe did not pass ({code}), so it was not written to Vercel. Delete this App and run the app step again.

- **Message key.** `setup.appInstallUnreadable`, `setup.appTokenRefused`, `setup.appProbeFailed`
- **Where.** The `app` step, after the installation, before anything is written to Vercel.
- **Cause.** With the key the step checks that the App is on the content repository and that its own permissions fit its role (read or write), then tries a temporary token: the read App reads and cannot write, the write App would write. GitHub gave no answer or no token, or the probe gave another code (the message carries it).
- **Check (read-only, never prints a secret).** On GitHub, the App's settings page: Permissions (Contents: Read-only for the read App, Read and write for the write App), and the installation's repository.
- **Fix.** Delete the App (the step printed its settings page) and run the `app` step again. Do not change the permissions on GitHub's creation page.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.14.14

### H-5 · Exit 1 · the App rows on Vercel are incomplete, swapped, or the old token is still there

- **Symptom.**

  > The {target} environment holds the other App's key: the write App instead of the read App, or the reverse. Run the app step as app --replace {role}.
  >
  > The {target} environment holds both the old token and the App rows, so the site does not start. Run the app step again; it finishes the move.
  >
  > The old token rows are gone from Vercel, but the site has not been rebuilt yet, so it still runs on the old tokens. Run the app step again: it rebuilds both branches and tells you where to revoke the old tokens.
  >
  > An App replacement stopped halfway: not every new App is made yet, or the site has not been rebuilt on the new Apps. Run the app step again: it finishes the replacement, rebuilds both branches and tells you which old App to delete.
  >
  > The {name} row is missing from the {target} environment. Run the app step.
  >
  > The {name} row is still on Vercel after the removal. Run the app step again.

- **Message key.** `setup.appWrongPermission`, `setup.appMoveUnfinished`, `setup.appMoveNotRedeployed`, `setup.appReplaceUnfinished`, `setup.appRowsMissing`, `setup.envRowNotRemoved`
- **Where.** The `app` check, the `env` step's probe, `resume`.
- **Cause.** Production needs the read App's id, its key (Sensitive) and the `STUDIO_OWN_LINE` marker; the Studio branch (Preview, `dev`) the write App's. A row is missing; the two Apps' keys are swapped; or a site set up with tokens stopped halfway through the move: the old token's row is still there, which keeps the site from starting, or its rows are gone but the site has not been rebuilt yet. An `app --replace` can stop halfway too: not every new App is made, or the site has not been rebuilt on the new ones.
- **Check (read-only, never prints a secret).** On Vercel, the project's Settings › Environment Variables page: the rows' names and environments (no value needs reading).
- **Fix.** Run the `app` step again: it makes the missing App and finishes the move or the replacement (removes the old token rows, rebuilds, and names the old App to delete). For swapped keys, replace the wrong role: `app --replace read` (Production) or `app --replace write` (Studio). Do not add App rows by hand.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** v0.14.14

### H-6 · Exit 1 · an environment's App can no longer read the content repository

- **Symptom.**

  > The {target} environment's App cannot read the content repo ({code}): it was deleted, uninstalled, or the repo was removed from it. Run the app step as app --replace {role}. It makes a new App for this environment and tells you which old one to delete.

- **Message key.** `setup.appUnusable`
- **Where.** The `env` step's probe, `resume`, and the Studio card ("GitHub no longer accepts your site's content App").
- **Cause.** The App was deleted on GitHub, its installation was removed, or the content repository was taken off the installation. Its rows are still on Vercel, but GitHub gives no token for it, so the site keeps showing its last good state.
- **Check (read-only, never prints a secret).** On GitHub, the content repository owner's Settings › GitHub Apps (installations) page: is the environment's App there, and on the content repository.
- **Fix.** If only the installation is missing, install the same App on the content repository again. Otherwise run `app --replace read` (Production) or `app --replace write` (Studio): it makes a new App, replaces its rows, rebuilds both branches and prints which old App to delete.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** v0.14.14

## Site, content, admin, Claude, go-live

### O-1 · Exit 1 · the site's details do not make a valid descriptor

- **Symptom.**

  > The site's answers do not make a valid descriptor. Ask these again: {fields}.
  >
  > berlo.json cannot be read. Run the site step again.

- **Message key.** `setup.descriptorInvalid`, `setup.descriptorUnreadable`
- **Where.** The `site` step.
- **Cause.** `site` writes the `berlo.json` descriptor from the person's answers (name, legal name, e-mail, phone, tax number, admin). An answer breaks its rules (the message names the fields), or the written `berlo.json` cannot be read.
- **Check (read-only, never prints a secret).** `node -e "JSON.parse(require('fs').readFileSync('berlo.json','utf8'))"` (runs without an error).
- **Fix.** Claude asks the named fields again and runs `site`.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### O-2 · Exit 1 · the site was not built with your own details

- **Symptom.**

  > Rendering the site (berlo:init) failed. Run the site step again.
  >
  > The brand images (berlo:arculat) were not made. Run the site step again.
  >
  > The site check found a problem ({script}). Run the site step again.
  >
  > {file} cannot be loaded. Run the site step again.
  >
  > {file} still holds sample text. Run the site step again with the company details.
  >
  > The site's canonical address is not the one the project serves. Run the site step again.
  >
  > The main and dev branches on GitHub are not at the local head. Run the site step again.

- **Message key.** `setup.renderFailed`, `setup.brandFailed`, `setup.berloCheckFailed`, `setup.tenantModuleUnreadable`, `setup.sampleLeft`, `setup.siteUrlHostWrong`, `setup.branchesNotPushed`
- **Where.** The `site` step.
- **Cause.** `site` renders the site's own files (`src/tenant/`) from the descriptor, makes the brand images, runs the site's checks, and pushes `main` and `dev`. One of these failed, a file still holds sample text, the site's canonical address is not the project's, or the two branches on GitHub are not at the local state.
- **Check (read-only, never prints a secret).** `node scripts/setup/check-step.mjs site --check --lang en` and `git status --short`.
- **Fix.** Run `site` again (with the company details when a sample is left). When `berloCheckFailed` names a script, its output says which file is wrong.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### O-3 · Exit 1 · the content store cannot be read, or is still empty

- **Symptom.**

  > A file of the content store cannot be read. Run this again.
  >
  > The content store has no site state yet. Run the seed step.
  >
  > The studio:admin command stopped. Check the network and the GitHub sign-in, then run this again.

- **Message key.** `setup.storeFileUnreadable`, `setup.storeNotSeeded`, `setup.adminCommandFailed`
- **Where.** The `seed`, `admin`, `connect` and `golive` steps.
- **Cause.** The walk reads the site's state, the editors and the first connection from the content repository. A file cannot be read, `seed` has not filled the store yet, or the `studio:admin` command stopped (network or GitHub sign-in).
- **Check (read-only, never prints a secret).** `gh api repos/<owner>/<content-repo>/contents --jq ".[].name"` (the store's files) and `gh api user --jq .login`.
- **Fix.** If the store is empty, run `seed`. Otherwise check the network and the GitHub sign-in (G-1), then run the step again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### O-4 · Exit 1 · the invitation link did not open

- **Symptom.**

  > The invitation link could not be opened. Run the setup in the Code tab of Claude Desktop, where the browser opens.
  >
  > No browser opener was found on this machine. Run the setup in the Code tab of Claude Desktop.
  >
  > The browser could not be opened. Run the setup in the Code tab of Claude Desktop.

- **Message key.** `setup.inviteNotOpened`, `setup.openerMissing`, `setup.openerFailed`
- **Where.** The `admin` step.
- **Cause.** The walk opens the invitation link in the machine's default browser and never shows it to Claude. This machine has no browser opener (a remote terminal, for example), or the browser did not open.
- **Check (read-only, never prints a secret).** On macOS `command -v open`, on Linux `command -v xdg-open`; on Windows `start` always exists.
- **Fix.** Run the setup in Claude Desktop's Code tab on your own machine, where the browser opens. If the link opened in the wrong browser, run `admin` again: the new link replaces the old one.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### O-5 · Exit 1 · no active admin yet, or the Studio does not answer

- **Symptom.**

  > There is no active admin yet. Open the invitation, set a password and sign in; if the link expired, run the admin step again.
  >
  > The Studio's sign-in page does not answer ({status}). Wait a minute, then run this again.

- **Message key.** `setup.noActiveAdmin`, `setup.studioUnreachable`
- **Where.** The `admin` check.
- **Cause.** The first admin is active once they set a password through the invitation and signed in. That has not happened, the link expired (it is valid for 7 days), or the Studio's sign-in page did not answer 200 (the message carries the code).
- **Check (read-only, never prints a secret).** Open the Studio's address (the `vercel` step's pass line names it) and its `/studio/belepes/` page.
- **Fix.** Open the invitation, set a password and sign in. If the link expired, run `admin` again. If the Studio does not answer, wait a minute and look at the `dev` deployment (V-8, V-9).
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### O-6 · Exit 1 · Claude has not connected to the Studio yet

- **Symptom.**

  > Claude has not connected to the Studio yet. Connect Claude to the Studio, then run this again. On a Team or Enterprise plan, if you cannot add a custom connector, the organisation's owner adds it under Organization settings › Connectors, and you connect on your own Connectors page.

- **Message key.** `setup.notConnected`
- **Where.** The `connect` check.
- **Cause.** The Studio records Claude's first MCP connection. It has not happened: the connector is not added, or it has not been used yet.
- **Check (read-only, never prints a secret).** Claude's Customize › Connectors lists the Studio's connector, at the Studio's address ending in `/api/studio/mcp/`.
- **Fix.** Add the connector as the install guide says: Add › Add custom connector, the Server URL is the Studio address ending in `/api/studio/mcp/`. The Sign-in method is OAuth, and the OAuth client is "Claude's OAuth client (CIMD)" by default: leave it as it is, no Client ID is needed. Then Connect, sign in on the Studio sign-in page, press "Connect and open desktop app" at the end, use the connector once, and run `connect` again. On a Team or Enterprise plan, if you cannot add a custom connector, the organisation's owner adds it (Organization settings › Connectors; labels last checked on 2026-11-30), and you connect on your own Connectors page. If the connector is added but its connection fails, see M-1.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

### O-7 · Exit 1 · the site is not live yet, or does not answer with its own title

- **Symptom.**

  > The site is not live yet. In the Studio, fill in the company details, make the first page, fix what the go-live check shows, and go live.
  >
  > The public site does not answer with the site's title ({status}). Wait a minute, then run this again.

- **Message key.** `setup.notLive`, `setup.siteNotServing`
- **Where.** The `golive` check.
- **Cause.** The site is live once it went live in the Studio (group L: the go-live check names every finding) and its public address answers 200 with a title holding the site's name. Go-live has not happened, or the public address shows something else (the message carries the code).
- **Check (read-only, never prints a secret).** The Studio's Go live panel (what it still lists), and the public address in a browser.
- **Fix.** In the Studio, fill in the company details, make the first page, fix the findings (L-1 to L-16), and go live. If the address does not show the site afterwards, wait a minute and run again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.11.0 (the first release with self-install)

## Updating to a newer release (`update.mjs`, the `studio-update` skill)

### U-1 · Exit 1 · git's merge driver is not set

- **Symptom.**

  > Git's merge driver (merge.ours.driver) is not set in this clone, so an update would make your own files conflict too. Run the repos step again; it sets it.

- **Message key.** `setup.mergeDriverMissing`
- **Where.** The `repos` step's check, and `resume`.
- **Cause.** `.gitattributes` marks your site's files with `merge=ours`, but that only acts when the clone's local git config sets `merge.ours.driver` to `true`. The setting is per machine and per clone; git does not carry it.
- **Check (read-only, never prints a secret).** `git config --local --get merge.ours.driver` (it must print `true`).
- **Fix.** Run the `repos` step again; it sets it. On an update, `update.mjs merge` sets it by itself too.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** since the first release with the `studio-update` skill

### U-2 · Exit 2 · the update cannot tell where from or what to

- **Symptom.**

  > Name a command: status, merge, resolve, abort, after or push. --help says what each one does.
  >
  > This clone has no remote named upstream, so it does not know where releases come from. Add it with the command in the README's "Updating" section, then run this again.
  >
  > I cannot tell which release your site is on: main contains none of the public release tags. If the clone did not come from the public repository, the update cannot run from here; ask for help.
  >
  > I do not recognise the shape of .studio-setup/update.json; another version probably wrote it. If no update is in progress, delete the file and start again with status.
  >
  > {tag} is not a release of the public repository. The status command lists the releases.

- **Message key.** `setup.updateUsage`, `setup.updateNoUpstream`, `setup.updateNoBaseTag`, `setup.updateStateUnknown`, `setup.updateTagUnknown`
- **Where.** Any `update.mjs` command.
- **Cause.** No command was named, the clone has no `upstream` remote, `main` contains none of the public releases, `.studio-setup/update.json` has another version's shape, or `--tag` is not a release of the public repository.
- **Check (read-only, never prints a secret).** `git remote -v` (is there an `upstream`), `git ls-remote --tags upstream` (the releases), `node scripts/setup/update.mjs status --lang en`.
- **Fix.** The README's "Updating" line adds the `upstream` remote. A state file of another shape: if no update is in progress, delete it and start again with `status`. `--tag` must be one of the releases `status` shows.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** since the first release with the `studio-update` skill

### U-3 · Exit 4 · the update does not start in this state

- **Symptom.**

  > The folder has uncommitted changes. Commit or stash them first, then run this again.
  >
  > A merge is unfinished. Finish it with resolve, or undo it with abort.
  >
  > The update runs on main; {branch} is checked out now. Switch to main (git switch main), then run this again.
  >
  > Your repository's main is ahead of this folder. Pull it first (git pull), then run this again.
  >
  > {tag} is not newer than the release your site is on ({current}), so I do not merge it.
  >
  > No merge is in progress, so there is nothing to resolve or undo.
  >
  > The merge in progress was not started by the update. Undo it with abort and start again with merge.
  >
  > There is no merged update waiting for its checks. merge comes first.

- **Message key.** `setup.updateTreeDirty`, `setup.updateMergeInProgress`, `setup.updateNotOnMain`, `setup.updateBehindOrigin`, `setup.updateTagNotNewer`, `setup.updateNoMergeInProgress`, `setup.updateMergeNotOurs`, `setup.updateNothingMerged`
- **Where.** The `update.mjs` commands `merge`, `resolve`, `abort` and `after`.
- **Cause.** An update starts only on a clean tree, on `main`, level with your own repository, and only to a newer release. `resolve` and `abort` work on a merge in progress that it started, `after` on a merged release.
- **Check (read-only, never prints a secret).** `git status`, `git branch --show-current`, `git log --oneline -1 origin/main`.
- **Fix.** Commit or set aside the changes, switch to `main`, pull your repository's newer state (`git pull`), then run it again. `resolve` finishes an unfinished merge, `abort` undoes it.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** since the first release with the `studio-update` skill

### U-4 · Exit 4 · the release's signature cannot be verified

- **Symptom.**

  > The SECURITY.md of the release you are on ({current}) carries no release signing key, so I cannot verify the new one. I do not merge it. Ask the publisher where the key is published.
  >
  > The signature of {tag} does not match the release key, so I do not merge it. Git may lack SSH signature checks (git 2.34 or newer is needed), or the tag did not come from the publisher. Do not merge it by hand either; ask the publisher.
  >
  > If the release key changed in between, merge the next release first: merge --tag {next}. A release that changes the key is still signed with the old one.

- **Message key.** `setup.updateSignerMissing`, `setup.updateTagUnverified`, `setup.updateTagStepHint`
- **Where.** The `update.mjs merge` command, before the merge.
- **Cause.** Every public release is an SSH-signed tag. The update reads the key from the `SECURITY.md` of the release your site is on and merges only a tag verified with it. The key is missing, or the tag is unsigned, signed by another key, a release of another name, or git is too old to check SSH signatures (before 2.34).
- **Check (read-only, never prints a secret).** `git --version`, and the command in `SECURITY.md`'s "Verifying a release" on the tag.
- **Fix.** Do not merge the tag another way. With an old git, update git and run it again. If you are several releases behind and the key changed in between, step to the next release (`merge --tag <next>`): the old key still signs it. If the tag still does not verify, ask the publisher.
- **Who.** the person at the machine; if that does not help, support
- **Since / fixed in.** since the first release with the `studio-update` skill

### U-5 · Exit 4 · core files are changed

- **Symptom.**

  > Stopped: these core files differ from the release: {files}. If I merge now your change stays, but where the release changes the same lines, its version wins. Move the change to an extension point, or say it may go ahead as it is (--core-edits keep).

- **Message key.** `setup.updateCoreEditsRefused`
- **Where.** The `update.mjs merge` command.
- **Cause.** The core is the Studio's shared part; a core file changed from the release would be carried silently by the merge until the release changes the same lines. So the update stops here and names the files. Every `check:mag` run says the same as a warning.
- **Check (read-only, never prints a secret).** `node scripts/check-core-edits.mjs` (one line per file).
- **Fix.** Move the change to an extension point (`docs/extension-points.md`), commit, and run it again. To keep the change as it is, after the person's yes `merge --core-edits keep` merges; on a conflict the release's version wins.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** since the first release with the `studio-update` skill

### U-6 · Exit 1 · the merge did not finish

- **Symptom.**

  > The merge stopped on conflicts in these files: core {core}, your site {tenant}, other files of yours {own}. resolve takes the release's version of the core files and yours of the site files, but the other files of yours are resolved by hand first.
  >
  > These files of yours still conflict: {files}. Resolve them (git add marks each as done), then run resolve again.
  >
  > Git did not start the merge; nothing changed. The reason is in git's output below (an untracked file in the way, for example).
  >
  > Undoing the merge failed. git status shows what is left; ask for help with its output.
  >
  > The commit failed. Check that your git name and e-mail are set (git config user.name, user.email), then run this again.
  >
  > A git command failed unexpectedly. Run this again; if it stops again, ask for help with git status's output.

- **Message key.** `setup.updateConflicts`, `setup.updateOwnConflictsLeft`, `setup.updateMergeFailed`, `setup.updateAbortFailed`, `setup.updateCommitFailed`, `setup.updateGitFailed`
- **Where.** The `update.mjs` commands `merge`, `resolve` and `abort`.
- **Cause.** The release and your change touched the same file, git did not start the merge (its output gives the reason), or a git step such as the commit failed (a missing git name or e-mail).
- **Check (read-only, never prints a secret).** `git status` (the conflicted files), `git config user.name`, `git config user.email`.
- **Fix.** `resolve` takes the release's version of core files and yours of your site files; Claude resolves your other files with you (`git add`), then `resolve` again. `abort` gives up.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** since the first release with the `studio-update` skill

### U-7 · Exit 1 · the merged release does not pass the checks

- **Symptom.**

  > Installing the packages (npm install) failed. The reason is in the output below; fix it and run after again.
  >
  > A check failed: {command}. The error is in the output below. Fix your own code, never a core file; then commit and run after again.
  >
  > After the checks these files changed, and I cannot tell whether to keep them: {files}. Look at them, commit or restore them, then run after again.

- **Message key.** `setup.updateInstallFailed`, `setup.updateChecksFailed`, `setup.updateLeftChanges`
- **Where.** The `update.mjs after` command.
- **Cause.** Installing the packages, regenerating the generated files or the extension-point document, `npm run check` or the type check failed, the generated files did not settle in three rounds, or something besides the lock and the generated files changed. A common cause: your own code uses a part of the core the release changed.
- **Check (read-only, never prints a secret).** The output the command quotes (the lines starting `  | `), and `git status`.
- **Fix.** Fix your own code, never a core file. Commit, and run `after` again.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** since the first release with the `studio-update` skill

### U-8 · Exit 4 · only a checked state can be pushed, the Studio branch first

- **Symptom.**

  > This state is not checked: it changed since after ran, or after has not run. Run after, then push.
  >
  > The Studio branch comes before the live site, so the Studio runs the same core as the site: push --target preview first, check that the Studio works at its own address, then the live site.

- **Message key.** `setup.updateNotChecked`, `setup.updatePreviewFirst`
- **Where.** The `update.mjs push` command.
- **Cause.** A push sends only the commit `after` passed, and to the live site only after the Studio branch (`dev`), so the Studio and the site run the same core.
- **Check (read-only, never prints a secret).** `git log --oneline -1`, and `checkedHead` in `.studio-setup/update.json`.
- **Fix.** Run `after`, then `push --target preview`; the live site (`push --target production`) comes after that.
- **Who.** Claude (the skill), with the person's answer
- **Since / fixed in.** since the first release with the `studio-update` skill

### U-9 · Exit 1 · a fetch or a push failed

- **Symptom.**

  > Your repository refused the push because the {target} branch holds a change this folder lacks. I do not overwrite it. Look at what is there before we go on.
  >
  > The push ({target}) failed. Check that you are signed in to GitHub (gh auth status) and online, then run this again.
  >
  > Fetching from the {remote} remote failed. Check the internet connection and that git remote -v shows the right address, then run this again.

- **Message key.** `setup.updatePushRejected`, `setup.updatePushFailed`, `setup.updateFetchFailed`
- **Where.** The `update.mjs` commands `status`, `merge` and `push`.
- **Cause.** No internet, the GitHub sign-in expired, a remote tag points elsewhere than the local one of the same name, or your repository's branch holds a commit this folder lacks (so the repository refuses the push).
- **Check (read-only, never prints a secret).** `gh auth status`, `git remote -v`, `git log --oneline -3 origin/dev`.
- **Fix.** Sign in again (`gh auth login`) and run it again. For a refused push, look at what is on the branch; never overwrite it.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** since the first release with the `studio-update` skill

## The `studio:admin` command: content store, first admin, password

### A-1 · Exit 2 · the command line is incomplete or contradictory

- **Symptom.**

  > Give the content store's access in an env file: --env-file <file>. The file holds the STUDIO_CONTENT_BACKEND row and the rows that go with it (for git: the repo, the branch and the GitHub token).
  >
  > --store-env and --env-file cannot be used together: the store's access comes either from the environment or from the file. Leave one out and run it again.
  >
  > The {command} command needs: {option}.
  >
  > --invite belongs to the first-admin command only, and --studio-host to first-admin --invite, invite-editor and restore-editor. Nothing changed.
  >
  > The value of --studio-host is not a host name. Give the host only, without https:// or a path, for example studio.example.com. Nothing changed.

- **Message key.** `studioAdmin.envFileNeeded`, `studioAdmin.storeEnvWithEnvFile`, `studioAdmin.missingOption`, `studioAdmin.inviteOnlyFirstAdmin`, `studioAdmin.studioHostInvalid`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** The store's access comes either from an env file (`--env-file`) or from the environment (`--store-env`, which the setup walk uses), and from exactly one. A required flag is missing, or `--invite` went to a command other than `first-admin`, or `--studio-host` to a command that opens no invitation (`first-admin --invite`, `invite-editor`, `restore-editor`).
- **Check (read-only, never prints a secret).** The message names the missing or wrong flag; the header of `scripts/studio-admin.mjs` lists the commands.
- **Fix.** Run it again with the right flags. `--studio-host` is the host name only, without `https://` or a path. Started from the setup walk, run the step again.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** since the own line's admin commands (before v0.11.0)

### A-2 · Exit 2 · a secret reached the command line

- **Symptom.**

  > The value of {flag} cannot be given on the command line: other users of the machine see it, and it lands in the shell history. The store's access goes into the --env-file file, and the command asks for the password itself. Treat what you just typed as leaked.
  >
  > Value {index} on the command line looks like a token. A token cannot be given on the command line: other users of the machine see it, and it lands in the shell history. Nothing changed. Treat this token as leaked: revoke it on GitHub and make a new one.

- **Message key.** `studioAdmin.secretOnArgv`, `studioAdmin.tokenOnArgv`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** The store's access, a token or a password came as a command-line argument. Other users of the machine can see a command line, and it lands in the shell history, so the command stops and changes nothing.
- **Check (read-only, never prints a secret).** Nothing to check: what reached the command line counts as leaked.
- **Fix.** Revoke a token on GitHub and make a new one; put the access into a 0600 env file (`--env-file`). The command asks for the password itself, with hidden input. Remove it from the shell history if it stayed there.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** since the own line's admin commands (before v0.11.0)

### A-3 · Exit 2 · the env file or the environment's access is unusable

- **Symptom.**

  > The env file cannot be used: {reason}. Nothing changed.
  >
  > The store access passed in the environment cannot be used: {reason}. Nothing changed. Run the setup step again; it passes the right values.
  >
  > the file does not exist
  >
  > the file is a symbolic link, which is never followed
  >
  > the file is not owned by your user
  >
  > it is not a regular file
  >
  > it cannot be opened
  >
  > a line in it is not NAME=value
  >
  > its token looks like a placeholder, not a real key

- **Message key.** `studioAdmin.envFileUnusable`, `studioAdmin.storeEnvUnusable`, `studioAdmin.reason_absent`, `studioAdmin.reason_symlink`, `studioAdmin.reason_owner`, `studioAdmin.reason_not-a-file`, `studioAdmin.reason_unreadable`, `studioAdmin.reason_shape`, `studioAdmin.reason_placeholder`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** The command reads the access only from a checked place: an existing regular file you own, not a symbolic link, with `NAME=value` lines and a real (not sample) token. The message names the reason; started from the setup walk, the environment's values are wrong.
- **Check (read-only, never prints a secret).** `ls -l <env file>` (you own it, `-rw-------`, not a link), and `grep -c "=" <env file>`. Never print the values.
- **Fix.** Fix the named reason (create the file, replace the link with the real file, set the owner and mode 0600, rewrite the lines, put in a real token), then run again. Started from the setup walk, run the step again.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** since the own line's admin commands (before v0.11.0)

### A-4 · Warning · the env file's permissions were tightened (a warning)

- **Symptom.**

  > Other users of this machine could read the env file ({oldMode}). Its mode is now 0600.

- **Message key.** `studioAdmin.envFileWidened`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** Other users of the machine could read the env file. The command tightened it to 0600 and went on.
- **Check (read-only, never prints a secret).** `ls -l <env file>`: `-rw-------`.
- **Fix.** If anyone else works on the machine, treat the token as seen: revoke it and make a new one.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** since the own line's admin commands (before v0.11.0)

### A-5 · Exit 2 · the content store's settings are incomplete or point to the wrong place

- **Symptom.**

  > The content store's settings in the env file are incomplete or wrong: {detail}
  >
  > STUDIO_CONTENT_DIR points at the repo's content/ folder. That is a generated mirror the deployment does not read. Point at a clone of the content repo.

- **Message key.** `studioAdmin.storeConfig`, `studioAdmin.mirrorRefused`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** In the env file `STUDIO_CONTENT_BACKEND` is not `git` or `file`, a row that belongs to it is missing (for git the repository, the branch and the token; for file `STUDIO_CONTENT_DIR`), or `STUDIO_CONTENT_DIR` points at the repository's `content/` folder, which is only a generated mirror.
- **Check (read-only, never prints a secret).** `grep -o "^[A-Z_]*=" <env file>`: the rows' names, without values.
- **Fix.** Add the named row, or point at a clone of the content repository, then run again.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** since the own line's admin commands (before v0.11.0)

### A-6 · Exit 1 · the content store cannot be reached

- **Symptom.**

  > The content store could not be reached; nothing changed. Check the network and the token's permissions, then run it again.

- **Message key.** `studioAdmin.storeFailed`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** The network or GitHub did not answer, or the token does not reach the content repository (expired, revoked, for another repository, too few permissions). Nothing changed.
- **Check (read-only, never prints a secret).** `gh api repos/<owner>/<content-repo> --jq .full_name` with your own sign-in, and the token's expiry and repository on GitHub's Fine-grained tokens page.
- **Fix.** Check the network, and if the token is the cause make a new one (K-5). Then run again.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** since the own line's admin commands (before v0.11.0)

### A-7 · Exit 4 · the content repository is empty

- **Symptom.**

  > The content repo's "{branch}" branch has no commit yet. Add a README to it on GitHub (Add a README), then run this again.

- **Message key.** `studioAdmin.emptyRepo`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** The content repository's branch has no commit yet, and the store cannot write into an empty repository.
- **Check (read-only, never prints a secret).** `gh repo view <owner>/<content-repo> --json isEmpty`: `true`.
- **Fix.** Create a README on GitHub (Add a README), then run again.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** since the own line's admin commands (before v0.11.0)

### A-8 · Exit 2 · the site's languages are unknown, or no page exists for them

- **Symptom.**

  > The site's languages are not known. Give them as --locales hu,en, or fill in the "locales" field of berlo.json.
  >
  > The starting content has no page for {locales}, so nothing was written.

- **Message key.** `studioAdmin.noLocales`, `studioAdmin.noPages`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** `seed-content` takes the site's languages from the `locales` field of `berlo.json` or from `--locales`, and the starter content needs a page for each. Neither is given, or no page exists for a given language.
- **Check (read-only, never prints a secret).** `node -e "console.log(require('./berlo.json').locales)"`.
- **Fix.** Give the languages (`--locales hu,en`) or fill in the `locales` field of `berlo.json`; the starter content brings Hungarian and English pages.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** since the own line's admin commands (before v0.11.0)

### A-9 · Exit 4 · the content store is already filled

- **Symptom.**

  > The content store already holds a site state (oldal.json), so nothing was written. A seeded store does not need seeding again.

- **Message key.** `studioAdmin.seedExists`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** The store already holds a site state (`oldal.json`). `seed-content` never overwrites a filled store, so nothing is lost. The refusal is on purpose.
- **Check (read-only, never prints a secret).** `gh api repos/<owner>/<content-repo>/contents/oldal.json --jq .path`.
- **Fix.** Nothing to do: the store is ready. The setup walk counts it as a passed `seed` step.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** since the own line's admin commands (before v0.11.0)

### A-10 · Exit 4 · an editor list exists, or the invitation went to another address

- **Symptom.**

  > This store already has an editor list, so no new admin was created and nothing changed. To set an existing editor's password: npm run studio:admin -- jelszo --env-file <file> --email <address>
  >
  > This store already has an invited admin with another e-mail address, so no new invitation was issued and nothing changed. Run it again with the address the first invitation went to.

- **Message key.** `studioAdmin.editorsExist`, `studioAdmin.inviteOtherEditor`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** A first admin can be added only to an empty editor list. If a list exists, or an invited admin with another address is in it, the command changes nothing. The refusal is on purpose.
- **Check (read-only, never prints a secret).** The Studio's editor list, or `gh api repos/<owner>/<content-repo>/contents/editors.json --jq .path`.
- **Fix.** The `jelszo` command sets an existing editor's password. For a new invitation, run again with the address the first one went to.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** since the own line's admin commands (before v0.11.0)

### A-11 · Exit 2 · the password does not match, is empty or weak

- **Symptom.**

  > The two passwords differ. Nothing changed.
  >
  > No password on the input. Nothing changed.
  >
  > The password is not strong enough; nothing changed:

- **Message key.** `studioAdmin.passwordMismatch`, `studioAdmin.passwordEmpty`, `studioAdmin.passwordWeak`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** The two passwords typed differ, no password came on the input, or it does not meet the strength rule (the message lists what is missing). Nothing changed.
- **Check (read-only, never prints a secret).** Nothing to check; never print the password.
- **Fix.** Run again and type the same strong password twice. The invitation path (`first-admin --invite`) asks for it in the browser instead.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** since the own line's admin commands (before v0.11.0)

### A-12 · Exit 1 · the invitation was made, but the browser did not open

- **Symptom.**

  > The invitation is ready (valid until {expires}), but the browser could not be opened, and the link is not printed, for safety. Run the setup in Claude Code, in the Code tab of Claude Desktop, where the browser opens. Running it again issues a new link and ends this one.

- **Message key.** `studioAdmin.inviteOpenerFailed`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** For safety the invitation link opens only in the browser and is never printed. The browser could not be opened on this machine (O-4).
- **Check (read-only, never prints a secret).** On macOS `command -v open`, on Linux `command -v xdg-open`.
- **Fix.** Run the setup in Claude Desktop's Code tab on your own machine. Running again gives a new link and ends the current one.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** since the own line's admin commands (before v0.11.0)

### A-13 · Exit 2 · an unknown command or flag

- **Symptom.**

  > Value {index} on the command line is not a known flag, or is one value too many, so nothing changed. The commands and their flags:
  >
  > That command is not known, so nothing changed. The commands and their flags:

- **Message key.** `studioAdmin.flagUnknown`, `studioAdmin.commandUnknown`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** The command's name or a flag is mistyped, or a value has no flag (for example two words after `--email`). The message gives only the position and never repeats what was typed, since it could be a secret. The help follows it.
- **Check (read-only, never prints a secret).** `npm run studio:admin -- --help` lists the commands and their flags.
- **Fix.** Fix the value at the named position as the help shows, and run it again. Started from the setup walk, run the step again.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** with this text since v0.11.3; before it the same refusal showed in Hungarian text outside the catalogue

### A-14 · Exit 2 · no editor with this address

- **Symptom.**

  > This store has no editor with the given e-mail address ({store}). Check the address's spelling and run it again. Nothing changed.

- **Message key.** `studioAdmin.editorNotFound`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** The `jelszo`, `kulcs`, `kulcs-vissza`, `revoke-editor` or `restore-editor` command found no editor for the given e-mail address in this store. Letter case does not matter. It does not even ask for a password then, so nobody types one for a mistyped address.
- **Check (read-only, never prints a secret).** The message names the store. Check that the env file points at the right store. In a clone of the content store, `jq -r '.editors[].email' editors.json` prints only the editors' addresses; never copy the whole file into the conversation, since it holds password hashes.
- **Fix.** Run it again with the right address or the right env file. If the store has no editor yet, run `first-admin` first.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** with this text since v0.11.3; before it the same refusal showed in Hungarian text outside the catalogue

### A-15 · Exit 4 · the editor's access is revoked

- **Symptom.**

  > Editor {id}'s access is revoked, so it gets no password. If the person needs to work again, restore-editor gives them a new invitation, where they set a new password. Nothing changed.
  >
  > Editor {id}'s access is revoked, so it gets no key. If the person needs to work again, restore them first with restore-editor. Nothing changed.

- **Message key.** `studioAdmin.editorRevokedNoPassword`, `studioAdmin.editorRevokedNoKey`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** The editor's record has the `revoked` status. The record stays for the audit trail, but it can get no password and no agent key, since its sign-in and its calls would fail anyway. The `revoke-editor` command revokes an editor (before v0.11.6 only a hand edit of the store did).
- **Check (read-only, never prints a secret).** In a clone of the content store: `jq -r '.editors[] | [.id, .status] | @tsv' editors.json`.
- **Fix.** If the person needs to work again: `npm run studio:admin -- restore-editor --env-file <file> --email <address> --studio-host <host>`. They get a new invitation and set a new password there; their old password, sessions and keys do not come back. The `kulcs` command gives an agent key after that.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** with this text since v0.11.3; before it the same refusal showed in Hungarian text outside the catalogue

### A-16 · Exit 2 · a key command's value is wrong

- **Symptom.**

  > --nap takes a whole number from 1 to {max}. Nothing changed.
  >
  > Editor {id} has no live key with the given id. Nothing changed.

- **Message key.** `studioAdmin.keyDaysInvalid`, `studioAdmin.noLiveKeyWithId`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** The `kulcs` command's `--nap` value is not a whole number from 1 to 30, or the `kulcs-vissza` command's `--id` matches no live key of the editor (a mistyped id, or the key is already revoked).
- **Check (read-only, never prints a secret).** In a clone of the content store, `jq -r '.editors[] | select(.email == "<address>") | .secrets[] | select(.revokedAt == null) | .id' editors.json` prints only the live keys' ids, never their hashes.
- **Fix.** Run it again with a `--nap` value from 1 to 30, or the right `--id`. Without `--id` every live key of the editor is revoked.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** with this text since v0.11.3; before it the same refusal showed in Hungarian text outside the catalogue

### A-17 · Exit 2 · the role's value is wrong, or it went to the wrong command

- **Symptom.**

  > The value of --role can be one of: {roles}. Nothing changed.
  >
  > --role belongs to the invite-editor command only. Nothing changed.

- **Message key.** `studioAdmin.roleInvalid`, `studioAdmin.roleOnlyInviteEditor`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** `--role` belongs to `invite-editor` only, and it can only be one of the Studio's roles: `admin`, `publikalo`, `szerkeszto`, `olvaso`. Left out, it is `szerkeszto`.
- **Check (read-only, never prints a secret).** `npm run studio:admin -- --help` lists the commands and their flags.
- **Fix.** Run it again with one of the listed roles, or without `--role`.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** since v0.11.6

### A-18 · Exit 4 · the editor's status does not fit the command

- **Symptom.**

  > This store already has an editor with this address ({id}), active or revoked, so no invitation was made. The jelszo command sets a password, and restore-editor brings a revoked editor back. Nothing changed.
  >
  > Editor {id}'s access is not revoked, so there is nothing to restore. For a forgotten password use the jelszo command. Nothing changed.

- **Message key.** `studioAdmin.editorExists`, `studioAdmin.editorNotRevoked`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** `invite-editor` invites only a new or still invited address: it never invites an active or revoked editor again, since the record stays for the audit trail. `restore-editor` restores only a revoked editor. The refusal is on purpose; nothing changed.
- **Check (read-only, never prints a secret).** In a clone of the content store: `jq -r '.editors[] | [.id, .email, .status] | @tsv' editors.json`.
- **Fix.** For an active editor's forgotten password use `jelszo`; for a revoked editor use `restore-editor`.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** since v0.11.6

### A-19 · Exit 4 · the last active admin cannot be revoked

- **Symptom.**

  > {id} is the site's only active administrator. Revoking it would leave nobody to manage the editors, so the command does not revoke it. Invite another admin first (invite-editor --role admin) and let them accept. Nothing changed.

- **Message key.** `studioAdmin.lastActiveAdmin`
- **Where.** The `npm run studio:admin` command (`seed-content`, `first-admin`, `jelszo`, `kulcs`, `kulcs-vissza`, `invite-editor`, `revoke-editor`, `restore-editor`), and the setup walk's `seed` and `admin` steps, which run it.
- **Cause.** `revoke-editor` never revokes the site's only active admin, since nobody could manage the editors in the Studio after it. The refusal is on purpose; nothing changed.
- **Check (read-only, never prints a secret).** In a clone of the content store: `jq -r '.editors[] | select(.role == "admin" and .status == "active") | .id' editors.json`.
- **Fix.** Invite another admin first (`invite-editor --role admin`), wait until they set their password, then run the revocation again.
- **Who.** whoever runs the command (the site's owner or the operator)
- **Since / fixed in.** since v0.11.6

## A second language on the site

### N-1 · No error message · the Studio build fails after a language was added in the code

- **Symptom.**

  The site stays on its previous build and changes do not show. The new build stops with an error, and the Studio does not say why.

- **Where.** The build log of Vercel (or of your own server), and the last commit of the site's code repository.
- **Cause.** Someone, usually Claude Code, switched another language on by hand in the language list of `src/tenant/nyelvek.ts` or `berlo.json`. The build renders every listed language and throws for one whose landing page or menu is missing, because that language has no content in the store.
- **Check (read-only, never prints a secret).** `git log -3 --stat -- src/tenant/nyelvek.ts berlo.json`: a recent commit that changes one of them, with the build log naming the landing page or the menu.
- **Fix.** Revert that commit (`git revert <commit>`) and push; the next build runs. Do not fill in the missing content by hand. A second language takes two steps: first Claude prepares the language's content in the Studio chat (`studio_prepare_site_language`), then `npm run site:language -- enable` switches it on in the site's folder, with Claude Code leading.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** fixed in the release after v0.14.76: a language's content can be prepared, and a check stops a language without content before the build

### N-2 · No error message · the check stops: a language has no content in the store

- **Symptom.**

  `npm run check`, or the first step of `npm run build` (`check:locale-content`), stops with an ERROR line that names the language, the missing document (the landing page or the menu) and its state.

- **Where.** The site's code folder: `npm run check`, the first step of `npm run build`, the checks of the update and the design walk, and Vercel's build log.
- **Cause.** The code names a language that has no published landing page or valid menu in the content store, or whose menu no longer matches the base-language one. The check reads the store the site is built from, not the code's `content/` folder.
- **Check (read-only, never prints a secret).** `npm run site:language -- status`: it shows per language what is prepared.
- **Fix.** Ask Claude in the Studio chat to prepare the language (`studio_prepare_site_language`), then run the check again. If the language was written into the code by hand, revert that commit first (N-1).
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### N-3 · No error message · the check stops: the descriptor and the language file disagree

- **Symptom.**

  The ERROR line of `check:locale-content` says that `berlo.json` and `src/tenant/nyelvek.ts` name different languages, and names the `sync` command.

- **Where.** The site's code folder: `npm run check`, the first step of `npm run build`, the checks of the update and the design walk, and Vercel's build log.
- **Cause.** One of the two files was edited by hand. The language file is rendered from the descriptor and is not edited by hand.
- **Check (read-only, never prints a secret).** `git diff -- berlo.json src/tenant/nyelvek.ts` and `git log -3 --stat -- berlo.json src/tenant/nyelvek.ts`.
- **Fix.** `npm run site:language -- sync`: it re-renders the language file from the descriptor. If a language without content was written into the descriptor by hand, revert that first.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### N-4 · No error message · the check stops: no readable content store

- **Symptom.**

  The ERROR line of `check:locale-content` says it cannot prove the second language because it reaches no store, and names the store settings and `gh auth login`.

- **Where.** The site's code folder: `npm run check`, the first step of `npm run build`, the checks of the update and the design walk, and Vercel's build log.
- **Cause.** The site has a second language, and the clone has neither store settings in the environment nor a setup state with the content repository. The check stops on purpose then, and does not read the code's `content/` folder instead.
- **Check (read-only, never prints a secret).** `gh auth status` (it prints no token), and whether `.studio-setup/state.json` exists.
- **Fix.** On a self-installed site sign in: `gh auth login`, then run it again. On an operator's machine the store settings come from the environment; never type them on a command line.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### N-5 · No error message · the check stops: reading the store failed

- **Symptom.**

  The ERROR line of `check:locale-content` names a network or permission failure while reading the content store.

- **Where.** The site's code folder: `npm run check`, the first step of `npm run build`, the checks of the update and the design walk, and Vercel's build log.
- **Cause.** There is no internet, GitHub did not answer, or the sign-in expired or cannot see the content repository. The check does not switch to another source then.
- **Check (read-only, never prints a secret).** `gh auth status`, and whether the content repository opens on GitHub with your own account.
- **Fix.** Restore the connection or the sign-in (`gh auth login`), then run it again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### N-6 · Exit 2 · the site:language command is incomplete, or the language cannot be chosen

- **Symptom.**

  > Give a command: npm run site:language -- status, enable and the language's code (for example enable en), or sync. status shows what is prepared, enable switches a prepared language on, and sync re-renders the language file from the descriptor. No command commits or uploads anything.
  >
  > The Studio cannot switch this language on. The languages to choose from: {allowed}.

- **Message key.** `setup.siteLanguageUsage`, `setup.siteLanguageUnsupported`
- **Where.** The `npm run site:language` command in the site's code folder, and the `studio-language` skill that walks Claude Code through it.
- **Cause.** The command got no command word, or a language code the Studio does not know as a site language. Nothing changed.
- **Check (read-only, never prints a secret).** The message lists the commands and the languages to choose from.
- **Fix.** Run it again with the right command word and language code, for example `npm run site:language -- status`.
- **Who.** Claude (the skill)
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### N-7 · Exit 4 · the language cannot be switched on: its content is not ready

- **Symptom.**

  > The site's {language} content is not prepared in the store yet, so the language cannot be switched on, and no file changed. Ask Claude in the Studio chat to prepare the site's {language} version. When it is done, run this again.
  >
  > The site's {language} content is not complete: the landing page or the menu is missing, or the menu no longer matches the base-language one. Ask Claude in the Studio chat to prepare the language again.
  >
  > The base-language landing page changed since the site's {language} content was prepared, so the two landing pages' blocks no longer match. Ask Claude in the Studio chat to prepare the language again, then run this again.

- **Message key.** `setup.siteLanguageNotPrepared`, `setup.siteLanguageStatusIncomplete`, `setup.siteLanguageLandingDiffers`
- **Where.** The `npm run site:language` command in the site's code folder, and the `studio-language` skill that walks Claude Code through it.
- **Cause.** The store lacks the new language's published landing page or menu, the menu no longer matches the base-language one, or the base-language landing page got a new block since the preparing. `enable` writes no file then.
- **Check (read-only, never prints a secret).** `npm run site:language -- status`.
- **Fix.** Ask Claude in the Studio chat to prepare the language (again), say yes to its plan, then run `enable` again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### N-8 · Exit 4 · the switch stops because of the code's state

- **Symptom.**

  > The site's {language} language is already switched on, so there is nothing to do.
  >
  > This file has unsaved (uncommitted) changes: {file}. Commit or undo them, then run this again.
  >
  > The site's descriptor does not accept the new language, because this field is missing or wrong for it: {field}. Add it to the descriptor, then run this again. No file changed.
  >
  > The site's descriptor and the language file name different languages. npm run site:language -- sync re-renders the language file from the descriptor.

- **Message key.** `setup.siteLanguageAlreadyOn`, `setup.siteLanguageDirty`, `setup.siteLanguageDescriptorRefused`, `setup.siteLanguageListsDiffer`
- **Where.** The `npm run site:language` command in the site's code folder, and the `studio-language` skill that walks Claude Code through it.
- **Cause.** The language is already on; the descriptor or the language file has uncommitted changes; a per-language field of the descriptor is missing for the new language; or the descriptor and the language file name different languages. The command wrote no file in any of these cases.
- **Check (read-only, never prints a secret).** `git status --short -- berlo.json src/tenant/nyelvek.ts`, and the field the message names in `berlo.json`.
- **Fix.** Commit or undo the uncommitted change; add the named field for the new language; for differing lists run `sync`. Then run `enable` again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### N-9 · Exit 1 · site:language cannot reach the store, or the check after the switch found a fault

- **Symptom.**

  > I cannot reach the site's content store, so I cannot see what is prepared. Sign in to GitHub (gh auth login), or give the store settings in the environment, then run this again.
  >
  > Reading the content store failed. Check that there is internet and that your GitHub sign-in is valid (gh auth status), then run this again.
  >
  > The check after the switch found a fault, so both files were put back as they were. The fault is in the lines above.

- **Message key.** `setup.siteLanguageNoStore`, `setup.siteLanguageStoreFailed`, `setup.siteLanguageGateFailed`
- **Where.** The `npm run site:language` command in the site's code folder, and the `studio-language` skill that walks Claude Code through it.
- **Cause.** The command reads from the store what is prepared, and checks again after the switch. If the store cannot be reached or the check finds a fault, it stops and puts the two files back as they were.
- **Check (read-only, never prints a secret).** `gh auth status`, and the ERROR lines of the command's output (N-2 to N-5).
- **Fix.** Restore the sign-in or the connection, or fix what the ERROR line names, then run it again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### N-10 · Exit 3 · site:language lacks the gh tool or the sign-in

- **Symptom.**

  > Reading the content store needs GitHub's command-line tool (gh), and it is not installed on this machine. Install it (https://cli.github.com), sign in with it (gh auth login), then run this again.
  >
  > Reading the content store needs you to be signed in to GitHub. Run gh auth login, then start this again.

- **Message key.** `setup.siteLanguageGhMissing`, `setup.siteLanguageSignIn`
- **Where.** The `npm run site:language` command in the site's code folder, and the `studio-language` skill that walks Claude Code through it.
- **Cause.** On a self-installed site the command reaches the content repository with GitHub's command-line tool. If `gh` is not installed the exit code is 3; if it is installed and not signed in, the code is 6. Nothing changed.
- **Check (read-only, never prints a secret).** `gh --version` and `gh auth status`.
- **Fix.** Install `gh` (E-1), sign in with `gh auth login`, then run it again.
- **Who.** the person at the machine
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### N-11 · Warning · the new language still shows unfinished parts

- **Symptom.**

  > These menu entries will show without a link in the new language, because their page has no variant yet: {labels}.
  >
  > These links of the landing page find no page in the new language, because their target has no variant yet: {links}.
  >
  > The frame (header and footer) is not translated into {language} yet; until then it shows in the base language. It can be translated in the Studio after the switch.

- **Message key.** `setup.siteLanguageUnlinked`, `setup.siteLanguageLinks`, `setup.siteLanguageFrameInherited`
- **Where.** The `npm run site:language` command in the site's code folder, and the `studio-language` skill that walks Claude Code through it.
- **Cause.** `status` lists what will show unfinished: the menu entry of a page without a variant shows without a link, a landing-page link to such a page finds no page, and the frame stays in the base language until it is translated. This is no fault; the build runs.
- **Check (read-only, never prints a secret).** `npm run site:language -- status`, and the new language's address on the Studio branch.
- **Fix.** After the switch make the missing pages' language variants in the Studio („Nyelvi változat…”) and translate the frame, before the live site.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### N-12 · Exit 4 · the new language cannot go live because of the privacy notice

- **Symptom.**

  > The site's {language} language cannot go live yet, because the privacy notice of a form or a newsletter signup on the landing page is not published in the new language.
  >
  > The landing page's privacy link leads to a page with no published variant in the new language. There are two ways out. If the site has a separate Studio branch or a preview, the page's variant is made in the Studio after the switch, and you publish it there. The Studio's own template notice can also be prepared hidden by Claude before the switch, and after you have read its whole text, Claude publishes it on your yes.
  >
  > The privacy notice's variant in the new language is already in the store, hidden. Ask Claude in the Studio chat to show you its whole text and to publish it after your yes: the language can go live only after that.
  >
  > The privacy notice's variant in the new language exists, hidden. Read it in the Studio and publish it: the language can go live only after that.
  >
  > The privacy notice is in the firm's own wording, so the Studio does not write its text in the new language. The firm's own text in the new language has to exist first, published in the Studio as the page's language variant. That can be made after the switch, on a stage visitors do not reach (a Studio branch or a preview). If the site has a single stage, it has no such stage, and the language cannot be switched on this way.

- **Message key.** `setup.siteLanguageNotLiveReady`, `setup.siteLanguagePrivacyLink`, `setup.siteLanguagePrivacyHiddenOff`, `setup.siteLanguagePrivacyHiddenOn`, `setup.siteLanguageOwnNotice`
- **Where.** The `npm run site:language` command in the site's code folder, and the `studio-language` skill that walks Claude Code through it.
- **Cause.** The landing page has a form or a newsletter signup, and its privacy notice has no published variant in the new language. A form may not reach a visitor without its notice, so nothing is pushed to a stage visitors reach then. A variant prepared hidden does not count either until it is published.
- **Check (read-only, never prints a secret).** `npm run site:language -- status`: it names which way out applies to this site and this notice.
- **Fix.** Claude prepares the Studio's template notice hidden, shows you its whole text, and publishes it after your yes. If the language is already on, on the Studio branch or the preview, read and publish the hidden page in the Studio. For a notice in the firm's own wording the firm's own text is needed in the new language, as the page's language variant; a site with a single stage has no place for that, so ask for help there.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### N-13 · Exit 4 · the update or the design walk stops because of the check command's shape

- **Symptom.**

  > The site has a second language, and the check command in package.json is not a plain chain of checks, so the language check cannot be given a store, and the check did not start. The check command is part of the core: restore the release version of it, then run this again.

- **Message key.** `setup.siteLanguageCheckNotSplit`
- **Where.** The `npm run site:language` command in the site's code folder, and the `studio-language` skill that walks Claude Code through it.
- **Cause.** On a two-language site the walk runs the checks one by one, so that only the language check gets the store. If the `check` command in `package.json` is not a plain chain of `npm run` steps, it cannot do that, and does not start the check.
- **Check (read-only, never prints a secret).** `git diff <the release tag> -- package.json`: it shows how the `check` command differs from the release's.
- **Fix.** Restore the `check` command to the release's form and put your own check into a separate command, then run it again.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

## What looks like a fault

### B-1 · No error message · the article is published, but the public address shows the construction page

- **Symptom.**

  The Studio says the article is published, yet every address of the public site shows the construction page.

- **Where.** The public site, in a new site's first days.
- **Cause.** The site as a whole is not live yet. `seed` starts it as under construction, and until someone presses „Élesítem az oldalt” (go live) in the Studio, the public address shows only that page, however many pages or articles are published.
- **Check (read-only, never prints a secret).** The Studio's Go live panel: while it still lists findings, the site is not live.
- **Fix.** Fix the panel's findings (group L) and go live.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since self-install

### B-2 · No error message · after a password change Claude cannot reach the Studio

- **Symptom.**

  Claude's Studio tools fail, or Claude asks to reconnect, right after a password change.

- **Where.** Claude (Desktop, Cowork, claude.ai) with the Studio connector.
- **Cause.** Changing the password (in the Studio or with `studio:admin -- jelszo`) revokes all of the editor's earlier Claude access on purpose, so access gained with a leaked password ends too.
- **Check (read-only, never prints a secret).** The Studio connector in Claude's Customize › Connectors.
- **Fix.** Disconnect and connect the connector again, sign in with the new password, and approve.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the Studio's OAuth connection (working as designed)

### B-3 · No error message · the Cowork side pane asks to sign in again

- **Symptom.**

  The Studio is signed in in the browser, yet Claude's side pane shows the sign-in page.

- **Where.** Claude Desktop's Cowork side pane.
- **Cause.** The side pane keeps its own cookies and does not see the browser's sign-in.
- **Check (read-only, never prints a secret).** Nothing to check.
- **Fix.** Sign in in the pane too. Type the password into the pane's field yourself; do not ask Claude to.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the Cowork side pane

### B-4 · No error message · after go-live the sitemap is empty or old

- **Symptom.**

  The site is live, yet `/sitemap.xml` shows an empty list or an old state.

- **Where.** The public site's `/sitemap.xml`.
- **Cause.** In older releases Vercel did not refresh the sitemap's cached copy after a publish.
- **Check (read-only, never prints a secret).** `curl -sI https://<site>/sitemap.xml | grep -i age`: around 10 seconds on the fixed release.
- **Fix.** Update to v0.10.47 or later: since then the sitemap is built per request with a 10-second cache.
- **Who.** the site's owner or the operator
- **Since / fixed in.** fixed in v0.10.47

## The Studio editor door (error codes)

### D-1 · No error message · no page editor is open

- **Symptom.**

  Claude says it cannot work on the page because no editor is open.

- **Error code.** `nincs_szerkeszto`
- **Where.** The Studio editor (in Claude's side pane or in the browser): Claude works through the page editor's door (`window.itStudio`) and gets the code in the reply's `hiba` field.
- **Cause.** No page is open in the Studio, another page is open, or the page editor has not finished loading.
- **Check (read-only, never prints a secret).** Look at which page is open in the Studio: its name is in the editor's header.
- **Fix.** Open the page you want in the Studio, wait until it loads, and ask Claude to try again.
- **Who.** Claude, with the Studio's editor
- **Since / fixed in.** since the editor door 1.0.0

### D-2 · No error message · the block, field or card named is not on the page

- **Symptom.**

  Claude tried to change a block, a field or a corner card and was told it does not exist or cannot be edited.

- **Error code.** `ismeretlen_blokk`, `ismeretlen_mezo`, `nem_szerkesztheto_mezo`, `ismeretlen_kartya`
- **Where.** The Studio editor (in Claude's side pane or in the browser): Claude works through the page editor's door (`window.itStudio`) and gets the code in the reply's `hiba` field.
- **Cause.** Claude worked from an older state (the page was rearranged meanwhile), mistyped the identifier, or aimed at a field that is not text (an image path, for example). For an unknown card the reply lists the ones to choose from. The page did not change.
- **Check (read-only, never prints a secret).** Ask Claude to read the page again (`window.itStudio.allapot()`): it only reads, and lists the page's blocks and fields.
- **Fix.** Claude reads the page again and retries with the fresh block and field identifiers. An image is changed with the image tool, not as a text field.
- **Who.** Claude, with the Studio's editor
- **Since / fixed in.** since the editor door 1.0.0

### D-3 · No error message · the call is malformed, or the operation cannot be done here

- **Symptom.**

  Claude reports that the editor refused its request, and the reply names what is wrong with the call.

- **Error code.** `rossz_argumentum`, `nem_tamogatott`, `nem_szerializalhato`
- **Where.** The Studio editor (in Claude's side pane or in the browser): Claude works through the page editor's door (`window.itStudio`) and gets the code in the reply's `hiba` field.
- **Cause.** Claude sent data of the wrong shape, asked for an operation that cannot be built in this situation, or the reply could not be passed back. This is a fault of Claude or the editor plugin, not of the content. The page did not change.
- **Check (read-only, never prints a secret).** Read the reply's `uzenet` field: it names the wrong part.
- **Fix.** Claude fixes the call as the message says. If the same call fails again, ask for help with the message's text; updating the editor plugin may help.
- **Who.** Claude; if that does not help, support
- **Since / fixed in.** since the editor door 1.0.0

### D-4 · No error message · this block type is not allowed on this page

- **Symptom.**

  Claude tried to add a block, and the editor said this type is not allowed here.

- **Error code.** `nem_engedett_blokktipus`
- **Where.** The Studio editor (in Claude's side pane or in the browser): Claude works through the page editor's door (`window.itStudio`) and gets the code in the reply's `hiba` field.
- **Cause.** The page's template lists which blocks may go on it, and the type asked for is not on the list or has no sample. The page did not change.
- **Check (read-only, never prints a secret).** Ask Claude to read the page again (`window.itStudio.allapot()`): it only reads, and lists the page's blocks and fields.
- **Fix.** Choose one of the blocks the page allows. If the page really needs a new block type, that is a change to the template, which belongs to the operator.
- **Who.** Claude, with the Studio's editor
- **Since / fixed in.** since the editor door 1.0.0

### D-5 · No error message · the page's structure can only be changed in the base language

- **Symptom.**

  Claude tried to add, delete or move a block or card on a page in another language, and the editor refused.

- **Error code.** `szerkezet_zarolva`
- **Where.** The Studio editor (in Claude's side pane or in the browser): Claude works through the page editor's door (`window.itStudio`) and gets the code in the reply's `hiba` field.
- **Cause.** The blocks' order and number are the same in every language, and saving the base-language (Hungarian) page aligns the others. On a page in another language only the text can be edited.
- **Check (read-only, never prints a secret).** Look at the editor's header to see which language of the page is open.
- **Fix.** Open the page's Hungarian version, make the structural change there, save, then translate the new text in the other languages.
- **Who.** Claude, with the Studio's editor
- **Since / fixed in.** since per-language editing

### D-6 · No error message · the save failed

- **Symptom.**

  Claude says it could not save the change, and quotes the server's sentence.

- **Error code.** `mentes_sikertelen`
- **Where.** The Studio editor (in Claude's side pane or in the browser): Claude works through the page editor's door (`window.itStudio`) and gets the code in the reply's `hiba` field.
- **Cause.** The server did not accept the save: the content failed a check, or the content store (the GitHub repository) was not reachable. The reason is in the reply's `uzenet` field.
- **Check (read-only, never prints a secret).** Read the message. If it is about reachability, look at GitHub's status page (githubstatus.com).
- **Fix.** Fix what the message names and save again. If the store was unreachable, wait a few minutes and try again; the change stays in the editor meanwhile.
- **Who.** Claude, with the Studio's editor
- **Since / fixed in.** since the editor door 1.0.0

### D-7 · No error message · there is nothing to publish or discard

- **Symptom.**

  Claude tried to publish or discard a change and was told the page has no draft.

- **Error code.** `nincs_draft`
- **Where.** The Studio editor (in Claude's side pane or in the browser): Claude works through the page editor's door (`window.itStudio`) and gets the code in the reply's `hiba` field.
- **Cause.** The page has no saved change that is not yet published: it was published already, or never saved.
- **Check (read-only, never prints a secret).** The Studio's page list marks which pages have a draft.
- **Fix.** If the change is still in the editor, save it first. If it is published already, there is nothing to do.
- **Who.** Claude, with the Studio's editor
- **Since / fixed in.** since page drafts

### D-8 · No error message · the new page has no place in the menu

- **Symptom.**

  The page did not go live: Claude reports that the page must be placed in the menu first.

- **Error code.** `menu_hely_kell`
- **Where.** The Studio editor (in Claude's side pane or in the browser): Claude works through the page editor's door (`window.itStudio`) and gets the code in the reply's `hiba` field.
- **Cause.** No menu item points at the page and it is not marked as a campaign exception, so after going live nobody would find it. The go-live did not run.
- **Check (read-only, never prints a secret).** Look at the Studio's Menu tab to see whether the page is there.
- **Fix.** Give it a place in the menu, or mark it as a campaign page if it is meant to stay out of the menu. Then Claude makes a new plan, and you go live again.
- **Who.** Claude, with the Studio's editor
- **Since / fixed in.** since the editor door 1.16.0

### D-9 · No error message · the page's address (path) cannot be used

- **Symptom.**

  Claude tried to create or rename a page, and the editor refused the path.

- **Error code.** `ervenytelen_ut`
- **Where.** The Studio editor (in Claude's side pane or in the browser): Claude works through the page editor's door (`window.itStudio`) and gets the code in the reply's `hiba` field.
- **Cause.** The path is malformed, already taken, clashes with one of the site's built-in pages, or the page named does not exist. The reply says which. Nothing changed.
- **Check (read-only, never prints a secret).** Read the message and look at the Studio's page list.
- **Fix.** Choose another path in lower case without accents, or edit the existing page.
- **Who.** Claude, with the Studio's editor
- **Since / fixed in.** since page creation

### D-10 · No error message · the editor lacks the right for this

- **Symptom.**

  Claude says the sign-in is valid but a right for the operation is missing, and names it.

- **Error code.** `nincs_jogosultsag`
- **Where.** The Studio editor, Claude's Studio tools and the Studio pane: wherever an operation needs a right.
- **Cause.** The signed-in editor's role does not allow the operation (only the site's owner may publish, for example). Retrying does not help. The Claude connection's machine identity never publishes: a person always does.
- **Check (read-only, never prints a secret).** The Studio's Editors list shows the roles, or, in a clone of the content repository: `jq -r '.editors[] | [.email, .role] | @tsv' editors.json`.
- **Fix.** Ask the site's owner to do the operation or to give a larger role. Publishing is pressed by the person in the Studio, not by Claude.
- **Who.** the site's owner
- **Since / fixed in.** since the editor door 1.0.0

### D-11 · No error message · the subscription has expired: retired code

- **Symptom.**

  Claude or an older log mentions the `elofizetes_lejart` code.

- **Error code.** `elofizetes_lejart`
- **Where.** The Studio editor, Claude's Studio tools and the Studio pane.
- **Cause.** Since 2026-11-30 the Studio no longer locks editing because of a subscription, and no path produces this code. If it still shows up, an older Studio or editor plugin is running.
- **Check (read-only, never prints a secret).** Check the Studio's and the editor plugin's version.
- **Fix.** Update the Studio and the editor plugin to the latest release. An old log line needs nothing.
- **Who.** the site's owner
- **Since / fixed in.** since the editor door 1.17.0, retired in 1.25.0

### D-12 · No error message · going live and discarding a new appearance are the person's steps, not Claude's

- **Symptom.**

  Claude prepared the go-live plan but says it cannot apply it, and names the button in the Studio.

- **Error code.** `szemely_teszi_elesre`, `szemely_veti_el`
- **Where.** The Studio editor and Claude's Studio tools, when an operation would change the live site.
- **Cause.** This is by design: what changes the live site is approved by the person in the Studio. Claude prepares and shows the plan; the person presses the button.
- **Check (read-only, never prints a secret).** Look at the plan and the button's name in Claude's reply.
- **Fix.** Open the panel named in the Studio, review the plan, and press the button (for example „Élesítés”, „Publikálás…” or „Elvetem az új kinézetet…”).
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the editor door 1.18.0

### D-13 · No error message · someone else changed the page meanwhile

- **Symptom.**

  Claude says the save clashed: someone else changed the page meanwhile.

- **Error code.** `konfliktus`
- **Where.** The Studio editor, Claude's Studio tools and the Studio pane, wherever content is saved.
- **Cause.** The same document was saved from two places: another editor, another Claude conversation or another browser tab. The second save did not overwrite the first.
- **Check (read-only, never prints a secret).** Ask Claude to read the page again (`window.itStudio.allapot()`): it only reads, and lists the page's blocks and fields.
- **Fix.** Claude reads the page again, you both look at the other change, and Claude applies its own on top of the fresh version. It must not resend blindly, which would overwrite the other work.
- **Who.** Claude, with the Studio's editor
- **Since / fixed in.** since the editor door 1.0.0

### D-14 · No error message · the go-live time cannot be used

- **Symptom.**

  Claude or the Studio pane says that the scheduled go-live time has passed, is too close, or is more than a year ahead.

- **Error code.** `idopont_mult`, `idopont_tul_messze`
- **Where.** The scheduled go-live of a page or an article: Claude's plan and the Studio pane's „Időzítve…” button.
- **Cause.** The time must be at least one minute later than now and at most 366 days later. If the plan was approved after its time, the time had passed by then. Nothing was written; the page or the article is unchanged.
- **Check (read-only, never prints a secret).** Check the time in the reply, in Budapest time.
- **Fix.** Pick a new time, or go live now with the „Élesítés” button.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the scheduled go-live

## Claude's Studio tools and the Studio API (error codes)

### M-1 · No error message · the Claude connection's sign-in is not valid

- **Symptom.**

  Claude's Studio tools fail, or Claude asks to reconnect.

- **Error code.** `unauthenticated`, `invalid_grant`, `unsupported_grant_type`, `unsupported_challenge_method`, `invalid_request`
- **Where.** Claude's Studio tools (the Studio's MCP connector) and the Studio's API routes: the code is in the reply's `error` field, next to `message` (what is wrong) and `nextStep` (what to do).
- **Cause.** The request carries no valid sign-in: the connector's sign-in expired, or the editor's password was changed or their access revoked meanwhile (which invalidates earlier Claude connections on purpose). The other codes are faults in the OAuth exchange between the connector and the Studio.
- **Check (read-only, never prints a secret).** Look at the Studio connector in Claude's Customize › Connectors.
- **Fix.** Disconnect and connect the Studio connector again in Claude (Customize › Connectors: Disconnect, then Connect), sign in and approve.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the Studio's OAuth connection

### M-2 · No error message · the sign-in is valid but a right is missing

- **Symptom.**

  Claude says the sign-in is fine but the operation needs a right it lacks, and names it.

- **Error code.** `missing_capability`
- **Where.** Claude's Studio tools (the Studio's MCP connector) and the Studio's API routes: the code is in the reply's `error` field, next to `message` (what is wrong) and `nextStep` (what to do).
- **Cause.** The role of the editor behind the connector's sign-in does not allow the operation. The same case as D-10.
- **Check (read-only, never prints a secret).** The Studio's Editors list shows the roles.
- **Fix.** Ask the site's owner to do it or to give a larger role.
- **Who.** the site's owner
- **Since / fixed in.** since the Studio's MCP connector

### M-3 · No error message · the request is malformed

- **Symptom.**

  The Studio API or a tool answers that the request is not of the expected shape, too large, or names nothing that exists.

- **Error code.** `bad_request`, `not_found`, `method_not_allowed`, `rossz_keres`, `json_kell`, `tul_nagy`
- **Where.** Claude's Studio tools (the Studio's MCP connector) and the Studio's API routes: the code is in the reply's `error` field, next to `message` (what is wrong) and `nextStep` (what to do).
- **Cause.** The caller sent a wrong path, a wrong method or a malformed body, or referred to an identifier that does not exist. This is a fault of the caller (Claude, the plugin or a script), not of the content.
- **Check (read-only, never prints a secret).** Read the reply's `message` and `nextStep` fields: they name the wrong part and what to do. These refusals write nothing to the store.
- **Fix.** The caller fixes the request as the message says. If a Studio button gives it, reload the page; if it persists, ask for help with the message's text.
- **Who.** Claude; if that does not help, support
- **Since / fixed in.** since the Studio's MCP connector

### M-4 · No error message · this service is not available on this installation

- **Symptom.**

  Claude says a Studio service (logo upload, design analysis, the plugin version or issuing sign-ins, for example) is not available here.

- **Error code.** `service_unavailable`, `not_configured`, `server_error`, `no_plugin_repo`, `analysis_refused`, `analysis_unavailable`
- **Where.** Claude's Studio tools (the Studio's MCP connector) and the Studio's API routes: the code is in the reply's `error` field, next to `message` (what is wrong) and `nextStep` (what to do).
- **Cause.** The setting the service needs is missing on this installation, or the service behind it is not answering. On a self-installed site some operator services are off on purpose.
- **Check (read-only, never prints a secret).** `node scripts/setup/check-step.mjs env --check` lists which setting is missing (its name only, never a value).
- **Fix.** If the setting is needed, add it to the Vercel project's environment variables and redeploy. If the service is only briefly down, try again in a few minutes.
- **Who.** the site's owner or the operator
- **Since / fixed in.** since the Studio's MCP connector

### M-5 · No error message · too many requests in a short time

- **Symptom.**

  The Studio answers that too many requests came from this address in a short time.

- **Error code.** `rate_limited`
- **Where.** Claude's Studio tools (the Studio's MCP connector) and the Studio's API routes: the code is in the reply's `error` field, next to `message` (what is wrong) and `nextStep` (what to do).
- **Cause.** The Studio slows down too frequent requests from one address, so that a runaway loop or an attack cannot load it.
- **Check (read-only, never prints a secret).** Nothing to check: the brake releases by itself.
- **Fix.** Wait a minute and try again. If Claude keeps repeating the same call, ask it to stop.
- **Who.** Claude, with the editor's answer
- **Since / fixed in.** since the Studio's MCP connector

### M-6 · No error message · the article is not found, exists already, or cannot be written

- **Symptom.**

  Claude tried to read, create or write an article and the Studio answered that there is no such article, one exists already, the slug is malformed, or the write failed.

- **Error code.** `unknown_article`, `unknown_part`, `article_exists`, `invalid_slug`, `iras_sikertelen`
- **Where.** Claude's Studio tools (the Studio's MCP connector) and the Studio's API routes: the code is in the reply's `error` field, next to `message` (what is wrong) and `nextStep` (what to do).
- **Cause.** The slug (the article address's path part) is mistyped or taken, the part asked for does not exist, or the content store did not accept the write. The guide tool `studio_get_guide` gives the same code for a topic it does not know; the reply's `validTopics` list names the valid ones.
- **Check (read-only, never prints a secret).** The Studio's Articles list shows the existing articles and their slugs.
- **Fix.** Claude uses the existing slug, or picks a new one in lower case without accents. After a failed write, wait a few minutes and try again.
- **Who.** Claude, with the editor's answer
- **Since / fixed in.** since article editing

### M-7 · No error message · the article's text block cannot be written this way

- **Symptom.**

  Claude tried to rewrite an article's block and the Studio refused: no such block, the text holds a blank line or a `#` heading, or it touched an image.

- **Error code.** `unknown_block`, `blank_line`, `empty_text`, `h1_heading`, `image_block`, `image_text`
- **Where.** Claude's Studio tools (the Studio's MCP connector) and the Studio's API routes: the code is in the reply's `error` field, next to `message` (what is wrong) and `nextStep` (what to do).
- **Cause.** Rules protect the blocks: a block is one paragraph (a blank line would split it), empty text does not delete, the page renders the article title as H1, and an image cannot be added or rewritten by writing text.
- **Check (read-only, never prints a secret).** Read the reply's `message` and `nextStep` fields: they name the wrong part and what to do. These refusals write nothing to the store.
- **Fix.** Claude reads the article again and rewrites the block by the rule: one paragraph, a `##` or deeper heading, the image tool for images.
- **Who.** Claude, with the editor's answer
- **Since / fixed in.** since article editing

### M-8 · No error message · the page is not found, cannot be read, or cannot be created

- **Symptom.**

  Claude tried to read or create a page and was told the page or language does not exist, the page's document is damaged, or creating it failed.

- **Error code.** `nincs_lap`, `no_such_page`, `ismeretlen_nyelv`, `hibas_dokumentum`, `page_create_failed`, `template_create_failed`
- **Where.** Claude's Studio tools (the Studio's MCP connector) and the Studio's API routes: the code is in the reply's `error` field, next to `message` (what is wrong) and `nextStep` (what to do).
- **Cause.** The path or the language code is mistyped, the page's document in the store cannot be read (after a manual edit, for example), or creating it failed a check.
- **Check (read-only, never prints a secret).** The Studio's page list shows the existing pages; `npm run check:pages` checks the store's pages and only reads.
- **Fix.** Claude uses a path and language from the list. For a damaged document, ask for help with the check's output.
- **Who.** Claude, with the editor's answer
- **Since / fixed in.** since page reading and page creation

### M-9 · No error message · the page's language version cannot be created

- **Symptom.**

  Claude tried to create a language version of a page and the Studio refused.

- **Error code.** `ervenytelen-keres`, `foglalt-valtozat`, `nincs-jog`, `nincs-lap`, `utkozes`
- **Where.** Claude's Studio tools (the Studio's MCP connector) and the Studio's API routes: the code is in the reply's `error` field, next to `message` (what is wrong) and `nextStep` (what to do).
- **Cause.** The request is incomplete, the version exists already, the editor lacks the right, the base page does not exist, or the version's path clashes with an existing page. The message says which.
- **Check (read-only, never prints a secret).** Read the reply's `message` and `nextStep` fields: they name the wrong part and what to do. These refusals write nothing to the store.
- **Fix.** Fix what the message names: edit the existing version, or choose another path on a clash.
- **Who.** Claude, with the editor's answer
- **Since / fixed in.** since language versions

### M-10 · No error message · the plan waits for confirmation, or went stale meanwhile

- **Symptom.**

  Claude shows a plan and says it needs confirmation, or that the plan has gone stale since.

- **Error code.** `terv-megerositest-var`, `elavult-terv`, `terv_elavult`
- **Where.** Claude's Studio tools (the Studio's MCP connector) and the Studio's API routes: the code is in the reply's `error` field, next to `message` (what is wrong) and `nextStep` (what to do).
- **Cause.** Operations that touch several pages or the live site run in two steps: a plan first, then applying it by its identifier. If the content changed meanwhile, the old plan cannot be applied.
- **Check (read-only, never prints a secret).** Look at the plan and the pages it touches in Claude's reply.
- **Fix.** Review the plan and, if it is right, tell Claude to apply it. For a stale plan, ask for a new one.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since two-step operations

### M-11 · No error message · the image cannot be uploaded or placed on the page

- **Symptom.**

  Claude tried to upload an image or put one on a page and the Studio refused: it is missing, too large, an unsupported type, its size cannot be read, or the page has no such image slot.

- **Error code.** `kep_kell`, `kep_vagy_kepek`, `bad_base64`, `too_large`, `unsupported_type`, `bad_url`, `meret_ismeretlen`, `no_such_slot`, `draft_conflict`
- **Where.** Claude's Studio tools (the Studio's MCP connector) and the Studio's API routes: the code is in the reply's `error` field, next to `message` (what is wrong) and `nextStep` (what to do).
- **Cause.** The Studio takes PNG, JPEG, GIF, WebP and AVIF (not SVG), up to the size limit, and the bytes decide the type. The page's template gives the image slots. If someone saved a draft of the page meanwhile, the image is not placed.
- **Check (read-only, never prints a secret).** Read the reply's `message` and `nextStep` fields: they name the wrong part and what to do. These refusals write nothing to the store.
- **Fix.** Use a supported, smaller image; Claude picks the slot after reading the page again; on a clash it reads the page again first.
- **Who.** Claude, with the editor's answer
- **Since / fixed in.** since image upload

### M-12 · No error message · the social image cannot be drawn

- **Symptom.**

  The „Kép rajzolása” button or Claude reports that the post's image was not made: the text does not fit, the font did not load, or the font lacks a character.

- **Error code.** `betu_nem_toltheto`, `hianyzo_betu`, `rajzolas_sikertelen`, `szoveg_nem_fer`, `tul_sok_dia`, `hatterkep_formatum`
- **Where.** The Studio's social-post image drawing (the Social tab, and Claude's image tool).
- **Cause.** The slide's title or text is too long for the chosen size, the site's font cannot be loaded now, the font lacks a character, or the video has more slides or a background of a size the platform does not take. Nothing was written.
- **Check (read-only, never prints a secret).** The message names the slide and the wrong part.
- **Fix.** Shorten the named slide's text, replace the missing character, or choose another image size. If the font failed to load, try again in a few minutes.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since social images

### M-13 · No error message · the brand kit cannot be saved or put live

- **Symptom.**

  Claude tried to upload, save or put live the logo or the brand kit, and the Studio refused.

- **Error code.** `bad_ticket`, `nem_svg`, `nincs_viewbox`, `svg_tiltott`, `ervenytelen_keszlet`, `nincs_keszlet`, `lekepezes_ketseges`, `marka_munka_fut`, `kinezet_fut`, `kinezet_elonezeten`, `nincs_elonezeten`
- **Where.** The Studio's Brand tab and Claude's brand tools.
- **Cause.** The logo is not a clean SVG (no `viewBox`, or a forbidden element such as a script), the upload ticket expired, the kit is incomplete or ambiguous, a brand or look job is already running, or nothing on the preview can be put live. Nothing was written.
- **Check (read-only, never prints a secret).** The Brand tab shows the kit and the preview's state; the message names the reason.
- **Fix.** Clean the SVG (a viewBox, no script) and upload it again, wait for the running job to end, or put a version on the preview first.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the brand kit

### M-14 · No error message · uploading or reading the design failed

- **Symptom.**

  Claude or the Design tab reports that the uploaded design package cannot be accepted, or that the version or file asked for is not there.

- **Error code.** `no_design_page`, `not_a_zip`, `too_many_files`, `unsafe_path`, `conflict`, `ticket_used`, `artifact_layout`, `bad_blob_manifest`, `bad_canvas`, `missing_blob`, `missing_board`, `not_in_whitelist`, `no_such_version`, `no_such_file`, `not_text`
- **Where.** The Studio's Design tab and Claude's design tools.
- **Cause.** The package is not a ZIP, holds too many files or a disallowed path, a Claude Design artifact package is incomplete (the files must be in `project/`), the upload ticket was used already, or the version or file asked for is not stored. Nothing was written.
- **Check (read-only, never prints a secret).** The message names the wrong file or version; the Design tab lists the stored versions.
- **Fix.** Export the design again as one ZIP with the described layout and upload it with a new ticket, or choose a stored version.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since design upload

### M-15 · No error message · the design job does not start, or the answer to its step is not accepted

- **Symptom.**

  Claude reports that the design job cannot start, or that the Studio refused the files sent for a step of the job.

- **Error code.** `design_not_buildable`, `ervenytelen_id`, `job_running`, `no_job`, `no_pack`, `pack_done`, `pack_mismatch`, `no_such_batch`, `no_such_part`, `not_an_output`, `duplicate_file`, `empty_content`, `file_too_large`, `answer_too_large`, `batch_and_file`, `nothing_received`, `nothing_to_submit`
- **Where.** The Studio's Design tab and Claude's design-job tools.
- **Cause.** The analysis says no page can be built from the design, a job is already running, there is no job or waiting step, or the answer sent does not fit the step (a wrong batch or part, a file not asked for, repeated, empty or too long, or nothing received). Nothing was written.
- **Check (read-only, never prints a secret).** The Design tab shows the job's state and the waiting step; the message names the wrong file.
- **Fix.** Claude fetches the waiting step again and sends exactly the files asked for, batch by batch. If the analysis says the design cannot be built, change the design.
- **Who.** Claude, with the editor's answer
- **Since / fixed in.** since design jobs

### M-16 · No error message · the Search Console data cannot be read

- **Symptom.**

  Claude says it cannot show the Google Search Console data now, and names what to do.

- **Error code.** `nincs_bekapcsolva`, `nem_erheto_el`, `kotes_nem_igazolt`, `nincs_ellenorzo_kod`, `nincs_hozzaferes`
- **Where.** Claude's Search Console tool (search performance).
- **Cause.** The Search Console connection is off on this installation, the reader service did not answer, the site has not proved it belongs here, it has no verification code, or the service account has no access to the property.
- **Check (read-only, never prints a secret).** The reply's `nextStep` field says what to do in that state.
- **Fix.** Follow the `nextStep` sentence. Turning it on and granting access is the operator's job; if it was unreachable, try again in a few minutes.
- **Who.** the operator or the site's owner
- **Since / fixed in.** since the Search Console connection

### M-17 · No error message · a field of the social post is wrong

- **Symptom.**

  Claude tried to create or change a post and the Studio refused because a field is empty, malformed or does not fit the platform.

- **Error code.** `ures_szoveg`, `ures_cim`, `ures_kepek`, `ures_valtozas`, `cim_kell`, `yt_cim_kell`, `csak_youtube`, `ismeretlen_platform`, `mas_platform`, `ido_mult`, `tul_sok_kep`, `ismetlodo_kep`, `kep_nem_talalhato`, `alt_hossz`, `alt_ismeretlen_kep`, `ervenytelen_alt`, `ervenytelen_cel`, `ervenytelen_cimke`, `ervenytelen_fajta`, `ervenytelen_formatum`, `ervenytelen_hashtag`, `ervenytelen_ido`, `ervenytelen_kampany`, `ervenytelen_kategoria`, `ervenytelen_kep`, `ervenytelen_lathatosag`, `ervenytelen_permalink`, `ervenytelen_post_id`, `ervenytelen_video`, `ervenytelen_visszajelzes`
- **Where.** The Studio's Social tab and Claude's social-post tools.
- **Cause.** Rules guard the post's fields: non-empty text and title, a known platform and YouTube category, a time in the future that exists in Budapest, one-word hashtags, tags without commas, alt text for images on the post, and a target that is a path of the site. Nothing was written.
- **Check (read-only, never prints a secret).** The message names the wrong field and, where it matters, how many items are wrong.
- **Fix.** Fix the named field and send the post again.
- **Who.** Claude, with the editor's answer
- **Since / fixed in.** since social posts

### M-18 · No error message · the post's state does not allow the operation

- **Symptom.**

  Claude says this cannot be done with the post now: it was discarded, is already a draft, is already sent, is not approved yet, or this is the person's own step.

- **Error code.** `elvetett`, `mar_piszkozat`, `mar_letezik`, `kikuldve`, `mar_kikuldve`, `nincs_kikuldve`, `nincs_jovahagyva`, `nem_kikuldheto`, `csak_ember`
- **Where.** The Studio's Social tab and Claude's social-post tools.
- **Cause.** Every post moves along a line of states (draft, approved, sent), and an operation works only in the right state. Undoing a send is the Studio administrator's own step. Nothing was written.
- **Check (read-only, never prints a secret).** The Social tab shows the post's state.
- **Fix.** Choose the operation that fits the state: approval first, then download or sending. The administrator undoes a send in the Studio.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since social posts

### M-19 · No error message · the post's check blocks the approval

- **Symptom.**

  The post cannot be approved: the Studio names the blocking finding next to it.

- **Error code.** `atiras-kert`, `szovegszabaly`, `szoveg-hossz`, `hashtag-szam`, `ido-elmult`, `ido-ablak`, `kep-hianyzik`, `kep-szam`, `kep-darab`, `kep-formatum`, `kep-arany`, `demo-jeloles`, `demo-kep`, `demo-kep-feltoltott`, `yt-cim-hianyzik`, `yt-cim-hossz`, `yt-cimke-hossz`, `yt-tiltott-jel`, `yt-video-hianyzik`, `yt-kep-arany`, `yt-kep-meret`, `yt-ido-lathatosag`
- **Where.** The Studio's Social tab (the post's check) and Claude's social-post tools.
- **Cause.** The post breaks a rule of the platform or of the company: too long a text or title, too many hashtags or images, a wrong image ratio or size, a time past or outside the platform's scheduling window, a missing image or video, a forbidden character, a copy rule, a demo company's missing label, or the editor asked for a rewrite. The first blocking finding's code is the reply's `error`.
- **Check (read-only, never prints a secret).** On the Social tab the post's check lists every finding.
- **Fix.** Fix the findings until the check is clean, then approve again.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since social posts

### M-20 · No error message · the public search found nothing

- **Symptom.**

  The site's public MCP search answers that the curated content has no hit.

- **Error code.** `nincs-talalat`
- **Where.** The site's public MCP endpoint (`/api/mcp`), which any AI assistant may ask.
- **Cause.** The term is not in the public, published content. This is not a fault: the server says it does not know rather than invent an answer.
- **Check (read-only, never prints a secret).** Search for the term on the site.
- **Fix.** Try a broader keyword. If the content should be there, write and publish it in the Studio.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the public MCP endpoint

### M-21 · No error message · measurement cannot be turned on without a privacy notice

- **Symptom.**

  Measurement (analytics, for example) cannot be turned on while the site has no published privacy notice.

- **Error code.** `privacy_notice_missing`
- **Where.** The Studio's Integrations setting and Claude's integration tool.
- **Cause.** Measurement may touch personal data, so the Studio turns it on only when the site has a published privacy notice. Nothing was written.
- **Check (read-only, never prints a secret).** Check whether a privacy notice is published at one of these paths: /adatkezeles, /adatkezelesi-tajekoztato, /adatvedelem or /jogi.
- **Fix.** Write and publish the privacy notice, then turn measurement on again.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since integrations

### M-22 · No error message · a page's earlier versions cannot be reached

- **Symptom.**

  Claude answers that this site's earlier versions cannot be reached, because its content is not in a Git store.

- **Error code.** `nincs_elozmeny_tar`
- **Where.** Claude's page history tools (`studio_get_page_history`, `studio_restore_page_version`).
- **Cause.** The versions are kept by the content's Git store. A local content store written to files (on a developer machine) keeps no history. Nothing was written.
- **Check (read-only, never prints a secret).** Ask Claude to list another page's versions too: if the answer is the same, the site's content is in local files, not in a Git store.
- **Fix.** On a live site, self-hosted or hosted, the Git-backed store is the default, and the versions are there. With a local store this function does not work.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the page history

### M-23 · No error message · the earlier version cannot be restored today

- **Symptom.**

  Claude answers that the chosen earlier version cannot be restored on today's site.

- **Error code.** `regi_valtozat_ervenytelen`
- **Where.** Claude's page history tools (`studio_restore_page_version`, and `studio_get_page_history` for one version's differences).
- **Cause.** The version holds a block or setting the site no longer has, so it would fail today's check. The draft and the live site did not change.
- **Check (read-only, never prints a secret).** Ask Claude to show the version's differences (`studio_get_page_history` with the version id).
- **Fix.** Choose a newer version, or ask Claude to rewrite the old text into today's blocks.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the page history

### M-24 · No error message · the image's alt text cannot be saved

- **Symptom.**

  Claude answers that the image's alt text is too long, empty, or only the file name.

- **Error code.** `kep_alt_ervenytelen`
- **Where.** Claude's image list tool (`studio_set_image_alt`).
- **Cause.** The alt text describes the image for a visitor who cannot see it and for search engines, so it needs a short sentence, not the file name. Nothing was written.
- **Check (read-only, never prints a secret).** Ask Claude to show the image's current alt texts (`studio_list_images`).
- **Fix.** Say in one sentence what the image shows, and ask Claude to save that.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the image list

### M-25 · No error message · a link's target cannot be saved

- **Symptom.**

  Claude answers that the link cannot be saved, and names the field and the reason.

- **Error code.** `link_ervenytelen`
- **Where.** Saving a page in the Studio after a card's, a button's or a list item's link was changed.
- **Cause.** The save checks every changed link: the target page, article or file must exist, and only a site path, https://, mailto: or tel: is allowed. Links already stored are not checked. Nothing was written.
- **Check (read-only, never prints a secret).** Ask Claude to list the page's links and the broken ones (`audit_links`).
- **Fix.** Give an existing page, or create the target page first and then change the link.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since link editing

### M-26 · No error message · a map cannot be saved

- **Symptom.**

  Claude answers that the map cannot be saved, and names the field and the reason.

- **Error code.** `embed_ervenytelen`
- **Where.** Saving a page in the Studio after an embed code was put into a map block.
- **Cause.** The save lets in only a Google Maps or OpenStreetMap map with an https:// address, and keeps only the map's address from the pasted code. Another address, an incomplete one or code without an address cannot be saved. Nothing was written.
- **Check (read-only, never prints a secret).** Open the map in Google Maps or OpenStreetMap, and check that you copied the embed code from under Share.
- **Fix.** Google Maps: Share, then Embed a map, then Copy HTML. OpenStreetMap: Share, then HTML. Give Claude the whole code.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since map embeds

### M-27 · No error message · an article's tags cannot be saved

- **Symptom.**

  Claude answers that the tags cannot be saved, and names the reason.

- **Error code.** `invalid_tags`
- **Where.** Creating an article with tags, or rewriting an article's tags.
- **Cause.** An article takes at most 8 tags, a tag at most 40 characters, with no # and no line break. If one tag breaks this, none of the list is written. Nothing was written.
- **Check (read-only, never prints a secret).** The answer names which rule the list broke, and which tag.
- **Fix.** Ask Claude to shorten or merge the tags and send the whole list again. The site structure shows the tags already in use; reuse those.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since article tags

### M-28 · No error message · a redirect cannot be saved

- **Symptom.**

  Claude answers that the redirect list cannot be saved, and names the row and the reason.

- **Error code.** `redirect_from_unservable`
- **Where.** The site frame's redirects from old addresses, writing the redirects.list field.
- **Cause.** A row would never take effect: the old address is a live page now, the site itself uses it for a code page or as a reserved prefix, or the address starts with a language code. A new address that starts with a language code lands here too. No row of the list was written.
- **Check (read-only, never prints a secret).** The answer names the row and the reason. Reading the site frame (get_site_frame) shows the saved list.
- **Fix.** For a live page, hide or archive the page first, then ask Claude to save the list again. For a language code, write the address without it and give the language separately. The site's own addresses cannot be redirected: leave that row out.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since redirects

### M-29 · No error message · the named snapshot cannot be found

- **Symptom.**

  Claude answers that the site has no snapshot with that id.

- **Error code.** `snapshot_not_found`
- **Where.** Claude's site snapshot tools (`studio_create_site_snapshot`, `studio_list_site_snapshots`, `studio_restore_site_snapshot`).
- **Cause.** The restore works with the snapshot id, and there is no snapshot with that id. Nothing was written.
- **Check (read-only, never prints a secret).** Ask Claude to list the snapshots (`studio_list_site_snapshots`).
- **Fix.** Pick the snapshot from the list by its name, and ask for the restore again.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since site snapshots

### M-30 · No error message · the snapshot name is not accepted

- **Symptom.**

  Claude answers that the snapshot name is empty, too long, or spans several lines.

- **Error code.** `snapshot_name_invalid`
- **Where.** Claude's site snapshot tools (`studio_create_site_snapshot`, `studio_list_site_snapshots`, `studio_restore_site_snapshot`).
- **Cause.** A snapshot name is 1–80 characters on one line. Nothing was written.
- **Check (read-only, never prints a secret).** Count the name's characters and check it has no line break.
- **Fix.** Give a short name, for example “before Christmas”, and ask for the snapshot again.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since site snapshots

### M-31 · No error message · the snapshot's content can no longer be read

- **Symptom.**

  Claude answers that the snapshot's content cannot be read from the content store, so it cannot be restored.

- **Error code.** `snapshot_unreachable`
- **Where.** Claude's site snapshot tools (`studio_create_site_snapshot`, `studio_list_site_snapshots`, `studio_restore_site_snapshot`).
- **Cause.** The snapshot points at an earlier state of the content store, and that state can no longer be reached, for example because the store's history was rewritten by hand. Nothing was written.
- **Check (read-only, never prints a secret).** Ask Claude to try another, newer snapshot.
- **Fix.** Choose a newer snapshot, or tell the site's operator, who can recover the state from the store's history by hand.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since site snapshots

### M-32 · No error message · the restore would touch too many documents

- **Symptom.**

  Claude answers that the restore would change too many documents at once.

- **Error code.** `snapshot_too_large`
- **Where.** Claude's site snapshot tools (`studio_create_site_snapshot`, `studio_list_site_snapshots`, `studio_restore_site_snapshot`).
- **Cause.** One restore changes at most 100 documents in one step, because it reads and checks every document inside one request. Nothing was written.
- **Check (read-only, never prints a secret).** Ask Claude how many documents would change (the answer names it).
- **Fix.** The site's operator does a restore this large by hand. For a smaller change, single pages can come back from their earlier versions.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since site snapshots

### M-33 · No error message · one of the snapshot's documents is no longer valid

- **Symptom.**

  Claude answers that one of the snapshot's documents is no longer valid on today's site, and names it.

- **Error code.** `snapshot_invalid_document`
- **Where.** Claude's site snapshot tools (`studio_create_site_snapshot`, `studio_list_site_snapshots`, `studio_restore_site_snapshot`).
- **Cause.** The restore checks every document before it writes anything. The named document holds a block or field the site no longer has. Nothing was written, and the live site did not change.
- **Check (read-only, never prints a secret).** Ask Claude to show the differences of the page's earlier version (`studio_get_page_history`).
- **Fix.** Choose a newer snapshot, or ask Claude to rewrite the old text into today's blocks.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since site snapshots

### M-34 · No error message · a skill's supplement cannot be saved

- **Symptom.**

  Claude answers that the skill's supplement cannot be saved, and names the reason.

- **Error code.** `ervenytelen-skill`, `nincs-valtozas`, `tiltott-karakter`, `tul-hosszu`, `tul-sok-kiegeszites`
- **Where.** Claude's supplement tool (`studio_set_skill_supplement`), or reading the rules with a skill name (`szabalyok`).
- **Cause.** The skill's name has the wrong form, the text is longer than 2,000 characters or holds a control character, the same text is saved already, or 40 skills have a supplement already. Nothing was written.
- **Check (read-only, never prints a secret).** Ask Claude to show the skill's current supplement (`szabalyok`, with the skill's name).
- **Fix.** Fix what the answer names: shorten the text, or remove a supplement you no longer need with an empty text. If the text is saved already, there is nothing to do.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since skill supplements

### M-35 · No error message · an entry cannot be added to a rules list

- **Symptom.**

  Claude answers that the entry is not added to the list, and names the reason.

- **Error code.** `duplikalt-bejegyzes`, `ervenytelen-lista`, `lista-olvashatatlan`, `ures-szoveg`
- **Where.** Claude's list tool (`studio_add_rule_entry`).
- **Cause.** The list's name is not one of the three, the entry's text is empty, the same entry is on the list already, or the list's document is missing or unreadable. Nothing was written.
- **Check (read-only, never prints a secret).** Ask Claude to show the rules and the lists (`szabalyok`).
- **Fix.** Fix what the answer names. If the entry is on the list already, there is nothing to do. The site's operator restores a missing or unreadable list.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since writing the rules lists

### M-36 · No error message · an article or a post is not saved or approved because of a named client

- **Symptom.**

  Claude answers that the text names a client who is not on the approved references, and did not save it.

  A social post cannot be approved because it names a client.

  Claude answers that the rules lists are missing or unreadable, so it saves no article.

- **Error code.** `named_client`, `named_client_warning`, `rule_lists_unreadable`
- **Where.** Claude's article tools (`cikk_letrehoz`, `cikk_blokk_ir`, `studio_set_article_fields`, `studio_set_article_tags`) and approving a social post.
- **Cause.** The text names a client who is on the named-clients list but not on the approved references. On a site that moved to the shared plugin this is a refusal; on a site with its own plugin it is a warning. If one of the three rules lists is missing or unreadable, a site on the shared plugin saves no article. The answer never repeats the name.
- **Check (read-only, never prints a secret).** Ask Claude to show the rules and the lists (`szabalyok`).
- **Fix.** If the name may be published, the site's publisher or admin adds it to the approved references (`studio_add_rule_entry`), and Claude writes the text again. If not, Claude rewrites it without the name. The site's operator restores a missing or unreadable list.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the server-side article check

### M-37 · No error message · a text is not saved because of a hidden character

- **Symptom.**

  Claude answers that the text holds a hidden or control character, and did not save it.

- **Error code.** `hidden_character`
- **Where.** Claude's article tools and saving an image's alt text (`studio_set_image_alt`, `set_block_image`).
- **Cause.** The text holds a zero-width, bidi or other control character. These do not show on screen, but a later model reads them, so the Studio does not save them. Nothing was written.
- **Check (read-only, never prints a secret).** Paste the text into a plain text editor that shows hidden characters.
- **Fix.** Ask Claude to write the text again without those characters.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the server-side article check

### M-38 · No error message · auto-connect does not let a person in

- **Symptom.**

  Claude does not connect the Studio connector automatically and asks for the sign-in. The organisation’s connection test, the Test connection button, says: „The signed-in Claude account is not an active editor of this Studio.”, or „The requested resource is not this Studio’s MCP server.”

- **Error code.** `access_denied`, `invalid_target`
- **Where.** In a Claude Team or Enterprise organisation whose Owner turned on auto-connect, „Claude-issued”: the Studio’s token endpoint, `/api/studio/oauth/token/`.
- **Cause.** `access_denied`: the Claude account’s address is no active editor of this Studio. For an unknown address, an invited editor who has not signed in yet, or a revoked one the Studio gives the same answer, never prints the address, and creates no editor. `invalid_target`: Claude asked for another server’s address. Every other refusal is `invalid_grant`, and its sentence names the cause, such as an untrusted issuer, a wrong audience or an expiry.
- **Check (read-only, never prints a secret).** In the Studio’s Editors section, check whether the person’s address is listed and active. The connection test shows which step failed.
- **Fix.** A Studio admin invites the person as an editor. After their first sign-in, auto-connect works for them too. Until then they can still connect with the ordinary sign-in, the Connect button.
- **Who.** the Studio’s admin, with the organisation’s Claude Owner
- **Since / fixed in.** since auto-connect

### M-39 · No error message · the Connect button setup does not turn auto-connect on

- **Symptom.**

  The organisation’s Claude Owner clicks Connect in the Auto-connect setup and a Studio admin approves the page, but Claude shows an error and auto-connect is not turned on. Claude says: „The setup token is not valid: it has expired, was already used, or was not issued for the setup.”, or „The approver no longer administers this Studio; a Studio admin approves the setup again.”

- **Error code.** `invalid_token`, `access_denied`
- **Where.** In a Claude Team or Enterprise organisation, at the Connect button of Auto-connect, „Claude-issued”: the Studio’s setup endpoint, `/api/studio/oauth/ema-issuer/`.
- **Cause.** `invalid_token`: the setup token expired (it lives five minutes), was already used, or was not issued for this setup; also when the approving admin was signed out or revoked since. `access_denied`: whoever approved the page is no admin any more. The Studio then writes nothing, and the list of trusted issuers stays as it was.
- **Check (read-only, never prints a secret).** In the Studio’s Editors section, check that the approver is an active admin. The auto-connect row shows whether it is on and who changed it last.
- **Fix.** Start the setup again in Claude with the Connect button, and have an active Studio admin approve it. A Studio admin can also type the issuer address in the Studio.
- **Who.** the organisation’s Claude Owner, with the Studio’s admin
- **Since / fixed in.** since the Connect button setup

### M-40 · No error message · a page with a newsletter signup cannot be published

- **Symptom.**

  Claude says the page has a newsletter signup but the newsletter is off or not ready yet, and names what is missing. Or it says the signup has no link to the privacy notice.

- **Where.** Publishing a page, going live with it and making it visible: the Studio's buttons and Claude's page tools.
- **Cause.** A signup may reach a public page only when a visitor's address really gets to the list: the newsletter is on, its settings are complete, and the site's environment holds the STUDIO_NEWSLETTER_API_KEY key. The signup needs its own privacy link too. Saving the draft is not blocked, and nothing was written.
- **Check (read-only, never prints a secret).** Ask Claude to read the newsletter's status: the answer names the missing setting or key.
- **Fix.** Turn the newsletter on with the set_integration tool on the newsletter module, fill in the missing fields and put the key into the site's environment, or take the signup off the block. Then publish the page again.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the newsletter

### M-41 · No error message · a legal page is not created

- **Symptom.**

  Claude answers that it cannot create the legal notice (Impresszum) or the privacy notice, and names the reason.

- **Error code.** `legal_page_exists`, `company_details_missing`, `no_explainer_page`, `legal_page_too_long`, `page_set_refused`
- **Where.** Claude's legal page tool (`create_legal_page`).
- **Cause.** `legal_page_exists`: the site already has the page (`impresszum`, `adatkezeles`, or the older combined `jogi` page). `company_details_missing`: the company details lack the registered seat or the email address. `no_explainer_page`: the site has no page yet to build the legal page on. `legal_page_too_long`: a sentence of the text does not fit the design's field limit. `page_set_refused`: the content store did not accept the new page. Nothing was written.
- **Check (read-only, never prints a secret).** The answer names the reason. get_company_details shows the company details, get_site_structure the pages.
- **Fix.** For an existing page, review that page in the Studio. For missing company details, add the registered seat and an email address (set_company_details), and ask again. Without any page, create the site's first page in the Studio first, and ask again. For a text that is too long, or a refusal of the store, tell the Studio team.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the legal pages

### M-42 · No error message · preparing a new language lacks a text or a menu label, or holds one too many

- **Symptom.**

  Claude says the translation for the new language's landing page or menu does not add up: a text or a label is missing, or it sent one the tool does not write.

- **Error code.** `untranslated-fields`, `unknown-fields`, `missing-labels`, `unknown-labels`
- **Where.** Claude's tool for preparing a new language (`studio_prepare_site_language`): the code is in the reply's `error` field, next to `message` and `nextStep`.
- **Cause.** Preparing accepts only a complete translation, because the landing page goes into the store published, in one step. Every translatable text and every menu entry's label is needed. The tool writes no link address, image field, embed address or closed-choice field: those stay the base language's. Nothing was written.
- **Check (read-only, never prints a secret).** The reply's `rejected`, `missingLabels` or `unknownLabels` field lists what is missing or what is too many.
- **Fix.** Claude reads the landing page (get_page_layout) and the menu (get_site_structure) again, adds or removes the listed items, and asks for a new plan.
- **Who.** Claude, with the editor's answer
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### M-43 · No error message · this language cannot be prepared, or no longer needs to be

- **Symptom.**

  Claude says the Studio cannot prepare the language asked for, that the base language cannot be asked for, or that the language's content is already prepared.

- **Error code.** `unsupported-language`, `base-language`, `already-prepared`
- **Where.** Claude's tool for preparing a new language (`studio_prepare_site_language`): the code is in the reply's `error` field, next to `message` and `nextStep`.
- **Cause.** The Studio knows Hungarian and English as site languages today, the base language is the source of the translation, and an already prepared language has nothing to write. Nothing was written.
- **Check (read-only, never prints a secret).** The Studio's overview shows when a language is prepared and not switched on yet.
- **Fix.** For a prepared language the next step is the switch in the site's code (from N-6). For another language, ask the Studio's provider or the site's operator.
- **Who.** Claude, with the editor's answer
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### M-44 · No error message · preparing a new language lacks the publishing right

- **Symptom.**

  Claude says that preparing a new language needs publishing rights.

- **Error code.** `no-permission`
- **Where.** Claude's tool for preparing a new language (`studio_prepare_site_language`): the code is in the reply's `error` field, next to `message` and `nextStep`.
- **Cause.** The prepared landing page becomes public when the language is switched on, so it needs the same right as publishing. The role of the editor behind the connector does not allow it. Nothing was written.
- **Check (read-only, never prints a secret).** The Studio's Editors list shows the roles.
- **Fix.** Ask the site's owner to ask Claude for it, or to give the publishing right.
- **Who.** the site's owner
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### M-45 · No error message · the new language's plan is stale, or the store changed meanwhile

- **Symptom.**

  Claude says the plan is stale, or that the store changed between the plan and the write, and shows a new plan.

- **Error code.** `stale-plan`, `conflict`
- **Where.** Claude's tool for preparing a new language (`studio_prepare_site_language`): the code is in the reply's `error` field, next to `message` and `nextStep`.
- **Cause.** Since the plan someone edited the base-language landing page or the menu, the translation changed, or something else wrote to the store. The plan is also stale when the notice's publish got the identifier of a plan that did not show the whole text. Nothing was written and nothing was published.
- **Check (read-only, never prints a secret).** Look at the new plan in Claude's reply.
- **Fix.** Read the new plan, and if it is right, say yes to that one.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### M-46 · No error message · the new language's page does not pass the publish checks

- **Symptom.**

  Claude says the new language's landing page or privacy notice cannot be written, and names the check: a text too long, a placeholder, a text rule, a missing SEO field, a missing privacy link, the newsletter's state or the page's structure.

- **Error code.** `publish-gate`
- **Where.** Claude's tool for preparing a new language (`studio_prepare_site_language`): the code is in the reply's `error` field, next to `message` and `nextStep`.
- **Cause.** The new language's page goes into the store published, so it passes the same checks as publishing any page, and there is no override here. If the base-language page was published with an override earlier (a form without a privacy link, a placeholder text), that stops the new language. Nothing was written.
- **Check (read-only, never prints a secret).** The reply's `gate` field names the check, `gateFindings` the field and the rule.
- **Fix.** Claude fixes the named translation and asks for a new plan. A missing privacy link or a placeholder is fixed and published on the base-language page first, then comes the new plan.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### M-47 · No error message · the privacy notice is not written in the new language

- **Symptom.**

  Claude says it cannot write or publish the named privacy notice in the new language, and says why.

- **Error code.** `privacy-page-not-expected`, `privacy-page-own-wording`, `privacy-page-over-limit`, `privacy-page-fallback`
- **Where.** Claude's tool for preparing a new language (`studio_prepare_site_language`): the code is in the reply's `error` field, next to `message` and `nextStep`.
- **Cause.** `privacy-page-not-expected`: the page is not the privacy page of a form or a signup on the landing page, it already has a variant, or at publishing it has no hidden variant. `privacy-page-own-wording`: the notice is in the firm's own wording, or the company details changed since it was made; the tool does not write that in another language, because it gives legal text only from the Studio's template. `privacy-page-over-limit`: the template's text does not fit the field limits in the new language. `privacy-page-fallback`: it would get a different block structure in the new language than the base-language page has. Nothing was written.
- **Check (read-only, never prints a secret).** The reply's `pages` field names the pages.
- **Fix.** For a notice in the firm's own wording, add the firm's own text in the new language as the page's language variant in the Studio after the language is switched on, and publish it there. For a text too long, shorten the company detail concerned (set_company_details) and ask for a new plan. Otherwise the page's variant is made in the Studio after the switch.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

### M-48 · No error message · the hidden notice is now published by the Studio's publish

- **Symptom.**

  Claude says the language is already switched on, so the prepare tool no longer publishes the hidden privacy notice.

- **Error code.** `language-already-on`
- **Where.** Claude's tool for preparing a new language (`studio_prepare_site_language`): the code is in the reply's `error` field, next to `message` and `nextStep`.
- **Cause.** The tool's publish mode works while the language is off. After the switch the notice is an ordinary hidden page of the new language and goes out like any page. Nothing was written.
- **Check (read-only, never prints a secret).** The Studio's page list shows the notice as hidden in the new language.
- **Fix.** Open the page in the new language in the Studio, read it through, and publish it.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since preparing a second language (the release after v0.14.76)

## The Studio pane's actions (error codes)

### U-1 · No error message · a check blocks the go-live

- **Symptom.**

  The Studio's Go live panel does not go live, and lists the blocking findings.

- **Error code.** `blokkolva`
- **Where.** The Studio's Go live panel, the „Élesítem az oldalt” button.
- **Cause.** The site failed a check before going live (see group L). The go-live did not run; nothing changed.
- **Check (read-only, never prints a secret).** The Go live panel lists the findings.
- **Fix.** Fix the blocking findings as group L's entries say, and press the button again.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the Go live panel

### U-2 · No error message · the company-details suggestion changed meanwhile

- **Symptom.**

  The Studio says the company-details suggestion has changed since you looked at it, and did not apply it.

- **Error code.** `javaslat_valtozott`
- **Where.** The Studio's Company details panel, accepting or dismissing a suggestion.
- **Cause.** While you looked at the suggestion, Claude or another editor changed it. The Studio does not apply what you did not see.
- **Check (read-only, never prints a secret).** Reload the panel: the fresh suggestion shows.
- **Fix.** Review the fresh suggestion and decide again.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since company-details suggestions

### U-3 · No error message · only an admin can invite

- **Symptom.**

  The Studio says only an admin can invite an editor, and no link was made.

- **Error code.** `not_allowed`
- **Where.** The Studio's Editors section: making an invitation link, the „Új link” or the „Visszavonás…” button.
- **Cause.** The signed-in editor is not an admin, or the request came from Claude, not from the Studio pane. Only an admin makes an invitation, in the pane, because the link gives a sign-in. Nothing was written.
- **Check (read-only, never prints a secret).** Check who is signed in to the Studio, and with which role.
- **Fix.** Ask one of the site's admins to invite the colleague.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since inviting a colleague

### U-4 · No error message · the invitation's details are wrong

- **Symptom.**

  The Studio says the name, the e-mail address or the role is not right, and no link was made.

- **Error code.** `invalid_name`, `invalid_email`, `invalid_role`
- **Where.** The Studio's Editors section: making an invitation link, the „Új link” or the „Visszavonás…” button.
- **Cause.** The name is empty or too long, the e-mail address is not an address, or the role is not one of the four. Nothing was written.
- **Check (read-only, never prints a secret).** The pane names the wrong field.
- **Fix.** Fix the field and press the button again.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since inviting a colleague

### U-5 · No error message · an editor with this address exists

- **Symptom.**

  The Studio says an editor with this e-mail address already exists, and no new invitation was made.

- **Error code.** `editor_exists`
- **Where.** The Studio's Editors section: making an invitation link, the „Új link” or the „Visszavonás…” button.
- **Cause.** The colleague is already an active editor, or their access was revoked earlier. The pane does not invite a revoked editor again. Nothing was written.
- **Check (read-only, never prints a secret).** Find the address in the editor list and look at its status.
- **Fix.** An active editor needs no invitation. Restoring a revoked editor is done by the Studio's provider.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since inviting a colleague

### U-6 · No error message · this editor has no open invitation

- **Symptom.**

  The Studio says the editor is not found, or is no longer in the invited state.

- **Error code.** `not_invited`, `unknown_editor`
- **Where.** The Studio's Editors section: making an invitation link, the „Új link” or the „Visszavonás…” button.
- **Cause.** Meanwhile the colleague redeemed the invitation, or another admin revoked it. Nothing was written.
- **Check (read-only, never prints a secret).** Reload the pane: the list shows the current state.
- **Fix.** If the colleague is already active, there is nothing to do. If they were revoked, follow U-5.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since inviting a colleague

### U-7 · No error message · the last admin cannot be revoked

- **Symptom.**

  The Studio says the site's last active admin cannot be revoked.

- **Error code.** `last_active_admin`
- **Where.** The Studio's Editors section: making an invitation link, the „Új link” or the „Visszavonás…” button.
- **Cause.** A site always needs an admin, or nobody could manage its editors. Nothing changed.
- **Check (read-only, never prints a secret).** Check in the list whether there is another active admin.
- **Fix.** Ask the Studio's provider to add another admin, and once they have signed in, revoke the old one.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since inviting a colleague

### U-8 · No error message · too many open invitations

- **Symptom.**

  The Studio says there are too many open invitations, and no new link was made.

- **Error code.** `too_many_invitations`
- **Where.** The Studio's Editors section: making an invitation link, the „Új link” or the „Visszavonás…” button.
- **Cause.** A site holds at most 20 invited editors who have not signed in yet. An expired invitation counts too, and its place is not freed by itself. Nothing was written.
- **Check (read-only, never prints a secret).** Look at the invited editors in the list who have not signed in yet.
- **Fix.** Revoke the invitations no longer needed, expired ones included, with the „Visszavonás…” button, and try again.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since inviting a colleague

### U-9 · No error message · an admin cannot be invited from the pane

- **Symptom.**

  The Studio says no admin invitation link is made in the pane.

- **Error code.** `admin_not_from_pane`
- **Where.** The Studio's Editors section: making an invitation link with the admin role, or „Új link” on an invited admin's row.
- **Cause.** An admin link gives full access, managing the editors included. Claude can drive the pane too, so such a link is not made there. Nothing was written.
- **Check (read-only, never prints a secret).** Check which role you chose, or which row's „Új link” you pressed.
- **Fix.** You can invite an editor, a publisher or a reader in the pane. The Studio's provider adds a second admin.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since inviting a colleague

### U-10 · No error message · the password does not match, no link was made

- **Symptom.**

  The Studio says the password does not match, and no invitation link was made.

- **Error code.** `wrong_password`
- **Where.** The Studio's Editors section: confirming an invitation link or „Új link” with your own password.
- **Cause.** An invitation link is made only with the signed-in admin's own password, because Claude can drive the pane too. After a few wrong tries the Studio refuses every try for a few minutes, the right one too. Nothing was written.
- **Check (read-only, never prints a secret).** Check that you typed your own sign-in password, not your colleague's.
- **Fix.** Type your own password again. After several wrong tries, wait five minutes and try again.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the invitation asks for the password

### U-11 · No error message · you have no password, no link was made

- **Symptom.**

  The Studio says you have no password yet, so no invitation link can be made.

- **Error code.** `password_required`
- **Where.** The Studio's Editors section: confirming an invitation link or „Új link”.
- **Cause.** An invitation link needs a password, and you have signed in with a sign-in link so far, with no password set. Nothing was written.
- **Check (read-only, never prints a secret).** Check whether you can sign in with a password on the sign-in page.
- **Fix.** Ask the Studio's provider to set a password for you, then try again.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the invitation asks for the password

### U-12 · No error message · the Studio did not accept the auto-connect setting

- **Symptom.**

  The Studio says the issuer URL is not right, there are too many organisations, there is no pinned public address, there is nothing to save, or that switching on and adding an organisation is done in the Studio pane, and the setting did not change.

- **Error code.** `invalid_issuer`, `too_many_issuers`, `no_pinned_origin`, `nothing_to_change`, `needs_pane`
- **Where.** The Studio's Editors section: the Auto-connect row, for an admin.
- **Cause.** Only a Claude issuer URL is accepted (https://identity.anthropic.com/issuers/ and one identifier), at most five, and it can be switched on only when the Studio's public address is pinned. The tool called from Claude can only switch it off or take an organisation out (`needs_pane`). Nothing was written.
- **Check (read-only, never prints a secret).** Copy the issuer URL again from the Claude organisation settings, and check that the field holds one URL per line.
- **Fix.** Fix the URL and press Save again. Switching on and adding an organisation is done in the Auto-connect row, not from Claude. If the pinned address is missing, the operator of the site should set STUDIO_PUBLIC_ORIGIN.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since auto-connect

## Sign-in and invitation (error codes)

### J-1 · No error message · the sign-in link cannot be used

- **Symptom.**

  > The link does not contain a sign-in token. Request a new one below.
  >
  > This sign-in link is not valid — it has expired, or you have already used it. Request a new one below.

- **Message key.** `studio.signIn.error.hianyzo-token`, `studio.signIn.error.ervenytelen-link`
- **Error code.** `hianyzo-token`, `ervenytelen-link`
- **Where.** The Studio's sign-in page (`/studio/belepes`): the redirect's `hiba` parameter carries the code, and the page shows a sentence for it.
- **Cause.** The link has no sign-in token, or it expired or was used already: a link works once and for a short time.
- **Check (read-only, never prints a secret).** Nothing to check: a link cannot be reused.
- **Fix.** Ask for a new link on the sign-in page and open that one, ideally in the same browser.
- **Who.** the person signing in
- **Since / fixed in.** since the Studio's sign-in page

### J-2 · No error message · cannot sign in with the details given

- **Symptom.**

  > We cannot sign you in with these details. Check the address and the password, or request a sign-in link below.

- **Message key.** `studio.signIn.error.nincs-belepes`
- **Error code.** `nincs-belepes`
- **Where.** The Studio's sign-in page (`/studio/belepes`): the redirect's `hiba` parameter carries the code, and the page shows a sentence for it.
- **Cause.** It covers four causes on purpose: an unknown address, revoked access, an editor with no password, or a wrong password. If the page told them apart, it would reveal who has access.
- **Check (read-only, never prints a secret).** The site's owner can check the address's state in a clone of the content repository: `jq -r '.editors[] | [.email, .status] | @tsv' editors.json`.
- **Fix.** Check the address and the password. If you do not know the password, or your access was revoked, ask the site's owner for a new invitation.
- **Who.** the person signing in; if that does not help, the site's owner
- **Since / fixed in.** since password sign-in

### J-3 · No error message · the address or the password is missing

- **Symptom.**

  > Enter both the address and the password.

- **Message key.** `studio.signIn.error.hianyzo-mezo`
- **Error code.** `hianyzo-mezo`
- **Where.** The Studio's sign-in page (`/studio/belepes`): the redirect's `hiba` parameter carries the code, and the page shows a sentence for it.
- **Cause.** The sign-in form was sent with an empty field.
- **Check (read-only, never prints a secret).** Nothing to check.
- **Fix.** Fill in both fields and sign in again.
- **Who.** the person signing in
- **Since / fixed in.** since password sign-in

### J-4 · No error message · the invitation link is not valid

- **Symptom.**

  > The invitation link is invalid or expired — request a new one.

- **Message key.** `studio.invite.error.ervenytelen`
- **Error code.** `ervenytelen`
- **Where.** The invitation page (the invitation link): the redirect's `hiba` parameter carries the code.
- **Cause.** The invitation is unknown, expired, used already, or its link is damaged. One code covers all of them on purpose.
- **Check (read-only, never prints a secret).** The site's owner can check the editor's state in a clone of the content repository: `jq -r '.editors[] | [.email, .status] | @tsv' editors.json`.
- **Fix.** Ask the site's owner for a new invitation (`studio:admin -- invite-editor`).
- **Who.** the invited person and the site's owner
- **Since / fixed in.** since invitations

### J-5 · No error message · the chosen password is not accepted

- **Symptom.**

  > Enter the password in both fields.
  >
  > The two passwords do not match.
  >
  > The password does not meet the rules below.

- **Message key.** `studio.invite.error.hianyzo-mezo`, `studio.invite.error.nem-egyezik`, `studio.invite.error.gyenge-jelszo`
- **Error code.** `hianyzo-mezo`, `nem-egyezik`, `gyenge-jelszo`
- **Where.** The invitation page (the invitation link): the redirect's `hiba` parameter carries the code.
- **Cause.** A password field is empty, the two fields differ, or the password does not meet the rules on the page.
- **Check (read-only, never prints a secret).** Nothing to check: the page lists the rules below the form.
- **Fix.** Type the same password meeting the rules into both fields.
- **Who.** the invited person
- **Since / fixed in.** since invitations

### J-6 · No error message · too many attempts

- **Symptom.**

  > Too many attempts — wait a few minutes and try again.

- **Message key.** `studio.invite.error.tul-sok`
- **Error code.** `tul-sok`
- **Where.** The invitation page (the invitation link): the redirect's `hiba` parameter carries the code.
- **Cause.** The Studio slows down repeated attempts, so the invitation link cannot be brute-forced.
- **Check (read-only, never prints a secret).** Nothing to check: the brake releases by itself.
- **Fix.** Wait a few minutes and try again.
- **Who.** the invited person
- **Since / fixed in.** since invitations

### J-7 · No error message · the link was valid, but the browser did not keep the sign-in

- **Symptom.**

  > The link was valid, but this browser did not keep the sign-in. Enter your address and the code from the mail below, or allow cookies for this site and open the link again.

- **Message key.** `studio.signIn.error.session-not-kept`
- **Error code.** `session-not-kept`
- **Where.** The Studio's sign-in page (`/studio/belepes`): the redirect's `hiba` parameter carries the code, and the page shows a sentence for it.
- **Cause.** The Studio redeemed the link and set the sign-in cookie, but the browser did not send it back on the next request. Common causes: the browser blocks cookies for this site, or the link opened in the built-in browser of a mail app or of Claude's preview, not where you want to sign in.
- **Check (read-only, never prints a secret).** Check the browser's cookie setting for this site.
- **Fix.** Enter your address and the code from the mail on the sign-in page, in the browser you want to work in. Or allow cookies and open the link again.
- **Who.** the person signing in
- **Since / fixed in.** since the sign-in code

### J-8 · No error message · cannot sign in with the address and the code

- **Symptom.**

  > We cannot sign you in with this address and code. The code lasts 10 minutes and works once. If it has expired, request a new link.

- **Message key.** `studio.signIn.error.invalid-code`
- **Error code.** `invalid-code`
- **Where.** The Studio's sign-in page (`/studio/belepes`): the redirect's `hiba` parameter carries the code, and the page shows a sentence for it.
- **Cause.** One code covers every cause on purpose: an unknown address, revoked access, a mistyped code, one older than ten minutes, or one already used, or too many attempts. If the page told them apart, it would reveal who has access.
- **Check (read-only, never prints a secret).** Check that you typed the code from the latest mail, with the same address the mail was sent to.
- **Fix.** Ask for a new link on the sign-in page and type the code from the new mail. If it keeps failing, wait a few minutes.
- **Who.** the person signing in
- **Since / fixed in.** since the sign-in code

## Updating the core and the v0.14 rename

### F-1 · Exit 1 · the update merge conflicts, and git reports "deleted by them" rows

- **Symptom.**

  `CONFLICT (modify/delete): src/tenant/bovitmenyek.ts deleted in v0.14.0 and modified in HEAD. Version HEAD of src/tenant/bovitmenyek.ts left in tree.`

  The same can come for `messages/berlo/hu.json` and the tenant layer's other files.

- **Where.** In the tenant tree's clone, during the `git merge` of the core's v0.14 (or later) tag. For hosted tenants the updating walk does this by itself; it never deals with this entry.
- **Cause.** v0.14.0 renames the tenant layer's sample files (`src/tenant/bovitmenyek.ts` → `src/tenant/extensions.ts`, `messages/berlo/` → `messages/tenant/`). Your own content stands on the old path, and the release deletes that path, so git reports a conflict: one side deleted, yours modified. The content is yours, so it stays yours; the migration carries it to the new path. The merge runs with rename detection off (`-s recursive -X no-renames`), because with detection git could quietly put the sample's content on the new path without a conflict, and your own content would drop out of the update.
- **Check (read-only, never prints a secret).** `git status`: the conflicted paths are listed as "deleted by them", and the files on disk still hold your own content.
- **Fix.** Run the merge with rename detection off: `git merge -s recursive -X no-renames <tag>`. On every "deleted by them" conflict keep your own file: `git add <file>`. Resolve any other conflict as usual, then finish the merge (`git commit`). Then run `npm run tenant:migrate-names`, review what it wrote (`git diff`), commit it, and run `npm run check`.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.14.0 (the tenant names move to English)

### F-2 · Exit 1 · the gate says the tree still uses the old Hungarian tenant names

- **Symptom.**

  ERROR EX0 src/tenant/bovitmenyek.ts: this tree still uses the old (Hungarian) tenant names: run `npm run tenant:migrate-names`, review and commit its changes, then run this gate again

  The same line comes from `npm run check`, because `check:extensions` is in that chain.

- **Where.** In the tenant tree, in the output of `npm run check:extensions` or `npm run check`, after a v0.14 core release arrived.
- **Cause.** v0.14 moved the tenant extension contract to English names: the manifest `src/tenant/extensions.ts`, the folders, the npm commands and `ownership.json` are the new ones. A file still stands at an old Hungarian path in the tree — usually your own file kept at the merge, or a tree whose migration has not run yet. The gate stops at its first, filesystem-only check on purpose, so it never checks against the new, empty sample manifest.
- **Check (read-only, never prints a secret).** `ls src/tenant/bovitmenyek.ts src/tenant/extensions.ts`: both are there — yours on the old path, the release's empty sample on the new one.
- **Fix.** Run `npm run tenant:migrate-names`, as the error says. Review what it wrote (`git diff`), commit it, and run the gate again. The command refuses a dirty tree: commit your state first. If you are still before the merge (F-1), run it only after that merge's steps.
- **Who.** the person at the machine, with Claude
- **Since / fixed in.** v0.14.0 (the tenant names move to English)

## Going live in the Studio: the check's findings

### L-1 · Blocks go-live · no published home page

- **Symptom.**

  > There is no published home page. Publish the home page in the Studio.

- **Message key.** `studio.golive.findings.nincs_fooldal`
- **Where.** The Studio's Go live panel and button; also the answer of Claude's `request_go_live` tool.
- **Cause.** The default language's home page is not published; a visitor would get an empty page after go-live.
- **Check (read-only, never prints a secret).** The Studio's go-live panel lists the places it found.
- **Fix.** Publish the home page in the Studio, then go live.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the Studio's go-live check (before v0.11.0)

### L-2 · Blocks go-live · sample text on a published page

- **Symptom.**

  > Sample text (“MINTA:”) is left on a published page. The field follows the page name; seo.title, for example, is the page title search engines show. seo.title and seo.description are on the page's SEO tab: open the page under Pages and choose the SEO tab; the other fields are in the page editor, at their block. Rewrite it and publish again.

- **Message key.** `studio.golive.findings.minta_lapon`
- **Where.** The Studio's Go live panel and button; also the answer of Claude's `request_go_live` tool.
- **Cause.** A published page still holds text starting with "MINTA:" from the sample content.
- **Check (read-only, never prints a secret).** The Studio's go-live panel lists the places it found.
- **Fix.** Rewrite the sample text in the named fields of the named pages and publish them again. seo.title and seo.description are the title and description search engines show; they can keep the sample after the page text is rewritten.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the Studio's go-live check (before v0.11.0)

### L-3 · Blocks go-live · a fill-in placeholder on a published page

- **Symptom.**

  > A fill-in placeholder (“[KITÖLTENDŐ…]”) is left on a published page. Enter the real data and publish again.

- **Message key.** `studio.golive.findings.placeholder_on_page`
- **Where.** The Studio's Go live panel and button; also the answer of Claude's `request_go_live` tool.
- **Cause.** A published page still holds a "[KITÖLTENDŐ…]" placeholder where real data belongs (an address or a name, for example).
- **Check (read-only, never prints a secret).** The Studio's go-live panel lists the places it found.
- **Fix.** Enter the real data on the named pages and publish them again.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the Studio's go-live check (before v0.11.0)

### L-4 · Blocks go-live · sample text in the menu

- **Symptom.**

  > Sample text (“MINTA:”) is left in the menu. Fix it on the Menu tab.

- **Message key.** `studio.golive.findings.minta_menuben`
- **Where.** The Studio's Go live panel and button; also the answer of Claude's `request_go_live` tool.
- **Cause.** A menu item carries text starting with "MINTA:".
- **Check (read-only, never prints a secret).** The Studio's go-live panel lists the places it found.
- **Fix.** Fix it on the Menu tab and save the menu.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the Studio's go-live check (before v0.11.0)

### L-5 · Blocks go-live · a dead internal link

- **Symptom.**

  > An internal link or button leads to a page that does not exist, is hidden or archived, or to a missing contact section. Fix the link, or publish the target page.

- **Message key.** `studio.golive.findings.halott_link`
- **Where.** The Studio's Go live panel and button; also the answer of Claude's `request_go_live` tool.
- **Cause.** An internal link or button leads to a page that does not exist, is hidden or archived, or to a missing contact section.
- **Check (read-only, never prints a secret).** The Studio's go-live panel lists the places it found.
- **Fix.** Fix the link, or publish the target page.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the Studio's go-live check (before v0.11.0)

### L-6 · Blocks go-live · no contact details

- **Symptom.**

  > No phone number or email address is set. Add one in the company details.

- **Message key.** `studio.golive.findings.nincs_elerhetoseg`
- **Where.** The Studio's Go live panel and button; also the answer of Claude's `request_go_live` tool.
- **Cause.** The company details hold neither a phone number nor an e-mail address.
- **Check (read-only, never prints a secret).** The Studio's go-live panel lists the places it found.
- **Fix.** Enter at least one on the Company details tab.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the Studio's go-live check (before v0.11.0)

### L-7 · Blocks go-live · sample text in the company details

- **Symptom.**

  > The company details still contain sample text. Fill in the named fields on the Company details tab, or ask Claude to do it. If there is no public phone number, Claude saves it empty and the site shows no phone. The tax number is needed only for a company or business. If there is none, tick "No tax number" on the Company details tab, or tell Claude.

- **Message key.** `studio.golive.findings.minta_cegadatban`
- **Where.** The Studio's Go live panel and button; also the answer of Claude's `request_go_live` tool.
- **Cause.** A company details field still carries the sample's value. An empty Studio field falls back to the site's own file (`src/tenant/org.ts`), so when that holds "MINTA:" (the phone or the tax number, for example), clearing it in the Studio does not help.
- **Check (read-only, never prints a secret).** The Studio's go-live panel lists the places it found.
- **Fix.** Fill in the named fields on the Company details tab, or ask Claude to. If there is no tax number, tick "No tax number" there. If the field is empty in the Studio and the finding stays: on a self-installed site rewrite or empty the field in `src/tenant/org.ts` (or run the setup's `site` step again with the right details), commit, and push `main` and `dev`; on a provider-run site tell the operator.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the Studio's go-live check (before v0.11.0)

### L-8 · Blocks go-live · sample text in the article frame

- **Symptom.**

  > Sample text is left in the article frame. Rewrite the named fields in the src/tenant/cikk-keret.ts file, or ask Claude to do it, then upload the site again.
  >
  > Sample text is left in the article frame. You cannot rewrite it in the Studio, so tell the operator, who will replace it.

- **Message key.** `studio.golive.findings.minta_cikk_keretben`
- **Where.** The Studio's Go live panel and button; also the answer of Claude's `request_go_live` tool.
- **Cause.** The article frame (the article page's author and related parts) carries the sample site's "MINTA:" text. On a self-installed site it lives in `src/tenant/cikk-keret.ts`, which the Studio does not write; on a provider-run site the operator replaces it. An untouched sample related box or company line is not shown on an article and does not block.
- **Check (read-only, never prints a secret).** The Studio's go-live panel lists the places it found.
- **Fix.** Self-installed: rewrite the named fields in `src/tenant/cikk-keret.ts` (or ask Claude to), commit, push `main` and `dev`, then go live. Provider-run: tell the operator.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** v0.11.0

### L-9 · Advice · pages that are only drafts (advice)

- **Symptom.**

  > These pages are only drafts so far; visitors cannot see them.

- **Message key.** `studio.golive.findings.csak_piszkozat`
- **Where.** The Studio's Go live panel and button; also the answer of Claude's `request_go_live` tool.
- **Cause.** A page has a draft but was never published; visitors do not see it. It does not stop go-live.
- **Check (read-only, never prints a secret).** The Studio's go-live panel lists the places it found.
- **Fix.** Publish the page if it should be seen.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the Studio's go-live check (before v0.11.0)

### L-10 · Advice · no short description of the company (advice)

- **Symptom.**

  > There is no short description of the company. Search engines and AI assistants introduce the company from it.

- **Message key.** `studio.golive.findings.nincs_leiras`
- **Where.** The Studio's Go live panel and button; also the answer of Claude's `request_go_live` tool.
- **Cause.** The company details hold no short description. Search engines and AI assistants introduce the company from it. It does not stop go-live.
- **Check (read-only, never prints a secret).** The Studio's go-live panel lists the places it found.
- **Fix.** Write a short description on the Company details tab, or ask Claude to.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** since the Studio's go-live check (before v0.11.0)

### L-11 · Advice · a Contact menu entry beside the header's Contact button (advice)

- **Symptom.**

  > A top-level menu entry leads to the Contact page or the contact section. If the header also has a Contact button, Contact shows twice. Take the entry out on the Menu tab, or ask Claude to do it.

- **Message key.** `studio.golive.findings.contact_twice_in_menu`
- **Where.** The Studio's Go live panel and button; also the answer of Claude's `request_go_live` tool.
- **Cause.** A top-level menu entry leads to the Contact page (or a section of it) or to the home page's contact section. The header's Contact button leads there too, so Contact shows twice. It does not stop go-live.
- **Check (read-only, never prints a secret).** The Studio's go-live panel lists the places it found.
- **Fix.** Take the entry off the top level on the Menu tab, or ask Claude to. The finding names the menu file and the entry's address.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** v0.14.1

### L-12 · Blocks go-live · a contact form without mail

- **Symptom.**

  > A published page has a contact form, but the site cannot send mail yet, so a visitor would be told the message was not sent. Ask Claude: "set up the contact form's mail", or remove the form from the named pages and publish them again.
  >
  > A published page has a contact form, but the site cannot send mail yet. Tell your operator, or remove the form from the named pages and publish them again.

- **Message key.** `studio.golive.findings.form_without_mail`
- **Where.** The Studio's Go live panel and button; also the answer of Claude's `request_go_live` tool.
- **Cause.** A published page has a contact form, but the public site lacks `STUDIO_URLAP_RESEND_KEY`, `STUDIO_URLAP_CIMZETT` or `STUDIO_URLAP_FELADO`, so the form tells every visitor that the message was not sent.
- **Check (read-only, never prints a secret).** The Studio's go-live panel lists the places it found.
- **Fix.** Self-installed: ask Claude to "set up the contact form's mail" (the three rows go to Vercel's Production environment, on your own server to `public.env`), redeploy, then go live. Or remove the form from the page and publish it again. Provider-run: tell the operator.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** v0.14.17

### L-13 · Advice · unknown whether the form can send mail (advice)

- **Symptom.**

  > A published page has a contact form, but the site did not say whether it can send mail. After go-live, send yourself a test message through the form.

- **Message key.** `studio.golive.findings.form_mail_unknown`
- **Where.** The Studio's Go live panel and button; also the answer of Claude's `request_go_live` tool.
- **Cause.** A published page has a contact form, but the Studio got no answer from the public site (a network error, or the public site still runs an older release). It does not stop go-live.
- **Check (read-only, never prints a secret).** The Studio's go-live panel lists the places it found.
- **Fix.** Redeploy the public site, and after go-live send yourself a test message through the form.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** v0.14.17

### L-14 · Blocks go-live · no published legal notice (Impresszum)

- **Symptom.**

  > No Impresszum (legal notice) is published. If the page exists, check it and publish it. If not, ask Claude to make it from the company details.

- **Message key.** `studio.golive.findings.no_imprint`
- **Where.** The Studio's Go live panel and button; also the answer of Claude's `request_go_live` tool.
- **Cause.** The site has no published `impresszum` (or `jogi`) page. Under the Hungarian e-commerce act (Ekertv. § 4) a business site must show its operator's name, seat, contact details and hosting provider.
- **Check (read-only, never prints a secret).** The Studio's go-live panel lists the places it found.
- **Fix.** If the Impresszum page already exists, hidden, check it and publish it. If not, ask Claude to make it from the company details (`create_legal_page`). If a company detail is missing, Claude names it. Claude writes the footer link into the frame draft: publish the frame too, on a site being built before go-live, on a live site before the page.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** v0.14.17

### L-15 · Blocks go-live · a form but no privacy notice

- **Symptom.**

  > The site has a form but no published privacy notice. If the page exists, check it and publish it. If not, ask Claude to make it.

- **Message key.** `studio.golive.findings.no_privacy_notice`
- **Where.** The Studio's Go live panel and button; also the answer of Claude's `request_go_live` tool.
- **Cause.** A published page carries a contact form, but the site has no published privacy notice (`adatkezeles`, `adatkezelesi-tajekoztato`, `adatvedelem` or `jogi`).
- **Check (read-only, never prints a secret).** The Studio's go-live panel lists the places it found.
- **Fix.** If the notice page already exists, hidden, check it and publish it. If not, ask Claude to make it (`create_legal_page`). Publish the frame too, because the footer link is in it, on a site being built before go-live, on a live site before the page.
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** v0.14.17

### L-16 · Advice · a legal page missing from the published footer (advice)

- **Symptom.**

  > These legal pages are published, but the published footer does not link them, so visitors cannot reach them from every page. The link is probably still in the frame draft: publish the frame in the Studio.

- **Message key.** `studio.golive.findings.legal_page_not_in_footer`
- **Where.** The Studio's Go live panel and button; also the answer of Claude's `request_go_live` tool.
- **Cause.** The Impresszum or the privacy notice is published, but the published footer does not link it, and neither does the menu. `create_legal_page` writes the link into the frame draft, and go-live does not publish the frame. It does not stop go-live, since a site's own footer code may link the page.
- **Check (read-only, never prints a secret).** The Studio's go-live panel lists the places it found.
- **Fix.** Publish the frame in the Studio. If the footer link is missing from the draft as well, ask Claude to add it (`set_site_frame_field`, lablec.linkek).
- **Who.** the Studio's editor, with Claude
- **Since / fixed in.** v0.14.17

### L-17 · Blocks go-live · a draft is waiting on a visible page or article

- **Symptom.**

  > The named visible pages and articles have an unpublished draft waiting, so visitors would see the older version. Open them and press Publish…, or tick below that the site goes live without these drafts.

- **Message key.** `studio.golive.findings.draft_waiting`
- **Where.** The Studio's Launch tab and its go-live button.
- **Cause.** A visible page or article has a draft newer than its published version, and the go-live does not publish it.
- **Check (read-only, never prints a secret).** The Launch tab lists the pages and articles.
- **Fix.** Open each one and press Publish…. If a draft must not go out yet, tick below that the site goes live without the waiting drafts.
- **Who.** the Studio's editor
- **Since / fixed in.** v0.14.22
