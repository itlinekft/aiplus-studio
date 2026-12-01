import { expect, test } from '@playwright/test';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { signBody } from '../../src/lib/content-store/tar-webhook.ts';
import { proba } from './helpers/berlo.ts';
import { tarPush } from './helpers/tar-push.ts';

/**
 * A TÁR-ROUTE ÉLŐBEN — `store-page-catch-all` 6.1 (AC-4, AC-5, AC-6, AC-7, AC-11).
 *
 * Egy build UTÁN a tárba írt lap deploy nélkül renderel; visszavonva — a webhook aláírt push-a
 * után — 404, és kiesik a sitemapből. L. `playwright.store-pages.config.ts` az előfeltételekhez.
 */
const DIR = process.env.STORE_E2E_DIR ?? '';
const TITOK = process.env.STORE_E2E_WEBHOOK_SECRET ?? '';
const UT = 'e2e-tarlap';
const FAJL = join(DIR, 'pages', `${UT}.hu.json`);
const CIKK = 'e2e-tarcikk';
const CIKK_FAJL = join(DIR, 'articles', `${CIKK}.json`);
const GYIK = 'e2e-gyik';
const GYIK_FAJL = join(DIR, 'pages', `${GYIK}.hu.json`);
// first-run-in-desktop D2: a store that is not `elo` answers every public path with the construction page (200), so
// these tests run on a live site and put the store's own state back at the end.
const OLDAL = join(DIR, 'oldal.json');
const OLDAL_EREDETI = DIR !== '' && existsSync(OLDAL) ? readFileSync(OLDAL) : null;

function ir(extra: object) {
  const minta = JSON.parse(readFileSync(join(DIR, 'pages', `${proba.tarLap}.hu.json`), 'utf8'));
  writeFileSync(FAJL, JSON.stringify({ ...minta, path: UT, ...extra }, null, 2));
}

async function push(
  request: import('@playwright/test').APIRequestContext,
  fajl = `content/pages/${UT}.hu.json`,
  vartUt = `/hu/${UT}`,
) {
  const body = new TextEncoder().encode(JSON.stringify({ commits: [{ added: [], removed: [], modified: [fajl] }] }));
  const v = await request.post('/api/cms/revalidate/', {
    data: Buffer.from(body),
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': signBody(body, TITOK) },
  });
  expect(v.status()).toBe(200);
  // a page file refreshes everything by design (`tar-webhook.ts` pushUtak: `pages/` has no branch of its own since the
  // draft layer); an article push names its path
  const valasz = (await v.json()) as { minden?: boolean; utak?: string[] };
  if (valasz.minden !== true) expect(valasz.utak).toContain(vartUt);
}

// ⚠ A `playwright.studio.config.ts` (`**/*.spec.ts`) is felszedi ezt a fájlt, a saját env-je
// nélkül. Ott KIHAGYÁS; a saját configja a hiányzó env-re maga dob, tehát ott nem lesz néma zöld.
test.skip(DIR === '' || TITOK === '' || !process.env.STORE_E2E_URL, 'csak a playwright.store-pages.config.ts alatt — l. annak fejlécét');
test.beforeAll(async ({ request }) => {
  writeFileSync(OLDAL, `${JSON.stringify({ v: 1, allapot: 'elo' })}\n`);
  expect((await tarPush(request, TITOK, ['content/oldal.json'])).minden).toBe(true);
});
test.afterAll(async ({ request }) => {
  if (DIR !== '') {
    if (OLDAL_EREDETI === null) rmSync(OLDAL, { force: true });
    else writeFileSync(OLDAL, OLDAL_EREDETI);
    await tarPush(request, TITOK, ['content/oldal.json']);
    rmSync(FAJL, { force: true });
    rmSync(CIKK_FAJL, { force: true });
    rmSync(GYIK_FAJL, { force: true });
  }
});

