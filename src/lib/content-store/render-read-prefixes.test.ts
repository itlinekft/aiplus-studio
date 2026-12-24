import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';

import { aiBemenetGyujt } from '../ai-keszultseg/gyujtes.ts';
import { readArchivedPagePaths, readDocument, resolveEditorPage } from '../blocks/read.ts';
import { listArchivedArticleRows } from '../cms/article-lifecycle.ts';
import { readArticle, readArticleForEdit, readArticleSlugs } from '../cms/article-read.ts';
import { jobFindings } from '../design-munka/findings-answer.ts';
import type { DesignMunka } from '../design-munka/munka.ts';
import { designMunkak } from '../design-munka/tar.ts';
import { INTEGRATIONS_KEY } from '../integrations/document.ts';
import { readKereso } from '../kereso-konzol/beallitas.ts';
import { markaPanelAdat } from '../marka/tar.ts';
import { menuEloSzuro } from '../nav/elo.ts';
import { menuJavaslatOlvas } from '../nav/menu-javaslat.ts';
import { readNavDocument } from '../nav/nav-read.ts';
import { keretOlvas } from '../oldal-keret/read.ts';
import { siteLanguageNotices } from '../site-language/readiness.ts';
import { elesitesBemenet } from '../oldal/elesites-gyujto.ts';
import { readCeg, readOldal } from '../oldal/read.ts';
import { listArchivedPages } from '../pages/lifecycle.ts';
import { getAutoConnect } from '../studio/auto-connect.ts';
import { readCegJavaslat } from '../studio/ceg-javaslat.ts';
import { designForrasNev } from '../studio/design-feltoltes.ts';
import { listEditors } from '../studio/editors/colleague-invite.ts';
import { createEditorStore } from '../studio/editors/store.ts';
import { frameRedirectsShadowed } from '../studio/keret-mentes.ts';
import { menuCelLap } from '../studio/menu-cel.ts';
import { menuElokeszites } from '../studio/menu-muvelet.ts';
import { readPageSource, readPickerRows } from '../studio/page-sources.ts';
import { readRuleLists } from '../studio/rule-lists.ts';
import { kartyaLista } from '../studio/sarokkartya-beallitas.ts';
import { mindenSocialPoszt } from '../studio/social-poszt-tar.ts';
import type { Subject } from '../studio/types.ts';
import type { ContentStore } from './contract.ts';
import { contentStore, resetContentStoreForTests } from './server.ts';
import { RENDER_READ_PREFIXES, isRenderReadKey } from './store-git.ts';

// THE DRIFT TEST of `RENDER_READ_PREFIXES` — `studio-first-refresh-fast` D1.
//
// The git store's fill fetches, in a few batched queries, the blobs the Studio page render reads. Which blobs those
// are is one constant. A render reader that starts reading a new folder stays correct (the read goes per file) but
// makes every cold render slower again, and nothing else would say so. This test runs the store reads of the Studio
// page (`src/app/[locale]/(studio)/studio/page.tsx`) against a recording store over a tree with every folder of a real
// content repo, and fails when a key read is outside the constant. The fix is then to extend the constant.
//
// The page itself cannot be loaded here (JSX and `@/` imports), so the test calls the same data functions, in the
// page's order. A NEW reader added to the page must be added here too: the static guard at the end of this file fails
// until it is (it reads the page's imports).

const madeTmpDirs: string[] = [];
after(() => {
  for (const dir of madeTmpDirs) rmSync(dir, { recursive: true, force: true });
  resetContentStoreForTests();
});

const json = (d: unknown) => new TextEncoder().encode(`${JSON.stringify(d, null, 2)}\n`);

const JOB = 'dm-20261201-a1b2c3';

