import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { lifetimeMinutes, SENT_TO_KEY, sentAddress, SLOW_PENDING_AFTER_MS, signedInLanding, signInNotice } from './sign-in-feedback.ts';

test('sentAddress keeps a plausible typed address, trimmed', () => {
  assert.equal(sentAddress('  szerkeszto@pelda.hu '), 'szerkeszto@pelda.hu');
});

test('sentAddress refuses what is not an address', () => {
  for (const v of [undefined, null, 42, '', 'a', 'no-at-sign', 'two words@pelda.hu', 'a@b@c', `${'x'.repeat(250)}@pelda.hu`]) {
    assert.equal(sentAddress(v), null, String(v));
  }
});

test('signInNotice: an error wins over every other notice', () => {
  assert.equal(signInNotice({ hasError: true, linkSent: true, returnPath: '/studio/' }), 'error');
});

test('signInNotice: a sent link wins over the return path', () => {
  assert.equal(signInNotice({ hasError: false, linkSent: true, returnPath: '/studio/' }), 'link-sent');
});

test('signInNotice: arriving from a Studio page or the connector asks to sign in (again)', () => {
  assert.equal(signInNotice({ hasError: false, linkSent: false, returnPath: '/studio/?lap=fooldal' }), 'sign-in-again');
});

test('signInNotice: a first visit shows no notice', () => {
  assert.equal(signInNotice({ hasError: false, linkSent: false, returnPath: null }), null);
});

test('lifetimeMinutes turns the link lifetime into whole minutes, at least one', () => {
  assert.equal(lifetimeMinutes(600), 10);
  assert.equal(lifetimeMinutes(30), 1);
});

test('the storage key is namespaced to the sign-in page', () => {
  assert.match(SENT_TO_KEY, /^studio\.signIn\./);
});

test('signedInLanding: the link route landing hop shows the signing-in page, every other signed-in visit redirects', () => {
  assert.equal(signedInLanding('session-not-kept'), 'show-continuing');
  for (const h of [undefined, '', 'invalid-code', 'ervenytelen-link', '__proto__']) assert.equal(signedInLanding(h), 'redirect', String(h));
});

test('the pending label names the wait after about three seconds', () => {
  assert.equal(SLOW_PENDING_AFTER_MS, 3000);
  const button = readFileSync(new URL('../../components/studio/sign-in-submit.tsx', import.meta.url), 'utf8');
  assert.match(button, /SLOW_PENDING_AFTER_MS/);
  assert.match(button, /slow && slowLabel \? slowLabel : pendingLabel/);
});

test('the code action goes straight to the target and no longer hops through session-not-kept', () => {
  const actions = readFileSync(new URL('../../app/[locale]/(studio)/studio/belepes/actions.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(actions, /vissza\('session-not-kept'/);
  assert.match(actions, /redirect\(visszaut \?\? '\/studio\/'\);\s*\n\}\s*$/);
});

test('the sign-in and Studio headings carry an explicit foreground token, so a tenant heading rule cannot recolour them', () => {
  for (const f of ['../../app/[locale]/(studio)/studio/belepes/page.tsx', '../../app/[locale]/(studio)/studio/page.tsx']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    for (const h1 of src.match(/<h1 className="[^"]*"/g) ?? []) assert.match(h1, /text-neutral-100/, `${f}: ${h1}`);
  }
});

test('every new sign-in line has its hu and en pair', () => {
  for (const l of ['hu', 'en']) {
    const si = JSON.parse(readFileSync(new URL(`../../../messages/mag/${l}.json`, import.meta.url), 'utf8')).studio.signIn;
    for (const v of [si.pending.slow, si.continuing.text, si.continuing.link]) assert.equal(typeof v === 'string' && v.length > 5, true, l);
  }
});

test('the sign-in page hides the magic-link and code forms when STUDIO_MAIL is off', () => {
  const page = readFileSync(new URL('../../app/[locale]/(studio)/studio/belepes/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /parseMailMode\(process\.env\.STUDIO_MAIL\)\s*!==\s*'off'/);
  assert.match(page, /\{mailEnabled\s*&&\s*\(/);
});
