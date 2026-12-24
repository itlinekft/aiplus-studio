// C16 (aiplus-troubleshooting) rule 3: every user-visible refusal has an entry. Checks TROUBLESHOOTING.md against the
// setup walk's and the `studio:admin` command's catalogues and the Studio's go-live findings: each refusal key has an entry in the Hungarian and the
// English half, and each entry quotes its key's catalogue text verbatim.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { LINUX_LINES } from './check-step.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..');
const DOC = readFileSync(join(ROOT, 'TROUBLESHOOTING.md'), 'utf8');
const [HU, EN] = DOC.split('\n---\n');
const catalogue = (lang) => JSON.parse(readFileSync(join(ROOT, 'messages', 'mag', `${lang}.json`), 'utf8'));

/** The setup keys that report a pass or give a notice: no fault, so no entry. Every other key is a refusal. */
const NOT_REFUSALS = new Set([
  'resumeAt', 'walkComplete', 'openerOk', 'prereqOk', 'signinOk', 'reposOk', 'authorOk', 'vercelLoginOk', 'vercelLogoutOk', 'regionSet',
  'protectionOff', 'deployReady', 'vercelHostsRead', 'devDeploymentsPruned', 'redeployed', 'vercelOk', 'envRowsWritten',
  'secretRowsOk', 'tokensOk', 'tokenRenewed', 'envOk', 'webhookRotated', 'sessionRotated', 'oauthRotated', 'siteOk',
  'seedOk', 'inviteOpened', 'adminOk', 'connectOk', 'goliveOk', 'nextStepAfterGolive', 'secretRule', 'clipboardClear', 'paidClaudePlan',
  'vercelPlanTerms', 'vercelSignOut', 'langNote', 'ownServerOption', 'downloadsNotice', 'ghSigninNotice', 'vercelLoginNotice',
  'sensitiveBox', 'protectionNotice',
  // the contact form's optional step: what it is and how to set it (the missing note has an entry)
  'formMail', 'formMailHowTo',
  // selfhost-install-path: help, the runtime offer and restart, the prereq coverage line and the plugin line are notices
  'help', 'vercelLoginHelp', 'runtimesOffer', 'runtimesLinux', 'runtimesNoAdmin', 'restartNeeded', 'runtimeInstallCommand',
  'runtimeInstallLinux', 'runtimesNoBrew', 'tokensHowTo', 'prereqNotChecked', 'pluginListed', 'pluginListedNoVersion', 'pluginNotPublished', 'pluginListUnreadable',
  // selfhost-update-path: the update's help, status lines, passes and the notes a merge or resolve gives
  'updateHelp', 'updateUpToDate', 'updateAvailable', 'updateCoreEdits', 'updateDriverMissing', 'updateDriverSet', 'updateMerged',
  'updateDroppedFile', 'updateDroppedFilePreview', 'updateKindEdited', 'updateKindAdded', 'updateKindDeleted', 'updateCoreTookUpstream', 'updateTenantKept', 'updateResolved', 'updateAborted', 'updateChecksOk', 'updatePushed',
  // selfhost-github-app-setup: the `app` step's page lines, passes, notices and the local pages' text
  'appCreateRead', 'appCreateWrite', 'appInstall', 'appInstallTooWide', 'appToDelete', 'appOrphaned', 'appReplaced', 'appReplacedUnknown', 'appTokenNotRevoked', 'appOk',
  'appOkTokens', 'appRevokeTokens', 'renewNotNeeded', 'formMailPage', 'envRowsRemoved', 'appPageStart', 'appPageContinue', 'appPageCreated',
  'appPageDone', 'appPageNotFound', 'appPageUsed', 'appPageFailed', 'appPageRefused',
  // site-second-language-guided: the language names, the status lines and the passes of `site:language`
  'siteLanguageNameEn', 'siteLanguageNameHu', 'siteLanguageStatusOn', 'siteLanguageStatusPrepared', 'siteLanguageStatusNotPrepared',
  'siteLanguageEnabled', 'siteLanguageSynced', 'siteLanguageLiveReady',
]);

