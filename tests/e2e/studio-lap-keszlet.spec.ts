import { expect, test, type Page } from '@playwright/test';

import {
  ajtoAllapot,
  archivalAjton,
  archivalSavon,
  beleptet,
  menuKivetelAjton,
  seotIrEsPublikal,
  studioUrl,
  varjAjtora, e2eSeoCim, keretBelyeg, keretBelyegMegvan, statuszJelzes, tovabbiakHaKell } from './helpers/studio.ts';
import { kodbeliUt, proba, ujLapUt } from './helpers/berlo.ts';

/**
 * A LAP-KÉSZLET E2E — `studio-page-create` 5.1.
 *
 * A lánc: panel → terv (nem ír) → megerősítés → a klón nem publikált (nyilvánosan 404) →
 * Láthatóvá tétel → deploy nélkül 200 → törlés az út begépelésével → újra 404. Plusz az ajtó
 * `lapKlonoz`-a, ami egy lépésben ugyanazt a nem publikált klónt adja.
 *
 * ⚠ ÍR A TÁRBA — csak eldobható tárral futtasd (`playwright.studio.config.ts` fejléce). A teszt
 * minden általa létrehozott lapot töröl, akkor is, ha közben elbukik (`finally`).
 */

const FORRAS = process.env.STUDIO_E2E_LAP ?? proba.studioLap;
const SZERKESZTO = process.env.STUDIO_E2E_EDITOR ?? 'e2e-szerkeszto';
const egyedi = ujLapUt;

/**
 * A LÁTHATÓ panel. ⚠ A Studio fül-paneljei mind mountolva maradnak (a rejtett „Tartalmak" fülön
 * is ül egy lap-készlet panel), tehát a nem szűkített lokátor kettőt találna.
 */
const panel = (page: Page) => page.locator('[data-lap-keszlet]:visible');

/** A nyilvános út státusza — a kliens-oldali navigáció nélkül, egy sima kéréssel. */
async function nyilvanos(page: Page, ut: string): Promise<number> {
  const v = await page.request.get(`/${ut}/`, { maxRedirects: 0 });
  return v.status();
}

test.describe('REQ-STUDIO-PAGE-001: Új lap klónból, deploy nélkül, és törlés', () => {
  test('klón → nem publikált → láthatóvá tétel → 200 → törlés → 404', async ({ context, page, baseURL }) => {
    test.setTimeout(120_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const ut = egyedi('e2e-klon');
    let letrejott = false;
    try {
      await page.goto(studioUrl({ lap: FORRAS, tab: 'lapok' }));
      await panel(page).locator('[data-keszlet-gomb="letrehozas"]').click();
      await panel(page).locator('[data-keszlet-ut]').fill(ut);
      await panel(page).getByRole('button', { name: 'Terv' }).click();

      // A terv a létrejövő dokumentumot sorolja — és még semmi nem létezik.
      const terv = panel(page).locator('[data-keszlet-terv="letrehozas"]');
      await expect(terv).toContainText(`pages/${ut.replace('/', '__')}.hu.json`);
      expect(await nyilvanos(page, ut)).toBe(404);

      await panel(page).locator('[data-keszlet-vegrehajt]').click();
      await page.waitForURL((u) => u.searchParams.get('lap') === ut, { timeout: 30_000 });
      letrejott = true;
      await varjAjtora(page);
      expect((await ajtoAllapot(page)).lap).toBe(ut);

      // A klón létezik, de NEM publikált: a látogató nem látja.
      expect(await nyilvanos(page, ut)).toBe(404);

      // ⚠ A SEO a láthatóvá tétel ELŐFELTÉTELE, minden nyelven — l. a `seotIrEsPublikal` fejlécét.
      // MÉRVE 2026-09-27: enélkül ez a lépés `mentes_sikertelen`-nel állt meg, a kapu helyesen.
      await seotIrEsPublikal(page, ut);
      // `publish-menu-placement`: a klón nincs a menüben — elhelyezés nélkül az Élesítés a Menü panelre vinne.
      await menuKivetelAjton(page, ut);
      await page.goto(studioUrl({ lap: ut, tab: 'lapok' }));
      await page.getByRole('button', { name: 'Élesítés' }).click();
      await expect(statuszJelzes(page).first()).not.toContainText('mentes_sikertelen');
      await expect.poll(() => nyilvanos(page, ut), { timeout: 60_000 }).toBe(200);

      await archivalSavon(page, ut);
      letrejott = false;
      await expect.poll(() => nyilvanos(page, ut), { timeout: 30_000 }).toBe(404);
    } finally {
      if (letrejott) await archivalSavon(page, ut).catch(() => undefined);
    }
  });

  test('foglalt út (kódbeli lap) → a terv elutasít, és nem jön létre semmi', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: FORRAS, tab: 'lapok' }));
    await panel(page).locator('[data-keszlet-gomb="letrehozas"]').click();
    await panel(page).locator('[data-keszlet-ut]').fill(kodbeliUt());
    await panel(page).getByRole('button', { name: 'Terv' }).click();
    await expect(panel(page).locator('[data-keszlet-elutasitva="ervenytelen_ut"]')).toBeVisible();
    await expect(panel(page).locator('[data-keszlet-vegrehajt]')).toHaveCount(0);
  });
});

