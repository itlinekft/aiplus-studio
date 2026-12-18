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

import { intlLocale, studioMessages, type CopyLang } from '../copy-resolver.ts';
import { figyelmeztetes, figyelmeztetesReszek, reszekSzovege } from './ajto-terv.ts';
import { paneWarning, partResolver, type HasTranslator } from './torles-figyelmeztetes.ts';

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
