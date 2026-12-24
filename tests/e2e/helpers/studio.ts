import { expect, type Page, type BrowserContext } from '@playwright/test';

import { join } from 'node:path';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { SESSION_COOKIE, signSession } from '../../../src/lib/studio/session.ts';
import { ALAP_MOD, MOD_KULCS, type StudioMod } from '../../../src/lib/studio/mod.ts';
import type { AjtoAllapot, AjtoValasz } from '../../../src/lib/studio/ajto.ts';
import { FEJ_BLOKK } from '../../../src/lib/blocks/block-model.ts';

/**
 * A STUDIO E2E KÖZÖS ESZKÖZTÁRA — `studio-ui` 6.2.
 *
 * ⚠ A `set-e2e-infra-evolution.md` szerint: a következő change ne találja fel újra
 * ugyanezt kicsit másképp. Ami itt áll, azt a `studio-mcp-surface` és a
 * `studio-native-articles` is használni fogja — mindkettő ugyanezen az ajtón mér.
 *
 * ⚠ AMIT EZ A FÁJL NEM TESZ: nem indít szervert és nem állít környezetet. A Studio
 * FLAG- és TITOK-függő (`STUDIO_ENABLED`, `STUDIO_SESSION_SECRET`), és ezeket az
 * üzemeltető adja — l. a `playwright.studio.config.ts` fejlécét. Egy segéd, ami
 * magának állítana titkot, zöldet mutatna olyan konfiguráción, ami élesben 503.
 */

/** A session-titok a futtató környezetből. A helyérték HIÁNYA hiba, nem alapérték. */
export function sessionTitok(): string {
  const s = process.env.STUDIO_SESSION_SECRET;
  if (s === undefined || s.trim() === '') {
    throw new Error(
      'A STUDIO_SESSION_SECRET nincs beállítva. A Studio E2E enélkül 503-at mérne, és a ' +
        'hiba a felületre mutatna, nem a konfigurációra. Állítsd be a futtatás előtt.',
    );
  }
  return s;
}

/**
 * Belépteti a böngésző-kontextust EGY szerkesztőként.
 *
 * ⚠ A session-COOKIE-t írjuk, nem a belépési űrlapot töltjük ki. A belépési folyamatnak
 * saját tesztje van (`REQ-STUDIO-002`); minden MÁS teszt elején újra végigmenni rajta
 * azt jelentené, hogy egy belépési hiba az összes tesztet pirosra festi, és a valódi
 * hiba helye eltűnik a zajban.
 */
