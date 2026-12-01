/**
 * A NYILVÁNOS MCP KATALÓGUSA — `studio-mcp-surface` 6.1–6.3.
 *
 * Hitelesítés nélkül elérhető, és **CSAK OLVAS**. A v1 a cégről, a szolgáltatásokról, a
 * technológiákról és a lapokról ad felvilágosítást, kizárólag a PUBLIKUS, gondozott
 * tartalomból származtatva.
 *
 * ## ⚠⚠ MIÉRT KÜLÖN KATALÓGUS, ÉS MIÉRT KÜLÖN KÖNYVTÁR
 *
 * A típust (`ToolLeirat`, `ToolLeiras`) és az építőt (`sor`) a Studio katalógusából
 * vesszük, mert a LEÍRÁS-ALAK mindkét felület szerződése (5.1) — két külön építő két külön
 * alakot engedne elcsúszni. A **tartalom** viszont szigorúan külön áll, és ez a
 * szétválasztás TEHERVISELŐ: egy Studio-tool, ami tévedésből a nyilvános route-on
 * regisztrálódik, hitelesítés nélkül lenne hívható. A `check:mcp-leltar` ezért
 * ROUTE-ONKÉNT veti össze a regisztrációkat a helyes katalógussal, nem egy összevont
 * halmazzal.
 *
 * ## ⚠⚠ A CSAK-OLVASÁS ITT TÍPUS, NEM FEGYELEM
 *
 * A `nyilvanosSor()` **nem fogad annotációt**: mindig `olvaso()`-t ad. Egy író tool tehát
 * nem attól nem kerül ide, hogy figyelünk, hanem attól, hogy nincs rá mód. A spec
 * szcenáriója — *„minden tool `readOnlyHint: true`-t és `openWorldHint: false`-t hordoz"* —
 * így szerkezeti igazság, nem ígéret.
 *
 * ## ⚠ A TOOL-NEVEK TENANT-HORDOZÓK (6.2)
 *
 * `about_<bérlő>`, nem `about_company`. Indok a specből: a hívó agent rendszer-promptjában
 * TÖBB MCP-szerver toolja keveredik, és egy generikus név nem mondja meg, MELYIK cégről
 * beszél — a hívó pedig a rosszat idézi. A `check:mcp-leltar` ezt méri is.
 *
 * ## ⚠⚠ AMIT EZ A FELÜLET SOHA NEM ADHAT KI
 *
 * Két tilalom, és egyik sem stílus-kérdés:
 *
 *   • **Megbízót nem nevezünk meg** — aláírt NDA áll mögötte
 *     (`docs/knowledge/megoldas-agak.md` FELÜLÍRÁS, `.claude/rules/copilot-instructions.md`).
 *     Cégtípus és helyzet mehet, név nem.
 *   • **A székhely nem publikus** — szándékos döntés, nem hiány (`org.ts` `seatLine()`
 *     `null`-t is adhat, és a Business Profile is szolgáltatási-terület listázás).
 *
 * Egy MCP-felület pont az a hely, ahol ez csendben elszivárogna: a hívó agent összefűzi,
 * amit kap. Ezért a nyilvános toolok NEM a nyers adatmodulokat öntik ki, hanem NEVESÍTETT
 * mezőket — és van rá selftest.
 */
import { sor, type ToolLeirat } from '../studio/tool-katalogus.ts';
import { olvaso } from '../studio/tool-katalogus.ts';
import { NEVEK, SZOVEG } from '../tenant-nevek.ts';

/** A tenant-jelölő. ⚠ MINDEN nyilvános tool nevének ezzel kell végződnie (6.2). */
export const TENANT_UTOTAG = NEVEK.toolUtotag;

/**
 * A nyilvános katalógus EGYETLEN építője.
 *
 * ⚠ Nem fogad annotációt: mindig `olvaso()`. L. a fejlécet — a csak-olvasás itt típus.
 * ⚠ Átfedést sem fogad ma: egyetlen átfedő pár sincs, és egy üres lista kevesebbet ígér,
 * mint egy soha ki nem töltött paraméter.
 */
function nyilvanosSor(
  name: string,
  hu: string,
  en: string,
  leiras: Parameters<typeof sor>[3],
): ToolLeirat {
  return sor(name, hu, en, leiras, olvaso());
}

