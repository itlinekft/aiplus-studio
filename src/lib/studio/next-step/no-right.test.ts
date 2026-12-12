/**
 * THE PUBLISH RIGHT, WALKED: no sentence of the next-step answer tells an editor without
 * `content.publish` to publish, go live or press a publishing button. The step ids come from `STEP_IDS`, the finding
 * codes from the go-live check's own `blokkolo.push` calls, so a new code that names a publishing act fails here until
 * it has its no-right wording. Invented data only.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { resolveCopy } from '../../copy-resolver.ts';
import { goLiveFindingKey } from '../../oldal/golive-copy.ts';
import { DRAFT_WAITING_FINDING } from '../../oldal/waiting-drafts.ts';
import { attachedStep, nextStepAnswer } from './answer.ts';
import type { NextStepRead, WaitingItem } from './read.ts';
import { OPERATOR_CODES, STEP_IDS, type PageRef, type SaySpec, type StepId } from './steps.ts';
import { stepTexts, noRightFinding, waitingSentence } from './texts.ts';

/** The publishing verbs and button names as the catalogue spells them. „Publikálásra vár” states a fact. */
const ACT = {
  hu: /tedd( \S+)? közzé|tegyétek közzé|publikáld|élesítsd|nyomd meg|nyisd meg"?, ?és nyomd|Publikálás(?!ra)|„Élesítés|Élesítés gomb|ki szeretnéd tenni/i,
  en: /(^|[.,:;] |\b(?:and|or|then) )(publish\b|make [^.]* visible|take the site live|put [^.]* live)|Publish…|“Publish|“Go live|\bpress\b|if you want it out/i,
} as const;