export async function beleptet(
  context: BrowserContext,
  opciok: { editorId: string; tokenVersion?: number; baseURL: string },
): Promise<void> {
  /*
   * ⚠ A TOKEN NEM HORDOZ EREDETET, és ez nem hiányosság. Az `origin` a BELÉPÉSI
   * PONTBÓL származik a szerveren (`studio-editor-identity` D3) — ha a token vihetné,
   * egy agent embernek mondhatná magát, és az audit-napló hazudna. A segéd ezért nem
   * is tud gép-alanyt hamisítani: a session-cookie mindig emberi belépő.
   */
  const token = await signSession(
    {
      purpose: 'session',
      editorId: opciok.editorId,
      /*
       * ⚠⚠ A TOKEN-VERZIÓNAK EGYEZNIE KELL A SZERKESZTŐ REKORDJÁVAL, különben a session
       * ÉRVÉNYES ALÁÍRÁSSAL is elutasításra kerül — és a felület sosem írja ki, hogy
       * „Belépve:", tehát MINDEN teszt úgy bukik, mintha a Studio lenne rossz.
       *
       * MÉRVE 2026-09-27: a seedelt admin rekordja `tokenVersion: 2` (jelszó-állítás
       * léptette), a segéd pedig 1-et írt alá — nyolc teszt bukott el a `varjAjtora`-nál,
       * a hiba valódi helyétől messze. Az alapérték ezért ENV-ből jön: a futtató
       * megadhatja, és nem kell minden spec-hívást átírni.
       */
      tokenVersion: opciok.tokenVersion ?? Number(process.env.STUDIO_E2E_TOKEN_VERSION ?? '1'),
      // ⚠ Unix-MÁSODPERC, nem ezredmásodperc.
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
    },
    sessionTitok(),
  );
  // ⚠⚠ A `__Host-` PREFIXET A CDP NEM ENGEDI http-n — MÉRVE, KÉTSZER.
  //
  // A Studio-E2E specek meg voltak írva, de SOSEM futottak le. Az első tényleges futáson
  // (2026-09-25) a nyolcból hét ~60 ms alatt elszállt ezzel:
  //   `browserContext.addCookies: Protocol error (Storage.setCookies): Invalid cookie fields`
  // — és úgy nézett ki, mintha a Studio lenne rossz. A Studio ép volt; a HÁM nem.
  //
  // A `context.addCookies()` a CDP `Storage.setCookies`-át hívja, az pedig a `__Host-`
  // prefixet SÉMA szerint bírálja el: `http://` origóra elutasítja, akkor is, ha
  // `secure: true`-t adunk. ⚠ Mérve mindkét alakkal: `domain`+`secure:false` (a prefix
  // tiltja a Domain-t ÉS megköveteli a Secure-t) és `url`+`secure:true` — mindkettő
  // ugyanazt a hibát adja.
  //
  // A projekt SAJÁT fejlesztői eszköze már megoldotta ezt: a `scripts/studio-dev.ts`
  // `document.cookie`-val teteti be a sütit, és ki is mondja, hogy „http-n a böngészők a
  // localhostot biztonságos kontextusnak veszik, tehát ez localhoston működik". A JS-úton
  // a böngésző a SECURE CONTEXT szabályt alkalmazza, nem a séma-egyezést — ezért megy át.
  //
  // ⚠ Így a `HttpOnly` elmarad (a `document.cookie` nem tud ilyet állítani). Ez a MÉRÉSRE
  // nézve közömbös: a szerver a süti ÉRTÉKÉT olvassa, és a `HttpOnly` a böngésző-oldali
  // JS-olvasás ellen véd, amit a teszt nem használ ki. Az éles úton (`session.ts`
  // `sessionCookieHeader`) a `HttpOnly` VÁLTOZATLANUL rajta van.
  const lap = await context.newPage();
  try {
    await lap.goto(opciok.baseURL);
    await lap.evaluate(
      ([nev, ertek]) => {
        document.cookie = `${nev}=${ertek}; path=/; secure; samesite=lax`;
      },
      [SESSION_COOKIE, token] as const,
    );
  } finally {
    await lap.close();
  }
}

/**
 * A Studio állapot-jelzései (`role="status"`) — a kép-slotok SAJÁT élő régiója nélkül.
 *
 * ⚠ A kép-feltöltő (`[data-kep-allapot]`) üres `role="status"` régiót tart minden kép-slotos
 * lapon (élő régió: a változást csak akkor olvassa fel, ha már jelen volt). Egy kép-slotos
 * próbalapon a puszta `getByRole('status')` EZT is megtalálja — mérve 2026-10-04, a seed
 * lapján: a `.first()` a láthatatlan üres sorra várt 60 mp-ig, a nem szűkített lokátor
 * strict-módban kettőt talált. A művelet-sáv és a panelek jelzése ettől függetlenül egyértelmű.
 * The stored-draft offer (`[data-helyi-draft-ajanlat]`) is left out too: since studio-screen-polish 1.8 it shows in
 * the agent view, and an action-bar assertion must not read it.
 */
export const statuszJelzes = (page: Page) => page.getByRole('status').and(page.locator(':not([data-kep-allapot]):not([data-ui-lang-status]):not([data-helyi-draft-ajanlat])'));

