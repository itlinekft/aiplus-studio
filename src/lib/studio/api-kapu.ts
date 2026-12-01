/**
 * A STUDIO API-FELÜLET KAPUJA — a 2026-09-24-i ÉLŐ mérés következménye.
 *
 * ## ⚠⚠ Mit mértem, és miért nem volt elég a meglévő két védelem
 *
 * `a dev-hoszton`, ahol a `STUDIO_ENABLED` NINCS beállítva — tehát a Studio a házirend
 * szerint nem is létezik:
 *
 * | út | mért válasz | a házirend szerint |
 * |---|---|---|
 * | `POST /api/studio/mcp/` | **500** | 404 |
 * | `GET /api/studio/mcp/` | **500** | 404 |
 * | `POST /api/studio/belepes/` | **500** | 404 |
 * | `GET /api/studio/belepes/valto/` | **307** | 404 |
 * | `POST /api/studio/oauth/token/` | **400 `unsupported_grant_type`** | 404 |
 * | `GET /api/studio/oauth/authorize/` | **`invalid_request`** | 404 |
 *
 * ⚠ Az 500 volt a leghangosabb, de NEM a legsúlyosabb. A két OAuth-út és a beváltó
 * PROTOKOLL SZINTEN VÁLASZOLT: egy kikapcsolt Studio teljes API-felülete élt és
 * felismerhető volt. Az 500 legalább hibának látszott; a 400 és a 307 működésnek.
 *
 * ## ⚠⚠ Miért NEM a `src/proxy.ts`, és miért NEM a `studioGate`
 *
 * KÉT független hiány, és ezt fontos külön tartani, mert az egyik javítása sem fedi a
 * másikat:
 *
 * 1. A proxy matcherének első kizárása `(?!api|_next|…)` — `/api/studio/*` **át sem megy**
 *    rajta. (Mérve a 0.1-ben, és a `check:authz` fejléce is ezt mondja ki.)
 * 2. Még ha átmenne is: `isStudioPath('/api/studio/mcp/')` → **false**. Az első szegmens
 *    `api`, ami se nem ismert locale, se nem `studio`, tehát az útvonal-ág SEM illeszkedne.
 *
 * Ezért nem elég a matchert bővíteni, és ezért nem elég az `isStudioPath`-t kiterjeszteni
 * sem. ⚠ Az utóbbi kifejezetten ÁRTANA: azt sugallná, hogy a proxy védi az API-t, miközben
 * strukturálisan nem érhet oda — pont az a hiedelem, ami ellen a `check:authz` fejléce szól.
 *
 * ## A megoldás alakja: a FÁJL HELYE a bizonyíték, nem az útvonal
 *
 * Egy `src/app/api/studio/**` route-ról nem kell kitalálni, hogy Studio-felület — az, mert
 * ott van. Ezért ez a kapu útvonalat NEM kap: csak a környezetet nézi (`studioEnvGate`), és
 * a route hívja meg ELSŐ dolgaként. A `check:authz` 4. ága méri, hogy mindegyik meghívja,
 * és ennek az ágnak — a `requireStudioGate`-tel ellentétben — **NINCS kivétel-listája**:
 * a „még nincs alany" indok a hitelesítésre áll, a LÉTEZÉS elrejtésére nem.
 *
 * ## ⚠ A sorrend: ez a kapu ELŐBB fut, mint a transport-fehérlista
 *
 * Fordítva a kikapcsolt Studio `/api/studio/akarmi/` útja az „ismeretlen transport" ágra
 * esne, és a válasz törzse megnevezné a helyes Studio-utat. A kikapcsolt Studiónak MINDEN
 * útja egyformán nincs.
 */
import { studioEnvGate, type GateEnv } from './gate.ts';
import {
  ismeretlenUtValasz,
  metodusNemEngedettValasz,
  uzemeltetesiHibaValasz,
} from './api-valasz.ts';

/**
 * A Studio API-felület kapuja.
 *
 * @returns az AZONNAL visszaküldendő válasz, vagy `null`, ha a route mehet tovább.
 *
 * ⚠ A `null` a „menj tovább" jel, NEM a „rendben van". Az azonosításról továbbra is a
 * route dönt (`requireStudioGate`) — ez a kapu csak a felület LÉTEZÉSÉRŐL dönt.
 */
export function studioApiKapu(env: GateEnv = process.env): Response | null {
  const verdict = studioEnvGate(env);

  if (verdict.kind === 'disabled') {
    // ⚠⚠ KARAKTERRE ugyanaz a törzs, mint egy nem létező úté. Egy saját, „Studio
    // kikapcsolva" szövegű 404 ugyanúgy elárulná a felület létét, mint egy 503 — a
    // státuszkód egyezése önmagában semmit nem ér, ha a törzs megkülönböztet.
    return ismeretlenUtValasz();
  }

  if (verdict.kind === 'misconfigured') {
    // ⚠ Itt a 404 volna a rossz válasz: napokig „mindenki ki van zárva"-ként jelenne meg
    // egy javítható üzemeltetési hiba. A felület létezése ezen az ágon már nem titok —
    // a flag BE van kapcsolva, tehát az üzemeltető szándéka az, hogy lássék.
    return uzemeltetesiHibaValasz(verdict.reason);
  }

  return null;
}

/**
 * A NEM TÁMOGATOTT METÓDUSOK KEZELŐJE — a 405-ös szivárgás lezárása.
 *
 * ## ⚠⚠ Miért kell ez egyáltalán: a Next ELŐBB dönt, mint a route
 *
 * Ha egy route csak `GET`-et exportál, a `POST` kérésre a **keretrendszer** ad 405-öt — a
 * route kódja, és így a kapu, LE SEM FUT. Egy kikapcsolt Studión ez ugyanúgy elárulja,
 * hogy az út létezik, mint egy 200-as válasz: a nem létező utak nem adnak 405-öt arra a
 * metódusra, amire a létezők.
 *
 * ⚠ Mérve 2026-09-24, kikapcsolt Studión, a NEM LÉTEZŐ `/api/nemletezik/` kontrollhoz
 * hasonlítva (`GET=404 POST=404 PUT=405 PATCH=405 DELETE=404 OPTIONS=204`):
 *
 *   /api/studio/belepes/         GET=405  DELETE=405   ← a kontroll 404-et ad
 *   /api/studio/belepes/valto/   POST=405 DELETE=405
 *   /api/studio/oauth/authorize/ POST=405 DELETE=405
 *   /api/studio/oauth/token/     GET=405  DELETE=405
 *
 * ⚠ A `/api/studio/[transport]` NEM szerepel a listán: az `GET`/`POST`/`DELETE`-et exportál,
 * pontosan mint a nyilvános elkapó route, tehát a mátrixa már AZONOS volt a kontrolléval.
 *
 * ## A megoldás: a hiányzó igéket is EXPORTÁLNI kell, kapuval
 *
 * Csak így fut le a kapu. Kikapcsolt Studión 404-et ad — a kontrollal azonosat —,
 * bekapcsoltan pedig a helyes 405-öt, `Allow` fejléccel.
 *
 * ⚠ A `PUT` és a `PATCH` SZÁNDÉKOSAN marad exportálatlan: a kontroll is 405-öt ad rájuk,
 * tehát az egyezéshez épp az kell, hogy a keretrendszer intézze őket.
 */
export function nemTamogatottMetodus(
  ...engedett: readonly string[]
): () => Promise<Response> {
  return async () => {
    const zarva = studioApiKapu();
    if (zarva !== null) return zarva;
    return metodusNemEngedettValasz(engedett);
  };
}
