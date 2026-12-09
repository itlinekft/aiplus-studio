/** `studio-computed-next-step` task 2.1: the sentences of a step, of the waiting list and the links of a button. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { SaySpec } from './steps.ts';
import { stepTexts, waitingSentence } from './texts.ts';

const origin = 'https://pelda-studio.example';
const base = { origin, defaultLocale: 'hu' } as const;
const hu = stepTexts({ ...base, lang: 'hu' });
const en = stepTexts({ ...base, lang: 'en' });

const page = { path: 'rolunk', locale: 'hu' } as const;
const BUTTON_END = 'Ez a Studio gombja, publikálói jog kell hozzá. Ha szeretnéd, hogy megnyissam, írd: nyisd meg. Ha megnyomtad, írd: kész.';

/** One spec per sentence the builder can make, with the form each takes. */
const SPECS: readonly (readonly [SaySpec, 'work' | 'button' | 'domain' | 'operator'])[] = [
  [{ id: 'company_details' }, 'work'],
  [{ id: 'publish_page', button: 'publish', ...page }, 'button'],
  [{ id: 'publish_page', button: 'visible', ...page }, 'button'],
  [{ id: 'finish_page', mode: 'fill', ...page }, 'work'],
  [{ id: 'finish_page', mode: 'create', path: 'landing', locale: 'hu' }, 'work'],
  [{ id: 'menu' }, 'work'],
  [{ id: 'legal_page', kind: 'imprint' }, 'work'],
  [{ id: 'legal_page', kind: 'privacy' }, 'work'],
  [{ id: 'finding', code: 'halott_link', pages: [], operator: false }, 'work'],
  [{ id: 'finding', code: 'form_without_mail', vars: { line: 'other' }, pages: [page], operator: true }, 'operator'],
  [{ id: 'finding', code: 'minta_cikk_keretben', vars: { line: 'other' }, pages: [], operator: true }, 'operator'],
  [{ id: 'publish_frame' }, 'button'],
  [{ id: 'go_live', waiting: [], noRedirects: false }, 'button'],
  [{ id: 'own_domain' }, 'domain'],
  [{ id: 'publish_article', slug: 'tavaszi-akcio' }, 'button'],
  [{ id: 'privacy_notice', variant: 'frame', ...page }, 'button'],
  [{ id: 'privacy_notice', variant: 'publish', ...page }, 'button'],
  [{ id: 'privacy_notice', variant: 'visible', ...page }, 'button'],
  [{ id: 'privacy_notice', variant: 'fill', ...page }, 'work'],
  [{ id: 'privacy_notice', variant: 'create', ...page }, 'work'],
  [{ id: 'measurement' }, 'work'],
  [{ id: 'search_console' }, 'work'],
  [{ id: 'first_article' }, 'work'],
];