const CHECK = readFileSync(new URL('../../oldal/elesites.ts', import.meta.url), 'utf8');
const pushes = [...CHECK.matchAll(/blokkolo\.push\(\{\s*kod:\s*(?:'([a-z_]+)'|DRAFT_WAITING_FINDING)/g)];
const FINDING_CODES = pushes.map((m) => m[1] ?? DRAFT_WAITING_FINDING);

const PAGE: PageRef = { path: 'landing', locale: 'hu' };

function specs(ownLine: boolean): Record<StepId, SaySpec[]> {
  const bare = (id: 'company_details' | 'menu' | 'publish_frame' | 'own_domain' | 'measurement' | 'search_console' | 'first_article'): SaySpec[] => [{ id }];
  return {
    company_details: bare('company_details'),
    publish_page: (['publish', 'visible'] as const).map((button) => ({ id: 'publish_page', button, ...PAGE })),
    finish_page: (['fill', 'create'] as const).map((mode) => ({ id: 'finish_page', mode, ...PAGE })),
    menu: bare('menu'),
    legal_page: (['imprint', 'privacy'] as const).map((kind) => ({ id: 'legal_page', kind })),
    finding: FINDING_CODES.flatMap((code) =>
      [[], [PAGE]].map((pages): SaySpec => ({ id: 'finding', code, vars: { line: ownLine ? 'own' : 'hosted' }, pages, operator: !ownLine && OPERATOR_CODES.includes(code) })),
    ),
    publish_frame: bare('publish_frame'),
    go_live: [{ id: 'go_live', waiting: [PAGE], noRedirects: true }],
    own_domain: bare('own_domain'),
    publish_article: [{ id: 'publish_article', slug: 'hir' }, { id: 'publish_article', slug: null }],
    privacy_notice: (['frame', 'publish', 'visible', 'fill', 'create'] as const).map((variant) => ({ id: 'privacy_notice', variant, ...PAGE })),
    measurement: bare('measurement'),
    search_console: bare('search_console'),
    first_article: bare('first_article'),
  };
}

const LANGS = ['hu', 'en'] as const;

test('NR-WALK-01 every step and every finding code, without the publish right, names no publishing act', () => {
  assert.equal(pushes.length, [...CHECK.matchAll(/blokkolo\.push\(/g)].length, 'every blocker of the check is walked');
  assert.ok(FINDING_CODES.length >= 12);
  const bad: string[] = [];
  let walked = 0;
  for (const lang of LANGS) {
    for (const ownLine of [true, false]) {
      const all = specs(ownLine);
      assert.deepEqual(Object.keys(all).sort(), [...STEP_IDS].sort(), 'a new step id is walked too');
      const texts = stepTexts({ lang, defaultLocale: 'hu', origin: 'https://pelda-studio.example', canPublish: false });
      for (const spec of Object.values(all).flat()) {
        const said = texts.say(spec);
        walked += 1;
        if (ACT[lang].test(said)) bad.push(`${lang} ${ownLine ? 'own' : 'hosted'} ${spec.id}${spec.id === 'finding' ? `:${spec.code}` : ''}: ${said}`);
      }
    }
  }
  assert.deepEqual([...new Set(bad)], []);
  assert.ok(walked > 100, String(walked));
});

const WAITING: WaitingItem[] = (['frame', 'company', 'page', 'article', 'hiddenPage', 'hiddenArticle'] as const).map((what) => ({ what, path: 'hir', locale: 'hu' }));

test('NR-WALK-02 the rest of the answer, without the publish right: what waits, the notes, the attached step', async (t) => {
  t.mock.method(console, 'info', () => {});
  const read: NextStepRead = { site: 'live', steps: [], waiting: WAITING, moreWaiting: 2, hiddenArticles: ['hir'], sampleText: true, partial: false };
  for (const lang of LANGS) {
    for (const site of ['live', 'building'] as const) {
      const store = { read: async () => null, list: async () => [] } as never;
      const a = await nextStepAnswer({ store, asked: true, read: async () => ({ ...read, site }), lang, defaultLocale: 'hu', canPublish: false });
      const said = [a.waitingText, ...a.notes, a.optOut ?? '', waitingSentence(WAITING, 2, { lang, defaultLocale: 'hu', canPublish: false, live: site === 'live' })];
      for (const s of said) assert.doesNotMatch(s, ACT[lang], `${lang} ${site}`);
    }
  }
  assert.equal(attachedStep(read, 'hu'), null);
  const withStep: NextStepRead = {
    ...read,
    steps: [{
      id: 'company_details',
      key: 'company_details',
      kind: 'work',
      say: stepTexts({ lang: 'hu', defaultLocale: 'hu', origin: 'https://pelda-studio.example', canPublish: false }).say({ id: 'company_details' }),
      via: null,
    }],
  };
  const attached = attachedStep(withStep, 'hu');
  assert.ok(attached !== null);
  assert.doesNotMatch((attached.step as { say: string }).say, ACT.hu);
  assert.doesNotMatch(attached.optOut, ACT.hu);
});

test('NR-WALK-03 the pattern catches the sentences it guards against', () => {
  for (const s of ['Írd át, és tedd közzé újra.', 'Tedd közzé a főoldalt a Studióban.', 'nyomd meg a Publikálás… gombot', 'az „Élesítés” gombbal']) assert.match(s, ACT.hu, s);
  for (const s of ['Rewrite it and publish again.', 'Publish the home page.', 'remove the form from the named pages and publish them again.', 'Next step: take the site live']) assert.match(s, ACT.en, s);
});

test('NR-WALK-04 what request_go_live says of a blocker or an advice, without the publish right', () => {
  const advice = [...CHECK.matchAll(/tanacs\.push\(\{\s*kod:\s*'([a-z_]+)'/g)].map((m) => m[1]!);
  assert.equal(advice.length, [...CHECK.matchAll(/tanacs\.push\(/g)].length, 'every advice of the check is walked');
  for (const lang of LANGS) {
    for (const line of ['own', 'hosted']) {
      for (const code of [...FINDING_CODES, ...advice]) {
        const said = noRightFinding(code, { line }, lang) ?? resolveCopy(goLiveFindingKey(code), { line }, lang);
        assert.doesNotMatch(said, ACT[lang], `${lang} ${line} ${code}`);
      }
    }
  }
});