test.describe('REQ-STORE-001: Új tárbeli lap deploy nélkül elérhető, visszavonva eltűnik', () => {
  test('build után írt lap 200 → visszavonás + webhook → 404 és kiesik a sitemapből', async ({ request }) => {
    rmSync(FAJL, { force: true });
    expect((await request.get(`/${UT}/`)).status()).toBe(404);

    ir({ header: { ...JSON.parse(readFileSync(join(DIR, 'pages', `${proba.tarLap}.hu.json`), 'utf8')).header, title: 'E2E tárlap' } });
    await push(request);
    const elo = await request.get(`/${UT}/`);
    expect(elo.status()).toBe(200);
    expect(await elo.text()).toContain('E2E tárlap');
    expect(await (await request.get('/sitemap.xml')).text()).toContain(`/${UT}/`);

    ir({ publishAt: null });
    await push(request);
    expect((await request.get(`/${UT}/`)).status()).toBe(404);
    expect(await (await request.get('/sitemap.xml')).text()).not.toContain(`/${UT}/`);
  });

  // AC-5: a cikk-route `dynamicParams`-a sem tiltja a build után publikált cikket (3.2).
  test('build után draftként írt cikk 404 → publikálás + webhook → 200', async ({ request }) => {
    const minta = JSON.parse(readFileSync(join(DIR, 'articles', `${proba.cikk}.json`), 'utf8'));
    const cikk = (publishAt: string | null) =>
      writeFileSync(CIKK_FAJL, JSON.stringify({ ...minta, slug: CIKK, title: 'E2E tárcikk', publishAt }, null, 2));

    cikk(null);
    await push(request, `content/articles/${CIKK}.json`, `/articles/${CIKK}.html`);
    expect((await request.get(`/articles/${CIKK}.html`)).status()).toBe(404);

    cikk('2026-01-01T00:00:00.000Z');
    await push(request, `content/articles/${CIKK}.json`, `/articles/${CIKK}.html`);
    const elo = await request.get(`/articles/${CIKK}.html`);
    expect(elo.status()).toBe(200);
    expect(await elo.text()).toContain('E2E tárcikk');
  });

  test('a nem létező út lokalizált 404, nem 500', async ({ request }) => {
    const v = await request.get('/nincs-ilyen-tarlap/');
    expect(v.status()).toBe(404);
  });
});

/**
 * `kereshetoseg-skill` D5 on the live chain: a published page with a core `landing-faq` block carries one FAQPage whose
 * questions and answers are the visible text, word for word; the same page without the block carries none. The page is
 * an `l1-landing` store page at a test path, so the theme's own `solution-faq` FAQPage (D5) cannot mix in.
 */
test.describe('REQ-FIND-004: FAQPage JSON-LD only from a visible FAQ block, word for word', () => {
  const tetelek = [
    { key: 'e2e-1', q: 'Mennyi idő alatt készül el az oldal?', a: 'Általában két hét, a tartalom beérkezése után.' },
    { key: 'e2e-2', q: 'Kell hozzá saját tárhely?', a: 'Nem, a tárhely a szolgáltatás része.' },
    { key: 'e2e-3', q: 'Hogyan kérhetek ajánlatot?', a: 'Írjon nekünk [a kapcsolati lapon](/kapcsolat) vagy hívjon.' },
  ];
  const lathato = (a: string) => a.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  // the store's own landing document (template, allow list, seo shape), moved to the test path with its blocks replaced
  const landing = () => JSON.parse(readFileSync(join(DIR, 'pages', 'landing.hu.json'), 'utf8')) as { blocks: { type: string }[] };
  const hos = () => landing().blocks.find((b) => b.type === 'landing-hero')!;
  const gyikLap = (blocks: object[]) => writeFileSync(GYIK_FAJL, JSON.stringify({ ...landing(), path: GYIK, blocks }, null, 2));
  const ldObjektumok = (html: string) =>
    [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]!) as Record<string, unknown>);
  const dekod = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');

  test('three items → one FAQPage with three Questions equal to the visible text', async ({ request }) => {
    gyikLap([hos(), { id: 'e2e-gyik', type: 'landing-faq', props: { heading: 'Gyakori kérdések', items: tetelek } }]);
    await push(request, `content/pages/${GYIK}.hu.json`, `/hu/${GYIK}`);
    const v = await request.get(`/${GYIK}/`);
    expect(v.status()).toBe(200);
    const html = await v.text();
    const faq = ldObjektumok(html).filter((o) => o['@type'] === 'FAQPage');
    expect(faq).toHaveLength(1);
    const kerdesek = faq[0]!.mainEntity as { '@type': string; name: string; acceptedAnswer: { text: string } }[];
    expect(kerdesek.map((k) => [k['@type'], k.name, k.acceptedAnswer.text])).toEqual(tetelek.map((t) => ['Question', t.q, lathato(t.a)]));
    // the schema restates what the reader sees: every question and visible answer is in the rendered page
    const szoveg = dekod(html.replace(/<script[^>]*>.*?<\/script>/gs, '').replace(/<[^>]+>/g, ''));
    for (const t of tetelek) {
      expect(szoveg).toContain(t.q);
      expect(szoveg).toContain(lathato(t.a));
    }
  });

  test('the same page without the FAQ block carries no FAQPage', async ({ request }) => {
    gyikLap([hos()]);
    await push(request, `content/pages/${GYIK}.hu.json`, `/hu/${GYIK}`);
    const v = await request.get(`/${GYIK}/`);
    expect(v.status()).toBe(200);
    expect(ldObjektumok(await v.text()).filter((o) => o['@type'] === 'FAQPage')).toHaveLength(0);
  });
});
