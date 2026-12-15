import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { routing } from '../../src/i18n/routing.ts';
import { proba } from './helpers/berlo.ts';
import { beleptet, studioUrl } from './helpers/studio.ts';
import { konzolKerdes, konzolKulcspar } from './helpers/konzol.ts';
import { tarPush } from './helpers/tar-push.ts';
import { berlo } from '../../src/tenant/index.ts';

/**
 * THE CONSTRUCTION GATE — `first-run-in-desktop` 2.3 (spec: „A new tenant's public site shows a construction page
 * until go-live"). One store, two built instances: the public host (no STUDIO_ENABLED) and the Studio host. The test
 * switches `oldal.json` with a signed push, the way a content-repo write reaches a deployment.
 * L. `playwright.oldal-kapu.config.ts` for the prerequisites.
 */
const DIR = process.env.OLDAL_E2E_DIR ?? '';
const TITOK = process.env.OLDAL_E2E_WEBHOOK_SECRET ?? '';
const STUDIO = process.env.OLDAL_E2E_STUDIO_URL ?? '';
const KONZOL_KID = process.env.OLDAL_E2E_KONZOL_KID ?? '';
const KONZOL_PEM = process.env.OLDAL_E2E_KONZOL_PEM_FILE ? readFileSync(process.env.OLDAL_E2E_KONZOL_PEM_FILE, 'utf8') : '';
const FAJL = join(DIR, 'oldal.json');
const EREDETI = DIR !== '' && existsSync(FAJL) ? readFileSync(FAJL) : null;
const CEG = join(DIR, 'ceg.json');
const CEG_EREDETI = DIR !== '' && existsSync(CEG) ? readFileSync(CEG) : null;
const KAPCSOLAT = { telefon: '+36 1 555 0100', email: 'e2e@kavezo.example' };
const SZERKESZTOK = join(DIR, 'editors.json');
const SZERKESZTOK_EREDETI = DIR !== '' && existsSync(SZERKESZTOK) ? readFileSync(SZERKESZTOK) : null;
// design-import-complete 2.3/2.5: the site frame's two layers; the test removes both at the end.
const KERET = join(DIR, 'oldal-keret.hu.json');
const KERET_DRAFT = join(DIR, 'oldal-keret-draft.hu.json');
// design-import-complete 3.2/3.3: the menu and the design's menu proposal; the test restores both at the end.
const NAV = (l: string) => join(DIR, `nav.${l}.json`);
const NAV_EREDETI = new Map(DIR === '' ? [] : routing.locales.map((l) => [l, readFileSync(NAV(l))] as const));
const JAVASLAT = (l: string) => join(DIR, 'design', `menu-javaslat.${l}.json`);
const szerkeszto = (id: string, role: string) => ({ id, kind: 'human', email: `${id}@kavezo.example`, displayName: id, role, status: 'active', tokenVersion: 1, secrets: [] });

// The studio config (`**/*.spec.ts`) picks this file up too, without its env: there it is SKIPPED; its own config
// throws on the missing env, so it never passes silently.
test.skip(DIR === '' || TITOK === '' || STUDIO === '' || !process.env.OLDAL_E2E_URL, 'csak a playwright.oldal-kapu.config.ts alatt — l. annak fejlécét');

async function allapot(request: APIRequestContext, baseURL: string, mire: 'epul' | 'elo') {
  writeFileSync(FAJL, `${JSON.stringify({ v: 1, allapot: mire })}\n`);
  writeFileSync(CEG, `${JSON.stringify({ v: 1, ...KAPCSOLAT })}\n`);
  for (const b of [baseURL, STUDIO]) expect((await tarPush(request, TITOK, ['content/oldal.json', 'content/ceg.json'], b)).minden).toBe(true);
}

async function epulLap(page: Page, ut: string) {
  const v = await page.goto(ut);
  expect(v?.status(), ut).toBe(200);
  await expect(page.locator('[data-epul-lap]'), ut).toBeVisible();
  await expect(page.locator('meta[name="robots"]'), ut).toHaveAttribute('content', /noindex/);
  await expect(page.locator('script[type="application/ld+json"]'), ut).toHaveCount(0);
  expect(await page.content(), `${ut}: a sample value in the HTML`).not.toMatch(/MINTA:|SAMPLE:/);
}

