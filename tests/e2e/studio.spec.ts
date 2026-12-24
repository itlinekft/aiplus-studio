import { expect, test } from '@playwright/test';

import {
  ajtoAllapot,
  beleptet,
  elonezetKeret,
  elsoMezo,
  horgony,
  irEsMentEgyTickben,
  mezoErtek,
  jelszavasBelepes,
  studioUrl,
  varjAjtora,
  varjElonezetUjratoltest,
  elonezetSav,
  keretBelyeg,
  keretBelyegMegvan,
  keretBlokkSorrend,
  varjSzerkezetreAKeretben,
  statuszJelzes,
  tovabbiakHaKell,
} from './helpers/studio.ts';
import { STUDIO_MODOK } from '../../src/lib/studio/mod.ts';
import { CIM_UTOTAG, menuPontFelirat, proba } from './helpers/berlo.ts';

/**
 * A STUDIO E2E — `studio-ui` 6.2.
 *
 * A teszt-nevek `REQ-STUDIO-*` előtaggal, a `.claude/rules/set-set-testing.md` szerint:
 * a lefedettség-kapu a NÉVBŐL olvassa, melyik követelmény van mérve.
 *
 * ⚠ AMIT EZ MÉR, ÉS AMIT A SELFTEST NEM: a selftestek (`check:authz`, 251 állítás) a
 * modulokat mérik izoláltan. Itt a LÁNC fut: proxy-kapu → session → szerver-render →
 * kliens-hidratálás → ajtó → szerver-akció → tár. Az a hibafajta, ami csak a láncban
 * jelenik meg (rossz `use client` határ, nem hidratáló komponens, elveszett cookie),
 * kizárólag itt látszik.
 *
 * ⚠ ELŐFELTÉTEL: futó példány `STUDIO_ENABLED=true`-val és `STUDIO_SESSION_SECRET`-tel.
 * L. `playwright.studio.config.ts`.
 */