/** A tree with every folder the measured demo trees have (2026-12-22), the unread ones included. All invented. */
const FIXTURE: Record<string, unknown> = {
  'pages/index.hu.json': { path: '', blocks: [] },
  'pages/index.en.json': { path: '', blocks: [] },
  'pages/kapcsolat.hu.json': { path: 'kapcsolat', blocks: [] },
  'pages-draft/kapcsolat.hu.json': { path: 'kapcsolat', blocks: [] },
  'pages-archive/regi.hu.json': { path: 'regi', blocks: [] },
  'articles/elso-cikk.json': { slug: 'elso-cikk' },
  'articles-draft/elso-cikk.json': { slug: 'elso-cikk' },
  'articles-archive/regi-cikk.json': { slug: 'regi-cikk' },
  'social-posztok/facebook-20261201-abc123.json': { id: 'facebook-20261201-abc123' },
  'szabalyok/irany.json': {},
  'szabalyok/tiltott-fordulatok.json': { entries: [] },
  'studio/auto-connect.json': {},
  'marka/marka.json': {},
  'nav.hu.json': { items: [] },
  'nav.en.json': { items: [] },
  'oldal.json': {},
  'ceg.json': {},
  'ceg-javaslat.json': {},
  'kereso.json': {},
  'editors.json': {},
  'integrations.json': {},
  'oldal-keret.hu.json': {},
  'oldal-keret-draft.hu.json': {},
  'design/elo.json': {},
  'design/menu-javaslat.hu.json': {},
  [`design/munkak/${JOB}.json`]: { id: JOB },
  'design/munkak/legutobbi.json': { id: JOB },
  [`design/munkak/${JOB}/findings.json`]: {},
  [`design/munkak/${JOB}/naplo.json`]: {},
  'design/munkak-archiv/dm-20261101-0000aa.json': { id: 'dm-20261101-0000aa' },
  'design/v1/manifest.json': {},
  'design/v1/archivum/index.html.json': {},
  'site-snapshots/2026-12-01.json': {},
  'media/kep.json': {},
};

/** The process's file store over the fixture, with every `read` recorded, and a count of the read and list calls. */
async function recordingStore(): Promise<{ store: ContentStore; read: Set<string>; calls: () => number }> {
  const dir = mkdtempSync(join(tmpdir(), 'render-read-prefixes-'));
  madeTmpDirs.push(dir);
  process.env.STUDIO_CONTENT_BACKEND = 'file';
  process.env.STUDIO_CONTENT_DIR = dir;
  resetContentStoreForTests();
  const backend = contentStore();
  const real = backend.store;
  await real.commit(
    Object.entries(FIXTURE).map(([path, doc]) => ({ op: 'put' as const, path, bytes: json(doc) })),
    { message: 'fixture' },
  );
  const read = new Set<string>();
  let calls = 0;
  const store: ContentStore = {
    ...real,
    read(path) {
      read.add(path);
      calls += 1;
      return real.read(path);
    },
    list(prefix) {
      calls += 1;
      return real.list(prefix);
    },
    ...(real.readAtVersion
      ? {
          readAtVersion(path: string, version) {
            read.add(path);
            calls += 1;
            return real.readAtVersion!(path, version);
          },
        }
      : {}),
  };
  // The readers that take no store ask `contentStore()`: the memoized backend hands them the recording one.
  (backend as { store: ContentStore }).store = store;
  return { store, read, calls: () => calls };
}

/** The keys read outside the constant, sorted: what a cold render would fetch one by one. */
const outsideConstant = (read: ReadonlySet<string>) => [...read].filter((k) => !isRenderReadKey(k)).sort();

/**
 * The readers whose rejection on this fixture is expected: the invented documents are minimal, not valid pages,
 * articles or menus, so these readers throw AFTER they asked for their keys (each run still has to ask the store at
 * least once). Any other rejection, or one of these with another message, fails the test: a reader that breaks before it
 * reads would otherwise pass while proving nothing.
 */
const MAY_REJECT: Record<string, RegExp> = {
  resolveEditorPage: /reading 'startsWith'/,
  readDocument: /reading 'startsWith'/,
  readPickerRows: /reading 'startsWith'/,
  readPageSource: /reading 'startsWith'/,
  readArticle: /\[cms\.article\]/,
  readArticleForEdit: /\[cms\.article\]/,
  readArticleSlugs: /\[cms\.article\]/,
  goLiveInput: /reading 'headerResolvesContact'/,
  listEditors: /editor store document is invalid/,
  getAutoConnect: /auto-connect setting is invalid/,
  readNavDocument: /\[nav\] nav\.hu\.json/,
  menuEloSzuro: /\[nav\] nav\.hu\.json/,
  menuCelLap: /\[nav\] nav\.hu\.json/,
  aiBemenetGyujt: /\[nav\] nav\.hu\.json/,
};

