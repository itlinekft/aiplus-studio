import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

/*
 * SELFTEST — the pane's password field (`invitation-step-up` D4, the security review). A source check, as the unit
 * suite has no DOM: React writes a CONTROLLED input's value into its `value` attribute, so the password field must
 * carry no `value` prop, read its text from a ref, keep password managers from filling it, and the request must be
 * frozen (the form locked) while a confirm is open. The browser walk is proof 5.2.
 */

const src = readFileSync(new URL('./editors-panel.tsx', import.meta.url), 'utf8');
const field = src.slice(src.lastIndexOf('<input', src.indexOf('data-invite-password')), src.indexOf('data-invite-password'));

test('EP-1 the password field is uncontrolled and not filled by a password manager', () => {
  assert.ok(field.includes('type="password"'), 'the field is not a password field');
  assert.equal(/\bvalue=\{/.test(field), false, 'the password field is controlled: its text lands in the value attribute');
  assert.equal(/\bdefaultValue=/.test(field), false);
  assert.ok(field.includes('ref={passwordRef}'));
  assert.ok(field.includes('autoComplete="new-password"'), 'a saved sign-in password could be filled in');
  assert.equal(/setPassword\(|useState\(''\)[^;]*password/i.test(src), false, 'the password is kept in React state');
});

test('EP-2 the request is frozen while the confirm is open: the form is locked and the action sends the snapshot', () => {
  for (const marker of ['data-invite-name', 'data-invite-email', 'data-invite-role']) {
    const at = src.indexOf(marker);
    const el = src.slice(src.lastIndexOf('<', at), src.indexOf('>', at) + 1);
    assert.ok(el.includes('disabled={confirmMake !== null}'), `${marker} stays editable during the confirm`);
  }
  assert.ok(src.includes('inviteColleagueAction({ ...request, password: typed })'), 'the action reads the live form, not the snapshot');
  assert.ok(src.includes("t('makeConfirm', { email: confirmMake.email"), 'the label reads the live form');
});

test('EP-3 a refused copy is never silent: the older copy path runs, then the failure message (invite-colleague 6.1)', () => {
  const copy = src.slice(src.indexOf('const copy = async'), src.indexOf('};', src.indexOf('const copy = async')));
  assert.ok(copy.includes('copyByCommand(url)'), 'no fallback when the clipboard API is refused');
  assert.ok(copy.includes("setMessage(t('copyFailed'))"), 'a failed copy shows nothing');
  const byCommand = src.slice(src.indexOf('const copyByCommand'), src.indexOf('const copy = async'));
  assert.ok(byCommand.includes("field.value = ''") && byCommand.includes('field.remove()'), 'the full link outlives the click in the page');
});

test('EP-4 the row an action changed shows the action\'s answer, not the lagging props (invite-colleague 6.2)', () => {
  assert.ok(src.includes('rows.map((e) =>'), 'the list renders the props, not the merged rows');
  const revoke = src.slice(src.indexOf('const revoke = async'), src.indexOf('const copyByCommand'));
  assert.ok(revoke.includes('setChanged('), 'a revoke leaves the row as it was');
});

test('EP-5 the copy cannot hang: the older command runs first inside the click, the clipboard API has a time limit', () => {
  const copy = src.slice(src.indexOf('const copy = async'), src.indexOf('};', src.indexOf('const copy = async')));
  assert.ok(copy.indexOf('copyByCommand(url)') < copy.indexOf('navigator.clipboard.writeText'), 'the command path must run before any await');
  assert.ok(copy.includes('Promise.race(') && copy.includes('COPY_TIMEOUT_MS'), 'a clipboard promise that never settles leaves the button silent');
  assert.match(src, /const COPY_TIMEOUT_MS = \d+;/);
  assert.ok(copy.includes('clearTimeout(timer)'), 'the limit timer outlives a copy that succeeded');
  // after the await the box may be closed, revoked or replaced: only the copied link is masked, nothing is brought back
  assert.ok(copy.includes('setLink((cur) => (cur !== null && cur.url === url ?'), 'a stale link object is written back after the await');
  assert.equal(copy.includes('setLink({ ...link'), false);
});

test('EP-6 the auto-connect row (studio-auto-connect D4): copy from the catalogue, the action\'s answer is the newer state, a refusal is mapped by code', () => {
  const row = src.slice(src.indexOf('function AutoConnectRow'));
  assert.ok(row.includes("useTranslations('studio.autoConnect')"), 'the row copy is not from the catalogue');
  assert.ok(row.includes('setAutoConnectAction(input)'), 'the row writes through the admin action');
  assert.ok(row.includes('setState((s) => ({ ...s, ...v.autoConnect }))'), 'the row shows the props, not the action\'s answer');
  assert.ok(row.includes('AUTO_CONNECT_ERRORS.has(v.error)') && row.includes('t(`error.${v.error}`)'), 'a refusal is not mapped by its code');
  assert.equal(/\{v\.message\}|setNote\(v\.message/.test(row), false, 'the server text is echoed');
  // 8.4: the row shows who changed the setting last and when
  assert.ok(row.includes("t('updated', { at: state.updatedAt, by: state.updatedBy })"), 'the row does not show updatedAt and updatedBy');
  assert.ok(src.includes('{autoConnect ? <AutoConnectRow initial={autoConnect} /> : null}'), 'the row is not mounted in the panel');
  // every error code the core can answer has its catalogue line in both languages
  for (const lang of ['hu', 'en']) {
    const cat = JSON.parse(readFileSync(new URL(`../../../messages/mag/${lang}.json`, import.meta.url), 'utf8')) as { studio: { autoConnect: { error: Record<string, string> } } };
    for (const code of ['not_allowed', 'invalid_issuer', 'too_many_issuers', 'no_pinned_origin', 'nothing_to_change', 'conflict', 'needs_pane', 'failed']) {
      assert.ok(cat.studio.autoConnect.error[code], `${lang}: no catalogue line for ${code}`);
    }
  }
});

test('EP-7 invite button validates name and e-mail before locking the form and asking for the admin password', () => {
  const at = src.indexOf('data-invite-make');
  const make = src.slice(src.lastIndexOf('<button', at), at);
  assert.ok(make.includes("t('error.invalid_name')"), 'empty name should show error before password confirm');
  assert.ok(make.includes("t('error.invalid_email')"), 'invalid email should show error before password confirm');
  assert.ok(make.indexOf("t('error.invalid_email')") < make.indexOf('setConfirmMake('), 'email check must happen before setConfirmMake');
});
