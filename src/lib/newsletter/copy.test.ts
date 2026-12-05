import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resolveCopy } from '../copy-resolver.ts';
import { studioTools } from '../studio/tool-katalogus.ts';
import { NEWSLETTER_ADDRESS_LIMIT } from './accept.ts';

// SELFTEST — `newsletter-cold-read-fold` (tasks 1.2–1.4): the newsletter's person-facing and AI-surface sentences
// claim only what the code measures. Each case is a mislead or a slow-down the first cold read named (2026-12-05).

const both = (key: string, vars: Record<string, string> = {}) => (['hu', 'en'] as const).map((l) => resolveCopy(key, vars, l));

test('NC-01 „ready” says what was checked, not that the newsletter works (1.2)', () => {
  const [panelHu, panelEn] = both('studio.measurement.newsletterReady');
  assert.doesNotMatch(panelHu!, /működik/, 'the panel reads only the settings and the key');
  assert.match(panelHu!, /beállítások és a kulcs megvannak/);
  assert.doesNotMatch(panelEn!, /works/);
  const [nextHu, nextEn] = both('mcp.next.newsletter.ready');
  assert.doesNotMatch(nextHu!, /működik/);
  assert.match(nextHu!, /elfogadta a kulcsot/, 'the status tool did call the provider');
  assert.match(nextHu!, /nem próbál ki/, 'no subscription or confirmation mail was tried');
  assert.doesNotMatch(nextEn!, /works/);
});

test('NC-02 removal says blocked account-wide, nothing deleted, and where a deletion is done (1.3)', () => {
  const [planHu, planEn] = both('mcp.next.newsletter.removePlan', { list: 'Hírlevél', planId: 'p1', minutes: '15' });
  assert.match(planHu!, /egész szolgáltatói fiókjából/);
  assert.match(planHu!, /nem törli/);
  assert.match(planHu!, /szolgáltató saját felületén/);
  assert.doesNotMatch(planHu!, /törölhető-e/);
  assert.match(planEn!, /does not delete/);
  const [capHu] = both('mcp.newsletter.removeCapability');
  assert.doesNotMatch(capHu!, /törlése/);
  const tool = studioTools('hu').find((t) => t.name === 'studio_remove_newsletter_subscriber')!;
  assert.doesNotMatch(tool.description, /más listáról nem vesz le/, 'no second, contradicting effect');
  assert.match(tool.description, /Semmit nem töröl/);
  const [failedHu, failedEn] = both('mcp.newsletter.providerFailed');
  assert.match(failedHu!, /letiltása nem biztos/);
  assert.doesNotMatch(failedHu!, /törlése/);
  assert.match(failedEn!, /blocked/);
  const [liveHu] = both('mcp.guide.newsletter.live');
  assert.match(liveHu!, /letiltását a Studio azonnal kéri/);
  assert.doesNotMatch(liveHu!, /levétele/);
  const title = resolveCopy('mcp.tools.studio_remove_newsletter_subscriber.title', {}, 'hu');
  assert.doesNotMatch(title, /levétele/);
});

test('NC-03 the list question carries where the list name is; the integration tools name the newsletter (1.4)', () => {
  const [qHu, qEn] = both('studio.integrations.newsletter.questionOn', { listId: '7' });
  assert.match(qHu!, /7 azonosítójú listájára\? A lista nevét/);
  assert.match(qEn!, /list with id 7/);
  for (const name of ['set_integration', 'get_integrations']) {
    for (const lang of ['hu', 'en'] as const) {
      const t = studioTools(lang).find((x) => x.name === name)!;
      assert.match(t.description, lang === 'hu' ? /hírlev/ : /newsletter/, `${name} (${lang}) names the newsletter module`);
    }
  }
});