/** The labels the drift test ran: the static guard checks that every page reader maps to one of them. */
const ran = new Set<string>();

/** Runs one reader: it must ask the store at least once (a read or a list), and may reject only as `MAY_REJECT` allows. */
function runner(calls: () => number, allowed: Record<string, RegExp> = MAY_REJECT) {
  return async (name: string, reader: () => Promise<unknown>) => {
    const before = calls();
    try {
      await reader();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const pattern = allowed[name];
      if (pattern === undefined || !pattern.test(message)) {
        throw new Error(`${name} rejected unexpectedly on the fixture: ${message}`, { cause: err });
      }
    }
    assert.ok(calls() > before, `${name} asked the store nothing: the test no longer reaches its reads`);
    ran.add(name);
  };
}

test('SFR-DRIFT every key the Studio page render reads is under RENDER_READ_PREFIXES', async (t) => {
  t.mock.method(console, 'warn', () => {});
  t.mock.method(console, 'error', () => {});
  const { store, read, calls } = await recordingStore();
  const subject = { kind: 'owner', id: 'o1', email: 'owner@example.test' } as unknown as Subject;
  // the newest design job ended red on the gates: the only end whose findings the page reads
  const redJob = { id: JOB, allapot: 'hiba', hiba: { kod: 'kapu_piros' }, verzio: 1 } as unknown as DesignMunka;
  const now = new Date('2026-12-22T10:00:00Z');

  // What counts is which keys each reader asked for. A reader may reject on the invented documents only as
  // `MAY_REJECT` says, and every one must have read a key; the group assertions below add which kinds were read.
  const run = runner(calls);

  const pageKeys = await store.list('pages/');
  // the page's own list of editable pages, built as the page builds it
  const pagePaths = [...new Set(pageKeys.map((k) => /^pages\/(.+)\.(?:hu|en)\.json$/.exec(k)?.[1]).filter((k): k is string => k !== undefined))].map((k) =>
    k.replaceAll('__', '/'),
  );
  // the page's own sample-props read: every live page of the language
  await run('samples', () => Promise.all(pageKeys.filter((k) => k.endsWith('.hu.json')).map((k) => store.read(k))));
  await run('resolveEditorPage', () => resolveEditorPage('kapcsolat', 'hu'));
  await run('readDocument', () => readDocument('kapcsolat', 'hu'));
  await run('kartyaLista', () => kartyaLista({ store }, 'hu'));
  await run('readArchivedPagePaths', () => readArchivedPagePaths());
  await run('listArchivedPages', () => listArchivedPages(store));
  await run('listArchivedArticleRows', () => listArchivedArticleRows(store));
  await run('readPickerRows', () => readPickerRows(pagePaths, 'hu', () => true));
  await run('readPageSource', () => Promise.all(pagePaths.map((k) => readPageSource(k, 'hu', now, true))));
  await run('article keys', () => Promise.all(['articles/elso-cikk.json', 'articles-draft/elso-cikk.json', 'articles-archive/regi-cikk.json'].map((k) => store.read(k))));
  await run('readArticle', () => readArticle('elso-cikk'));
  await run('readArticleForEdit', () => readArticleForEdit('elso-cikk'));
  await run('readArticleSlugs', async () => Promise.all((await readArticleSlugs()).map((slug) => readArticle(slug))));
  await run('readOldal', () => readOldal(store));
  await run('goLiveInput', () => elesitesBemenet(store, { renderelt: {}, nyelvek: ['hu', 'en'], alapNyelv: 'hu' } as unknown as Parameters<typeof elesitesBemenet>[1]));
  await run('designMunkak', () => designMunkak(store));
  await run('designForrasNev', () => designForrasNev(store, 1));
  await run('jobFindings', () => jobFindings(store, redJob));
  await run('listEditors', () => listEditors(createEditorStore(store), now));
  await run('getAutoConnect', () => getAutoConnect({ store, subject }));
  await run('markaPanelAdat', () => markaPanelAdat(store));
  await run('readNavDocument', () => Promise.all(['hu', 'en'].map((l) => readNavDocument(l))));
  await run('menuEloSzuro', async () => menuEloSzuro('hu', await readNavDocument('hu'), new Set()));
  await run('menuJavaslatOlvas', () => Promise.all(['hu', 'en'].map((l) => menuJavaslatOlvas(store, l))));
  await run('menuElokeszites', () => menuElokeszites(store, [{ fajta: 'atnevez' }], now, 'hu'));
  await run('siteLanguageNotices', () => siteLanguageNotices(async (key) => (await store.read(key))?.bytes ?? null, ['hu'], 'hu'));
  await run('readCeg', () => readCeg(store));
  await run('readCegJavaslat', () => readCegJavaslat(store));
  await run('menuCelLap', () => menuCelLap(store, 'kapcsolat'));
  await run('mindenSocialPoszt', () => mindenSocialPoszt({ store } as Parameters<typeof mindenSocialPoszt>[0]));
  await run('keretOlvas', () => Promise.all((['draft', 'publikalt'] as const).map((layer) => keretOlvas(store, 'hu', layer))));
  // with a redirect row, as on a site that has one: a frame without redirects returns before it reads anything
  const frameWithRedirect = { redirects: { list: [{ from: '/regi', to: '/kapcsolat' }] } } as unknown as Parameters<typeof frameRedirectsShadowed>[2];
  await run('frameRedirectsShadowed', () => frameRedirectsShadowed(store, 'hu', frameWithRedirect));
  await run('readRuleLists', () => readRuleLists(store));
  // the „Kereshetőség” and the search-console panels of the launch tab
  await run('aiBemenetGyujt', () => aiBemenetGyujt(store, { nyelvek: ['hu', 'en'], alapNyelv: 'hu' } as unknown as Parameters<typeof aiBemenetGyujt>[1]));
  await run('readKereso', () => readKereso(store));
  // `siteIntegrations()` (`src/lib/integrations/server.ts`) loads only inside the app (`@/` imports); it reads this one key
  read.add(INTEGRATIONS_KEY);
  ran.add('siteIntegrations');

  const keys = [...read].sort();
  assert.deepEqual(
    outsideConstant(read),
    [],
    'the Studio page render reads keys outside RENDER_READ_PREFIXES (store-git.ts): a cold render fetches them one by one. Extend the constant.',
  );

  // Not vacuous: the readers did ask for a key of each kind the constant names. A group that goes missing here means
  // this test no longer reaches that reader (a renamed key, a fixture the reader skips), not that the read is gone.
  const groups: Record<string, RegExp> = {
    'pages/': /^pages\//,
    'pages-draft/': /^pages-draft\//,
    'articles/': /^articles\//,
    'articles-draft/': /^articles-draft\//,
    'articles-archive/': /^articles-archive\//,
    'social-posztok/': /^social-posztok\//,
    'szabalyok/': /^szabalyok\//,
    'studio/': /^studio\//,
    'marka/': /^marka\//,
    'root-level *.json': /^[^/]+\.json$/,
    'design/munkak/*.json': /^design\/munkak\/[^/]+\.json$/,
    'design/munkak/<id>/findings.json': /^design\/munkak\/[^/]+\/findings\.json$/,
    'design/v<n>/manifest.json': /^design\/v\d+\/manifest\.json$/,
    'design/menu-javaslat.<l>.json': /^design\/menu-javaslat\./,
  };
  for (const [name, pattern] of Object.entries(groups)) {
    assert.ok(keys.some((k) => pattern.test(k)), `no reader of this test read a key of ${name}; read: ${keys.join(' ')}`);
  }
  // the site's own root files, one by one: each has its own reader
  for (const key of ['nav.hu.json', 'oldal.json', 'ceg.json', 'ceg-javaslat.json', 'kereso.json', 'editors.json', 'integrations.json', 'oldal-keret.hu.json']) {
    assert.ok(read.has(key), `${key} was not read`);
  }
});