test.describe('REQ-STUDIO-PAGE-002: Az ajtó nem publikált klónt hoz létre', () => {
  test('window.itStudio.lapKlonoz → a lap létezik, nyilvánosan 404', async ({
    context,
    page,
    baseURL,
  }) => {
    test.setTimeout(90_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const ut = egyedi('e2e-ajto');
    let letrejott = false;
    try {
      await page.goto(studioUrl({ lap: FORRAS, tab: 'lapok' }));
      await varjAjtora(page);
      const v = await page.evaluate((u) => window.itStudio!.lapKlonoz(u), ut);
      expect(v).toMatchObject({ ok: true, lap: ut });
      letrejott = true;
      expect(await nyilvanos(page, ut)).toBe(404);
      // ⚠ A „az ajtón NINCS törlés/közzététel" állítás ide TARTOZOTT, és 2026-09-26-án
      // tulajdonosi döntés FELÜLÍRTA. A helyére a REQ-STUDIO-ARCHIVE-002 lépett: a művelet
      // létezik, de terv nélkül NEM ír. Törölve ez a fájl zöld maradt volna arra, ami az új
      // kockázat — hogy a destruktív művelet megerősítés nélkül üt.
    } finally {
      if (letrejott) await archivalSavon(page, ut).catch(() => undefined);
    }
  });
});

/*
 * ⚠⚠ EGY ÁLLÍTÁS A REQ-STUDIO-PAGE-002-BEN ÁT VAN ÍRVA, NEM TÖRÖLVE — `studio-destructive-ops`.
 * A korábbi sor azt mérte, hogy az ajtón NINCS `lathatova`/`kozzetesz`/`lapTorol`. A tulajdonos
 * ezt 2026-09-26-án felülírta: a négy destruktív művelet FELKERÜLT az ajtóra, kétfázisúan. Az
 * állítás tárgya tehát elmozdult — l. lentebb a REQ-STUDIO-ARCHIVE-002-t, ami azt méri, hogy a
 * művelet LÉTEZIK, de terv nélkül NEM ír.
 */

test.describe('REQ-STUDIO-ARCHIVE-001: A Studio Archiválás gombja kétfázisú', () => {
  test('a gomb a SZERVER figyelmeztetését mutatja; Mégsem nem ír; megerősítés után 404', async ({
    context,
    page,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const ut = egyedi('e2e-arch');
    let letrejott = false;
    try {
      // ⚠ A LAP ELŐBB LÁTHATÓ LESZ. Enélkül a nyilvános út az archiválás ELŐTT is 404, tehát a
      // „404 lett" állítás nem tudna pirosra váltani — egy állítás, ami a mért esetben eleve
      // teljesül, nem állítás (`.claude/rules/mutation-proof.md`).
      await page.goto(studioUrl({ lap: FORRAS, tab: 'lapok' }));
      await varjAjtora(page);
      expect(await page.evaluate((u) => window.itStudio!.lapKlonoz(u), ut)).toMatchObject({ ok: true });
      letrejott = true;

      // ⚠ A SEO minden nyelven, a KÖZÖS segéddel — l. a `seotIrEsPublikal` fejlécét. A lapnak
      // LÁTHATÓNAK kell lennie, különben a nyilvános út az archiválás ELŐTT is 404, és a
      // „404 lett" állítás nem tudna pirosra váltani.
      await seotIrEsPublikal(page, ut);
      await menuKivetelAjton(page, ut);

      await page.goto(studioUrl({ lap: ut, tab: 'lapok' }));
      await page.getByRole('button', { name: 'Élesítés' }).click();
      await expect(statuszJelzes(page).first()).not.toContainText('folyamatban', { timeout: 60_000 });
      // ⚠ A státusz-sor KIMONDVA nem hiba: enélkül egy nevesített elutasítás (pl. SEO-hiány) után
      // is a 404-re várnánk, és a bukás a MÁSIK állításnál jelenne meg, félrevezetően.
      await expect(statuszJelzes(page).first()).not.toContainText('mentes_sikertelen');
      await expect.poll(() => nyilvanos(page, ut), { timeout: 60_000 }).toBe(200);

      // ── 1. FÁZIS: a párbeszéd a SZERVER szövegét mutatja ────────────────────────────────
      await tovabbiakHaKell(page);
      await page.locator('[data-torles-gomb]').click();
      const parbeszed = page.locator('[data-torles-megerosites]');
      await expect(parbeszed).toBeVisible();
      const figyelmeztetes = parbeszed.locator('[data-torles-figyelmeztetes]');
      // ⚠ A SZERVER mondata (`ajto-terv.ts` `figyelmeztetes()`), nem a komponensé. Ha a felület
      // saját szöveget kezdene írni, ez a három állítás bukik.
      await expect(figyelmeztetes).toContainText('ARCHIVÁLÁSRA kerül');
      await expect(figyelmeztetes).toContainText('404');
      await expect(figyelmeztetes).toContainText('visszaállíthatók');
      await expect(parbeszed).toContainText('visszaállítható');

      // ── MÉGSEM: SEMMIT nem ír ──────────────────────────────────────────────────────────
      await parbeszed.locator('[data-torles-megse]').click();
      await expect(page.locator('[data-torles-megerosites]')).toHaveCount(0);
      expect(await nyilvanos(page, ut)).toBe(200);

      // ── 2. FÁZIS: megerősítés ───────────────────────────────────────────────────────────
      await tovabbiakHaKell(page);
      await page.locator('[data-torles-gomb]').click();
      await expect(page.locator('[data-torles-figyelmeztetes]')).toBeVisible();
      await page.locator('[data-torles-igen]').click();
      /*
       * ⚠ A BEFEJEZÉST A PÁRBESZÉD BEZÁRÁSA jelzi, nem a státusz-sor — MÉRVE 2026-09-27: a
       * művelet-sáv siker-üzenete 8 mp után magától eltűnik, és a `role="status"` elem ezzel
       * együtt kikerül a DOM-ból. Egy `not.toContainText` egy nem létező elemen „element(s) not
       * found"-dal BUKIK, tehát a várakozás a saját időzítésén hasalt el, nem a mért állításon.
       */
      await expect(page.locator('[data-torles-megerosites]')).toHaveCount(0, { timeout: 60_000 });
      await expect.poll(() => nyilvanos(page, ut), { timeout: 60_000 }).toBe(404);
      letrejott = false;

      /*
       * ── A HIÁNYZÓ LAP NEM ZSÁKUTCA — tulajdonosi kérés, 2026-09-27 ────────────────────
       *
       * ⚠ MÉRVE ÉLŐN: az archiválás UTÁN a Studio egyetlen borostyán mondatot mutatott
       * („Nincs dokumentum ezen a kulcson: …"), se link, se gomb, se lista. A művelet
       * SIKERÜLT, a felület mégis hibát mutatott — a szerkesztő ott ragadt.
       *
       * Amit ez a blokk mér: (a) a sikert SIKERKÉNT mondjuk ki, nem hibaként; (b) VAN kiút.
       */
      /*
       * ⚠ AGENT-NÉZETBEN mérünk (`mod=agent`), mert a szerkesztő ITT ragadt bele — a mért
       * URL a képernyőképen: `/studio/?lap=…&mod=agent`. Teljes nézetben a lap-terület egy
       * FÜL-PANELBEN ül, tehát a hiányzó lap üzenete rejtve marad, amíg a szerkesztő át nem
       * vált rá; agent-nézetben nincs fül-sor, és az üzenet MAGA a képernyő.
       */
      await page.goto(studioUrl({ lap: ut, mod: 'agent' }));
      const nincsLap = page.locator('[data-studio-nincs-lap]');
      await expect(nincsLap).toHaveAttribute('data-studio-nincs-lap', 'archivalt');
      // ⚠ A HANGJA is számít: az archiválás a művelet EREDMÉNYE, nem hiba.
      await expect(nincsLap).toContainText('ARCHIVÁLVA van');
      await expect(nincsLap).toContainText('sikerült');
      // one page was archived: the sentence is singular since `studio-pane-leftovers` (d59833fa)
      await expect(nincsLap).toContainText('visszaállítható');
      // ⚠ A KIÚT: kifejezett gomb ÉS a lapválasztó lista. Egy „menj vissza" mondat link nélkül
      // pontosan annyit érne, mint a régi üzenet.
      const kiut = page.locator('[data-studio-kiut="fooldal"]');
      await expect(kiut).toBeVisible();
      await expect(page.locator('[data-studio-lapvalaszto]')).toBeVisible();
      expect(await page.locator('[data-studio-lapvalaszto-ut]').count()).toBeGreaterThan(0);
      // És a gomb tényleg elvisz: kattintás után a Studio főlapja jön, lap nélkül.
      await kiut.click();
      await page.waitForURL((u) => u.searchParams.get('lap') === null, { timeout: 30_000 });
      await expect(page.locator('[data-studio-lapvalaszto]')).toBeVisible();
      /*
       * ⚠ ITT ÁLLT EGY ÁLLÍTÁS A MÓD MEGŐRZÉSÉRŐL — TÖRÖLVE, mert ELVILEG SEM tud pirosra
       * váltani. MÉRVE 2026-09-27 (J4 mutáció): a `modotMegorzo`-t kivéve a kiút hrefjéből a
       * teszt ZÖLD maradt — a Studio ugyanis a MÓD-EMLÉK sütiből (`studio-cowork-view` D4)
       * úgyis visszairányít `?mod=agent`-re. Az állítás tehát a sütit mérte, nem a linket, és
       * egy ilyen zöld a legrosszabb: azt a látszatot kelti, hogy a link le van fedve.
       * A mód-emléket a `studio-cowork-view` saját tesztje méri.
       */

      /*
       * ⚠ AMIT EZ AZ E2E NEM MÉR, és ezt ki kell mondani: hogy a dokumentum a `pages-archive/`
       * alatt VAN. A böngészőnek nincs útja a tár kulcsaihoz, és egy env-változó mögé tett,
       * rendesen nem futó ág rosszabb a hiányzónál — azt a látszatot kelti, hogy le van fedve.
       * Az archív HELYET a `lifecycle` selftest méri (2.5) és a B1–B5 mutáció (2.6); itt a
       * mérhető rész a 404 és az, hogy a Mégsem nem írt.
       */
    } finally {
      if (letrejott) await archivalSavon(page, ut).catch(() => undefined);
    }
  });
});

test.describe('REQ-STUDIO-ARCHIVE-002: A négy destruktív művelet AZ AJTÓN van, de terv nélkül nem ír', () => {
  test('window.itStudio.lapArchival() TERVET ad és semmit nem ír; a rossz azonosító elutasítva', async ({
    context,
    page,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const ut = egyedi('e2e-terv');
    let letrejott = false;
    try {
      await page.goto(studioUrl({ lap: FORRAS, tab: 'lapok' }));
      await varjAjtora(page);
      expect(await page.evaluate((u) => window.itStudio!.lapKlonoz(u), ut)).toMatchObject({ ok: true });
      letrejott = true;

      await page.goto(studioUrl({ lap: ut, tab: 'lapok' }));
      await varjAjtora(page);
      // A négy művelet MIND ott van — ez az, amit a korábbi „nincs rajta" állítás mért.
      const nevek = await page.evaluate(() => Object.keys(window.itStudio!));
      expect(nevek).toEqual(
        expect.arrayContaining(['lapArchival', 'lathatova', 'kozzetetel', 'visszavonas']),
      );

      // Terv-azonosító NÉLKÜL: TERV, és a lap MEGVAN (a Studio továbbra is megnyitja).
      const terv = await page.evaluate(() => window.itStudio!.lapArchival());
      expect(terv).toMatchObject({ ok: true, fazis: 'terv' });
      const azonosito = (terv as { terv: { tervAzonosito: string; figyelmeztetes: string } }).terv;
      expect(azonosito.figyelmeztetes).toContain('ARCHIVÁLÁSRA kerül');
      await page.goto(studioUrl({ lap: ut, tab: 'lapok' }));
      await varjAjtora(page);
      expect((await ajtoAllapot(page)).lap).toBe(ut);

      // ÜRES azonosító: `rossz_argumentum` — nem „tervet kérek".
      expect(await page.evaluate(() => window.itStudio!.lapArchival(''))).toMatchObject({
        ok: false,
        hiba: 'rossz_argumentum',
      });
      // IDEGEN azonosító: elavult terv, és a lap továbbra is megvan.
      expect(await page.evaluate(() => window.itStudio!.lapArchival('nem-ilyen-terv'))).toMatchObject({
        ok: true,
        fazis: 'elavult',
      });
      await page.goto(studioUrl({ lap: ut, tab: 'lapok' }));
      await varjAjtora(page);
      expect((await ajtoAllapot(page)).lap).toBe(ut);
    } finally {
      if (letrejott) await archivalSavon(page, ut).catch(() => undefined);
    }
  });
});

test.describe('REQ-STUDIO-ARCHIVE-003: Az ajtón ALKALMAZOTT művelet után az előnézet frissül', () => {
  test('kozzetetel(terv) után a keret a publikáltat mutatja, újratöltés NÉLKÜL', async ({
    context,
    page,
    baseURL,
  }) => {
    // ⚠ MÉRVE 2026-09-27 éjjel (szimulált Cowork-agent): az emberi gombok a `jelez`-en át
    // frissítették a keretet, az ajtó kétfázisú műveletei NEM — a sáv „publikált"-at mondott,
    // a keret még a „DRAFT-ELŐNÉZET" sávot, egy már nem létező draftról.
    test.setTimeout(120_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const ut = egyedi('e2e-frissul');
    let letrejott = false;
    try {
      await page.goto(studioUrl({ lap: FORRAS, tab: 'lapok' }));
      await varjAjtora(page);
      expect(await page.evaluate((u) => window.itStudio!.lapKlonoz(u), ut)).toMatchObject({ ok: true });
      letrejott = true;

      // Az agent-nézet: ott az előnézet a fő felület (a Cowork is ezt vezeti).
      await page.goto(studioUrl({ lap: ut, mod: 'agent' }));
      await varjAjtora(page);
      await page.evaluate((cim) => window.itStudio!.seoIr('title', cim), e2eSeoCim(ut));
      expect(await page.evaluate(() => window.itStudio!.ment())).toMatchObject({ ok: true, draft: true });

      const forras = page
        .frameLocator('iframe[title="A lap előnézete"]')
        .locator('[data-studio-elonezet-forras]');
      // A clone is hidden until someone shows it, so its saved draft reads „not live yet” (`studio-ui-gaps-minors` D7,
      // `preview-source.ts`), not the plain draft sentence: the frame shows the draft of a page the visitor cannot see.
      await expect(forras).toHaveAttribute('data-studio-elonezet-forras', 'unpublished', { timeout: 30_000 });
      // The frame's document and the Studio page are stamped: after the door's publish the frame must load a new
      // document by itself, while the Studio page stays the same (no reload).
      const belyeg = await keretBelyeg(page);
      await page.evaluate(() => { (window as unknown as { __e2eNoReload?: boolean }).__e2eNoReload = true; });

      const terv = await page.evaluate(() => window.itStudio!.kozzetetel());
      expect(terv).toMatchObject({ ok: true, fazis: 'terv' });
      const azonosito = (terv as { terv: { tervAzonosito: string } }).terv.tervAzonosito;
      expect(await page.evaluate((id) => window.itStudio!.kozzetetel(id), azonosito)).toMatchObject({
        ok: true,
        fazis: 'alkalmazva',
      });

      // Újratöltés NINCS: a keretnek magától kell a publikáltat mutatnia. The published clone stays hidden, so the
      // bar keeps „not live yet”; what proves the refresh is the new frame document under the same Studio page.
      await expect.poll(() => keretBelyegMegvan(page, belyeg), { timeout: 30_000 }).toBe(false);
      expect(await page.evaluate(() => (window as unknown as { __e2eNoReload?: boolean }).__e2eNoReload)).toBe(true);
      await expect(forras).not.toHaveAttribute('data-studio-elonezet-forras', 'draft');
    } finally {
      // Takarítás az AJTÓN (kétfázisú archiválás) — a lap nyitva van, az ajtó rá hat.
      if (letrejott) await archivalAjton(page);
    }
  });
});

// ══════════════════════════════════════════════════════════════════════════
// `studio-door-1-7` — egy archiváló út, visszaállítás, egyesített terv
// ══════════════════════════════════════════════════════════════════════════

test.describe('REQ-STUDIO-ARCHIVE-004: A teljes nézetben EGY archiváló út van', () => {
  test('a teljes nézetben pontosan egy „Archiválás…" gomb, a sávon — a rejtett füleket is számolva', async ({
    context,
    page,
    baseURL,
  }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    for (const tab of ['lapok', 'elonezet', 'cikkek']) {
      await page.goto(studioUrl({ lap: FORRAS, mod: 'teljes', tab }));
      await varjAjtora(page);
      // ⚠ NEM `getByRole`: az a rejtett fül-panelt kihagyná — pont ott ült a második gomb.
      const gombok = page.locator('button', { hasText: 'Archiválás…' });
      expect(await gombok.count(), `a(z) ${tab} fülön`).toBe(1);
      await expect(page.locator('[data-torles-gomb]')).toHaveCount(1);
    }
  });
});

test.describe('REQ-STUDIO-RESTORE-001: Az archivált lap a Studio Archívum-listájából visszaállítható', () => {
  test('archiválás → a lista mutatja → Visszaállítás… (a szerver tervével) → a lap rejtetten visszajön', async ({
    context,
    page,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const ut = egyedi('e2e-vissza');
    let letezik = false;
    try {
      await page.goto(studioUrl({ lap: FORRAS, mod: 'agent' }));
      await varjAjtora(page);
      expect(await page.evaluate((u) => window.itStudio!.lapKlonoz(u), ut)).toMatchObject({ ok: true });
      letezik = true;
      await archivalSavon(page, ut);
      letezik = false;

      await page.goto(studioUrl({ mod: 'agent' }));
      const sor = page.locator(`[data-archivum-sor="${ut}"]`);
      await expect(sor).toBeVisible();
      // AC-1: a Lapok-listában NINCS.
      await expect(page.locator(`[data-studio-lapvalaszto-ut="${ut}"]`)).toHaveCount(0);

      await sor.locator(`[data-archivum-visszaallit="${ut}"]`).click();
      const figyelmeztetes = sor.locator('[data-torles-figyelmeztetes]');
      // AC-2: a SZERVER szövege, és még semmi nem íródott.
      await expect(figyelmeztetes).toContainText('VISSZAKERÜL');
      await expect(figyelmeztetes).toContainText('REJTETTEN');
      await expect(page.locator(`[data-studio-lapvalaszto-ut="${ut}"]`)).toHaveCount(0);

      await sor.locator('[data-torles-igen]').click();
      await expect(page.locator('[data-archivum-statusz]')).toContainText('Visszaállítva', { timeout: 60_000 });
      letezik = true;
      await expect(page.locator(`[data-studio-lapvalaszto-ut="${ut}"]`)).toHaveCount(1, { timeout: 30_000 });
      await expect(page.locator(`[data-archivum-sor="${ut}"]`)).toHaveCount(0);
      // Rejtett: a nyilvános út 404.
      expect(await nyilvanos(page, ut)).toBe(404);
    } finally {
      if (letezik) {
        await page.goto(studioUrl({ lap: ut, mod: 'agent' }));
        await archivalAjton(page);
      }
    }
  });
});

test.describe('REQ-STUDIO-RESTORE-002: A visszaállítás az ajtón, az ÚTTAL', () => {
  test('archivum() sorolja; lapVisszaallit(ut) terv → azonosítóval rejtetten vissza; nem archivált útra nevesített hiba', async ({
    context,
    page,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const ut = egyedi('e2e-vissza-ajto');
    let letezik = false;
    try {
      await page.goto(studioUrl({ lap: FORRAS, mod: 'agent' }));
      await varjAjtora(page);
      expect(await page.evaluate((u) => window.itStudio!.lapKlonoz(u), ut)).toMatchObject({ ok: true });
      letezik = true;
      await page.goto(studioUrl({ lap: ut, mod: 'agent' }));
      await varjAjtora(page);
      await archivalAjton(page);
      letezik = false;

      // A visszaállítás egy MÁSIK, megnyitott lapról indul — archivált lapot nem lehet megnyitni.
      await page.goto(studioUrl({ lap: FORRAS, mod: 'agent' }));
      await varjAjtora(page);
      const lista = await page.evaluate(() => window.itStudio!.archivum());
      expect(lista.ok && lista.lapok.some((l) => l.lap === ut)).toBe(true);

      // AC-5: nem archivált út → nevesített hiba, nem kivétel.
      expect(await page.evaluate((u) => window.itStudio!.lapVisszaallit(u), egyedi('nincs-ilyen-archiv'))).toMatchObject({
        ok: false,
        hiba: 'ervenytelen_ut',
      });

      const terv = await page.evaluate((u) => window.itStudio!.lapVisszaallit(u), ut);
      expect(terv).toMatchObject({ ok: true, fazis: 'terv' });
      // AC-4: a terv nem írt — az archívumban még ott van.
      const kozben = await page.evaluate(() => window.itStudio!.archivum());
      expect(kozben.ok && kozben.lapok.some((l) => l.lap === ut)).toBe(true);

      const id = (terv as { terv: { tervAzonosito: string } }).terv.tervAzonosito;
      expect(await page.evaluate(([u, t]) => window.itStudio!.lapVisszaallit(u, t), [ut, id] as const)).toMatchObject({
        ok: true,
        fazis: 'alkalmazva',
      });
      letezik = true;
      const utana = await page.evaluate(() => window.itStudio!.archivum());
      expect(utana.ok && utana.lapok.some((l) => l.lap === ut)).toBe(false);
      await page.goto(studioUrl({ lap: ut, mod: 'agent' }));
      await varjAjtora(page);
      expect((await ajtoAllapot(page)).lap).toBe(ut);
      expect(await nyilvanos(page, ut)).toBe(404);
    } finally {
      if (letezik) {
        await page.goto(studioUrl({ lap: ut, mod: 'agent' }));
        await archivalAjton(page);
      }
    }
  });
});

test.describe('REQ-STUDIO-PUBLIVE-001: Publikálás + Élesítés EGY tervvel', () => {
  test('kozzetetelEsElesites: terv (nem ír) → azonosítóval a nyilvános lap a DRAFT szövegével, 200', async ({
    context,
    page,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const ut = egyedi('e2e-publive');
    const cim = `E2E-PUBLIVE ${ut}`;
    let letezik = false;
    try {
      await page.goto(studioUrl({ lap: FORRAS, mod: 'agent' }));
      await varjAjtora(page);
      expect(await page.evaluate((u) => window.itStudio!.lapKlonoz(u), ut)).toMatchObject({ ok: true });
      letezik = true;
      // A draft: SEO mindkét nyelven (az Élesítés előfeltétele), és a magyar főcím új szöveggel.
      for (const locale of ['hu', 'en']) {
        await page.goto(studioUrl({ lap: ut, mod: 'agent', locale }));
        await varjAjtora(page);
        await page.evaluate((cim) => window.itStudio!.seoIr('title', cim), e2eSeoCim(ut));
        await page.evaluate(() => window.itStudio!.seoIr('description', 'E2E-mérés által írt leírás.'));
        if (locale === 'hu') await page.evaluate((c) => window.itStudio!.fejIr('title', c), cim);
        expect(await page.evaluate(() => window.itStudio!.ment())).toMatchObject({ ok: true });
      }
      await menuKivetelAjton(page, ut);

      const terv = await page.evaluate(() => window.itStudio!.kozzetetelEsElesites());
      expect(terv).toMatchObject({ ok: true, fazis: 'terv' });
      // AC-10: a terv NEM írt — a lap még rejtett.
      expect(await nyilvanos(page, ut)).toBe(404);

      const id = (terv as { terv: { tervAzonosito: string } }).terv.tervAzonosito;
      expect(await page.evaluate((t) => window.itStudio!.kozzetetelEsElesites(t), id)).toMatchObject({
        ok: true,
        fazis: 'alkalmazva',
      });
      await expect.poll(() => nyilvanos(page, ut), { timeout: 60_000 }).toBe(200);
      const html = await (await page.request.get(`/${ut}/`)).text();
      expect(html).toContain(cim);
    } finally {
      if (letezik) {
        await page.goto(studioUrl({ lap: ut, mod: 'agent' }));
        await archivalAjton(page);
      }
    }
  });
});

// ── `page-read-create` 6.1 — ajtó 1.12.0 ─────────────────────────────────────────────────────

test.describe('REQ-STUDIO-PAGE-003: Másik lap szerkezete navigálás nélkül', () => {
  test('lapSzerkezet egy másik lapra: blokkok és forrás, és a Studio nézete nem mozdul', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: FORRAS, mod: 'agent' }));
    await varjAjtora(page);
    const elotte = page.url();
    const v = await page.evaluate(() => window.itStudio!.lapSzerkezet('landing'));
    expect(v.ok, JSON.stringify(v)).toBe(true);
    if (!v.ok || !('blokkok' in v)) return;
    expect(v.ut).toBe('landing');
    expect(['draft', 'publikalt']).toContain(v.forras);
    expect(v.blokkok.length).toBeGreaterThan(0);
    // ⚠ A lényeg: a szerkesztő nézete a HELYÉN — ugyanaz az URL, ugyanaz a megnyitott lap.
    expect(page.url()).toBe(elotte);
    expect((await ajtoAllapot(page)).lap).toBe(FORRAS);
  });
});

test.describe('REQ-STUDIO-PAGE-004: Új lap az ajtón — rejtetten, üres szöveggel, a menüpont TERVKÉNT', () => {
  test('lapLetrehoz → a lap nyilvánosan 404, a H1 üres, a menü változatlan, a menü-terv alkalmazható', async ({
    context,
    page,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const ut = egyedi('e2e-letrehoz');
    let letrejott = false;
    try {
      await page.goto(studioUrl({ lap: FORRAS, mod: 'agent' }));
      await varjAjtora(page);
      const v = await page.evaluate(
        ({ u, forras, szulo }) => window.itStudio!.lapLetrehoz(forras, u, { menuSzulo: szulo, menuFelirat: { hu: 'E2E próba', en: 'E2E test' } }),
        { u: ut, forras: proba.studioLap, szulo: proba.menuSzulo },
      );
      expect(v.ok, JSON.stringify(v)).toBe(true);
      if (!v.ok || !('menu' in v)) return;
      letrejott = true;
      expect(v.szovegUritve).toBe(true);
      expect(await nyilvanos(page, ut)).toBe(404);
      // A menü NEM íródott — a válasz a TERVET hozza.
      expect(v.menu?.ok && v.menu.fazis).toBe('terv');
      expect(await page.request.get('/').then((r) => r.text())).not.toContain('E2E próba');

      // A létrejött lap a Studióban megnyitható, és a főcíme üres.
      await page.goto(studioUrl({ lap: ut, mod: 'agent' }));
      await varjAjtora(page);
      const fej = (await ajtoAllapot(page)).fej.find((m) => m.mezo === 'title');
      expect(fej?.ertek ?? '').toBe('');

      // A terv alkalmazása — igen után — a menüpontot felveszi; a rejtett lapra LINK NÉLKÜL.
      const m = v.menu!;
      if (!m.ok) return;
      const a = await page.evaluate(
        ([lista, t]) => window.itStudio!.menuSzerkeszt(lista, { tervAzonosito: t as string }),
        [m.muveletek, m.tervAzonosito] as const,
      );
      expect(a.ok && 'fazis' in a && a.fazis, JSON.stringify(a)).toBe('alkalmazva');
      // Takarítás: a menüpont vissza (a lap archiválása a menüpontot NEM viszi).
      const t = await page.evaluate((h) => window.itStudio!.menuSzerkeszt([{ fajta: 'torol', cel: h }]), `/${ut}`);
      if (t.ok && 'fazis' in t && t.fazis === 'terv') {
        await page.evaluate(([h, id]) => window.itStudio!.menuSzerkeszt([{ fajta: 'torol', cel: h }], { tervAzonosito: id as string }), [`/${ut}`, t.tervAzonosito] as const);
      }
    } finally {
      if (letrejott) await archivalSavon(page, ut).catch(() => undefined);
    }
  });
});