test('TXT-01 every sentence resolves in both languages and takes the form of its kind', () => {
  for (const [spec, kind] of SPECS) {
    const name = JSON.stringify(spec);
    for (const s of [hu.say(spec), en.say(spec)]) assert.doesNotMatch(s, /\[mcp\.|\[studio\.|[{}]|undefined/, `${name}: ${s}`);
    const text = hu.say(spec);
    if (kind === 'work') assert.ok(text.startsWith('Következő lépés: ') && text.endsWith(' Ha csináljuk, írd: csináljuk.'), text);
    if (kind === 'button') assert.ok(text.startsWith('Következő lépés: ') && text.endsWith(` ${BUTTON_END}`), text);
    if (kind === 'operator') assert.match(text, / Ezt az üzemeltető intézi\. Ezt küldheted neki: „Kérlek, nézzétek meg az oldalunkon: .+\.”$/);
    if (kind === 'domain') assert.ok(text.startsWith('Következő lépés: ') && !text.includes('csináljuk'), text);
    const english = en.say(spec);
    if (kind === 'work') assert.ok(english.includes('„csináljuk”'), `${name}: ${english}`);
    if (kind === 'button') assert.ok(english.includes('„nyisd meg”') && english.includes('„kész”'), `${name}: ${english}`);
    assert.notEqual(english, text, name);
  }
});

test('TXT-02 the Hungarian sentences, byte for byte where a page, a button or a list enters them', () => {
  assert.equal(
    hu.say({ id: 'publish_page', button: 'publish', ...page }),
    `Következő lépés: a /rolunk lap közzététele a „Publikálás…” gombbal. A mentett piszkozat elkészült, de még nincs kint az oldalon. ${BUTTON_END}`,
  );
  assert.equal(
    hu.say({ id: 'publish_page', button: 'visible', path: 'arak', locale: 'en' }),
    `Következő lépés: az /arak lap (en) élesítése az „Élesítés” gombbal. A lap elkészült, de rejtett, ezért a látogató nem látja. ${BUTTON_END}`,
  );
  assert.equal(
    hu.say({ id: 'finish_page', mode: 'create', path: 'landing', locale: 'hu' }),
    'Következő lépés: a főoldal megírása. Az oldalnak még nincs főoldala. Ha csináljuk, írd: csináljuk.',
  );
  assert.equal(
    hu.say({ id: 'finding', code: 'form_without_mail', vars: { line: 'other' }, pages: [page], operator: true }),
    'Egy közzétett lapon kapcsolati űrlap van, de az oldal még nem tud levelet küldeni. Szólj az üzemeltetőnek, vagy vedd le az űrlapot a megnevezett lapokról, és tedd közzé újra. Ezt az üzemeltető intézi. Ezt küldheted neki: „Kérlek, nézzétek meg az oldalunkon: a kapcsolati űrlap nem tud levelet küldeni (a /rolunk lap).”',
  );
  const goLive = hu.say({ id: 'go_live', waiting: [page, { path: null, locale: 'hu' }], noRedirects: true });
  assert.equal(
    goLive,
    `Következő lépés: az oldal élesítése a Studio Indulás fülén. Az ellenőrzés nem talált akadályt. Más lapok is várnak: a /rolunk lap, egy lap. Ha az oldalra szánod őket, előbb azokat tedd közzé. Ha volt régi weboldalad, a címeit előbb át lehet irányítani. ${BUTTON_END}`,
  );
  assert.match(hu.say({ id: 'publish_article', slug: null }), /^Következő lépés: egy cikk közzététele /);
});

test('TXT-03 a finding with places names the pages, and a long list is cut with a count', () => {
  assert.match(hu.say({ id: 'finding', code: 'halott_link', pages: [page], operator: false }), / Érintett: a \/rolunk lap\. Ha csináljuk, írd: csináljuk\.$/);
  const many = Array.from({ length: 8 }, (_, i) => ({ path: `lap-${i}`, locale: 'hu' }));
  const text = hu.say({ id: 'go_live', waiting: many, noRedirects: false });
  assert.ok(text.includes('a /lap-4 lap, és még 3') && !text.includes('/lap-5'), text);
});

test('TXT-04 the waiting sentence: drafts and hidden ones apart, nothing, unread', () => {
  const say = (waiting: Parameters<typeof waitingSentence>[0], more = 0) => waitingSentence(waiting, more, { lang: 'hu', defaultLocale: 'hu' });
  assert.equal(say([]), 'Lapon, cikken, a kereten és a cégadatokon nem vár semmi gombra.');
  assert.equal(say(null), 'Most nem sikerült megnézni, vár-e valami gombra.');
  assert.equal(
    say([
      { what: 'page', path: 'landing', locale: 'hu' },
      { what: 'article', path: 'hirek', locale: null },
      { what: 'frame', path: null, locale: 'hu' },
      { what: 'company', path: null, locale: null },
      { what: 'hiddenPage', path: 'arak', locale: 'en' },
      { what: 'hiddenArticle', path: null, locale: null },
    ]),
    'Gombra vár: a főoldal piszkozata, a /hirek cikk piszkozata, a keret piszkozata, a cégadatok javasolt módosítása. Rejtett, nem látszik: az /arak lap (en), egy cikk.',
  );
  assert.equal(say([{ what: 'hiddenPage', path: 'arak', locale: 'hu' }], 2), 'Rejtett, nem látszik: az /arak lap. Ezen felül még 2 tétel vár vagy rejtett.');
});

test('TXT-05 a button\'s address is the Studio view of its place', () => {
  assert.equal(hu.url({ to: 'page', path: 'rolunk', locale: 'hu' }), `${origin}/studio/?lap=rolunk&mod=agent`);
  assert.equal(hu.url({ to: 'page', path: 'rolunk', locale: 'en' }), `${origin}/en/studio/?lap=rolunk&mod=agent`);
  assert.equal(hu.url({ to: 'article', slug: 'hirek' }), `${origin}/studio/?cikk=hirek&mod=agent`);
  assert.equal(hu.url({ to: 'frame' }), `${origin}/studio?tab=keret&mod=agent`);
  assert.equal(hu.url({ to: 'goLive' }), `${origin}/studio?tab=indulas&mod=agent`);
  assert.equal(hu.url({ to: 'studio' }), `${origin}/studio/`);
});