test('SFR-DRIFT the fixture has the unread folders too, and the constant keeps them out', () => {
  const unread = Object.keys(FIXTURE).filter((k) => !isRenderReadKey(k)).sort();
  assert.deepEqual(unread, [
    `design/munkak/${JOB}/naplo.json`,
    'design/munkak-archiv/dm-20261101-0000aa.json',
    'design/v1/archivum/index.html.json',
    'media/kep.json',
    'site-snapshots/2026-12-01.json',
  ].sort());
  assert.ok(RENDER_READ_PREFIXES.length > 0);
});

test('SFR-DRIFT negative control: a reader of an unscoped key fails the check, and a reader\'s rejection is not swallowed', async () => {
  const { store, read, calls } = await recordingStore();
  const run = runner(calls, {});
  await run('control: design and media', () => Promise.all([store.read('design/zzz.json'), store.read('media/x.json')]));
  assert.deepEqual(outsideConstant(read), ['design/zzz.json', 'media/x.json'], 'the prefix check passed keys the constant leaves out');
  await assert.rejects(
    run('control: rejects', async () => {
      await store.read('pages/index.hu.json');
      throw new Error('invented failure');
    }),
    /control: rejects rejected unexpectedly on the fixture: invented failure/,
  );
  await assert.rejects(run('control: reads nothing', async () => undefined), /asked the store nothing/);
});