const TARLAP_UT = `/${proba.tarLap.replaceAll('__', '/')}/`;
const NYILVANOS_UTAK = ['/', TARLAP_UT, '/e2e-nincs-ilyen-lap/', ...(routing.locales.includes('en' as never) ? ['/en/'] : [])];

test.afterAll(async ({ request, baseURL }) => {
  if (DIR === '') return;
  if (EREDETI === null) rmSync(FAJL, { force: true });
  else writeFileSync(FAJL, EREDETI);
  if (CEG_EREDETI === null) rmSync(CEG, { force: true });
  else writeFileSync(CEG, CEG_EREDETI);
  if (SZERKESZTOK_EREDETI === null) rmSync(SZERKESZTOK, { force: true });
  else writeFileSync(SZERKESZTOK, SZERKESZTOK_EREDETI);
  rmSync(KERET, { force: true });
  rmSync(KERET_DRAFT, { force: true });
  for (const [l, b] of NAV_EREDETI) writeFileSync(NAV(l), b);
  for (const l of routing.locales) rmSync(JAVASLAT(l), { force: true });
  for (const b of [baseURL!, STUDIO]) await tarPush(request, TITOK, ['content/oldal.json', 'content/ceg.json', 'content/oldal-keret.hu.json', 'content/nav.hu.json'], b);
});