/** The `studio:admin` keys that report a pass or prompt for input: no fault, so no entry. */
const ADMIN_NOT_REFUSALS = new Set([
  'seedDone', 'firstAdminDone', 'inviteOpened', 'inviteReissued', 'passwordPrompt', 'passwordAgain', 'usageStoreEnv', 'usage',
  'noLiveKey', 'keysRevoked', 'passwordSet', 'keyIssued', 'fileStoreCommit', 'newPasswordPrompt',
  'editorInvited', 'editorInviteReissued', 'editorRevoked', 'editorAlreadyRevoked', 'editorRestored',
]);

/** A catalogue text as the quotes an entry shows: an ICU `select` gives one quote per branch. */
function quotes(text) {
  const m = /^\{\w+, select, (.*)\}$/s.exec(text);
  return m ? [...m[1].matchAll(/(\w+) \{([^{}]*)\}/g)].map((x) => x[2]) : [text];
}

/** The entry (from its `### ` heading to the next one) whose message-key line names `name`. */
function entryOf(half, name) {
  const entries = half.split('\n### ').slice(1);
  return entries.find((e) => new RegExp(`^- \\*\\*(Üzenetkulcs|Message key)\\.\\*\\* .*\`${name.replace(/\./g, '\\.')}\``, 'm').test(e));
}

test('the guide has a Hungarian half first and an English half second', () => {
  assert.ok(HU.startsWith('# Hibaelhárítás (magyar)'));
  assert.ok(EN?.trimStart().startsWith('# Troubleshooting (English)'));
});

test('the pass and notice list names only keys the catalogue holds', () => {
  const setup = catalogue('hu').setup;
  assert.deepEqual([...NOT_REFUSALS].filter((k) => !(k in setup)), []);
  const admin = catalogue('hu').studioAdmin;
  assert.deepEqual([...ADMIN_NOT_REFUSALS].filter((k) => !(k in admin)), []);
});

for (const [lang, half] of [['hu', HU], ['en', EN]]) {
  test(`every setup refusal has an entry quoting its ${lang} text`, () => {
    const setup = catalogue(lang).setup;
    const missing = [];
    for (const [key, text] of Object.entries(setup)) {
      if (NOT_REFUSALS.has(key)) continue;
      const e = entryOf(half, `setup.${key}`);
      if (!e) missing.push(`setup.${key} (no entry)`);
      else for (const q of quotes(text)) if (!e.includes(`> ${q}`)) missing.push(`setup.${key} (symptom not verbatim)`);
    }
    assert.deepEqual(missing, []);
  });

  test(`every studio:admin refusal has an entry quoting its ${lang} text`, () => {
    const admin = catalogue(lang).studioAdmin;
    const missing = [];
    for (const [key, text] of Object.entries(admin)) {
      if (ADMIN_NOT_REFUSALS.has(key)) continue;
      const e = entryOf(half, `studioAdmin.${key}`);
      if (!e) missing.push(`studioAdmin.${key} (no entry)`);
      else for (const q of quotes(text)) if (!e.includes(`> ${q}`)) missing.push(`studioAdmin.${key} (symptom not verbatim)`);
    }
    assert.deepEqual(missing, []);
  });

  test(`every go-live finding has an entry quoting its ${lang} text`, () => {
    const findings = catalogue(lang).studio.golive.findings;
    const missing = [];
    for (const [key, text] of Object.entries(findings)) {
      const e = entryOf(half, `studio.golive.findings.${key}`);
      if (!e) missing.push(`${key} (no entry)`);
      else for (const q of quotes(text)) if (!e.includes(`> ${q}`)) missing.push(`${key} (symptom not verbatim)`);
    }
    assert.deepEqual(missing, []);
  });

  test(`every ${lang} entry carries all seven C16 fields`, () => {
    const labels = lang === 'hu'
      ? ['Tünet', 'Hol', 'Ok', 'Ellenőrzés', 'Javítás', 'Ki', 'Mióta / javítva']
      : ['Symptom', 'Where', 'Cause', 'Check', 'Fix', 'Who', 'Since / fixed in'];
    const incomplete = half.split('\n### ').slice(1)
      .filter((e) => labels.some((l) => !e.includes(`- **${l}`)))
      .map((e) => e.split('\n')[0]);
    assert.deepEqual(incomplete, []);
  });
}