const LAP = process.env.STUDIO_E2E_LAP ?? proba.studioLap;
const SZERKESZTO = process.env.STUDIO_E2E_EDITOR ?? 'e2e-szerkeszto';
/** A bérlő cím-utótagja (` | <név>`) — bármelyik elválasztóval a cím végén, levágáshoz. */
const UTOTAG_RE = new RegExp(`\\s*[|–—-]\\s*${CIM_UTOTAG.replace(/^\s*[|–—-]\s*/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);

test.describe('REQ-STUDIO-001: A Studio-fa kapuzott', () => {
  test('a belépetlen kérés a belépésre kerül, nem tartalomra @SMOKE', { tag: '@smoke' }, async ({ page }) => {
    const valasz = await page.goto(studioUrl());
    // ⚠ A 404 ITT NEM HIBA: kikapcsolt flag mellett a fa nem létezik. A teszt azt méri,
    // hogy tartalmat SEMMIKÉPP nem ad — nem azt, hogy melyik elutasítás jön.
    expect([200, 302, 303, 404]).toContain(valasz?.status() ?? 0);
    await expect(page.getByRole('heading', { name: 'Studio', exact: true })).toHaveCount(0);
  });
});

test.describe('REQ-STUDIO-002: A belépett szerkesztő látja, kiként dolgozik', () => {
  test('a belépés után a felület megnevezi a szerkesztőt @SMOKE', { tag: '@smoke' }, async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl());
    await expect(page.getByText('Belépve:')).toBeVisible();
  });
});

test.describe('REQ-STUDIO-003: Az ajtó a szerkesztővel jön és megy', () => {
  test('lap megnyitásakor a window.itStudio elérhető, a verziójával', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP }));
    await varjAjtora(page);

    const allapot = await ajtoAllapot(page);
    expect(allapot.lap).toBe(LAP);
    expect(allapot.verzio).toMatch(/^\d+\.\d+\.\d+$/);
    expect(allapot.blokkok.length).toBeGreaterThan(0);
  });

  test('lap NÉLKÜL nincs szerkesztő, és az ajtó ezt NEVESÍTVE mondja', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl());
    // ⚠ Az ajtó vagy nincs fent, vagy `nincs_szerkeszto`-t ad — kivételt SOHA nem dob.
    const v = await page.evaluate(() => (window.itStudio === undefined ? null : window.itStudio.allapot()));
    if (v !== null) {
      expect(v.ok).toBe(false);
      expect(v.ok === false && v.hiba).toBe('nincs_szerkeszto');
    }
  });
});

test.describe('REQ-STUDIO-004: A mentés a HÍVÁS pillanatának állapotát küldi', () => {
  test('⚠⚠ N írás + mentés EGY tickben — a visszaolvasott lapon mind az N megvan @SMOKE', { tag: '@smoke' }, async ({
    context,
    page,
    baseURL,
  }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP }));
    await varjAjtora(page);

    const mezo = elsoMezo(await ajtoAllapot(page));
    const jel = `e2e-${Date.now()}`;
    const irasok = Array.from({ length: 8 }, (_, i) => ({ ...mezo, ertek: `${jel}-${i}` }));

    const valasz = await irEsMentEgyTickben(page, irasok);
    expect(valasz.ok, valasz.ok === false ? `${valasz.hiba} — ${valasz.uzenet}` : '').toBe(true);

    // ⚠ ÚJRATÖLTÉS után olvasunk vissza: a tárból, nem a memóriából. Ez az a lépés, ami
    // a referencián megbukott volna — ott a mentés `{ok:true}`-t adott, a tárban mégis
    // a beírás ELŐTTI lap állt.
    await page.reload();
    await varjAjtora(page);
    const utana = await ajtoAllapot(page);
    const ertek = utana.blokkok
      .find((b) => b.id === mezo.blokkId)
      ?.mezok.find((m) => m.ut === mezo.ut)?.ertek;
    expect(ertek).toBe(`${jel}-7`);
  });
});

test.describe('REQ-STUDIO-005: A panel-nézet nem kapcsolja ki a szerkesztőt', () => {
  test('panel-nézetben az ajtó ugyanúgy kiszolgál', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);

    // ⚠ EZ A CSAPDA: ha a nem látszó panelek unmountolódnának, az ajtó itt
    // `nincs_szerkeszto`-t adna — és a felületen NEM látszana, csak az agentnél.
    const allapot = await ajtoAllapot(page);
    expect(allapot.lap).toBe(LAP);
    expect(allapot.blokkok.length).toBeGreaterThan(0);
  });

  test('a belső linkek megtartják a módot', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    const href = await page.getByRole('link', { name: 'Vissza a Studio kezdőlapjára' }).getAttribute('href');
    expect(href).toContain('mod=agent');
  });
});

test.describe('REQ-STUDIO-006: Ismeretlen mód-érték nem esik vissza némán', () => {
  test('az ismeretlen mod KIMONDVA, a létező módokkal együtt', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(`${studioUrl()}?mod=agnet`);

    const sav = statuszJelzes(page);
    await expect(sav).toContainText('agnet');
    // Adat-vezérelt: új mód felvétele magától lefedett.
    for (const m of STUDIO_MODOK) await expect(sav).toContainText(m);
  });
});

test.describe('REQ-STUDIO-007: A romboló művelet elkülönül', () => {
  test('az Elrejtés megerősítést kér, és kimondja, mi vész el', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP }));
    await varjAjtora(page);

    await tovabbiakHaKell(page);
    await page.getByRole('button', { name: 'Elrejtés…' }).click();
    await expect(page.getByText('ELTŰNIK a nyilvános oldalról')).toBeVisible();
    await expect(page.getByText('NEM vész el')).toBeVisible();

    // ⚠ A Mentés és a Közzététel NEM kér megerősítést — ha mégis, a szerkesztő
    // megtanul átkattintani a kérdéseken, és akkor EZ a kérdés sem ér semmit.
    await page.getByRole('button', { name: 'Mégsem' }).click();
    await expect(page.getByText('ELTŰNIK a nyilvános oldalról')).toHaveCount(0);
  });
});

test.describe('REQ-STUDIO-008: Az előnézet kimondja, mit mutat', () => {
  test('az előnézet megnevezi, hogy a MENTETT lapot mutatja, és új lapon valódi horgonnyal nyílik', async ({
    context,
    page,
    baseURL,
  }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP }));
    await varjAjtora(page);

    await expect(page.getByText('Az előnézet a MENTETT lapot mutatja.')).toBeVisible();

    // ⚠ VALÓDI horgony: a beágyazott böngészők a scriptes megnyitást navigációként
    // kezelnék, és a Studio helyére töltenék a lapot.
    const link = page.getByRole('link', { name: /Megnyitás új lapon/ });
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /noopener/);
  });
});

/*
 * ⚠ ELŐFELTÉTEL a 009-hez: egy szerkesztő JELSZÓVAL a példány tárában —
 *   STUDIO_CONTENT_BACKEND=file STUDIO_CONTENT_DIR=<a példány tára> \
 *   npm run studio:admin -- jelszo --email <cím>
 * és a futtatóban `STUDIO_E2E_JELSZO_EMAIL` + `STUDIO_E2E_JELSZO`. Nélkülük a teszt KIMONDOTTAN
 * kimarad — egy csendben zöld belépési teszt rosszabb a hiányzónál.
 */
const JELSZO_EMAIL = process.env.STUDIO_E2E_JELSZO_EMAIL;
const JELSZO = process.env.STUDIO_E2E_JELSZO;

test.describe('REQ-STUDIO-009: A jelszavas belépés kliens-JavaScript nélkül is működik', () => {
  test.skip(JELSZO_EMAIL === undefined || JELSZO === undefined, 'STUDIO_E2E_JELSZO_EMAIL / STUDIO_E2E_JELSZO nincs megadva');

  // ⚠⚠ JavaScript KIKAPCSOLVA — ez a mérés (3.3), nem díszlet. Hidratálás nélkül csak a sima
  // `<form>` POST működhet; ha a belépés a kliens-bundle-ön múlna, itt bukna.
  test.use({ javaScriptEnabled: false });

  test('jó jelszóval munkamenet keletkezik, és a felület megnevezi a szerkesztőt @SMOKE', { tag: '@smoke' }, async ({ page }) => {
    await jelszavasBelepes(page, { email: JELSZO_EMAIL!, jelszo: JELSZO! });
    await expect(page).not.toHaveURL(/belepes/);
    await expect(page.getByText('Belépve:')).toBeVisible();
  });

  test('⚠ rossz jelszó és ismeretlen cím: UGYANAZ a kód, ugyanaz a mondat, szabad szöveg nélkül', async ({ page }) => {
    const eredmenyek: string[] = [];
    for (const email of [JELSZO_EMAIL!, 'nincs-ilyen-szerkeszto@e2e.invalid']) {
      await jelszavasBelepes(page, { email, jelszo: 'biztosan-rossz-jelszo-123' });
      const url = new URL(page.url());
      expect([...url.searchParams.keys()]).toEqual(['hiba']);
      expect(url.searchParams.get('hiba')).toBe('nincs-belepes');
      eredmenyek.push(`${url.search} | ${await page.getByRole('alert').innerText()}`);
    }
    expect(eredmenyek[0]).toBe(eredmenyek[1]);
  });
});

/*
 * ⚠⚠ A 008 a FELIRATOT és a horgonyt mérte, a keret TARTALMÁT nem — és így élőn végig zöld
 * volt, miközben a keret üres maradt (mérve 2026-09-25: `X-Frame-Options: DENY` a
 * keretezett lapon, és `frame-src` `'self'` nélkül a keretezőn). Ez a teszt a keretbe
 * TÉNYLEGESEN betöltött dokumentumot nézi.
 */
test.describe('REQ-STUDIO-010: Az előnézet ténylegesen betölti a lapot', () => {
  test('a keret dokumentuma olvasható, a magasság mért, és írás után újratölt @SMOKE', { tag: '@smoke' }, async ({
    context,
    page,
    baseURL,
  }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP }));
    const keret = page.frameLocator('iframe[title="A lap előnézete"]');
    // A blokkolt keret dokumentuma üres (Chrome hibalap) — a `<main>` csak a valódi lapban van.
    await expect(keret.locator('main')).toBeVisible({ timeout: 15_000 });

    const iframe = page.locator('iframe[title="A lap előnézete"]');
    // ⚠ A 900 a mérés ELŐTTI kezdőérték — ha maradt, a mérés nem futott le.
    await expect.poll(async () => iframe.evaluate((el) => (el as HTMLIFrameElement).style.height)).not.toBe('900px');

    const hasab = page.locator('[data-frissites]');
    await expect(hasab).toHaveAttribute('data-frissites', '0');
    await page.evaluate(() => window.dispatchEvent(new Event('studio:lap-mentve')));
    await expect(hasab).toHaveAttribute('data-frissites', '1');
    await expect(keret.locator('main')).toBeVisible({ timeout: 15_000 });
  });
});

// ── studio-editor-fields 7.1, 7.2 ───────────────────────────────────────────

/** Egy blokk `items` kártya-tömbje az ajtó állapotából. */
async function faqBlokk(page: import('@playwright/test').Page) {
  const allapot = await ajtoAllapot(page);
  const b = allapot.blokkok.find((x) => x.tipus === 'solution-faq');
  if (!b) throw new Error(`a(z) ${LAP} lapon nincs solution-faq blokk`);
  return b;
}

test.describe('REQ-STUDIO-011: A mező feliratot mutat, a fajta az értékből jön', () => {
  test('nincs nyers út feliratként; a kérdés input, a válasz textarea; a típus felirattal', async ({
    context,
    page,
    baseURL,
  }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, tab: 'lapok' }));
    await varjAjtora(page);
    const faq = await faqBlokk(page);
    const blokk = page.locator(`[data-szerkeszto-blokk="${faq.id}"]`);

    await expect(blokk.getByText('Gyakori kérdések', { exact: true })).toBeVisible();
    // A nyers út (`items/0/q`) NEM felirat — csak adat-attribútumban él.
    await expect(blokk.getByText('items/0/q', { exact: true })).toHaveCount(0);
    await expect(blokk.locator('[data-szerkeszto-mezo="items/0/q"]')).toHaveJSProperty('tagName', 'INPUT');
    await expect(blokk.locator('[data-szerkeszto-mezo="items/0/a"]')).toHaveJSProperty('tagName', 'TEXTAREA');
    await expect(blokk.getByText('Kérdés').first()).toBeVisible();
    // A felvétel-gombok a típus FELIRATÁT viselik.
    await expect(page.getByRole('button', { name: /^\+ solution-/ })).toHaveCount(0);
  });
});

test.describe('REQ-STUDIO-012: Kártya felvehető, mozgatható, törölhető — ajtón és felületen', () => {
  test('ajtón: felvétel friss key-jel, mozgatás, törlés; felületen: + kártya', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, tab: 'lapok' }));
    await varjAjtora(page);
    const faq = await faqBlokk(page);
    const tomb = faq.tombok.find((t) => t.ut === 'items');
    expect(tomb?.fajta).toBe('kartyak');
    const darab = tomb!.darab;

    const v = await page.evaluate((id) => window.itStudio!.elemFelvesz(id, 'items'), faq.id);
    expect(v).toEqual({ ok: true, index: darab, darab: darab + 1 });
    const fel = await page.evaluate(
      ([id, i]) => window.itStudio!.elemMozgat(id as string, 'items', i as number, 'fel'),
      [faq.id, darab] as const,
    );
    expect(fel).toEqual({ ok: true, index: darab - 1 });
    const hatar = await page.evaluate((id) => window.itStudio!.elemMozgat(id, 'items', 0, 'fel'), faq.id);
    expect(hatar.ok === false && hatar.hiba).toBe('nem_tamogatott');
    const tor = await page.evaluate(([id, i]) => window.itStudio!.elemTorol(id as string, 'items', i as number), [faq.id, darab - 1] as const);
    expect(tor).toEqual({ ok: true, darab });

    await page.getByRole('button', { name: 'Új kártya a(z) „Tételek” listába' }).first().click();
    expect((await faqBlokk(page)).tombok.find((t) => t.ut === 'items')?.darab).toBe(darab + 1);
    expect((await ajtoAllapot(page)).mentetlen).toBe(true);
  });
});

test.describe('REQ-STUDIO-013: A blokk-törlés megerősítést kér', () => {
  test('két lépés; a visszavonás megtartja a blokkot', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, tab: 'lapok' }));
    await varjAjtora(page);
    const elotte = (await ajtoAllapot(page)).blokkok.length;
    const torol = page.getByRole('button', { name: /blokk törlése$/ }).first();

    await torol.click();
    await expect(page.getByText('törlés — biztos?')).toBeVisible();
    expect((await ajtoAllapot(page)).blokkok.length).toBe(elotte);
    await page.getByRole('button', { name: 'Törlés visszavonása' }).click();
    expect((await ajtoAllapot(page)).blokkok.length).toBe(elotte);
    expect((await ajtoAllapot(page)).mentetlen).toBe(false);

    await torol.click();
    await page.getByRole('button', { name: 'igen, törlés' }).click();
    expect((await ajtoAllapot(page)).blokkok.length).toBe(elotte - 1);
    expect((await ajtoAllapot(page)).mentetlen).toBe(true);
  });
});

test.describe('REQ-STUDIO-014: A nem-alapnyelvű lapon a szerkezet zárva', () => {
  test('en: blokk- és kártya-művelet szerkezet_zarolva, szöveg írható, a gombok letiltva', async ({
    context,
    page,
    baseURL,
  }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, locale: 'en', tab: 'lapok' }));
    await varjAjtora(page);
    const faq = await faqBlokk(page);
    const b = await page.evaluate(() => window.itStudio!.blokkFelvesz('solution-faq'));
    expect(b.ok === false && b.hiba).toBe('szerkezet_zarolva');
    const e = await page.evaluate((id) => window.itStudio!.elemFelvesz(id, 'items'), faq.id);
    expect(e.ok === false && e.hiba).toBe('szerkezet_zarolva');
    const m = await page.evaluate((id) => window.itStudio!.mezoIr(id, 'items/0/q', 'EN e2e'), faq.id);
    expect(m.ok).toBe(true);
    await expect(page.getByRole('button', { name: /blokk törlése$/ }).first()).toBeDisabled();
  });
});

test.describe('REQ-STUDIO-015: A hu-mentés az en szerkezetét egy commitban igazítja', () => {
  test('⚠ ÍR A TÁRBA — hu-n felvett kártya az en-ben üresen, azonos key-jel; utána visszaállítva', async ({
    context,
    page,
    baseURL,
  }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, locale: 'en' }));
    await varjAjtora(page);
    const enElotte = await faqBlokk(page);
    const enSzovegek = enElotte.mezok.filter((x) => x.ut.startsWith('items/')).map((x) => x.ertek);

    await page.goto(studioUrl({ lap: LAP }));
    await varjAjtora(page);
    const hu = await faqBlokk(page);
    const n = hu.tombok.find((t) => t.ut === 'items')!.darab;
    const ment = await page.evaluate(async ([id, i]) => {
      const s = window.itStudio!;
      s.elemFelvesz(id as string, 'items');
      s.mezoIr(id as string, `items/${i}/q`, 'e2e kérdés');
      return s.ment();
    }, [hu.id, n] as const);
    expect(ment.ok, ment.ok === false ? `${ment.hiba} — ${ment.uzenet}` : '').toBe(true);
    expect(ment.ok && ment.uzenet).toContain('en');

    try {
      await page.goto(studioUrl({ lap: LAP, locale: 'en' }));
      await varjAjtora(page);
      const en = await faqBlokk(page);
      expect(en.tombok.find((t) => t.ut === 'items')?.darab).toBe(n + 1);
      expect(en.mezok.find((x) => x.ut === `items/${n}/q`)?.ertek).toBe('');
      // A meglévő en szövegek érintetlenek.
      const most = en.mezok.filter((x) => x.ut.startsWith('items/') && !x.ut.startsWith(`items/${n}/`)).map((x) => x.ertek);
      expect(most).toEqual(enSzovegek);
    } finally {
      // Visszaállítás: a hu-ból törölve és mentve — az igazítás az en-ből is elviszi.
      await page.goto(studioUrl({ lap: LAP }));
      await varjAjtora(page);
      const vissza = await page.evaluate(async ([id, i]) => {
        window.itStudio!.elemTorol(id as string, 'items', i as number);
        return window.itStudio!.ment();
      }, [hu.id, n] as const);
      expect(vissza.ok).toBe(true);
    }
  });
});

// ── studio-cowork-view 4.1 ──────────────────────────────────────────────────

test.describe('REQ-STUDIO-016: A belépés megőrzi a Studio-célt', () => {
  test('belépetlen panel-nyitás: a belépő lap vissza-ja hordozza a lapot és a módot', async ({ page }) => {
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    const url = new URL(page.url());
    expect(url.pathname).toMatch(/\/studio\/belepes\/?$/);
    const vissza = url.searchParams.get('vissza') ?? '';
    const cel = new URL(vissza, url.origin);
    expect(cel.pathname).toBe('/studio/');
    expect(cel.searchParams.get('lap')).toBe(LAP);
    expect(cel.searchParams.get('mod')).toBe('agent');
    // A belépő form a fehérlistán ÁTENGEDETT visszautat viszi tovább (rejtett mező).
    await expect(page.locator('input[type="hidden"][name="vissza"]').first()).toHaveValue(vissza);
  });

  test('angol Studio: a cél az /en/studio/ előtagot is megtartja', async ({ page }) => {
    await page.goto(studioUrl({ lap: LAP, locale: 'en' }));
    const vissza = new URL(page.url()).searchParams.get('vissza') ?? '';
    expect(vissza.startsWith('/en/studio/')).toBe(true);
  });
});

test.describe('REQ-STUDIO-017: A nézet-mód a munkamenetben emlékszik', () => {
  test('egyszer agent → mód nélkül is agent; teljes → kilép', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    // A süti a kliens effektjében íródik — megvárjuk, nem feltételezzük.
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === 'studio_mod')?.value).toBe('agent');

    await page.goto(studioUrl({ lap: LAP }));
    expect(new URL(page.url()).searchParams.get('mod')).toBe('agent');
    expect(new URL(page.url()).searchParams.get('lap')).toBe(LAP);

    await page.goto(`${studioUrl({ lap: LAP })}&mod=teljes`);
    await varjAjtora(page);
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === 'studio_mod')?.value ?? null).toBe(null);
    await page.goto(studioUrl({ lap: LAP }));
    expect(new URL(page.url()).searchParams.get('mod')).toBe(null);
  });
});

// ── studio-preview-editing 4.2 ──────────────────────────────────────────────

const SORTORES = '\u2028';

test.describe('REQ-STUDIO-018: Az agent-nézet az előnézetet mutatja, nem a szerkesztőt', () => {
  test('mező-fa rejtve, előnézet és a két sáv látszik, az ajtó él', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    // ⚠ A mező-fa MOUNTOLVA van (az ajtó onnan regisztrál), csak nem látszik.
    await expect(page.locator('[data-szerkeszto-mezo]').first()).toBeAttached();
    await expect(page.locator('[data-szerkeszto-mezo]').first()).toBeHidden();
    await expect(elonezetKeret(page).locator('main')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'A felső sáv lenyitása' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Mentés/ }).first()).toBeVisible();
    expect((await ajtoAllapot(page)).lap).toBe(LAP);
  });
});

test.describe('REQ-STUDIO-019: A renderelt szöveg a props-útjára mutató horgonyt visel', () => {
  test('a GYIK első kérdése `items/0/q` horgonyban, a dokumentum szövegével', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    const faq = await faqBlokk(page);
    const q = await mezoErtek(page, faq.id, 'items/0/q');
    expect(q).toBeTruthy();
    await expect(horgony(page, faq.id, 'items/0/q')).toHaveText(q!.replaceAll('**', ''));
  });
});

test.describe('REQ-STUDIO-020: A szöveg az előnézetben helyben szerkeszthető', () => {
  test('klikk → átírás → Enter: a tárban új, mentetlen, emberi; navigáció nincs', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    const faq = await faqBlokk(page);
    const h = horgony(page, faq.id, 'items/0/q');
    await expect(h).toBeVisible({ timeout: 15_000 });
    const keretUrl = await elonezetKeret(page).locator('html').evaluate(() => location.href);

    await h.click();
    await expect(h).toHaveAttribute('contenteditable', 'true');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Helyben átírt kérdés?');
    await page.keyboard.press('Enter');

    expect(await mezoErtek(page, faq.id, 'items/0/q')).toBe('Helyben átírt kérdés?');
    const a = await ajtoAllapot(page);
    expect(a.mentetlen).toBe(true);
    expect(a.eredet).toBe('human');
    await expect(h).not.toHaveAttribute('contenteditable', 'true');
    await expect(h).toHaveText('Helyben átírt kérdés?');
    await expect(h).toHaveAttribute('data-studio-mentetlen', '');
    expect(await elonezetKeret(page).locator('html').evaluate(() => location.href)).toBe(keretUrl);
  });

  test('az ajtó írása az előnézetben azonnal látszik', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    const faq = await faqBlokk(page);
    await expect(horgony(page, faq.id, 'items/0/q')).toBeVisible({ timeout: 15_000 });
    const v = await page.evaluate((id) => window.itStudio!.mezoIr(id, 'items/0/q', 'Ajtón írt **kérdés**'), faq.id);
    expect(v.ok).toBe(true);
    await expect(horgony(page, faq.id, 'items/0/q')).toHaveText('Ajtón írt kérdés');
    await expect(horgony(page, faq.id, 'items/0/q').locator('strong')).toHaveText('kérdés');
  });
});

test.describe('REQ-STUDIO-021: Kényszerített sortörés az előnézetből', () => {
  test('Shift+Enter → U+2028 a tárban, `<br>` az előnézetben, `↵` a mező-fában', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'teljes' }));
    await varjAjtora(page);
    const faq = await faqBlokk(page);
    const h = horgony(page, faq.id, 'items/0/q');
    await expect(h).toBeVisible({ timeout: 15_000 });

    await h.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Első sor');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('második sor');
    await page.keyboard.press('Enter');

    expect(await mezoErtek(page, faq.id, 'items/0/q')).toBe(`Első sor${SORTORES}második sor`);
    await expect(h.locator('br')).toHaveCount(1);
    await expect(page.locator(`[data-szerkeszto-blokk="${faq.id}"] [data-szerkeszto-mezo="items/0/q"]`)).toHaveValue(
      'Első sor↵második sor',
    );
  });
});

test.describe('REQ-STUDIO-022: A Teljes nézet a lapot a böngészőben nyitja, nem a Studio teljes módját', () => {
  test('böngészőben: új lap a nyilvános úttal; elnyelt ablaknál (Cowork) a cím és a másolás látszik', async ({
    context,
    page,
    baseURL,
  }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    const gomb = page.getByRole('link', { name: 'Teljes nézet ↗' });
    // A cél a NYILVÁNOS lap — a Studio teljes módja (`mod=teljes`) innen nem érhető el.
    await expect(gomb).toHaveAttribute('href', `/${LAP}/`);

    const [uj] = await Promise.all([context.waitForEvent('page'), gomb.click()]);
    await uj.waitForLoadState('domcontentloaded');
    expect(new URL(uj.url()).pathname).toBe(`/${LAP}/`);
    await uj.close();
    expect(new URL(page.url()).searchParams.get('mod')).toBe('agent');

    // A Cowork-panel mért viselkedése: a `window.open` `null`-t ad, és semmi nem nyílik.
    await page.evaluate(() => {
      window.open = () => null;
    });
    await gomb.click();
    const jelzes = statuszJelzes(page).filter({ hasText: 'Ez a panel nem nyit böngészőt' });
    await expect(jelzes).toBeVisible();
    await expect(jelzes.locator('code')).toHaveText(`${baseURL!.replace(/\/$/, '')}/${LAP}/`);
    await expect(jelzes.getByRole('button', { name: 'Másolás' })).toBeVisible();
  });
});

// ── studio-menu-structure 4.1 ───────────────────────────────────────────────

test.describe('REQ-STUDIO-023: A Studio teljes módja fülekre tagolt', () => {
  test('mélylink a Menüre; fül-váltás újratöltés nélkül, az ajtó ugyanaz', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, tab: 'menu' }));
    await varjAjtora(page);
    await expect(page.getByRole('tab', { name: 'Menü' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#studio-panel-menu')).toBeVisible();
    await expect(page.locator('#studio-panel-lap')).toBeHidden();

    await page.evaluate(() => {
      (window as unknown as { __ugyanaz: unknown }).__ugyanaz = window.itStudio;
    });
    await page.getByRole('tab', { name: 'Tartalmak' }).click();
    expect(new URL(page.url()).searchParams.get('tab')).toBe('cikkek');
    await expect(page.locator('#studio-panel-cikkek')).toBeVisible();
    // ⚠ Ha újratöltött volna, a jelző eltűnt volna; ha a szerkesztő unmountolt, az ajtó más volna.
    expect(await page.evaluate(() => (window as unknown as { __ugyanaz: unknown }).__ugyanaz === window.itStudio)).toBe(true);

    await page.getByRole('tab', { name: 'Aktuális Tartalom' }).click();
    await expect(page.locator('[data-szerkeszto-mezo]').first()).toBeVisible();
    await page.getByRole('tab', { name: 'Előnézet' }).click();
    await expect(page.locator('[data-szerkeszto-mezo]').first()).toBeHidden();
    await expect(elonezetKeret(page).locator('main')).toBeVisible({ timeout: 15_000 });
  });
});

test.describe('REQ-STUDIO-024: A tartalom-jegyzék ember-olvashatóan sorolja a lapokat és a cikkeket', () => {
  test('a lap címmel, típussal, Szerkesztés-linkkel; a cikkek a lapok után; elrendezés-váltás', async ({
    context,
    page,
    baseURL,
  }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, tab: 'cikkek' }));
    await varjAjtora(page);
    const seoCim = (await page.locator('[data-seo-mezo="title"]').inputValue()).replace(UTOTAG_RE, '');
    expect(seoCim).not.toBe('');

    const jegyzek = page.locator('#studio-panel-cikkek');
    const sor = jegyzek.locator('[data-jegyzek-sor="lap"]').filter({ has: page.locator(`[data-jegyzek-szerkesztes="${LAP}"]`) });
    await expect(sor).toContainText(seoCim);
    // the list view groups by type (family screen rules, studio-calm-ui 10): the type is the group's, not a pill in the row
    await expect(jegyzek.locator('[data-jegyzek-csoport="lap"]').locator(`[data-jegyzek-szerkesztes="${LAP}"]`)).toHaveCount(1);
    await expect(sor.locator(`[data-jegyzek-szerkesztes="${LAP}"]`)).toHaveAttribute('aria-label', new RegExp('szerkesztése$'));
    await expect(sor.locator(`[data-jegyzek-szerkesztes="${LAP}"]`)).toHaveAttribute('href', new RegExp(`lap=${encodeURIComponent(LAP)}&tab=lapok`));

    const tipusok = await jegyzek.locator('[data-jegyzek-sor]').evaluateAll((els) => els.map((e) => e.getAttribute('data-jegyzek-sor')));
    expect(tipusok.includes('cikk')).toBe(true);
    expect(tipusok.indexOf('cikk')).toBeGreaterThan(tipusok.lastIndexOf('lap'));

    await jegyzek.getByRole('link', { name: 'Kártyák' }).click();
    await expect(jegyzek.locator('[data-jegyzek-nezet="kartyak"]')).toBeVisible();
    expect(new URL(page.url()).searchParams.get('nezet')).toBe('kartyak');
  });
});

test.describe('REQ-STUDIO-025: A menü a Studióból szerkeszthető', () => {
  test('⚠ ÍR A TÁRBA — hu+en átnevezés egy mentéssel; a fejléc az új feliratot mutatja; utána visszaállítva', async ({
    context,
    page,
    baseURL,
  }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    // A bérlő próba-menüpontja (`proba.menuSzulo`), a feliratai a tár-tükörből — nem beírt szöveg.
    const eredeti = menuPontFelirat();
    const ujHu = `${eredeti.hu} E2E`;
    const ujEn = `${eredeti.en} E2E`;
    await page.goto(studioUrl({ tab: 'menu' }));
    const hu = page.getByRole('textbox', { name: `${eredeti.hu} — magyar felirat`, exact: true });
    const en = page.getByRole('textbox', { name: `${eredeti.hu} — angol felirat`, exact: true });
    const eredetiEn = await en.inputValue();
    const ment = page.getByRole('button', { name: 'Menü mentése' });

    // ⚠ Az en előbb: a mezők akadálymentes neve a hu feliratot viseli, a hu átírása után a régi
    // név már nem találna.
    await en.fill(ujEn);
    await hu.fill(ujHu);
    await expect(page.locator('#studio-panel-menu').getByText('mentetlen')).toBeVisible();
    await Promise.all([page.waitForEvent('load'), ment.click()]);

    const nyilvanos = await context.newPage();
    await nyilvanos.goto('/');
    await expect(nyilvanos.locator('header').getByText(ujHu).first()).toBeAttached();
    await nyilvanos.goto('/en/');
    await expect(nyilvanos.locator('header').getByText(ujEn).first()).toBeAttached();
    await nyilvanos.close();

    // Visszaállítás — a tár ne maradjon teszt-feliratokkal.
    await page.goto(studioUrl({ tab: 'menu' }));
    await page.getByRole('textbox', { name: `${ujHu} — angol felirat`, exact: true }).fill(eredetiEn);
    await page.getByRole('textbox', { name: `${ujHu} — magyar felirat`, exact: true }).fill(eredeti.hu);
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Menü mentése' }).click()]);
    await expect(page.getByRole('textbox', { name: `${eredeti.hu} — magyar felirat`, exact: true })).toHaveValue(eredeti.hu);
  });
});

test.describe('REQ-STUDIO-026: A lap SEO-mezői a Studióból szerkeszthetők', () => {
  test('⚠ ÍR A TÁRBA — a SEO-cím a lap Mentésével kerül a tárba; utána visszaállítva', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, tab: 'seo' }));
    await varjAjtora(page);
    const cim = page.locator('[data-seo-mezo="title"]');
    await expect(cim).toBeVisible();
    const eredeti = await cim.inputValue();

    await cim.fill(`E2E SEO-cím${CIM_UTOTAG}`);
    expect((await ajtoAllapot(page)).mentetlen).toBe(true);
    const v = await page.evaluate(() => window.itStudio!.ment());
    expect(v.ok).toBe(true);

    await page.goto(studioUrl({ lap: LAP, tab: 'seo' }));
    await varjAjtora(page);
    await expect(page.locator('[data-seo-mezo="title"]')).toHaveValue(`E2E SEO-cím${CIM_UTOTAG}`);

    await page.locator('[data-seo-mezo="title"]').fill(eredeti);
    expect((await page.evaluate(() => window.itStudio!.ment())).ok).toBe(true);
  });
});

test.describe('REQ-STUDIO-027: A mentés a draftba megy; közzététel és elvetés emberi lépés', () => {
  test('⚠ ÍR A TÁRBA — mentés: a nyilvános lap változatlan, az előnézet az újat mutatja; elvetés: visszaáll; közzététel: a nyilvános az újat adja', async ({
    context,
    page,
    request,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const nyit = async () => {
      await page.goto(studioUrl({ lap: LAP, tab: 'lapok' }));
      await varjAjtora(page);
    };
    const sav = page.locator('[data-muvelet-allapot]');
    const elvetesHaVan = async () => {
      await nyit();
      if ((await sav.locator('[data-valtozat-allapot]').getAttribute('data-valtozat-allapot')) !== 'mentett-nem-kozzetett') return;
      await tovabbiakHaKell(page);
      await page.getByRole('button', { name: 'Elvetés…' }).click();
      await expect(page.locator('[data-elvetes-megerosites]')).toContainText('ELVESZNEK');
      await page.getByRole('button', { name: 'Igen, elvetem' }).click();
      await expect(statuszJelzes(page)).toContainText('A piszkozat elvetve');
    };
    const nyilvanos = async () => (await request.get(`/${LAP}/`)).text();
    const elonezet = async () => {
      // ⚠ `page.request`: a böngésző-kontextus sütijével — a `request` fixture belépés nélküli látogató.
      const v = await page.request.get(`/studio/elonezet/${LAP}/`);
      expect(v.status()).toBe(200);
      return v.text();
    };

    // Tiszta kiindulás: egy korábbi futás (vagy a REQ-STUDIO-015/026 visszaállító mentése) draftja el.
    await elvetesHaVan();
    await nyit();
    await expect(sav.locator('[data-valtozat-allapot]')).toHaveAttribute('data-valtozat-allapot', 'kozzetett');
    const mezo = elsoMezo(await ajtoAllapot(page));
    const eredeti = await page.evaluate(({ blokkId, ut }) => {
      const b = window.itStudio!.allapot();
      return b.ok ? (b.allapot.blokkok.find((x) => x.id === blokkId)?.mezok.find((m) => m.ut === ut)?.ertek ?? null) : null;
    }, mezo);
    expect(eredeti).not.toBeNull();
    const JEL = `E2E-draft-${Date.now()}`;

    // 1. MENTÉS (az ajtón, gépként): a draftba, és a válasz kimondja.
    const v = await irEsMentEgyTickben(page, [{ ...mezo, ertek: JEL }]);
    expect(v.ok).toBe(true);
    expect(v.ok && (v as { draft?: boolean }).draft).toBe(true);
    expect(await nyilvanos()).not.toContain(JEL);
    const draftNezet = await elonezet();
    expect(draftNezet).toContain(JEL);
    expect(draftNezet).toContain('data-studio-elonezet-forras="draft"');

    // A két tengely: a lap ÉL, és van publikálatlan változása.
    await nyit();
    await expect(sav.locator('[data-lap-allapot]')).toHaveAttribute('data-lap-allapot', 'el');
    // 4.2 — a Studio-iframe a draft-előnézetet tölti, nem a nyilvános utat, és az a draftot mutatja.
    await page.goto(studioUrl({ lap: LAP, tab: 'elonezet' }));
    await varjAjtora(page);
    const keret = page.locator('iframe[title="A lap előnézete"]');
    await expect(keret).toHaveAttribute('src', new RegExp(`/studio/elonezet/${LAP}/$`));
    await expect(page.frameLocator('iframe[title="A lap előnézete"]').locator('[data-studio-elonezet-forras="draft"]')).toBeVisible();
    await expect(sav.locator('[data-valtozat-allapot]')).toHaveAttribute('data-valtozat-allapot', 'mentett-nem-kozzetett');

    // 2. ELVETÉS: az előnézet visszaáll, a nyilvános lap sosem változott.
    await elvetesHaVan();
    expect(await elonezet()).not.toContain(JEL);
    expect(await nyilvanos()).not.toContain(JEL);

    // 3. KÖZZÉTÉTEL: a változáslista KÖTELEZŐ, utána a nyilvános lap az újat adja.
    await nyit();
    expect((await irEsMentEgyTickben(page, [{ ...mezo, ertek: JEL }])).ok).toBe(true);
    await nyit();
    await page.getByRole('button', { name: 'Publikálás…' }).click();
    await expect(page.locator('[data-valtozaslista]')).toContainText(JEL);
    await page.getByRole('button', { name: 'Publikálom' }).click();
    await expect(statuszJelzes(page)).toContainText('Publikálva');
    await expect.poll(nyilvanos, { timeout: 15_000 }).toContain(JEL);

    // Visszaállítás: az eredeti szöveg, ugyanazon az emberi úton.
    await nyit();
    expect((await irEsMentEgyTickben(page, [{ ...mezo, ertek: eredeti! }])).ok).toBe(true);
    await nyit();
    await page.getByRole('button', { name: 'Publikálás…' }).click();
    await page.getByRole('button', { name: 'Publikálom' }).click();
    await expect(statuszJelzes(page)).toContainText('Publikálva');
    await expect.poll(nyilvanos, { timeout: 15_000 }).not.toContain(JEL);
  });
});

/**
 * ⚠⚠ EZ A CSOPORT EGY MÉRT SZERKESZTŐI PANASZBÓL SZÜLETETT (2026-09-26, Cowork átvételi
 * teszt C2–C4). A panasz KÉT állítást kevert össze, és a kettő NEM ugyanaz:
 *
 *   1. „az új blokk nem látszik az előnézetben"  — IGAZ, és SZÁNDÉKOS: a szerkesztő-réteg
 *      a MENTETT lapra rendereli rá a mezők eltérő értékeit (`elonezet-reteg.ts` fejléc),
 *      szerkezetet nem tud rárajzolni. Ezt nem ez a teszt méri.
 *   2. „az »Előnézet frissítése« ELVESZTETTE a felvett blokkokat" — ez ADATVESZTÉS volna,
 *      és eddig SENKI nem mérte. Ez a teszt EZT méri, és csak ezt.
 *
 * A kettő azért csúszott össze, mert a felület ugyanazt mutatja mindkét esetben: a blokk
 * nincs a képen. A különbség az ajtó állapotában látszik, nem a képen.
 */
test.describe('REQ-STUDIO-028: Az előnézet újratöltése nem dobja el a mentetlen szerkezetet', () => {
  test('blokk felvétele → Előnézet frissítése → az ajtó SZERINT a blokk megvan', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    // ⚠ AGENT-NÉZET, mert a panaszt ott mérték: az „Előnézet frissítése" gomb az ELŐNÉZET
    // felső sávjáé, a „Aktuális Tartalom" fülön nincs is ott.
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);

    const elotte = await ajtoAllapot(page);
    const tipus = elotte.felvehetoTipusok[0];
    expect(tipus, 'a lapnak engednie kell legalább egy blokktípust, különben a teszt nem mér semmit').toBeTruthy();

    const fel = await page.evaluate((t) => window.itStudio!.blokkFelvesz(t), tipus);
    expect(fel.ok, `a felvétel nem sikerült: ${JSON.stringify(fel)}`).toBe(true);
    const ujId = (fel as { ok: true; blokkId: string }).blokkId;

    const felvetel = await ajtoAllapot(page);
    expect(felvetel.blokkok.map((b) => b.id)).toContain(ujId);
    expect(felvetel.mentetlen).toBe(true);
    const darab = felvetel.blokkok.length;

    await varjElonezetUjratoltest(page, async () => {
      await page.getByRole('button', { name: 'Előnézet frissítése' }).click();
    });

    // ⚠ AZ ÁLLÍTÁS: az újratöltés a KERETRŐL szól, a szerkesztő állapotáról NEM.
    const utana = await ajtoAllapot(page);
    expect(
      utana.blokkok.map((b) => b.id),
      'az előnézet újratöltése ELVITTE a mentetlen blokkot — ez adatvesztés',
    ).toContain(ujId);
    expect(utana.blokkok.length, 'az újratöltés blokkot vett el vagy tett hozzá').toBe(darab);
    /*
     * ⚠⚠ IDŐZÍTÉSI TARTALÉK — MÉRVE 2026-09-26, és aki ezt a tesztet piszkálja, ezt olvassa el.
     *
     * A `mentetlen: true` azért igaz, mert a teszt a SZERKEZETI AUTO-MENTÉS fékablakán BELÜL
     * végez (`SZERKEZET_MENTES_KESLELTETES` = 1200 ms). A fék elsülése után a lap draftként
     * MENTVE van, és `mentetlen` helyesen `false` lesz — a `lap-szerkeszto.tsx`
     * `useMemo([lap.path, forras])` a `published` → `draft` váltáskor új tárat hoz, az pedig
     * a `kezdeti` alapot a már mentett dokumentumból veszi.
     *
     * Mérve: az eredeti állítás 3/3 ZÖLD a helyes buildon (futásidő 1,2–1,5 s), viszont a
     * MUTÁLT buildon (fék kiütve → azonnali mentés) determinisztikusan PIROS lett:
     * „az újratöltés után a lap már nem mentetlennek látszik".
     *
     * ⚠ A TARTALÉK TEHÁT SZŰK (~1,2 s futás vs. 1,2 s fék). Ha ez a teszt egyszer
     * megmagyarázhatatlanul bukni kezd, ELŐSZÖR erre gyanakodj — nem adatvesztés, hanem a
     * fék sült el a mérés előtt. A javítás nem a `toBe(true)` átírása: vagy a fékablakot
     * kell kimondottan kezelni, vagy az állítást a blokk JELENLÉTÉRE szűkíteni (az a
     * követelmény lényege, és az időzítéstől független).
     */
    expect(utana.mentetlen, 'az újratöltés után a lap már nem mentetlennek látszik').toBe(true);
  });
});

/**
 * ⚠ MÉRT SZERKESZTŐI ZSÁKUTCA (2026-09-26, Cowork átvételi teszt B1). A szerkesztő azt
 * mondta: „nyisd meg a weboldal szerkesztőt" — a plugin `?lap=` NÉLKÜL nyitotta a panelt —,
 * és ennyit kapott: „Válassz lapot a Tartalmak fülön." Agent-nézetben viszont NINCS fül-sor,
 * tehát a mondat olyan felületre küldött, ami abban a nézetben nem létezik.
 *
 * ⚠ Amit ez a teszt NEM mér: hogy a plugin `?lap=`-pal nyit-e. Az a plugin dolga. Ez a lap
 * azt méri, hogy a szerver LAP NÉLKÜL is ad kiutat.
 */
test.describe('REQ-STUDIO-029: Lap nélkül a Studio lap-listát ad, nem nem létező fülre mutat', () => {
  test('agent-nézet, ?lap= nélkül: a lista linkje megnyitja a lapot, és a mód megmarad', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ mod: 'agent' }));

    // With no page chosen the agent view lands on the overview (state, design job, brand), the page list under it.
    await expect(page.locator('[data-studio-attekintes]'), 'agent view without a page lands on the overview').toBeVisible();
    // The overview reaches the person-step panels in the agent view, not only through Claude's links.
    for (const tab of ['menu', 'kozossegi', 'ceg']) {
      await expect(page.locator(`[data-studio-agent-belepo="${tab}"]`), `overview entry to ${tab}`).toHaveAttribute(
        'href',
        new RegExp(`tab=${tab}&mod=agent`),
      );
    }
    const valaszto = page.locator('[data-studio-lapvalaszto]');
    await expect(valaszto, 'agent-nézetben, lap nélkül a lap-választónak ott kell lennie').toBeVisible();

    const linkek = valaszto.locator('a[data-studio-lapvalaszto-ut]');
    const darab = await linkek.count();
    expect(darab, 'a tárban van lap, tehát a választó nem lehet üres').toBeGreaterThan(0);

    // ⚠ A MÓD MEGŐRZÉSE: a panelből indított választás nem eshet át a teljes nézetbe —
    // a keskeny sávban az a felület használhatatlan.
    const href = await linkek.first().getAttribute('href');
    expect(href ?? '', 'a lap-választó linkje elvesztette a mod=agent-et').toContain('mod=agent');

    await linkek.first().click();
    await varjAjtora(page);
    expect((await ajtoAllapot(page)).lap, 'a kiválasztott lap nem nyílt meg szerkesztésre').toBeTruthy();
    // `studio-agent-pane-layout` D1, D2: on an open page the tab row is there with Tartalmak current, above the sticky
    // page bar (the sticky bar that holds the preview/SEO switch).
    const sor = page.locator('nav[data-studio-agent-belepok]');
    await expect(sor.locator('[aria-current="page"]')).toHaveAttribute('data-studio-agent-belepo', 'cikkek');
    const sorElobb = await sor.evaluate((nav) => {
      const sav = document.querySelector('[data-agent-seo-valto]')?.closest('.sticky');
      return sav !== null && sav !== undefined && Boolean(nav.compareDocumentPosition(sav) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(sorElobb, 'the tab row comes before the sticky page bar').toBe(true);
  });
});

/**
 * ⚠ MÉRT SZERKESZTŐI ZSÁKUTCA (2026-09-26, Cowork átvételi teszt C2–C4). A szerkesztő
 * felvett egy blokkot, mozgatott egyet, felvett egy listaelemet — és EGYIK sem jelent meg
 * az előnézetben, mert a keret a TÁRBÓL oldotta fel a lapot, a mentetlen munka pedig a
 * böngészőben él. Ebből azt olvasta ki, hogy a blokk-felvétel nem működik: KÉTSZER vette
 * fel ugyanazt a blokkot.
 *
 * Amit ez a szakasz mér (`studio-preview-structure` 5.1–5.3):
 *   5.1  a szerkezeti művelet UTÁN ott van a változás a keretben
 *   5.2  a MEZŐ-írás NEM tölti újra a keretet, és a fókusz marad
 *   5.3  tíz szerkezeti művelet után a TÁR érintetlen — a vázlat nem ír
 *
 * ⚠ Amit NEM mér: a REQ-STUDIO-028 (adatvesztés-mentesség) külön áll, és szándékosan: az
 * itteni zöld mellett is romolhatna el, mert más a mechanizmus.
 */
/**
 * Egy blokktípus, ami PÉLDÁNYONKÉNT renderel — a keretben MÁR látható blokk típusa.
 *
 * ⚠⚠ MÉRT CSAPDA (2026-09-26), és ezért van ez a függvény. Az első változat
 * `felvehetoTipusok[0]`-t vett, az pedig a `solution-definition` — az viszont a lapon
 * SZINGLETON: a `SolutionPage.tsx:67` csak az ELSŐT rendereli (`blocks.find(...)`), a
 * :206 pedig az összes definíciót kizárja a folyamból. Egy MÁSODIK definíció felvétele
 * tehát helyesen NEM jelenik meg — a teszt nem a mechanizmust mérte, hanem egy
 * szingleton típust, és a pirosa félrevezetett.
 *
 * ⚠ Ezért a típust a KERETBŐL vezetjük le: olyan blokk típusát kérjük, ami ott VAN.
 * Ha az nem jelenik meg felvétel után, az már biztosan a mechanizmus hibája.
 */
/**
 * A HERO-SZINGLETON típusok: ezekből a lapon EGY renderel, a többi példány NEM jelenik meg.
 *
 * ⚠ MÉRVE, nem feltételezve: `src/tenant/layout/components/blocks/SolutionPage.tsx:67` a definíciót
 * `blocks.find(...)`-dal veszi (tehát csak az ELSŐT), a `:206` pedig az összes definíciót
 * KIZÁRJA a szakasz-folyamból. Egy második definíció felvétele ezért helyesen láthatatlan.
 *
 * ⚠ Ez NEM azonos az `OWNS_SECTION_TYPES`-szal (`src/lib/blocks/owns-section.ts`): ott a
 * `solution-proof` és a `solution-faq` is benne van, de azok a FOLYAMBAN vannak, tehát
 * ismételhetők. Azt a halmazt használni itt túl széles — és rossz okból zöld.
 */
const HERO_SZINGLETON: ReadonlySet<string> = new Set(['solution-definition']);

async function ismetelhetoTipus(page: import('@playwright/test').Page): Promise<string> {
  const allapot = await ajtoAllapot(page);
  const keretben = new Set(await keretBlokkSorrend(page));
  const jelolt = allapot.blokkok.find(
    (b) =>
      keretben.has(b.id) &&
      allapot.felvehetoTipusok.includes(b.tipus) &&
      !HERO_SZINGLETON.has(b.tipus),
  );
  if (jelolt === undefined) {
    throw new Error(
      `nincs olyan FELVEHETŐ, ismételhető típus, ami a keretben már renderel — felveheto: ${allapot.felvehetoTipusok.join(', ')}`,
    );
  }
  return jelolt.tipus;
}

/**
 * A new block is in the door's state after the reload, and its anchor shows once one text field is written (design
 * D5b, traced 2026-12-22): the door empties a new block's sample (`uritSzovegeket`), and the frame marks a block only on
 * its field anchors, so an emptied block renders none. No case expects an empty block to render an anchor.
 */
async function ujBlokkAKeretbenIrasUtan(page: import('@playwright/test').Page, ujId: string): Promise<void> {
  const allapot = await ajtoAllapot(page);
  expect(allapot.blokkok.map((b) => b.id), `az új blokk (${ujId}) nincs az ajtó állapotában`).toContain(ujId);
  await varjElonezetUjratoltest(page, async () => {
    const v = await page.evaluate((id) => {
      const d = window.itStudio!;
      const ir = d.mezoIr(id, 'title', 'E2E: új blokk');
      if (!ir.ok) return ir;
      return d.ment();
    }, ujId);
    expect(v.ok, `az új blokk mezőjének mentése bukott: ${JSON.stringify(v)}`).toBe(true);
  });
  expect(
    await keretBlokkSorrend(page),
    `az új blokk (${ujId}) NEM jelent meg a keretben a mező írása és a mentés után`,
  ).toContain(ujId);
}

test.describe('REQ-STUDIO-030: A szerkezeti változás a keretben LÁTSZIK, mentés nélkül', () => {
  test('blokk felvétele → a keretben ott az új blokk', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    await expect(elonezetKeret(page).locator('main').first()).toBeVisible({ timeout: 15_000 });

    const elotte = await keretBlokkSorrend(page);
    expect(elotte.length, 'a keretben nincs egyetlen horgony sem — a teszt nem mérne semmit').toBeGreaterThan(0);

    const tipus = await ismetelhetoTipus(page);

    let ujId = '';
    await varjSzerkezetreAKeretben(page, async () => {
      const fel = await page.evaluate((t) => window.itStudio!.blokkFelvesz(t), tipus);
      expect(fel.ok, `a felvétel nem sikerült: ${JSON.stringify(fel)}`).toBe(true);
      ujId = (fel as { ok: true; blokkId: string }).blokkId;
    });

    // ⚠ EZ A LÉNYEG. A mérésig a felület azt a látszatot keltette, hogy a művelet le sem futott.
    // The structural save went to the draft first (the source attribute), then the block shows once it has text.
    await expect(elonezetSav(page)).toHaveAttribute('data-studio-elonezet-forras', 'draft');
    await ujBlokkAKeretbenIrasUtan(page, ujId);

    /*
     * ⚠ A SÁV a DRAFT-ot mondja, nem „vázlat"-ot — és ez a tulajdonosi döntés (2026-09-26)
     * következménye: a szerkezeti művelet DRAFTOT ír, tehát amit a keret mutat, az MENTETT.
     * Egy „mentetlen vázlat" felirat itt hazudna, és épp a legdrágább hazugság volna: a
     * szerkesztő abban a hiszemben zárná be a fület, hogy a munkája NINCS meg — pedig van.
     */
    await expect(elonezetSav(page)).toHaveAttribute('data-studio-elonezet-forras', 'draft');
  });

  test('blokk törlése → a keretből eltűnik', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    await expect(elonezetKeret(page).locator('main').first()).toBeVisible({ timeout: 15_000 });

    const sorrend = await keretBlokkSorrend(page);
    const cel = sorrend[0];
    expect(cel, 'a keretben nincs törölhető, horgonyzott blokk').toBeTruthy();

    await varjSzerkezetreAKeretben(page, async () => {
      const t = await page.evaluate((id) => window.itStudio!.blokkTorol(id), cel);
      expect(t.ok, `a törlés nem sikerült: ${JSON.stringify(t)}`).toBe(true);
    });

    expect(
      await keretBlokkSorrend(page),
      `a törölt blokk (${cel}) MEGMARADT a keretben — a szerkesztő azt látja, hogy a törlés nem működik`,
    ).not.toContain(cel);
  });

  test('blokk mozgatása → a keretben a SORREND változik', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    await expect(elonezetKeret(page).locator('main').first()).toBeVisible({ timeout: 15_000 });

    const elotte = await keretBlokkSorrend(page);
    expect(elotte.length, 'a mozgatás méréséhez legalább két horgonyzott blokk kell').toBeGreaterThan(1);

    /*
     * ⚠ MÉRT CSAPDA: a célt a DOKUMENTUM sorrendjéből kell venni, nem a keretéből. A keret
     * sorrendje csak a HORGONYZOTT blokkokat tartalmazza, tehát a keret „második" blokkja
     * lehet a dokumentum ELSŐ blokkja — és arra a `blokkMozgat(…, 'fel')` helyesen
     * `nem_tamogatott`-tal felel („már a lap elején van"). Mérve: pontosan ez bukott el.
     */
    const dok = (await ajtoAllapot(page)).blokkok.map((b) => b.id);
    const mozgathato = dok.slice(1).find((id) => elotte.includes(id));
    expect(mozgathato, `nincs mozgatható, horgonyzott blokk — dokumentum: ${dok.join(' ')}`).toBeTruthy();
    const masodik = mozgathato!;

    await varjSzerkezetreAKeretben(page, async () => {
      const m = await page.evaluate((id) => window.itStudio!.blokkMozgat(id, 'fel'), masodik);
      expect(m.ok, `a mozgatás nem sikerült: ${JSON.stringify(m)}`).toBe(true);
    });

    const utana = await keretBlokkSorrend(page);
    /*
     * ⚠ A SORRENDET mérjük, nem a jelenlétet. Egy „ott van-e" állítás a mozgatásra ZÖLD
     * marad akkor is, ha a keret a régi lapot tölti újra — a mozgatott blokk ugyanis
     * mindkét sorrendben szerepel. Ez a MÉRT vakság, amiért itt az index áll.
     */
    expect(utana.indexOf(masodik), `a keretben a sorrend NEM változott: ${utana.join(' ')}`).toBeLessThan(
      elotte.indexOf(masodik),
    );
  });
});

test.describe('REQ-STUDIO-030: A MEZŐ-írás nem tölti újra a keretet', () => {
  test('helyben átírás: a keret dokumentuma UGYANAZ marad, és a fókusz a mezőben', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    const faq = await faqBlokk(page);
    const h = horgony(page, faq.id, 'items/0/q');
    await expect(h).toBeVisible({ timeout: 15_000 });

    const belyeg = await keretBelyeg(page);

    await h.click();
    await expect(h).toHaveAttribute('contenteditable', 'true');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Gépelés közben nem tölthet újra');

    /*
     * ⚠ AZ ÁLLÍTÁS KÉT FELE, és mind a kettő kell. Egy újratöltés gépelés közben
     * elvinné a FÓKUSZT — a szerkesztő a szó közepén veszítené el a mezőt. A bélyeg a
     * dokumentum azonosságát méri, az `activeElement` a fókuszt.
     */
    expect(
      await keretBelyegMegvan(page, belyeg),
      'a mező-írás ÚJRATÖLTÖTTE a keretet — gépelés közben ez elviszi a fókuszt',
    ).toBe(true);
    expect(
      await page.evaluate(() => {
        const f = document.querySelector('iframe[title="A lap előnézete"]') as HTMLIFrameElement | null;
        const a = f?.contentDocument?.activeElement;
        return a?.getAttribute('data-mezo-ut') ?? null;
      }),
      'a fókusz kiesett a szerkesztett mezőből',
    ).toBe('items/0/q');

    // És az írás azért MEGTÖRTÉNT — a mező-szint az élő rétegen látszik.
    await expect(h).toHaveText('Gépelés közben nem tölthet újra');
  });

  test('az ajtó mező-írása sem tölt újra — a vázlat-út csak SZERKEZETRE szól', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    const faq = await faqBlokk(page);
    const h = horgony(page, faq.id, 'items/0/q');
    await expect(h).toBeVisible({ timeout: 15_000 });

    const belyeg = await keretBelyeg(page);
    await page.evaluate((b) => window.itStudio!.mezoIr(b, 'items/0/q', 'Ajtóról írva'), faq.id);

    // ⚠ POZITÍV szinkronizációs pont, nem `waitForTimeout`: megvárjuk, hogy az ÉLŐ réteg
    // kirakta az értéket, és CSAK UTÁNA állítunk a bélyegről. Egy fix várakozás vagy
    // hamis zöldet adna (még nem történt meg az újratöltés), vagy feleslegesen lassít.
    await expect(h).toHaveText('Ajtóról írva');
    expect(
      await keretBelyegMegvan(page, belyeg),
      'az ajtó mező-írása újratöltötte a keretet — a vázlat-küldés mezőre is elsül',
    ).toBe(true);
  });
});

test.describe('REQ-STUDIO-030: A szerkezeti auto-mentés FÉKEZETT, és a publikált lap érintetlen', () => {
  /*
   * ⚠⚠ EZ A TESZT LECSERÉLTE AZ ELŐZŐT, ÉS AZ OK KIMONDVA. A change eredeti §5.3-a azt
   * mérte, hogy „a tár feje UGYANAZ" — vagyis hogy a vázlat SEMMIT nem ír. A 2026-09-26-i
   * szabály a D2-t megfordította: a szerkezeti művelet MOST draftot ír. Az a
   * régi állítás tehát nem „piros" lett, hanem ÉRVÉNYTELEN — a mai mechanizmusra mérve
   * garantáltan bukna, és ezzel a kaput némán leszoktatná magáról.
   *
   * Amit a fék helyett MÉRÜNK, és ami az ár vállalásának a feltétele:
   *   (a) egy SOROZAT szerkezeti művelet EGY írást ad, nem N-et — enélkül a commit-zaj
   *       pontosan az, amiért a `draft.ts` a kliens-oldali draftot választotta;
   *   (b) a PUBLIKÁLT lap érintetlen — a közzététel emberi gomb marad.
   */
  /*
   * ⛔⛔ ITT ÁLLT a „hat művelet EGY ablakban → EGY újratöltés" teszt. MUTÁCIÓVAL MÉRVE
   * 2026-09-26 TÖRÖLVE, mert NEM TUDOTT PIROSRA VÁLTANI:
   *
   *   mutáció: a produkciós bekötés féke kiütve (`keslelteto(…)` → `queueMicrotask`)
   *   build zöld, a teszt lefutott  →  7 passed  →  a CÉLZOTT állítás ZÖLD maradt
   *
   * Az ok: fék NÉLKÜL a hat mentés egymásra fut, a compare-and-set a másodikat elutasítja,
   * a `jelez()` pedig csak SIKERES mentésre tölt újra — tehát EGY újratöltés jött akkor is.
   * Egyetlen újratöltés KÉT különböző mechanizmusból kijöhet (fék VAGY ütközés-elnyelés), és
   * az e2e a kettőt nem tudja szétválasztani.
   *
   * ⚠ A `.claude/rules/mutation-proof.md` erre kimondott: „Az állítás, ami elvileg sem tud
   * pirosra váltani, törlendő" — mert az az ág azt a látszatot kelti, hogy az eset le van
   * fedve. A fék állítása ÁTKERÜLT oda, ahol az ütemezés izoláltan mérhető:
   * `src/lib/studio/vazlat-ertesito.test.ts` (5.5, négy állítás), és ott a mutáció a
   * CÉLZOTT sorra vált pirosra — mind a modulra, mind a produkciós bekötésre.
   */

  test('a szerkezeti auto-mentés a DRAFTBA ír — a publikált lap változatlan', async ({ context, page, baseURL, request }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    await expect(elonezetKeret(page).locator('main').first()).toBeVisible({ timeout: 15_000 });

    // A PUBLIKÁLT lap ELŐTTE — a látogató útján kérve, nem a Studión.
    // ⚠ A `<main>` TARTALMA, nem a teljes HTML. MÉRVE 2026-09-27: `next dev` alatt két VÁLTOZATLAN
    // kérés is eltér (`self.__next_r="…"` kérésenkénti azonosító), tehát a bájt-összevetés ELVILEG
    // sem tudott zöldre váltani — a bukása semmit nem mért.
    const tartalom = async () => /<main[\s\S]*?<\/main>/.exec(await (await request.get(`/${LAP}/`)).text())?.[0] ?? '';
    const elotte = await tartalom();
    expect(elotte.length, 'a publikált lapon nincs <main> — az összevetés semmit nem mérne').toBeGreaterThan(200);

    const tipus = await ismetelhetoTipus(page);
    let ujId = '';
    await varjSzerkezetreAKeretben(page, async () => {
      const fel = await page.evaluate((t) => window.itStudio!.blokkFelvesz(t), tipus);
      expect(fel.ok, `a felvétel nem sikerült: ${JSON.stringify(fel)}`).toBe(true);
      ujId = (fel as { ok: true; blokkId: string }).blokkId;
    });

    // A DRAFT látja (a keret a draft-előnézetet tölti) …
    await ujBlokkAKeretbenIrasUtan(page, ujId);

    // … a LÁTOGATÓ viszont NEM. ⚠ Ez a `page-draft` szerződése: a mentés draftba megy, a
    // közzététel emberi gomb. Ha ez elcsúszik, egy félkész szerkezet megy ki a nyilvánosra.
    const utana = await tartalom();
    expect(utana, 'a szerkezeti auto-mentés KIMENT a publikált lapra — a közzététel emberi gomb').toBe(elotte);
  });
});

/*
 * ⚠⚠ MÉRVE ÉLŐN 2026-09-29 (a referencia-bérlő dev-példányán, `?lap=landing&mod=agent`): a keret a lap
 * magasságára nyúlik, a kereten belül a `vh` a KERET magassága — a hős `min-h-[78vh]`-je
 * 39 833 px lett, a tartalom negyvenezer pixel üres háttér alá csúszott. L. `elonezet-vh.ts`.
 */
test.describe('REQ-STUDIO-031: Az előnézetben a vh a virtuális asztali viewporthoz kötött', () => {
  test('a landing hőse egy képernyőnyi, és a keret magassága nem nő mérésről mérésre', async ({
    context,
    page,
    baseURL,
  }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: 'landing', mod: 'agent' }));
    const keret = page.frameLocator('iframe[title="A lap előnézete"]');
    await expect(keret.locator('main')).toBeVisible({ timeout: 15_000 });
    const iframe = page.locator('iframe[title="A lap előnézete"]');
    const magassag = () => iframe.evaluate((el) => parseFloat((el as HTMLIFrameElement).style.height));
    await expect.poll(magassag).not.toBe(900);

    // A hős: a keret első `vh`-s szekciója — a 800 px-es virtuális viewport 88 %-a felett nem lehet.
    const hos = keret.locator('main section').first();
    const hosMagassag = await hos.evaluate((el) => el.getBoundingClientRect().height);
    expect(hosMagassag, 'a hős a keret magasságához nőtt — a vh nincs rögzítve').toBeLessThan(1200);

    // Stabil: két mérés között a keret nem nyúlik tovább.
    const elso = await magassag();
    await page.waitForTimeout(1500);
    expect(await magassag(), 'a keret mérésről mérésre nő — a vh visszacsatol').toBe(elso);
  });
});

/**
 * `studio-ai-guide` 9.1: the guide sent the person from the Cowork pane to the full Studio for the SEO fields. The pane
 * stays in the agent view, so the page's SEO fields are a view of the agent page itself: the top bar's switch, and
 * Claude's `?lap=…&tab=seo&mod=agent` link.
 */
test.describe('REQ-STUDIO-032: The agent view shows the page SEO fields in the pane', () => {
  test('the top-bar switch and the tab=seo link open the SEO fields, and the mode stays agent', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    const seo = page.locator('[data-lap-seo="agent"]');
    await expect(seo, 'the preview first').toBeHidden();

    await page.locator('[data-agent-seo-valto="seo"]').click();
    await expect(seo.locator('[data-seo-mezo="title"]'), 'the SEO title field in the pane').toBeVisible();
    expect(page.url(), 'the address keeps the view and the agent mode').toMatch(/tab=seo/);
    expect(page.url()).toContain('mod=agent');

    await page.locator('[data-agent-seo-valto="elonezet"]').click();
    await expect(seo, 'back to the preview').toBeHidden();
    expect(page.url()).not.toMatch(/tab=seo/);

    await page.goto(studioUrl({ lap: LAP, mod: 'agent', tab: 'seo' }));
    await varjAjtora(page);
    await expect(page.locator('[data-lap-seo="agent"] [data-seo-mezo="description"]'), 'Claude’s link lands on the SEO fields').toBeVisible();
  });
});

/*
 * studio-screen-polish group 1, in the browser (task 3.4): the back control, the header role and the page picker.
 */
const VISSZA = 'Vissza a Studio kezdőlapjára';

test.describe('REQ-STUDIO-POLISH-001: The way back to the Studio is a button with an icon', () => {
  test('the page editor bar: a framed link with a hidden icon, named where it leads, no typed arrow', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    const vissza = page.getByRole('link', { name: VISSZA });
    await expect(vissza).toHaveCount(1);
    await expect(vissza).toHaveText('Studio');
    await expect(vissza).not.toContainText('←');
    await expect(vissza).not.toHaveAttribute('data-variant', 'quiet');
    await expect(vissza.locator('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(await vissza.getAttribute('href')).toContain('mod=agent');
  });

  test('only where there is somewhere to go back from: none on the home, one on an article', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl());
    await expect(page.locator('[data-studio-lapvalaszto]').first()).toBeAttached();
    await expect(page.getByRole('link', { name: VISSZA }), 'the Studio home has nowhere to go back from').toHaveCount(0);

    await page.goto(studioUrl({ cikk: 'elso-cikk' }));
    await expect(page.locator('[data-cikk-nezet]')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('link', { name: VISSZA }), 'an open article shows exactly one back control').toHaveCount(1);
  });

  test('unsaved input on the way back: opening the page again offers the stored draft', async ({ context, page, baseURL }) => {
    // The full view's Aktuális Tartalom tab: the offer lives in the field tree, which the agent view keeps hidden
    // (the agent view shows the preview only), so the person sees the offer here.
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, tab: 'lapok' }));
    await varjAjtora(page);
    const mezo = elsoMezo(await ajtoAllapot(page));
    const v = await page.evaluate(({ id, ut }) => window.itStudio!.mezoIr(id, ut, 'E2E: mentetlen bevitel'), { id: mezo.blokkId, ut: mezo.ut });
    expect(v.ok, `the field write failed: ${JSON.stringify(v)}`).toBe(true);
    expect((await ajtoAllapot(page)).mentetlen).toBe(true);

    await page.getByRole('link', { name: VISSZA }).click();
    await expect(page.locator('[data-studio-lapvalaszto]').first()).toBeAttached({ timeout: 15_000 });
    await expect(page.getByRole('link', { name: VISSZA })).toHaveCount(0);

    await page.goto(studioUrl({ lap: LAP, tab: 'lapok' }));
    await varjAjtora(page);
    await expect(page.locator('[data-helyi-draft-ajanlat]'), 'the stored draft of the unsaved input is not offered').toBeVisible({ timeout: 15_000 });
  });

  test('agent view: an edit in the preview, back, return: the offer is visible and restoring brings the edit back', async ({ context, page, baseURL }) => {
    // studio-screen-polish 1.8: the offer sits outside the field tree the agent view hides.
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    const mezo = elsoMezo(await ajtoAllapot(page));
    const szoveg = 'E2E: mentetlen bevitel az agent-nézetben';
    const v = await page.evaluate(({ id, ut, ertek }) => window.itStudio!.mezoIr(id, ut, ertek), { id: mezo.blokkId, ut: mezo.ut, ertek: szoveg });
    expect(v.ok, `the field write failed: ${JSON.stringify(v)}`).toBe(true);
    expect((await ajtoAllapot(page)).mentetlen).toBe(true);

    await page.getByRole('link', { name: VISSZA }).click();
    await expect(page.getByRole('link', { name: VISSZA })).toHaveCount(0, { timeout: 15_000 });

    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    const ajanlat = page.locator('[data-helyi-draft-ajanlat]');
    await expect(ajanlat, 'the agent view does not show the stored-draft offer').toBeVisible({ timeout: 15_000 });
    await expect(ajanlat, 'one offer per screen').toHaveCount(1);
    await ajanlat.getByRole('button', { name: 'Visszatöltöm' }).click();
    await expect(ajanlat).toHaveCount(0);
    await expect.poll(() => mezoErtek(page, mezo.blokkId, mezo.ut), { timeout: 10_000 }).toBe(szoveg);
    expect((await ajtoAllapot(page)).mentetlen).toBe(true);
  });
});

test.describe('REQ-STUDIO-POLISH-002: The Studio header names no capability', () => {
  test('signed in as a publisher, the header reads the role in words', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: 'dev-publikalo', baseURL: baseURL! });
    await page.goto(studioUrl());
    const sor = page.locator('p', { hasText: 'szerepkör:' }).first();
    await expect(sor).toContainText('szerepkör: publikáló');
    // the role word itself, not the key (the invented e-mail address on the same line carries the key's letters)
    await expect(sor.locator('strong').last()).toHaveText('publikáló');
    await expect(sor).not.toContainText('content.');
  });
});

test.describe('REQ-STUDIO-POLISH-003: The page picker names pages by title', () => {
  test('a page by its title with the address under it, opening on the tab it was picked from', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const ut = 'szolgaltatasok/minta';
    await page.goto(studioUrl());
    await page.getByRole('tab', { name: 'SEO' }).click();
    const link = page.locator(`a[data-studio-lapvalaszto-ut="${ut}"]`).filter({ visible: true }).first();
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', /tab=seo/);
    const cim = (await link.innerText()).trim();
    expect(cim, 'the picker names the page by its address, not its title').not.toBe(`/${ut}`);
    expect(cim.length).toBeGreaterThan(0);
    const sor = link.locator('xpath=ancestor::li[1]');
    await expect(sor.getByText(`/${ut}`, { exact: true })).toBeVisible();

    await link.click();
    await varjAjtora(page);
    expect((await ajtoAllapot(page)).lap).toBe(ut);
    await expect(page.getByRole('tab', { name: 'SEO' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('h2[data-studio-content]').first(), 'the page heading names the page by the same title').toHaveText(cim);
  });
});