// THE STATIC GUARD: the page's own imports. The rule: every VALUE the Studio page imports from `src/lib` (an `@/lib/…`
// specifier, or a relative one into `lib/`) is classified below, either as a READER (calling it during the render
// reads content-store keys; it maps to the label of the drift test's run that exercises it, or of the run that reads
// the same document) or as NOT A READER (it reads no content-store key: a constant, a key builder, a pure helper, a
// cookie, env, session or network read). Type-only imports are skipped. A new import in neither table fails here, so a
// reader added to the page cannot slip past the drift test above.

const PAGE = resolve(dirname(fileURLToPath(import.meta.url)), '../../app/[locale]/(studio)/studio/page.tsx');

/** Page import (its exported name) → the drift-test run label that covers its reads. */
const PAGE_READERS: Record<string, string> = {
  contentStore: 'samples',
  currentSubject: 'listEditors', // the editor store's document, read by `studioEditorStore().get`
  kartyaLista: 'kartyaLista',
  readArchivedPagePaths: 'readArchivedPagePaths',
  readDocument: 'readDocument',
  resolveEditorPage: 'resolveEditorPage',
  readPageSource: 'readPageSource',
  readPickerRows: 'readPickerRows',
  listArchivedPages: 'listArchivedPages',
  listArchivedArticleRows: 'listArchivedArticleRows',
  menuElokeszites: 'menuElokeszites',
  menuCelLap: 'menuCelLap',
  readArticle: 'readArticle',
  readArticleForEdit: 'readArticleForEdit',
  readArticleSlugs: 'readArticleSlugs',
  readNavDocument: 'readNavDocument',
  menuEloSzuro: 'menuEloSzuro',
  menuJavaslatOlvas: 'menuJavaslatOlvas',
  designMunkak: 'designMunkak',
  jobFindings: 'jobFindings',
  getAutoConnect: 'getAutoConnect',
  listEditors: 'listEditors',
  createEditorStore: 'listEditors',
  siteIntegrations: 'siteIntegrations',
  markaPanelAdat: 'markaPanelAdat',
  designForrasNev: 'designForrasNev',
  frameRedirectsShadowed: 'frameRedirectsShadowed',
  keretOlvas: 'keretOlvas',
  readCeg: 'readCeg',
  siteLanguageNotices: 'siteLanguageNotices',
  readOldal: 'readOldal',
  readCegJavaslat: 'readCegJavaslat',
  goLiveInput: 'goLiveInput',
  mindenSocialPoszt: 'mindenSocialPoszt',
};