// ── studio-error-registry D5: the registry's codes and the guide's error-code lines, both ways ───────────────────────
import { ALL_ERROR_CODES, PERSON_VISIBLE_CODES } from '../../src/lib/studio/error-codes.ts';

/** What is wrong between one half's `Hibakód` / `Error code` lines and the registry. Empty when they agree. */
export function codeFindings(half, label, visible = PERSON_VISIBLE_CODES, registered = ALL_ERROR_CODES) {
  const named = new Map();
  for (const e of half.split('\n### ').slice(1)) {
    const line = new RegExp(`^- \\*\\*${label}\\.\\*\\* (.*)$`, 'm').exec(e);
    if (!line) continue;
    for (const [, code] of line[1].matchAll(/`([^`]+)`/g)) named.set(code, e.split(' · ')[0]);
  }
  const out = [];
  for (const [surface, codes] of Object.entries(visible))
    for (const code of codes) if (!named.has(code)) out.push(`${code} (${surface}): no entry`);
  for (const [code, entry] of named) if (!registered.has(code)) out.push(`${entry} names ${code}: not registered`);
  return out;
}

for (const [lang, half, label] of [['hu', HU, 'Hibakód'], ['en', EN, 'Error code']]) {
  test(`every person-visible error code has a ${lang} entry, and every code an entry names is registered`, () => {
    assert.deepEqual(codeFindings(half, label), []);
  });
}

test('mutation: a code without an entry, and an entry naming an invented code, both fail', () => {
  const half = '# x\n### D-1 · Nincs · a\n\n- **Hibakód.** `konfliktus`, `kitalalt_kod`\n';
  const out = codeFindings(half, 'Hibakód', { door: ['konfliktus', 'mentes_sikertelen'] });
  assert.deepEqual(out, ['mentes_sikertelen (door): no entry', 'D-1 names kitalalt_kod: not registered']);
  // An internal code needs no entry, and naming one is allowed.
  assert.deepEqual(codeFindings('# x\n### X-1 · a\n\n- **Hibakód.** `http`\n', 'Hibakód', { door: [] }), []);
});

test('E-1 gives the same Linux install lines as the README and the setup, in both languages', () => {
  for (const half of [HU, EN]) {
    const at = half.indexOf('### E-1 ·');
    assert.ok(at >= 0, 'E-1 is in each half');
    const entry = half.slice(at, half.indexOf('### E-2 ·', at));
    for (const tool of ['git', 'gh', 'node']) assert.ok(entry.includes(LINUX_LINES[tool]), `E-1 quotes the ${tool} line`);
  }
});

test('every entry id of the setup and studio:admin part is unique, in both halves of the guide', () => {
  // the part `scripts/troubleshooting/entries.mjs` writes; the error-code parts after it number their own entries
  for (const [half, end] of [[HU, '\n## Ami hibának látszik'], [EN, '\n## What looks like a fault']]) {
    assert.ok(half.includes(end), end);
    const ids = [...half.slice(0, half.indexOf(end)).matchAll(/^### ([A-Z]+-\d+) · /gm)].map((m) => m[1]);
    assert.ok(ids.length > 0);
    const seen = new Set();
    for (const id of ids) {
      assert.ok(!seen.has(id), `duplicate entry id ${id}`);
      seen.add(id);
    }
  }
});