/** Studio-URL a mód és a lap paraméterrel. Egy helyen, hogy a specek ne szórják szét. */
export function studioUrl(
  opciok: { lap?: string; cikk?: string; mod?: StudioMod; locale?: string; tab?: string } = {},
): string {
  const params = new URLSearchParams();
  if (opciok.lap !== undefined) params.set('lap', opciok.lap);
  // A cikk-nézet (`article-lifecycle` 4.3) — `?cikk=<szlug>`.
  if (opciok.cikk !== undefined) params.set('cikk', opciok.cikk);
  if (opciok.mod !== undefined && opciok.mod !== ALAP_MOD) params.set(MOD_KULCS, opciok.mod);
  // A teljes mód fülei (`studio-menu-structure`): a mező-fa az „Aktuális Tartalom" (`lapok`) fülön látszik.
  if (opciok.tab !== undefined) params.set('tab', opciok.tab);
  const q = params.toString();
  // A nem-alapnyelvű Studio a locale-előtag alatt él (`/en/studio`) — a `hu` előtag nélkül.
  const elotag = opciok.locale !== undefined && opciok.locale !== 'hu' ? `/${opciok.locale}` : '';
  return `${elotag}/studio${q === '' ? '' : `?${q}`}`;
}

/**
 * SEO-T ÍR MINDEN NYELVEN, és mindegyiket PUBLIKÁLJA — a láthatóvá tétel előfeltétele.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ MIÉRT KELL EZ A SEGÉD, ÉS MIÉRT MINDEN NYELVEN
 * ══════════════════════════════════════════════════════════════════════════
 * A `lapKlonoz` SZÁNDÉKOSAN `seo` NÉLKÜL hoz létre lapot (hogy ne örököljön idegen címet), a
 * láthatóvá tétel viszont MINDEN nyelven követeli a `seo.title`-t és a `seo.description`-t —
 * nélkülük a nyilvános `<head>` HTTP 500-at adna, ezért a kapu (`3c43ffb`) nevesítve
 * elutasít.
 *
 * ⚠ MÉRVE 2026-09-27: enélkül a `REQ-STUDIO-PAGE-001` ELBUKOTT a „láthatóvá tétel → 200" lépésnél.
 * Nem a teszt volt rossz, és nem is a kapu: a kapu ÚJ (ugyanennek a szálnak a munkája), a teszt
 * pedig a kapu ELŐTTI világot írta le, és a suite közben nem futott. A javítás a tesztben van,
 * mert a kapu viselkedése a helyes.
 *
 * ⚠ A `seoIr` a MEGNYITOTT nyelvre ír, és az ajtón NINCS nyelv-argumentum — ezért nyitjuk meg a
 * lapot nyelvenként. Ez kimondott hézag, nem a segéd esetlegessége.
 */
/**
 * Az e2e által írt SEO-cím. ⚠ A Studio szövegkapuja (`ujSzovegHibak`, 59f80af) a közzétételt
 * megtagadja, ha a draft ÚJ szövegszabály-hibát hoz — a gondolatjel (H2) ilyen. Mérve 2026-10-04:
 * az `E2E — <út>` cím miatt öt teszt bukott a publikálásnál (és egy az élesítésnél, mert a SEO
 * így sosem ért a publikált lapra). Az e2e szövege tehát a szabálykönyv szerinti, kettősponttal.
 */
export const e2eSeoCim = (ut: string): string => `E2E: ${ut}`;

export async function seotIrEsPublikal(page: Page, ut: string, nyelvek: readonly string[] = ['hu', 'en']): Promise<void> {
  for (const nyelv of nyelvek) {
    await page.goto(studioUrl({ lap: ut, tab: 'lapok', locale: nyelv }));
    await varjAjtora(page);
    await page.evaluate((cim) => window.itStudio!.seoIr('title', cim), e2eSeoCim(ut));
    await page.evaluate(() => window.itStudio!.seoIr('description', 'E2E-mérés által írt leírás.'));
    await page.evaluate(() => window.itStudio!.ment());
    await page.goto(studioUrl({ lap: ut, tab: 'lapok', locale: nyelv }));
    await page.getByRole('button', { name: 'Publikálás…' }).click();
    await page.getByRole('button', { name: 'Publikálom' }).click();
    // ⚠ A státusz-sor a MŰVELET alatt biztosan ott van; a siker-üzenet 8 mp után eltűnik, ezért
    // a „nincs folyamatban" itt még mérhető, a művelet UTÁNI állapotra viszont már nem (l. a
    // `studio-lap-keszlet.spec.ts` archiválás-ágát).
    await statuszJelzes(page).first().waitFor({ timeout: 60_000 });
    await page.waitForFunction(
      () => !(document.querySelector('[data-muvelet-fut]')),
      undefined,
      { timeout: 60_000 },
    );
  }
}

