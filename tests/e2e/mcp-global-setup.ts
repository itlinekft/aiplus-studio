/**
 * ELŐFELTÉTEL-PRÓBA AZ MCP-E2E ELŐTT — a strukturális referenciából átvett tanulság.
 *
 * ## ⚠⚠ Mit előz meg: a HAMIS PIROS, ami a felületre mutat
 *
 * Referencia: a strukturális referencia e2e-szabálya. Ott MÉRVE **29 hamis piros**
 * keletkezett abból, hogy a suite egy már futó dev szervert vett át, amiben nem volt meg
 * a teszt-env — és a csapatot egy merge regressziójának hitte. A lap kimondja: *„az
 * ütközés nem kivétel, hanem az ALAPESET."*
 *
 * ⚠ Nálunk ugyanez a csapda MÁS alakban áll fenn, és ez a config eddig NEM védett ellene:
 * `webServer` blokk NINCS, a `BASE_URL` alapértelmezése `http://localhost:3000` — vagyis a
 * futás azt méri, ami ott ÉPP fut. A fejlesztői dev szerverben viszont a nyilvános MCP
 * ráta-féke az ALAPÉRTELMEZETT `memory:5:300`, ami a mérő futás alatt kimerül.
 *
 * ⚠⚠ **És ez nem elméleti: 2026-09-24 éjjel PONTOSAN ez történt** — egy 3000-es porton
 * hagyott dev szerver miatt a mérést eldobható példányra kellett terelni. Ugyanaznap a
 * suite ELSŐ változata is ezen bukott: négy teszt pirosodott „a felület nem kínál toolt"
 * néven, miközben a fék dolgozott helyesen.
 *
 * ## Amit ez a setup TESZ — és amit szándékosan NEM
 *
 * EGYETLEN próbakérést küld, és ha az előfeltétel sérül, **NEVESÍTVE** bukik, a kilábalás
 * megnevezésével. ⚠ A `nextStep`-elv (5.3) a tesztlánc hibáira is áll: a piros mondja meg,
 * mit kell tenni.
 *
 * ⚠ **NEM tágítja a féket, és nem indít szervert.** A küszöb a példányon védelem; a
 * futásnak kell eldobható példányt választania (`MCP_E2E_URL`), nem a védelmet leszedni.
 * ⚠ **NEM teszi kötelezővé az `MCP_E2E_URL`-t** — az alapértelmezés marad használható, ha
 * a példány alkalmas. A cél a NÉMA hamis piros megszüntetése, nem a kényelem elvétele.
 */
const BASE_URL = process.env.MCP_E2E_URL ?? 'http://localhost:3000';

function bukas(cim: string, miert: string, mitTegyek: string): never {
  throw new Error(
    `\n\n⛔ MCP-E2E ELŐFELTÉTEL: ${cim}\n` +
      `   cél: ${BASE_URL}\n` +
      `   ok:  ${miert}\n` +
      `   tedd: ${mitTegyek}\n\n` +
      `   ⚠ Ez NEM a felület hibája — a mérés előfeltétele sérült. Enélkül a tesztek\n` +
      `     pirosa a rossz helyre mutatna (l. a fájl fejlécét).\n`,
  );
}

const ELDOBHATO =
  'Indíts eldobható példányt tágított fékkel, és arra mutass:\n' +
  '        PUBLIC_MCP_THROTTLE=memory:500:60 npx next start -p 3200\n' +
  '        MCP_E2E_URL=http://localhost:3200 npm run test:e2e:mcp\n' +
  '      ⚠ ÉLES példányon NE tágítsd a féket — ott a küszöb védelem.';

export default async function globalSetup(): Promise<void> {
  const cel = `${BASE_URL}/api/mcp/`;
  const test = {
    jsonrpc: '2.0',
    id: 'elofeltetel-proba',
    method: 'initialize',
    params: {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'e2e-elofeltetel', version: '0' },
    },
  };

  let res: Response;
  try {
    res = await fetch(cel, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify(test),
    });
  } catch (err) {
    bukas(
      'a példány NEM ÉRHETŐ EL',
      `${(err as Error).message}`,
      `Indíts egy példányt, vagy mutass egy futóra az MCP_E2E_URL-lel.\n      ${ELDOBHATO}`,
    );
  }

  // ⚠⚠ A 429-et EZ A SETUP SZÁNDÉKOSAN NEM PRÓBÁLJA ELŐRE ELKAPNI — mérve 2026-09-24.
  //
  // Első változatom itt egy 429-ágat tartott: ha a próbakérés fékbe fut, bukjon nevesítve.
  // MÉRVE, és NEM MŰKÖDIK: `memory:1:300` fékkel a `curl` közvetlenül a futás előtt már
  // 429-et kapott, a setup próbája viszont **200-at**, és a futás elindult.
  //
  // Az ok a fék SAJÁT indulási naplójában áll: a `memory` mód **PER-PÉLDÁNY** számol. A
  // `next start` több workert futtat, a kérések szétoszlanak, és EGY próbakérés könnyen
  // egy ÉRINTETLEN számlálójú workerre esik. Egy egylövetű próba tehát elvileg sem tudja
  // megmondani, hogy a fék ki van-e merítve.
  //
  // ⚠ Egy olyan ág, ami a mért esetben NEM sül el, rosszabb a hiányzónál: azt a látszatot
  // kelti, hogy a futás előfeltétele ellenőrizve van. A 429 kezelése ezért ott marad, ahol
  // MEGBÍZHATÓAN eldől — a `helpers/mcp.ts` NEVESÍTETT teszt-szintű hibájában, ami a mért
  // futásban helyesen el is sült.

  if (!res.ok) {
    bukas(
      `a nyilvános MCP nem felel (HTTP ${res.status})`,
      'a végpont nem áll, vagy a példány nem ezt a kódot szolgálja.',
      `Ellenőrizd, hogy a példány a JELEN fát szolgálja-e (npm run build && npx next start).\n      ${ELDOBHATO}`,
    );
  }
}
