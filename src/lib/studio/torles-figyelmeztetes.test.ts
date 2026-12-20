/**
 * `studio-i18n-en` 6.6 — the archive and restore dialog never offers its confirm button over a broken warning: if any
 * coded part fails to resolve, it shows the server's composed `figyelmeztetes` instead.
 *
 * The translator is `use-intl`'s `createTranslator`, the core the dialog's `useTranslations()` runs on, with its default
 * fallback (the key path) on a formatting error.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { createTranslator } from 'use-intl/core';

import { intlLocale, resolveCopy, studioMessages, type CopyLang } from '../copy-resolver.ts';
import { figyelmeztetes, figyelmeztetesReszek, reszekSzovege } from './ajto-terv.ts';
import { EXACT_KINDS, PREFIX_KINDS } from './site-doc-kind.ts';
import { SITE_SNAPSHOT_SCOPE } from './site-snapshot.ts';
import { documentLabelText } from './site-snapshot-view.ts';
import { documentNamesOf, paneWarning, partResolver, type HasTranslator } from './torles-figyelmeztetes.ts';

const translator = (lang: CopyLang): HasTranslator =>
  createTranslator({
    locale: intlLocale(lang),
    // The pane's provider carries the `studio` namespace only.
    messages: { studio: studioMessages(lang).studio } as unknown as Record<string, never>,
    onError: () => {},
  }) as unknown as HasTranslator;

const muvelet = { fajta: 'archivalas' as const, cel: { tipus: 'lap' as const, ut: 'megoldasok/proba' } };
const hatokor = { locales: ['hu', 'en'], menuEntries: ['Megoldások > Próba'] };

function plan() {
  return { figyelmeztetes: figyelmeztetes(muvelet, hatokor, 'hu'), figyelmeztetesReszek: figyelmeztetesReszek(muvelet, hatokor) };
}

test('6.6 every part resolves: the pane shows the parts in the UI language', () => {
  const terv = plan();
  const en = paneWarning(terv, partResolver(translator('en')));
  assert.equal(en, reszekSzovege(terv.figyelmeztetesReszek, 'en'));
  assert.match(en, /is ARCHIVED/);
  assert.equal(paneWarning(terv, partResolver(translator('hu'))), terv.figyelmeztetes);
});

test('6.6 a missing key in any part: the server warning, whole, never a key path', () => {
  const terv = plan();
  const broken = { ...terv, figyelmeztetesReszek: [...terv.figyelmeztetesReszek, { kod: 'studio.door.nincsIlyen' }] };
  const shown = paneWarning(broken, partResolver(translator('en')));
  assert.equal(shown, terv.figyelmeztetes);
  assert.doesNotMatch(shown, /studio\.door/);
});

test('6.6 a formatting error in any part (a variable missing): the server warning', () => {
  const terv = plan();
  const elso = terv.figyelmeztetesReszek[0]!;
  assert.ok(elso.vars && Object.keys(elso.vars).length > 0, 'the first part takes variables');
  const broken = { ...terv, figyelmeztetesReszek: [{ kod: elso.kod }, ...terv.figyelmeztetesReszek.slice(1)] };
  assert.equal(paneWarning(broken, partResolver(translator('en'))), terv.figyelmeztetes);
});

test('6.6 a throwing translator, or no parts at all: the server warning', () => {
  const terv = plan();
  const throwing = Object.assign(
    () => {
      throw new Error('x');
    },
    { has: () => true },
  ) as unknown as HasTranslator;
  assert.equal(paneWarning(terv, partResolver(throwing)), terv.figyelmeztetes);
  assert.equal(paneWarning({ ...terv, figyelmeztetesReszek: [] }, () => 'never'), terv.figyelmeztetes);
});

test('6.6 the dialog shows the warning through paneWarning, and offers no joined parts of its own', () => {
  const s = readFileSync(new URL('../../components/studio/torles-parbeszed.tsx', import.meta.url), 'utf8');
  assert.ok(s.includes('paneWarning(terv, partResolver('), 'the dialog does not use paneWarning');
  assert.ok(!/figyelmeztetesReszek\.map\(/.test(s), 'the dialog joins the parts itself again');
});

test('UX-FOCUS the question takes focus on open and gives it back to the opener or the „Továbbiak” trigger on close, in all three panels', () => {
  const q = readFileSync(new URL('../../components/studio/megerosites-kerdes.tsx', import.meta.url), 'utf8');
  assert.match(q, /<p ref=\{questionRef\} tabIndex=\{-1\}/);
  assert.match(q, /const opener = document\.activeElement;\s+questionRef\.current\?\.focus\(\);/);
  assert.match(q, /return \(\) => \{\s+const target = focusable\(opener\) \? opener : Array\.from\(document\.querySelectorAll\('\[data-tovabbiak\]'\)\)\.find\(focusable\);\s+target\?\.focus\(\);/);
  // the shared `:focus-visible` ring shows: no `outline-none` on the focused question
  assert.ok(!q.includes('outline-none'));
  // all three confirmations use it: Archive (torles-parbeszed), Discard and Hide (muvelet-sav)
  const t = readFileSync(new URL('../../components/studio/torles-parbeszed.tsx', import.meta.url), 'utf8');
  assert.match(t, /<MegerositesKerdes>/);
  const m = readFileSync(new URL('../../components/studio/muvelet-sav.tsx', import.meta.url), 'utf8');
  assert.match(m, /<MegerositesKerdes>\{t\('studio\.actionBar\.discardTitle'/);
  assert.match(m, /<MegerositesKerdes>\{t\('studio\.actionBar\.hideTitle'/);
});

test('MN-8 the menu sentence follows the entry level: a sub-entry is said to show nowhere, a top entry as planned', () => {
  const sub = figyelmeztetes(muvelet, { ...hatokor, menuOnlySub: true }, 'hu');
  assert.match(sub, /almenüben lévő menüpont mutat/);
  assert.doesNotMatch(sub, /felső szintjén/);
  assert.match(figyelmeztetes(muvelet, { ...hatokor, menuOnlySub: true }, 'en'), /A sub-menu item points to the page/);
  const top = figyelmeztetes(muvelet, { ...hatokor, menuOnlySub: false }, 'hu');
  assert.match(top, /felső szintjén link nélkül/);
  const restore = figyelmeztetes({ ...muvelet, fajta: 'visszaallitas' as const }, { ...hatokor, menuOnlySub: true }, 'hu');
  assert.match(restore, /Az Élesítésig sehol nem látszik/);
});

// ── studio-pane-leftovers 3.3 (SM-8): the plan names its documents in words ──────────────────────────────────────────

const named = (keys: readonly string[], multiLocale: boolean, lang: CopyLang = 'hu'): string[] =>
  documentNamesOf(keys, multiLocale).map((l) => documentLabelText(l, (key, vars) => resolveCopy(key, vars, lang)));

test('SM-8 a page key is named by its address, a menu, a frame and archived keys by their kind', () => {
  assert.deepEqual(named(['pages/rolunk__csapat.hu.json'], false), ['a lap /rolunk/csapat']);
  assert.deepEqual(named(['nav.hu.json'], false), ['a menü']);
  assert.deepEqual(named(['oldal-keret.hu.json'], false), ['az oldalkeret']);
  assert.deepEqual(named(['pages-archive/rolunk__csapat.hu.json'], false), ['a lap /rolunk/csapat']);
  const article = named(['articles-draft/elso-cikk.hu.json'], false);
  assert.equal(article.length, 1);
  assert.ok(article[0].includes('elso-cikk'), article[0]);
  // on a site with two languages a per-language document carries its language
  assert.deepEqual(named(['nav.en.json'], true), ['a menü (angol)']);
  assert.deepEqual(named(['nav.en.json'], true, 'en').length, 1);
});

test('SM-8 a page and its draft show as one name, and the count is of distinct names', () => {
  const names = documentNamesOf(['pages/rolunk__csapat.hu.json', 'pages-draft/rolunk__csapat.hu.json', 'nav.hu.json'], false);
  assert.equal(names.length, 2);
  assert.deepEqual(named(['pages/rolunk__csapat.hu.json', 'pages-draft/rolunk__csapat.hu.json', 'nav.hu.json'], false), ['a lap /rolunk/csapat', 'a menü']);
  // one language per name on a multi-locale site: hu and en of the same page are two names
  assert.equal(documentNamesOf(['pages/a.hu.json', 'pages/a.en.json'], true).length, 2);
});

test('SM-8 an unknown key is „egy dokumentum”, never the key; no result shows `.json`', () => {
  assert.deepEqual(named(['editors.json', 'valami/ismeretlen.json'], false), ['egy dokumentum']);
  const all = [
    'pages/rolunk__csapat.hu.json',
    'pages-draft/index.hu.json',
    'pages-archive/x.hu.json',
    'articles/a.hu.json',
    'nav.hu.json',
    'ceg.json',
    'oldal-keret-draft.hu.json',
    'sarokkartya.json',
    'sarokkartyak/akcio.hu.json',
    'media/hero.jpg.json',
    'editors.json',
  ];
  for (const lang of ['hu', 'en'] as const) {
    for (const multi of [false, true]) {
      for (const text of named(all, multi, lang)) {
        assert.ok(!text.includes('.json'), text);
        assert.ok(!text.includes('/rolunk__'), text);
      }
    }
  }
});

test('SM-8 `site-snapshot.ts`’s scope equals the pure module’s tables, so they cannot drift', () => {
  assert.deepEqual([...SITE_SNAPSHOT_SCOPE.prefixes], PREFIX_KINDS.map(([p]) => p));
  assert.deepEqual([...SITE_SNAPSHOT_SCOPE.exact], EXACT_KINDS.map(([r]) => r.source));
});

test('SM-8 the dialog names the documents through the helper, in no monospace, and both callers pass `multiLocale`', () => {
  const dialog = readFileSync(new URL('../../components/studio/torles-parbeszed.tsx', import.meta.url), 'utf8');
  assert.ok(dialog.includes('documentNamesOf(terv.erintettUtak, multiLocale)'));
  assert.ok(!dialog.includes('terv.erintettUtak.join('), 'the dialog joins raw keys again');
  assert.ok(!dialog.includes('font-mono'), 'the monospace span is back');
  assert.match(dialog, /multiLocale: boolean;/);
  for (const caller of ['muvelet-sav.tsx', 'archivum-lista.tsx']) {
    const src = readFileSync(new URL(`../../components/studio/${caller}`, import.meta.url), 'utf8');
    assert.ok(src.includes('multiLocale={routing.locales.length > 1}'), `${caller} does not pass multiLocale`);
  }
});