/**
 * SEO a lap DRAFTJÁBA, minden kért nyelven — publikálás NÉLKÜL (`batch-lifecycle-mezomutat`: a köteges
 * közzététel maga viszi ki). Az ajtón át, hogy a felülettől ne függjön.
 */
export async function seotIrDraftba(page: Page, ut: string, nyelvek: readonly string[] = ['hu', 'en']): Promise<void> {
  for (const nyelv of nyelvek) {
    await page.goto(studioUrl({ lap: ut, mod: 'agent', locale: nyelv }));
    await varjAjtora(page);
    await page.evaluate((cim) => window.itStudio!.seoIr('title', cim), e2eSeoCim(ut));
    await page.evaluate(() => window.itStudio!.seoIr('description', 'E2E-mérés által írt leírás.'));
    const v = await page.evaluate(() => window.itStudio!.ment());
    if (!v.ok) throw new Error(`a SEO-draft mentése bukott (${ut} ${nyelv}): ${JSON.stringify(v)}`);
  }
}

/**
 * Megvárja, amíg az ajtó felkerül a lapra.
 *
 * ⚠ NEM fix várakozás. Az ajtó a szerkesztő-komponens mountolásakor kerül fel; egy
 * beégetett `waitForTimeout` vagy hamis zöldet ad lassú gépen, vagy feleslegesen
 * lassítja a futást gyorson.
 */
export async function varjAjtora(page: Page): Promise<void> {
  await page.waitForFunction(() => window.itStudio !== undefined, undefined, { timeout: 15_000 });
}

/** Az ajtó állapota, a lapról kiolvasva. */
export async function ajtoAllapot(page: Page): Promise<AjtoAllapot> {
  const v = await page.evaluate(() => window.itStudio!.allapot());
  if (!v.ok) throw new Error(`az ajtó nem adott állapotot: ${v.hiba} — ${v.uzenet}`);
  return v.allapot;
}

/**
 * EGY JS-tickben kiadott N mező-írás, majd RÖGTÖN mentés.
 *
 * ⚠ EZ A SEGÉD A LÉNYEG, és ezért van itt, nem a specben: a referencián EZ az alakzat
 * vesztett el 85 mezőt élesben, `{ok:true}` mellett. Aki a következő change-ben az
 * ajtót méri, ezt hívja — ne írja újra `await`-ekkel a sorok közé, mert akkor pont a
 * mért hibát kerüli meg.
 */
export async function irEsMentEgyTickben(
  page: Page,
  irasok: readonly { blokkId: string; ut: string; ertek: string }[],
): Promise<AjtoValasz<{ uzenet?: string }>> {
  return page.evaluate(async (lista) => {
    const d = window.itStudio!;
    for (const i of lista) d.mezoIr(i.blokkId, i.ut, i.ertek);
    return d.ment();
  }, irasok);
}

/** Az első szerkeszthető mező útja egy adott blokkban — a specek ne kössenek fix úthoz. */
export function elsoMezo(allapot: AjtoAllapot, blokkId?: string): { blokkId: string; ut: string } {
  const blokk = blokkId === undefined ? allapot.blokkok.find((b) => b.mezok.length > 0) : allapot.blokkok.find((b) => b.id === blokkId);
  if (blokk === undefined || blokk.mezok.length === 0) {
    throw new Error(`nincs szerkeszthető mező${blokkId === undefined ? '' : ` a(z) ${blokkId} blokkban`}`);
  }
  return { blokkId: blokk.id, ut: blokk.mezok[0].ut };
}

/**
 * A JELSZAVAS belépés az ŰRLAPON át — `studio-password-login` 3.3.
 *
 * ⚠ A `beleptet` sütit ír, és ez a helyes minden MÁS tesztnek (l. ott). Ez a segéd a
 * belépés SAJÁT tesztjeié: a láncot futtatja — űrlap → server action → tár → süti →
 * átirányítás. JavaScript nélküli kontextusban hívva azt méri, hogy a sima `<form>` POST
 * elég-e (a progresszív javítás), nem azt, hogy a kliens-bundle hidratál-e.
 *
 * A jelszó a KÖRNYEZETBŐL jön (`STUDIO_E2E_JELSZO`) — a teszt sosem tárol, és nem generál.
 */