test.describe.serial('the construction gate', () => {
  test('REQ-OLDAL-001: épül állapotban a nyilvános hoszt minden lapja az „épül" oldal', async ({ page, request, baseURL }) => {
    await allapot(request, baseURL!, 'epul');
    for (const ut of NYILVANOS_UTAK) await epulLap(page, ut);
    // the contact lines come from ceg.json only (3.1)
    await page.goto('/');
    await expect(page.locator('[data-epul-kapcsolat]')).toContainText(KAPCSOLAT.telefon);
    await expect(page.locator(`[data-epul-kapcsolat] a[href="mailto:${KAPCSOLAT.email}"]`)).toBeVisible();

    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap.match(/<url>/g) ?? []).toHaveLength(0);
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).not.toMatch(/^sitemap:/im);
    expect(robots, 'crawling stays open so the noindex is seen').not.toMatch(/^Disallow: \/$/m);
    const llms = await (await request.get('/llms.txt')).text();
    expect(llms.split('\n')[0]).toMatch(/^# /);
    expect(llms).not.toMatch(/MINTA:|SAMPLE:|\/mcp/);
  });

  test('REQ-OLDAL-002: a Studio-hoszt közben a valódi lapokat mutatja', async ({ page }) => {
    for (const ut of ['/', TARLAP_UT]) {
      const v = await page.goto(`${STUDIO}${ut}`);
      expect(v?.status(), ut).toBe(200);
      await expect(page.locator('[data-epul-lap]'), ut).toHaveCount(0);
      await expect(page.locator('main'), ut).toBeVisible();
    }
  });

  test('REQ-OLDAL-004: az Indulás fül megmutatja, mi blokkol, és csak publikáló szerepnek ad gombot', async ({ browser }) => {
    writeFileSync(SZERKESZTOK, JSON.stringify({ schema: 1, editors: [szerkeszto('e2e-publikalo', 'publikalo'), szerkeszto('e2e-szerkeszto', 'szerkeszto')] }, null, 2));
    // the sample tenant's descriptor renders „MINTA:" company values and its landing holds sample text: the button stays off
    const pub = await browser.newContext();
    await beleptet(pub, { editorId: 'e2e-publikalo', baseURL: STUDIO });
    const p = await pub.newPage();
    expect((await p.goto(`${STUDIO}${studioUrl({ tab: 'indulas' })}`))?.status()).toBe(200);
    const panel = p.locator('[data-indulas]');
    await expect(panel).toHaveAttribute('data-allapot', 'epul');
    await expect(panel.locator('[data-indulas-pont="minta_cegadatban"]')).toBeVisible();
    await expect(panel.locator('[data-elesites-gomb]')).toBeDisabled();
    await expect(panel).not.toContainText('közzétételi joggal');
    // 5.2: before the first connection the Studio home points to Claude Desktop …
    await expect(panel.locator('[data-elso-kapcsolat]')).toHaveAttribute('data-elso-kapcsolat', '');
    await p.goto(`${STUDIO}${studioUrl()}`);
    await expect(p.locator('[data-desktop-mutato]')).toBeVisible();
    // … and once the stamp is there, the pointer goes and the tab says Claude has connected
    writeFileSync(FAJL, `${JSON.stringify({ v: 1, allapot: 'epul', elsoKapcsolat: '2026-10-28T08:00:00.000Z' })}\n`);
    await p.goto(`${STUDIO}${studioUrl()}`);
    await expect(p.locator('[data-desktop-mutato]')).toHaveCount(0);
    await p.goto(`${STUDIO}${studioUrl({ tab: 'indulas' })}`);
    await expect(p.locator('[data-indulas]')).toContainText('csatlakozott');
    await pub.close();

    const szerk = await browser.newContext();
    await beleptet(szerk, { editorId: 'e2e-szerkeszto', baseURL: STUDIO });
    const s = await szerk.newPage();
    await s.goto(`${STUDIO}${studioUrl({ tab: 'indulas' })}`);
    await expect(s.locator('[data-indulas]')).toContainText('közzétételi joggal');
    await expect(s.locator('[data-elesites-gomb]')).toBeDisabled();
    await szerk.close();
  });

  test('REQ-OLDAL-005: a Cégadatok fülön mentett telefon és e-mail az „épül" oldalon megjelenik', async ({ browser, page, request, baseURL }) => {
    rmSync(CEG, { force: true });
    const ctx = await browser.newContext();
    await beleptet(ctx, { editorId: 'e2e-publikalo', baseURL: STUDIO });
    const s = await ctx.newPage();
    await s.goto(`${STUDIO}${studioUrl({ tab: 'ceg' })}`);
    await s.locator('[data-ceg-mezo="telefon"]').fill('+36 1 555 0199');
    await s.locator('[data-ceg-mezo="email"]').fill('panel@kavezo.example');
    await s.locator('[data-ceg-mentes]').click();
    await expect(s.locator('[data-ceg-panel] [role="status"]')).toHaveText('Mentve.');
    expect(JSON.parse(readFileSync(CEG, 'utf8'))).toMatchObject({ v: 1, telefon: '+36 1 555 0199', email: 'panel@kavezo.example' });
    // a refused value: named, not echoed, nothing written
    await s.locator('[data-ceg-mezo="email"]').fill('nem-email-cim');
    await s.locator('[data-ceg-mentes]').click();
    await expect(s.locator('[data-ceg-panel] [role="status"]')).toContainText(/e-?mail/i);
    await expect(s.locator('[data-ceg-panel] [role="status"]')).not.toContainText('nem-email-cim');
    expect(JSON.parse(readFileSync(CEG, 'utf8')).email).toBe('panel@kavezo.example');
    await ctx.close();

    await tarPush(request, TITOK, ['content/ceg.json'], baseURL!);
    await page.goto('/');
    await expect(page.locator('[data-epul-kapcsolat]')).toContainText('+36 1 555 0199');
  });

  test('REQ-OLDAL-003: az élesítés után egy újravalidálással a valódi lapok nyilvánosak', async ({ page, request, baseURL }) => {
    await allapot(request, baseURL!, 'elo');
    for (const ut of NYILVANOS_UTAK.filter((u) => u !== '/e2e-nincs-ilyen-lap/')) {
      const v = await page.goto(ut);
      expect(v?.status(), ut).toBe(200);
      await expect(page.locator('[data-epul-lap]'), ut).toHaveCount(0);
    }
    expect((await page.goto('/e2e-nincs-ilyen-lap/'))?.status()).toBe(404);
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect((sitemap.match(/<url>/g) ?? []).length).toBeGreaterThan(0);
  });

  const LEIRAS = { hu: 'Kávépörkölő Kecskeméten, kávézóknak.', en: 'A coffee roaster in Kecskemét, for cafés.' };
  test('REQ-OLDAL-006: a live site shows ceg.json, not the descriptor: header, contact section, footer, JSON-LD and llms.txt', async ({ page, request, baseURL }) => {
    await allapot(request, baseURL!, 'elo');
    writeFileSync(CEG, `${JSON.stringify({ v: 1, ...KAPCSOLAT, adoszam: '12345678-1-42', terulet: ['Kecskemét', 'Szeged'], leiras: LEIRAS })}\n`);
    expect((await tarPush(request, TITOK, ['content/ceg.json'], baseURL!)).minden).toBe(true);
    await page.goto('/');
    const lab = page.locator('footer');
    await expect(lab).toContainText(KAPCSOLAT.telefon);
    await expect(lab).toContainText('12345678-1-42');
    await expect(lab).toContainText('Kecskemét, Szeged');
    await expect(lab).toContainText(LEIRAS.hu);
    await expect(lab).not.toContainText('MINTA:');
    // the header bar (shown from lg up) and the contact section read the same seam (D4a; merge of 2026-10-30)
    await expect(page.locator('header')).toContainText(KAPCSOLAT.telefon);
    const kapcsolat = page.locator('#kapcsolat');
    await expect(kapcsolat).toContainText(KAPCSOLAT.telefon);
    await expect(kapcsolat).toContainText('12345678-1-42');
    await expect(kapcsolat).toContainText('Kecskemét · Szeged');
    const ld =JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent()) ?? '{}');
    expect(ld).toMatchObject({ telephone: KAPCSOLAT.telefon, taxID: '12345678-1-42' });
    expect(ld.areaServed.map((x: { name: string }) => x.name)).toEqual(['Kecskemét', 'Szeged', 'Hungary']);
    // llms.txt is ISR (revalidate 600): the push webhook's revalidatePath is what makes it fresh here
    const llms = await (await request.get('/llms.txt')).text();
    expect(llms).toContain(`Telefon / Phone: ${KAPCSOLAT.telefon}`);
    expect(llms).toContain(`> ${LEIRAS.hu}`);
  });

  const SAV = 'Független tájékoztató oldal, nem hivatalos felület.';
  const LABLEC = 'A Kávézó Kft. saját oldala, e2e keret-szöveg.';
  const BEVEZETO = 'Hívjon, és két napon belül visszajelzünk az ajánlattal.';
  test('REQ-KERET-001: the Keret tab saves a draft the live site ignores; after the person publishes, the header, footer and contact section show it', async ({ browser, page, request, baseURL }) => {
    await allapot(request, baseURL!, 'elo');
    writeFileSync(CEG, `${JSON.stringify({ v: 1, ...KAPCSOLAT, terulet: ['Kecskemét', 'Szeged'], leiras: LEIRAS })}\n`);
    rmSync(KERET, { force: true });
    rmSync(KERET_DRAFT, { force: true });
    for (const b of [baseURL!, STUDIO]) await tarPush(request, TITOK, ['content/ceg.json', 'content/oldal-keret.hu.json'], b);

    // no frame: no bar, the catalogue's description in the footer (2.5: renders as before)
    await page.goto('/');
    await expect(page.locator('[data-savbar]')).toHaveCount(0);
    await expect(page.locator('footer')).toContainText(LEIRAS.hu);
    await expect(page.locator('#kapcsolat [data-keret]')).toHaveCount(0);

    const ctx = await browser.newContext();
    await beleptet(ctx, { editorId: 'e2e-publikalo', baseURL: STUDIO });
    const s = await ctx.newPage();
    await s.goto(`${STUDIO}${studioUrl({ tab: 'keret' })}`);
    const panel = s.locator('[data-keret-panel]');
    const hu = panel.locator('[data-keret-nyelv="hu"]');
    await hu.locator('[data-keret-mezo="savbar.szoveg"]').fill(SAV);
    await hu.locator('[data-keret-mezo="savbar.link.cimke"]').fill('Kapcsolat');
    await hu.locator('[data-keret-mezo="savbar.link.href"]').fill('/#kapcsolat');
    await hu.locator('[data-keret-mezo="lablec.szoveg"]').fill(LABLEC);
    await hu.locator('[data-keret-uj-link="lablec.linkek"]').click();
    await hu.locator('[data-keret-mezo="lablec.linkek.0.cimke"]').fill('Testvéroldal');
    await hu.locator('[data-keret-mezo="lablec.linkek.0.href"]').fill('https://testver.example/');
    await hu.locator('[data-keret-mezo="kapcsolat.bevezeto"]').fill(BEVEZETO);
    await hu.locator('[data-keret-mentes]').click();
    await expect(hu.locator('[role="status"]')).toHaveText('A piszkozatba mentve. Az élő oldal a publikálásig nem változik.');
    expect(existsSync(KERET_DRAFT)).toBe(true);
    expect(existsSync(KERET)).toBe(false);

    // a draft never reaches the live site
    expect((await tarPush(request, TITOK, ['content/oldal-keret-draft.hu.json'], baseURL!)).revalidated).toBe(true);
    await page.goto('/');
    await expect(page.locator('[data-savbar]')).toHaveCount(0);
    await expect(page.locator('footer')).not.toContainText(LABLEC);

    // the person publishes: draft → published, in one commit
    await expect(panel.locator('[data-keret-publikalas]')).toBeEnabled();
    await panel.locator('[data-keret-publikalas]').click();
    await expect(panel.locator('[data-keret-allapot]')).toHaveText('Publikálva, nincs piszkozat.');
    expect(existsSync(KERET)).toBe(true);
    expect(existsSync(KERET_DRAFT)).toBe(false);
    await ctx.close();

    expect((await tarPush(request, TITOK, ['content/oldal-keret.hu.json', 'content/oldal-keret-draft.hu.json'], baseURL!)).revalidated).toBe(true);
    await page.goto('/');
    const sav = page.locator('header [data-savbar="lathato"]');
    await expect(sav).toContainText(SAV);
    await expect(sav.getByRole('link', { name: 'Kapcsolat' })).toHaveAttribute('href', '/#kapcsolat');
    // the in-flow copy holds the bar's place and is hidden from assistive tech
    await expect(page.locator('[data-savbar="hely"]')).toHaveAttribute('aria-hidden', 'true');
    const lab = page.locator('footer');
    await expect(lab).toContainText(LABLEC);
    await expect(lab).not.toContainText(LEIRAS.hu);
    await expect(lab.getByRole('link', { name: 'Testvéroldal' })).toHaveAttribute('href', 'https://testver.example/');
    // the published paragraph replaces the service-area sentences; the area list stays
    const kapcsolat = page.locator('#kapcsolat');
    await expect(kapcsolat.locator('[data-keret="kapcsolat.bevezeto"]')).toHaveText(BEVEZETO);
    await expect(kapcsolat).toContainText('Kecskemét · Szeged');
  });

  test('REQ-MENU-JAVASLAT-001: the design\'s menu proposal is not live until the person takes it over and saves; a section entry scrolls to its block', async ({ browser, page, request, baseURL }) => {
    await allapot(request, baseURL!, 'elo');
    const CIMKE = 'Kapcsolat E2E';
    mkdirSync(join(DIR, 'design'), { recursive: true });
    for (const l of routing.locales) writeFileSync(JAVASLAT(l), `${JSON.stringify({ entries: [{ href: '/#contact', label: l === 'hu' ? CIMKE : 'Contact E2E', order: 1 }] })}\n`);
    for (const b of [baseURL!, STUDIO]) await tarPush(request, TITOK, routing.locales.map((l) => `content/design/menu-javaslat.${l}.json`), b);

    // ignored: the live menu is unchanged
    await page.goto('/');
    await expect(page.locator('header nav').first()).not.toContainText(CIMKE);

    const ctx = await browser.newContext();
    await beleptet(ctx, { editorId: 'e2e-publikalo', baseURL: STUDIO });
    const s = await ctx.newPage();
    await s.goto(`${STUDIO}${studioUrl({ tab: 'menu' })}`);
    const doboz = s.locator('[data-menu-javaslat]');
    await expect(doboz).toContainText(CIMKE);
    await doboz.locator('[data-menu-javaslat-atvetel]').click();
    await s.getByRole('button', { name: 'Menü mentése' }).click();
    await expect.poll(() => JSON.parse(readFileSync(NAV('hu'), 'utf8')).entries.map((e: { href?: string }) => e.href)).toEqual(['/#contact']);
    expect(JSON.parse(readFileSync(JAVASLAT('hu'), 'utf8')).alkalmazva).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    // applied: the live header shows the proposal's entry, pointing at the contact block
    expect((await tarPush(request, TITOK, ['content/nav.hu.json', 'content/design/menu-javaslat.hu.json'], baseURL!)).revalidated).toBe(true);
    await page.goto('/');
    await expect(page.locator('header').getByRole('link', { name: CIMKE }).first()).toHaveAttribute('href', '/#contact');
    // the anchor target: the contact block's marker, right before its section
    await expect(page.locator('[data-blokk-horgony]#contact')).toHaveCount(1);

    // 3.2: a section whose block is not on the published page — left out live, marked in the editor
    const nav = JSON.parse(readFileSync(NAV('hu'), 'utf8'));
    nav.entries.push({ href: '/#nincs-ilyen-blokk', label: 'Sehova E2E', order: 2 });
    writeFileSync(NAV('hu'), `${JSON.stringify(nav)}\n`);
    for (const b of [baseURL!, STUDIO]) await tarPush(request, TITOK, ['content/nav.hu.json'], b);
    await page.goto('/');
    await expect(page.locator('header')).not.toContainText('Sehova E2E');
    await expect(page.locator('header').getByRole('link', { name: CIMKE }).first()).toBeVisible();
    await s.goto(`${STUDIO}${studioUrl({ tab: 'menu' })}`);
    await expect(s.locator('[data-menu-sehova="/#nincs-ilyen-blokk"]')).toHaveText('sehova nem mutat');
    await ctx.close();
  });

  test('REQ-OLDAL-007: the console\'s signed status call: the Studio answers the three values; a foreign key, another tenant and the public host do not', async ({ request, baseURL }) => {
    writeFileSync(FAJL, `${JSON.stringify({ v: 1, allapot: 'elo', elesitve: '2026-10-28T09:00:00.000Z', elsoKapcsolat: '2026-10-27T20:00:00.000Z' })}\n`);
    expect((await tarPush(request, TITOK, ['content/oldal.json'], STUDIO)).minden).toBe(true);
    const ut = '/api/studio/oldal-allapot/';
    const kuld = (base: string, body: string) => request.post(`${base}${ut}`, { data: body, headers: { 'content-type': 'application/json' } });
    const ok = await kuld(STUDIO, konzolKerdes(berlo.azonossag.id, KONZOL_KID, KONZOL_PEM));
    expect(ok.status()).toBe(200);
    expect(await ok.json()).toEqual({ allapot: 'elo', elesitve: '2026-10-28T09:00:00.000Z', elsoKapcsolat: '2026-10-27T20:00:00.000Z' });
    const idegen = konzolKulcspar(KONZOL_KID);
    expect((await kuld(STUDIO, konzolKerdes(berlo.azonossag.id, KONZOL_KID, idegen.pem))).status()).toBe(401);
    expect((await kuld(STUDIO, konzolKerdes('masik-berlo', KONZOL_KID, KONZOL_PEM))).status()).toBe(400);
    expect((await kuld(STUDIO, konzolKerdes(berlo.azonossag.id, KONZOL_KID, KONZOL_PEM, new Date(Date.now() - 10 * 60_000)))).status()).toBe(400);
    expect((await request.get(`${STUDIO}${ut}`)).status()).toBe(405);
    // the public host has no Studio: the route does not exist there
    expect((await kuld(baseURL!, konzolKerdes(berlo.azonossag.id, KONZOL_KID, KONZOL_PEM))).status()).toBe(404);
  });
});