export const PUBLIC_TOOLS: readonly ToolLeirat[] = [
  nyilvanosSor(
    `about${TENANT_UTOTAG}`,
    `Megmondja, mivel foglalkozik ${SZOVEG.azNev}, mióta, és hol dolgozik.`,
    `States what ${SZOVEG.nev} does, since when, and where it works.`,
    {
      visszaad:
        `${SZOVEG.AzNev} alapadatait adja vissza: mivel foglalkozik, alapítás éve, működési ` +
        'terület, kapcsolati elérhetőség — mind a publikus oldalon is látható tény.',
      mikor:
        'EZZEL KEZDD, ha a cégről kell mondanod valamit. A konkrét szolgáltatásokhoz a ' +
        `services${TENANT_UTOTAG}, a technológiákhoz a technologies${TENANT_UTOTAG} való.`,
      nemTud:
        'Nem ad ügyfél-neveket és nem ad árat — egyik sem publikus. Székhely-címet sem: az ' +
        'szándékosan nincs közzétéve. Nem tud a belső dokumentumokról.',
      utana:
        `Ha konkrét megoldást keresel, hívd a services${TENANT_UTOTAG}-t, vagy keress a ` +
        `search${TENANT_UTOTAG}-nal.`,
    },
  ),
  nyilvanosSor(
    `services${TENANT_UTOTAG}`,
    `Felsorolja ${SZOVEG.azNev} szolgáltatásait és megoldás-ágait, egy-egy mondattal.`,
    `Lists ${SZOVEG.nev} services and solution branches, with one sentence each.`,
    {
      visszaad:
        'A szolgáltatások és a megoldás-ágak gondozott listáját adja vissza: név, egy ' +
        'mondat arról, mire való, és a publikus lap útvonala.',
      mikor:
        `AKKOR válaszd, ha azt kell eldönteni, hogy ${SZOVEG.azNev} foglalkozik-e egy adott ` +
        `feladattal. A cég egészéről az about${TENANT_UTOTAG} beszél.`,
      nemTud:
        'Nem ad árat, nem ad határidőt, és nem nevez meg megbízót — ezek nem publikusak. ' +
        'Nem mondja meg, hogy egy konkrét feladat mennyibe kerülne.',
      utana:
        'A részletekért töltsd be a visszaadott útvonalat a nyilvános oldalról, vagy hívd a ' +
        `search${TENANT_UTOTAG}-t egy kulcsszóval.`,
    },
  ),
  nyilvanosSor(
    `technologies${TENANT_UTOTAG}`,
    `Megmondja, milyen technológiákkal dolgozik ${SZOVEG.azNev}, kategóriák szerint.`,
    `States which technologies ${SZOVEG.nev} works with, by category.`,
    {
      visszaad:
        'A technológiai ökoszisztéma kategóriáit és a bennük szereplő eszközöket adja ' +
        'vissza, ahogy a publikus oldal is mutatja.',
      mikor:
        'AKKOR válaszd, ha egy konkrét eszközről vagy platformról kell eldönteni, hogy ' +
        `használják-e. A feladatok felől a services${TENANT_UTOTAG} felel.`,
      nemTud:
        'Nem mond verziószámot, nem rangsorol, és nem mondja meg, melyik projektben mit ' +
        'használnak — a projekt-szintű részlet nem publikus.',
      utana: `Ha a feladathoz keresel illeszkedést, hívd a services${TENANT_UTOTAG}-t.`,
    },
  ),
  nyilvanosSor(
    `pages${TENANT_UTOTAG}`,
    `Felsorolja ${SZOVEG.azNev} publikus, indexelhető lapjait útvonallal.`,
    `Lists ${SZOVEG.nev} public, indexable pages with their paths.`,
    {
      visszaad:
        'A publikus, indexelhető lapok útvonalát és szerepét adja vissza — ugyanazt a ' +
        'halmazt, amit a sitemap is hirdet.',
      mikor:
        'AKKOR válaszd, ha hivatkozni akarsz egy lapra, és a pontos útvonal kell. ' +
        `Tartalomra keresni a search${TENANT_UTOTAG}-nal érdemes.`,
      nemTud:
        'Nem adja vissza a lapok SZÖVEGÉT, és nem sorolja fel a nem indexelt (unlisted) ' +
        'útvonalakat — azok szándékosan nincsenek listázva.',
      utana: 'Az útvonalat a publikus oldalon töltsd be; a záró perjel kell.',
    },
  ),
  nyilvanosSor(
    `search${TENANT_UTOTAG}`,
    `Kulcsszavas keresés ${SZOVEG.azNev} publikus, gondozott tartalmában.`,
    `Keyword search across ${SZOVEG.nev} public, curated content.`,
    {
      visszaad:
        'A kulcsszóra illeszkedő gondozott tételeket adja vissza: mi az, honnan való, és ' +
        'melyik lapon olvasható tovább.',
      mikor:
        'AKKOR válaszd, ha egy fogalomról nem tudod, melyik tool alá esik. Ha a kérdés ' +
        `egyértelműen a cégről, a szolgáltatásokról vagy a technológiákról szól, a ` +
        `dedikált tool (about/services/technologies${TENANT_UTOTAG}) pontosabb.`,
      nemTud:
        '⚠ NEM TALÁL KI SEMMIT: ha nincs találat, azt mondja meg, és nem fogalmaz meg ' +
        'valószínű választ. Nem keres a nem publikus tartalomban, és nem hív nyelvi modellt.',
      utana:
        'A találat útvonalát töltsd be a nyilvános oldalról. Ha nincs találat, kérdezz rá ' +
        'a felhasználónál — ne találgass.',
    },
  ),
];