export async function jelszavasBelepes(page: Page, opciok: { email: string; jelszo: string }): Promise<void> {
  await page.goto('/studio/belepes/');
  await page.fill('#jelszavas-email', opciok.email);
  await page.fill('#jelszo', opciok.jelszo);
  await Promise.all([page.waitForLoadState('load'), page.getByRole('button', { name: 'Belépés', exact: true }).click()]);
}

/**
 * AZ ELŐNÉZET-KERET és egy mező HORGONYA benne — `studio-preview-editing` 4.2.
 *
 * ⚠ A horgony a blokk-id ÉS az út együtt: az út önmagában blokkok között ismétlődik
 * (`title`, `items/0`). A keret a nyilvános lapot tölti, a `main` a betöltés jele.
 */
export function elonezetKeret(page: Page) {
  return page.frameLocator('iframe[title="A lap előnézete"]');
}

export function horgony(page: Page, blokkId: string, ut: string) {
  return elonezetKeret(page).locator(`[data-blokk-id="${blokkId}"][data-mezo-ut="${ut}"]`);
}

/** Egy mező értéke az ajtó állapotából — `undefined`, ha nincs ilyen. */
export async function mezoErtek(page: Page, blokkId: string, ut: string): Promise<string | undefined> {
  const a = await ajtoAllapot(page);
  return a.blokkok.find((b) => b.id === blokkId)?.mezok.find((m) => m.ut === ut)?.ertek;
}

/**
 * Megvárja, amíg az ELŐNÉZET-KERET újratöltődik a `muvelet` hatására.
 *
 * ⚠ MIÉRT SEGÉD, ÉS MIÉRT NEM `waitForTimeout`: a keretet a `key`-váltás UNMOUNTOLJA és
 * újramountolja (`elonezet.tsx`), tehát a régi `iframe` elem eltűnik és egy ÚJ kerül a
 * helyére. Egy fix várakozás vagy hamis zöldet ad (még a régi keretet méri), vagy
 * feleslegesen lassít. Itt a régi elemet megjelöljük, és arra várunk, hogy eltűnjön.
 */
export async function varjElonezetUjratoltest(page: Page, muvelet: () => Promise<void>): Promise<void> {
  await page.evaluate(() => {
    document.querySelector('iframe[title="A lap előnézete"]')?.setAttribute('data-e2e-regi', '1');
  });
  await muvelet();
  await page.waitForFunction(
    () =>
      document.querySelector('iframe[data-e2e-regi="1"]') === null &&
      document.querySelector('iframe[title="A lap előnézete"]:not([data-e2e-regi])') !== null,
    undefined,
    { timeout: 15_000 },
  );
  await elonezetKeret(page).locator('main').first().waitFor({ state: 'visible', timeout: 15_000 });
}

/**
 * A SZERKEZETI ELŐNÉZET SEGÉDEI — `studio-preview-structure` 5.1–5.3.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ MIT MÉRÜNK, ÉS MIÉRT ÍGY (tulajdonosi döntés 2026-09-26)
 * ══════════════════════════════════════════════════════════════════════════
 * A szerkezeti művelet DRAFTOT ír (késleltetve), a keret pedig a mai draft-előnézetet
 * tölti újra. Tehát a keret ELEME cserélődik (`key`-váltás) — erre a meglévő
 * `varjElonezetUjratoltest` a helyes segéd, és nincs szükség saját várakozóra.
 *
 * ⚠ A KÉSLELTETÉS miatt a művelet és az újratöltés között ~1,2 s + a mentés ideje telik el,
 * ezért a várakozás türelme itt nagyobb, mint a gombra kattintásnál.
 *
 * ⚠ A `keretBelyeg` a FORDÍTOTT állításhoz kell: hogy a mező-írás NEM tölt újra. Ott nincs
 * mit megvárni, tehát a dokumentum azonosságát bélyegezzük. A `contentDocument` azért
 * olvasható, mert a keret ugyanazon a hoszton van; ha ez valaha kereszt-origóssá válik,
 * ezek a segédek HANGOSAN hasalnak el, nem némán adnak zöldet.
 */