/** Page imports from `src/lib` that read no content-store key. */
const PAGE_NOT_READERS = new Set([
  // cookies, env, session headers, the GitHub token's expiry header, authorisation
  'aiSurfaceLanguage', 'capabilitiesOf', 'can', 'contentTokenCardKey', 'contentTokenExpiry', 'studioUiLang',
  // key builders and constants
  'documentKey', 'LANDING_PATH', 'publicPathOf', 'PAGES_DRAFT_PREFIX', 'draftKeyPath', 'ARTICLES_DRAFT_PREFIX',
  'articleArchiveKey', 'articleDraftKey', 'articleKey', 'MOD_KULCS', 'STUDIO_MOD_COOKIE', 'STUDIO_TEMA_COOKIE',
  'ELHELYEZ_KULCS', 'LAP_TABOK', 'MENU_TERV_KULCS', 'TAB_KULCS', 'JEGYZEK_NEZETEK', 'NEZET_KULCS', 'PUBLIC_CODE_ROUTES',
  'LOCALES',
  // pure helpers over what the readers above returned, or over the request
  'cegVersion',
  'lapAllapot', 'feloldMod', 'modEmlekbol', 'modotMegorzo', 'feloldTema', 'gyujtMintaPropokat', 'withDeclaredSamples',
  'urlFor', 'siteMap', 'berloSablonIranymutatasai', 'menuParentOptions', 'variantLocalesOf', 'scheduleSuggestion',
  'agentPaneCurrent', 'agentPaneEntries', 'agentPanelTab', 'aktivTab', 'menuTervOlvas', 'jegyzekSorok', 'nezetFeloldas',
  'articleStamp', 'ajtoSzoveg', 'isArticlePublished', 'isArticleScheduled', 'berloBlokkTipusok', 'berloKepMintak',
  'berloTipusCimkek', 'expiryNotice', 'ContentTokenRejectedError', 'missingArticleNotice', 'missingPageNotice',
  'integrationRows', 'tenantDefaults', 'elesitesEllenorzes', 'resolveGoLive', 'resolveCopy', 'cegJavaslatNezet',
  'parsePageDocument', 'lapCim', 'findingSummary',
  // env only (sajatVonalon), and pure over a state read above (siteLanguageLine)
  'sajatVonalon', 'siteLanguageLine',
]);

/** The value names the page imports from `src/lib` (the exported name, before any `as`). */
function pageLibImports(source: string): string[] {
  const names: string[] = [];
  for (const m of source.matchAll(/import\s+(type\s+)?([\s\S]*?)\s+from\s+'([^']+)'/g)) {
    const [, typeOnly, clause, spec] = m;
    if (typeOnly !== undefined) continue;
    if (!spec.startsWith('@/lib/') && !/(^|\/)lib\//.test(spec)) continue;
    const named = /\{([\s\S]*)\}/.exec(clause)?.[1];
    assert.ok(named !== undefined, `an import from ${spec} that is not a named import: classify it by hand (${clause})`);
    for (const part of named.split(',')) {
      const item = part.trim();
      if (item === '' || item.startsWith('type ')) continue;
      names.push(item.split(/\s+as\s+/)[0].trim());
    }
  }
  return names;
}

test('SFR-DRIFT static guard: every data reader the Studio page imports from src/lib is run by the drift test', () => {
  const names = pageLibImports(readFileSync(PAGE, 'utf8'));
  assert.ok(names.length > 30, `the import parser found only ${names.length} names: it no longer reads the page`);
  const unclassified = names.filter((n) => !(n in PAGE_READERS) && !PAGE_NOT_READERS.has(n));
  assert.deepEqual(
    unclassified,
    [],
    'the Studio page imports a src/lib value this test does not classify: if it reads the content store, run it in the drift test and add it to PAGE_READERS; otherwise add it to PAGE_NOT_READERS',
  );
  // a reader's run label must be one the drift test actually ran (node:test runs the tests of a file in order)
  assert.ok(ran.size > 0, 'the drift test did not run first');
  const notRun = Object.entries(PAGE_READERS).filter(([, label]) => !ran.has(label)).map(([n, label]) => `${n} → ${label}`);
  assert.deepEqual(notRun, [], 'a page reader maps to a run the drift test did not make');
  // the tables carry no stale name: each is still imported by the page
  const stale = [...Object.keys(PAGE_READERS), ...PAGE_NOT_READERS].filter((n) => !names.includes(n));
  assert.deepEqual(stale, [], 'a classified name the page no longer imports: remove it from its table');
});