test('NC-04 the publish refusals say what to ask Claude, and keep the tool and key names the spec requires (1.4)', () => {
  const [offHu, offEn] = both('studio.publishGate.newsletterOff');
  assert.match(offHu!, /Kérd meg a Claude-odat/);
  assert.match(offHu!, /set_integration/);
  assert.match(offEn!, /Ask your Claude/);
  const [notReadyHu, notReadyEn] = both('studio.publishGate.newsletterNotReady', { missing: 'STUDIO_NEWSLETTER_API_KEY' });
  assert.match(notReadyHu!, /Kérd meg a Claude-odat/);
  assert.match(notReadyHu!, /STUDIO_NEWSLETTER_API_KEY néven/);
  assert.match(notReadyHu!, /nem a chatbe/);
  assert.match(notReadyEn!, /Ask your Claude/);
});

// `newsletter-cold-read-fold-2` (tasks 2.1–2.3): the second cold read's three core misleads.

test('NC-05 the signup tool says „ready” is settings and a key, and where the provider check shows (13)', () => {
  for (const lang of ['hu', 'en'] as const) {
    const next = resolveCopy('mcp.tools.studio_set_newsletter_signup.next', {}, lang);
    assert.match(next, lang === 'hu' ? /a beállítások megvannak és a kulcs el van mentve/ : /the settings are there and the key is saved/);
    assert.match(next, /`provider`/, `${lang}: names the status field where the provider's answer shows`);
    assert.doesNotMatch(next, lang === 'hu' ? /a feliratkozás nem működik/ : /the signup does not work/, 'a failed check is not a failed signup');
    assert.match(next, lang === 'hu' ? /sablonját semmi nem próbálja ki/ : /Nothing tries the confirmation mail's template/);
  }
  const tool = studioTools('both').find((t) => t.name === 'studio_set_newsletter_signup')!;
  assert.match(tool.description, /csak annyit jelent/);
  assert.match(tool.description, /only means/);
});

test('NC-06 missing contact fields: the connector is an attempt, the provider\'s own screens the fallback (14)', () => {
  const [hu, en] = both('mcp.next.newsletter.attributes', { attributes: 'LANGUAGE, SIGNUP_SOURCE' });
  assert.match(hu!, /LANGUAGE, SIGNUP_SOURCE/);
  assert.match(hu!, /Megpróbálhatod/);
  assert.match(hu!, /még egy futás sem igazolta/);
  assert.match(hu!, /szolgáltató saját felületén/);
  assert.doesNotMatch(hu!, /Hozd létre őket/, 'no order to the connector');
  assert.match(en!, /You may try/);
  assert.match(en!, /provider's own screens/);
  assert.doesNotMatch(en!, /^.*Create them with/m);
});

test('NC-07 removal is worded as what the Studio asks the provider, not as measured provider behaviour (15)', () => {
  const [planHu, planEn] = both('mcp.next.newsletter.removePlan', { list: 'Hírlevél', planId: 'p1', minutes: '15' });
  assert.match(planHu!, /a Studio azt kéri a szolgáltatótól/);
  assert.doesNotMatch(planHu!, /semmilyen marketinglevél nem megy/);
  assert.match(planEn!, /the Studio asks the provider/);
  assert.doesNotMatch(planEn!, /gets no marketing mail at all/);
  const [doneHu, doneEn] = both('mcp.next.newsletter.removed');
  assert.match(doneHu!, /elfogadta a kérést/);
  assert.match(doneHu!, /a Studio azt kérte/);
  assert.doesNotMatch(doneHu!, /nem küld több/);
  assert.doesNotMatch(doneHu!, /maradjon/, 'the Studio asks for no keeping, only for the block');
  assert.doesNotMatch(doneEn!, /keep the address/);
  const [unknownHu] = both('mcp.next.newsletter.removedUnknown');
  assert.doesNotMatch(unknownHu!, /nem is küldött/, 'a 404 does not measure past mail');
  const tool = studioTools('hu').find((t) => t.name === 'studio_remove_newsletter_subscriber')!;
  assert.doesNotMatch(tool.description, /letiltva marad/);
  assert.match(doneEn!, /accepted the request/);
  assert.doesNotMatch(doneEn!, /sends no more/);
});

// `newsletter-cold-read-fold-3` (tasks 1–4): the misleads cold-read round 3 left in the core.

test('NC-08 the key is set by the editor on their own Vercel account, by the operator on a hosted site (1)', () => {
  for (const key of ['mcp.next.newsletter.turnOn', 'mcp.next.newsletter.complete', 'mcp.next.newsletter.providerAuth']) {
    const [hu, en] = both(key, { missing: 'STUDIO_NEWSLETTER_API_KEY' });
    assert.match(hu!, /saját Vercel-fióknál a szerkesztő, üzemeltetett oldalnál az üzemeltető/, key);
    assert.doesNotMatch(hu!, /szerkesztő (cserélje|tegye|teszi)/, key);
    assert.match(en!, /by the editor on their own Vercel account, by the operator on a hosted site/, key);
    assert.doesNotMatch(en!, /the editor (puts|replaces)/i, key);
  }
});

test('NC-09 the unticked tracking box: the status tool says who honours it, the box keeps its wording (2, D5)', () => {
  for (const lang of ['hu', 'en'] as const) {
    const tool = studioTools(lang).find((t) => t.name === 'studio_get_newsletter_status')!;
    assert.match(tool.description, /`OPEN_TRACKING_CONSENT` = true/, lang);
    assert.match(tool.description, /trackingConsent: off/, lang);
  }
  const hu = studioTools('hu').find((t) => t.name === 'studio_get_newsletter_status')!.description;
  assert.match(hu, /nem kapcsolható ki, alapból nekik nem megy kampány/);
  assert.match(hu, /mindenkinek küldené, mondd meg egyenesen, hogy akkor minden címzettnél mérik/, 'D5: reaching everyone is said plainly');
  assert.match(hu, /`trackingConsent: off` mellett pedig új feliratkozó nem járul hozzá/);
  assert.match(hu, /csak rögzíti, betartani a küldő cégnek kell/);
  const en = studioTools('en').find((t) => t.name === 'studio_get_newsletter_status')!.description;
  assert.match(en, /only records the choice; the sending company has to honour it/);
  assert.match(en, /when tracking cannot be switched off they get none by default/);
  assert.match(en, /opens are then measured for every recipient/);
  // the visitor-facing consent request stays as design D5 has it
  assert.equal(both('newsletter.form.trackingConsent')[0], 'Hozzájárulok ahhoz is, hogy mérjék, megnyitom-e a hírleveleket.');
});

test('NC-10 the pending answer promises no mail and tells nothing about the list (3)', () => {
  // the adapter answers an address the ACCOUNT already holds like a new one, on any list, so no mail is promised at all
  const [hu, en] = both('newsletter.form.successPending');
  assert.doesNotMatch(hu!, /Elküldtük|küldünk/);
  assert.doesNotMatch(hu!, /listán/);
  assert.match(hu!, /Ha megerősítő levél érkezik/);
  assert.match(hu!, /Már ismert címre nem mindig megy levél/);
  assert.doesNotMatch(en!, /We have sent|we send/);
  assert.doesNotMatch(en!, /on the list/);
  assert.match(en!, /If a confirmation email arrives/);
});

test('NC-11 too many: the answer covers the per-address limit of a day, not only minutes (4)', () => {
  // the sentence says „egy nap”: change it with the window
  assert.equal(NEWSLETTER_ADDRESS_LIMIT.windowSeconds, 86_400);
  const [hu, en] = both('newsletter.form.tooMany');
  assert.doesNotMatch(hu!, /erről a címről/, 'the IP and the address limits share one code');
  assert.match(hu!, /Néhány perc múlva/);
  assert.match(hu!, /akár egy napot is várni kell/, 'the window slides: up to a day');
  assert.match(en!, /can be up to a day/);
});