/** A keret sávja — melyik változatot mutatja (`draft` / `published`). */
export function elonezetSav(page: Page) {
  return elonezetKeret(page).locator('[data-studio-elonezet-forras]');
}

/**
 * Megbélyegzi a keret MOSTANI dokumentumát, és visszaadja a bélyeget.
 *
 * ⚠ Dob, ha a keret nem olvasható: egy `undefined` bélyeggel a későbbi „ugyanaz-e"
 * állítás mindent átengedne — és egy állítás, ami mindent átenged, nem állítás.
 */
export async function keretBelyeg(page: Page): Promise<string> {
  const belyeg = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const megvan = await page.evaluate((b) => {
    const f = document.querySelector('iframe[title="A lap előnézete"]') as HTMLIFrameElement | null;
    const d = f?.contentDocument;
    if (!d?.documentElement) return false;
    d.documentElement.setAttribute('data-e2e-belyeg', b);
    return true;
  }, belyeg);
  if (!megvan) throw new Error('a keret dokumentuma nem bélyegezhető — betöltött-e már?');
  return belyeg;
}

/** Megvan-e még a bélyeg — azaz UGYANAZ a dokumentum van a keretben. */
export async function keretBelyegMegvan(page: Page, belyeg: string): Promise<boolean> {
  return page.evaluate((b) => {
    const f = document.querySelector('iframe[title="A lap előnézete"]') as HTMLIFrameElement | null;
    return f?.contentDocument?.documentElement?.getAttribute('data-e2e-belyeg') === b;
  }, belyeg);
}

/**
 * Lefuttatja a `muvelet`-et, és megvárja a KÉSLELTETETT draft-mentés utáni újratöltést.
 *
 * ⚠ A türelem a fék (`SZERKEZET_MENTES_KESLELTETES`, 1,2 s) PLUSZ egy mentés (mérve
 * 2,0–3,0 s) PLUSZ a lap-renderelés — ezért 30 s. Nem a lassúságra van tartalék, hanem a
 * mért kör-időre.
 */
export async function varjSzerkezetreAKeretben(page: Page, muvelet: () => Promise<void>): Promise<void> {
  await page.evaluate(() => {
    document.querySelector('iframe[title="A lap előnézete"]')?.setAttribute('data-e2e-regi', '1');
  });
  await muvelet();
  await page.waitForFunction(
    () =>
      document.querySelector('iframe[data-e2e-regi="1"]') === null &&
      document.querySelector('iframe[title="A lap előnézete"]:not([data-e2e-regi])') !== null,
    undefined,
    { timeout: 30_000 },
  );
  await elonezetKeret(page).locator('main').first().waitFor({ state: 'visible', timeout: 20_000 });
}

/** A keretben látható blokk-id-k, a lap SORRENDJÉBEN — a mozgatás csak így mérhető. */
export async function keretBlokkSorrend(page: Page): Promise<string[]> {
  return page.evaluate((fej) => {
    const f = document.querySelector('iframe[title="A lap előnézete"]') as HTMLIFrameElement | null;
    const d = f?.contentDocument;
    if (!d) return [];
    /*
     * ⚠ A `data-blokk-id` a MEZŐ-horgonyokon van (`Mezo.tsx`), tehát egy blokk több
     * csomóponton szerepel, és NINCS blokk-szintű burkoló-attribútum. A SORREND az ELSŐ
     * előfordulásokból jön — a dokumentum-sorrend a `querySelectorAll` szerződése.
     */
    const latott: string[] = [];
    for (const el of d.querySelectorAll('[data-blokk-id]')) {
      const id = el.getAttribute('data-blokk-id');
      // ⚠ A FEJLÉC-horgony (`FEJ_BLOKK`, `@fej` — a szerkeszthető főcím, 989fa3b) NEM blokk: nem
      // mozgatható, nem törölhető. MÉRVE 2026-09-27: a sorrend ELSŐ elemeként a REQ-STUDIO-030 két
      // tesztje ezt próbálta törölni/mozgatni (`ismeretlen_blokk`).
      if (id !== null && id !== fej && !latott.includes(id)) latott.push(id);
    }
    return latott;
  }, FEJ_BLOKK);
}

/**
 * ARCHIVÁLÁS A SÁV GOMBJÁVAL — `studio-door-1-7` D4 óta ez az EGY emberi út (a Lapok-panel
 * archiválása megszűnt). ⚠ Agent-nézetben nyit, KIMONDOTT móddal: a mód-emlék süti különben egy
 * korábbi nézetbe vinné, ahol a keresett elem rejtett fülön ülhet (mérve 2026-09-27: egy teljes
 * nézetre számító takarítás így akadt el két percre).
 */
export async function archivalSavon(page: Page, ut: string): Promise<void> {
  await page.goto(studioUrl({ lap: ut, mod: 'agent' }));
  // `studio-agent-view-light` D5: in the agent view Archiválás… sits in the „Továbbiak” popover.
  await tovabbiakHaKell(page);
  await page.locator('[data-torles-gomb]').click();
  await page.locator('[data-torles-figyelmeztetes]').waitFor({ timeout: 30_000 });
  await page.locator('[data-torles-igen]').click();
  await page.locator('[data-torles-megerosites]').waitFor({ state: 'detached', timeout: 60_000 });
}

/**
 * ARCHIVÁLÁS AZ AJTÓN, kétfázisúan — a MEGNYITOTT lapra. A takarításhoz: nem függ a felülettől, és
 * sosem dob (egy takarítás, ami elbukik, ne takarja el a teszt valódi hibáját).
 */
export async function archivalAjton(page: Page): Promise<void> {
  await page
    .evaluate(async () => {
      const t = await window.itStudio!.lapArchival();
      if (t.ok && t.fazis === 'terv') await window.itStudio!.lapArchival(t.terv.tervAzonosito);
    })
    .catch(() => undefined);
}

/**
 * MENÜ-KIVÉTEL AZ AJTÓN, kétfázisúan — `publish-menu-placement`. Az e2e-klónok (`megoldasok/e2e-…`) nincsenek
 * a menüben, és 2026-10-04 óta elhelyezés nélkül NEM élesíthetők (`menu_hely_kell`). Az élesítő tesztek ezt
 * hívják előtte: a kivétel a klón saját dokumentumaira íródik, és az archiválással együtt megy el.
 *
 * ⚠ DOB, ha nem sikerül — egy elhallgatott kivétel-hiba a következő Élesítésnél jelenne meg, félrevezetően.
 */
export async function menuKivetelAjton(page: Page, ut: string): Promise<void> {
  await page.goto(studioUrl({ lap: ut, mod: 'agent' }));
  await varjAjtora(page);
  const v = await page.evaluate(async () => {
    const t = await window.itStudio!.menuKivetel();
    if (!t.ok || t.fazis !== 'terv') return t;
    return window.itStudio!.menuKivetel(t.terv.tervAzonosito);
  });
  if (!v.ok || v.fazis !== 'alkalmazva') throw new Error(`[e2e] a menü-kivétel nem futott le — ${ut}: ${JSON.stringify(v)}`);
}

/**
 * `studio-agent-view-light`: the agent view's theme attribute on the Studio frame (`null` = the full view, none).
 */
export async function studioTema(page: Page): Promise<string | null> {
  return page.locator('[data-studio-tema]').first().getAttribute('data-studio-tema', { timeout: 2_000 }).catch(() => null);
}

/**
 * `studio-agent-view-light`: discard the open page's draft from the agent view's „Továbbiak” popover — the person's
 * path in the side pane, and the cleanup of a test that saved a draft.
 */
export async function elvetesAgentben(page: Page): Promise<void> {
  await page.locator('[data-tovabbiak]').click();
  await page.locator('[data-tovabbiak-lista]').getByRole('button', { name: 'Elvetés…' }).click();
  await page.getByRole('button', { name: 'Igen, elvetem' }).click();
  await expect(statuszJelzes(page)).toContainText('A piszkozat elvetve');
}

/**
 * `studio-agent-view-light` D5: before clicking Elvetés…, Elrejtés… or Archiválás…, open „Továbbiak” when the page is
 * in the agent view. A spec may land there without asking: a mode-less URL follows the `studio_mod` cookie an earlier
 * agent-view step set. In the full view there is no „Továbbiak”, and this does nothing.
 */
export async function tovabbiakHaKell(page: Page): Promise<void> {
  const gomb = page.locator('[data-tovabbiak]');
  if ((await gomb.count()) === 0) return;
  if ((await gomb.getAttribute('aria-expanded')) !== 'true') await gomb.click();
}

/**
 * `studio-i18n-en` 4.1: the Studio's UI language as a cookie fixture, written the way the switch writes it. A spec that
 * does not call this keeps the default, Hungarian, so the existing specs stay pinned to `hu` without a line each.
 */
export async function setUiLang(context: BrowserContext, baseURL: string, lang: 'hu' | 'en'): Promise<void> {
  await context.addCookies([{ name: 'studio_ui_lang', value: lang, url: baseURL }]);
}

/** A Hungarian accented letter (lower and upper case): the mark of Hungarian text in an English walk. */
export const HUNGARIAN_LETTER = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;

/**
 * Content that is not the Studio's chrome and may stay Hungarian in an English walk (the allow-list the spec states):
 * the preview iframe, the site's page names and paths, the editor's own field values and the page's content blocks.
 * Selectors, so a spec can extend the list for one walk.
 */
export const CHROME_CONTENT_ALLOW: readonly string[] = [
  'iframe',
  'script',
  'style',
  'textarea',
  'input',
  '[data-studio-content]',
  '[data-content-text]',
];

/**
 * Content lines that may stay Hungarian by their text: the seed's sample pages carry the marker `MINTA:` in their
 * titles (site content, shown by the overview and the menu editor), the dev seed's editor is named
 * `Fejlesztői admin` (the editor's own display name is data; the second seeded editor, `Fejlesztői publikáló`, shows in
 * the full view's editor list) and its brand `Példa` (the tenant's display name).
 */
export const CHROME_CONTENT_ALLOW_TEXT: readonly RegExp[] = [/MINTA:/, /^Fejlesztői (admin|publikáló)$/, /^Példa$/];

/**
 * The visible text of the Studio's chrome (and its accessible names: aria-label, title, placeholder, alt) with the
 * allow-listed content removed. Returned as lines, so a failure names the offending string.
 */
export async function chromeTexts(page: Page, allow: readonly string[] = CHROME_CONTENT_ALLOW): Promise<string[]> {
  return page.evaluate((allowSelectors) => {
    const root = document.querySelector('[data-studio-ui-lang]') ?? document.body;
    const clone = root.cloneNode(true) as HTMLElement;
    // Attributes are read before the allow-listed subtrees go, from the elements that stay.
    for (const sel of allowSelectors) clone.querySelectorAll(sel).forEach((el) => el.remove());
    const attrs: string[] = [];
    clone.querySelectorAll('[aria-label],[title],[placeholder],[alt]').forEach((el) => {
      for (const a of ['aria-label', 'title', 'placeholder', 'alt']) {
        const v = el.getAttribute(a);
        if (v) attrs.push(v);
      }
    });
    // One entry per text node, so a finding names its own string, not the page's whole text.
    const text: string[] = [];
    const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = (n.textContent ?? '').trim();
      if (t) text.push(t);
    }
    return [...text, ...attrs];
  }, allow);
}

/** The lines of the chrome that carry a Hungarian accented letter. */
export async function hungarianInChrome(
  page: Page,
  allow?: readonly string[],
  allowText: readonly RegExp[] = CHROME_CONTENT_ALLOW_TEXT,
): Promise<string[]> {
  return (await chromeTexts(page, allow)).filter((s) => HUNGARIAN_LETTER.test(s) && !allowText.some((r) => r.test(s)));
}

/** The store's files under these keys as they are now; the returned function puts them back (or removes a new one). */
export function keepFiles(dir: string, keys: readonly string[]): () => void {
  const before = keys.map((key) => {
    const file = join(dir, key);
    return [file, existsSync(file) ? readFileSync(file) : null] as const;
  });
  return () => {
    for (const [file, bytes] of before) {
      if (bytes === null) rmSync(file, { force: true });
      else writeFileSync(file, bytes);
    }
  };
}
