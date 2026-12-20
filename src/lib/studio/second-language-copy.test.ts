/**
 * `site-second-language` D1 — the refusal for a language the site does not have.
 *
 * Three fixed catalogue sentences, in hu and en: the one-language refusal on the own line and on the operator line,
 * and the refusal for a language a site with two or more does not have. Each says the rule (no language is switched on
 * in code by hand), the reason and the way out, and carries nothing from the request (C10 rule 1a).
 *
 * Every assertion holds in a tree with one language and in a tree with two: the helper takes the environment and the
 * language as arguments, and the door call is judged against the fixed sentences of both branches.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import en from '../../../messages/mag/en.json' with { type: 'json' };
import hu from '../../../messages/mag/hu.json' with { type: 'json' };
import type { ContentDoc, ContentStore, ContentVersion, ContentWrite } from '../content-store/contract.ts';
import { defaultLocale } from '../../tenant/nyelvek.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import type { MentesFuggosegek } from './lap-mentes.ts';
import { nyelviValtozat, nyelviValtozatKovetkezoLepes, singleLocaleRefusal } from './nyelvi-valtozat.ts';
import type { Subject } from './types.ts';

const CATALOGUE = { hu, en } as const;
const LANGS = ['hu', 'en'] as const;
type Lang = (typeof LANGS)[number];

const own = (lang: Lang) => CATALOGUE[lang].sajatVonal.singleLocaleOwn;
const operator = (lang: Lang) => CATALOGUE[lang].mcp.next.languageVersion.singleLocaleOperator;
const unknown = (lang: Lang) => CATALOGUE[lang].mcp.next.languageVersion.unknownLanguage;
const withBase = (sentence: string, base: string) => sentence.replaceAll('{base}', base);
const placeholders = (sentence: string) => sentence.match(/\{[^}]*\}/g) ?? [];

/** An instruction to add a language to a file, or to deploy the site again: what the sentence of UG-8 said. */
const SENDS_TO_THE_CODE = {
  hu: /add hozzá|vedd fel|írd be|telepítsd újra|újratelepít|deploy/i,
  en: /\badd (it|one|a language|the language|the new language|another language) to\b|redeploy|deploy (it|the site) again/i,
} as const;
/** The rule itself, as each language says it. */
const NOT_BY_HAND = { hu: /kézzel/, en: /by hand/ } as const;
const NOT_YET = { hu: /a Studióból egyelőre nem lehet hozzáadni/, en: /cannot be added through the Studio yet/ } as const;
const CONTENT_FIRST = { hu: /előbb az új nyelv tartalma kell/, en: /needs that language's content first/ } as const;
const PROVIDER = { hu: /a Studio szolgáltatójának/, en: /the Studio's provider/ } as const;
const OPERATOR = { hu: /az oldal üzemeltetőjének/, en: /the site's operator/ } as const;
const FILES = ['src/tenant/nyelvek.ts', 'berlo.json'] as const;

// The own line and the operator line, as `sajat-vonal.test.ts` builds them.
const GIT = { STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_REPO: 'minta-ceg/minta-tartalom', STUDIO_CONTENT_BRANCH: 'main' };
const PAT = { ...GIT, STUDIO_CONTENT_GITHUB_TOKEN: 'ghp_teszt' };
const TOKEN_SERVICE = { ...GIT, STUDIO_CONTENT_TOKEN_SERVICE_URL: 'https://token.pelda.hu', STUDIO_CONTENT_TOKEN_SECRET: 's' };
const APP = { ...GIT, STUDIO_CONTENT_GITHUB_APP_ID: '1', STUDIO_CONTENT_GITHUB_APP_KEY: 'k', STUDIO_CONTENT_GITHUB_INSTALLATION_ID: '2' };

test('SL-COPY the three sentences exist in hu and en, each with the rule, the reason and the way out', () => {
  for (const lang of LANGS) {
    for (const [name, sentence] of [['own', own(lang)], ['operator', operator(lang)], ['unknown', unknown(lang)]] as const) {
      const at = `${lang} ${name}`;
      assert.ok(typeof sentence === 'string' && sentence.trim().length > 0, at);
      assert.match(sentence, NOT_YET[lang], `${at}: a language cannot be added through the Studio yet`);
      assert.match(sentence, NOT_BY_HAND[lang], `${at}: never in code by hand`);
      assert.match(sentence, CONTENT_FIRST[lang], `${at}: the reason`);
      assert.doesNotMatch(sentence, SENDS_TO_THE_CODE[lang], `${at}: no instruction to add a language to a file or to deploy again`);
    }
    // The way out of each line; the own line has no operator behind it (`guide.test.ts` W2-5 reads the same).
    assert.match(own(lang), PROVIDER[lang], `${lang}: the own line names the Studio's provider`);
    assert.doesNotMatch(own(lang), /üzemeltető|operator/i, `${lang}: the own line names no operator`);
    assert.match(operator(lang), OPERATOR[lang], `${lang}: the operator line names the site's operator`);
    assert.match(unknown(lang), PROVIDER[lang], `${lang}: one sentence for both lines names the provider`);
    assert.match(unknown(lang), OPERATOR[lang], `${lang}: and the operator`);
  }
});

test('SL-COPY the check can fail: the sentences this change replaced sent the reader to the file and to a redeploy', () => {
  const OLD = {
    hu: 'További nyelv bekapcsolásához a saját kódrepódban, a Claude Code segítségével add hozzá az új nyelvet a src/tenant/nyelvek.ts fájlhoz, majd telepítsd újra az oldalt.',
    en: 'To enable another language, add it to src/tenant/nyelvek.ts in your own code repository using Claude Code, then redeploy the site.',
  } as const;
  for (const lang of LANGS) {
    assert.match(OLD[lang], SENDS_TO_THE_CODE[lang], lang);
    assert.doesNotMatch(OLD[lang], NOT_BY_HAND[lang], lang);
  }
});

test('SL-COPY the own-line sentence names both files as not to be edited; the other two name no file', () => {
  const FORBIDS = { hu: /ne írd át kézzel/, en: /Do not edit .* by hand/ } as const;
  for (const lang of LANGS) {
    // The sentence that holds the file names is the one that forbids the edit (a file name's own dot ends no sentence).
    const sentences = own(lang).split(/(?<=[.!?])\s+/);
    const naming = sentences.filter((s) => FILES.some((f) => s.includes(f)));
    assert.equal(naming.length, 1, `${lang}: the files are named in one sentence`);
    for (const f of FILES) assert.ok(naming[0]!.includes(f), `${lang}: ${f}`);
    assert.match(naming[0]!, FORBIDS[lang], `${lang}: named as not to be edited`);
    for (const sentence of [operator(lang), unknown(lang)]) {
      assert.doesNotMatch(sentence, /nyelvek\.ts|berlo\.json|src\//, `${lang}: an editor on the operator line has no code repository`);
    }
  }
});

test('SL-COPY the only placeholder is the site\'s own base language, or none', () => {
  for (const lang of LANGS) {
    assert.deepEqual(placeholders(own(lang)), ['{base}'], `${lang} own`);
    assert.deepEqual(placeholders(operator(lang)), ['{base}'], `${lang} operator`);
    assert.deepEqual(placeholders(unknown(lang)), [], `${lang} unknown: nothing from the request`);
  }
});

test('SL-HELPER the one-language refusal is the own-line sentence on a PAT environment and the operator one otherwise, in hu and en', () => {
  for (const lang of LANGS) {
    for (const base of ['hu', 'en']) {
      const at = `${lang}, base ${base}`;
      assert.equal(singleLocaleRefusal(base, PAT, lang), withBase(own(lang), base), `${at}: the own line`);
      assert.equal(singleLocaleRefusal(base, { ...APP, STUDIO_OWN_LINE: 'true' }, lang), withBase(own(lang), base), `${at}: the person's own App`);
      assert.equal(singleLocaleRefusal(base, TOKEN_SERVICE, lang), withBase(operator(lang), base), `${at}: the token service`);
      assert.equal(singleLocaleRefusal(base, APP, lang), withBase(operator(lang), base), `${at}: an unmarked App`);
      assert.equal(singleLocaleRefusal(base, {}, lang), withBase(operator(lang), base), `${at}: no git store`);
    }
    // Resolved, with the base language in it: before this change the own line answered with its raw key.
    const sentence = singleLocaleRefusal('hu', PAT, lang);
    assert.doesNotMatch(sentence, /^\[|[{}]/, `${lang}: ${sentence}`);
    assert.ok(sentence.includes(': hu.'), `${lang}: the base language is named`);
  }
});

/** A store held in memory that counts what was asked of it. */
function memoryStore(seed: Record<string, string>) {
  const files = new Map(Object.entries(seed));
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  let head = 1;
  let commits = 0;
  const store: ContentStore = {
    async read(path: string): Promise<ContentDoc | null> {
      const raw = files.get(path);
      return raw === undefined ? null : { bytes: enc.encode(raw), version: { oid: `oid-${head}` } };
    },
    async list(prefix: string) {
      return [...files.keys()].filter((p) => p.startsWith(prefix)).sort();
    },
    async head(): Promise<ContentVersion> {
      return { oid: `oid-${head}` };
    },
    async commit(writes: readonly ContentWrite[]) {
      for (const w of writes) {
        if (w.op === 'put') files.set(w.path, dec.decode(w.bytes));
        else files.delete(w.path);
      }
      commits += 1;
      head += 1;
      return { oid: `oid-${head}` };
    },
  };
  return { store, snapshot: () => JSON.stringify([...files.entries()].sort()), commits: () => commits };
}

test('SL-DOOR a language the site does not have is refused with a fixed sentence: the request is not echoed, nothing is written', async () => {
  // A marker no catalogue sentence can hold. On a two-language tree it reaches the unknown-language branch, on a
  // one-language tree the one-language branch; the assertions are the same.
  const MARKER = 'zz-requested-language-marker-9c41';
  const subject: Subject = {
    origin: 'human',
    editor: { id: 'human-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Proba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
  };
  const m = memoryStore({ [`pages/landing.${defaultLocale}.json`]: '{"blocks":[]}' });
  const before = m.snapshot();
  const headBefore = (await m.store.head()).oid;
  const audit = createMemoryAuditBackend();
  const f: MentesFuggosegek = { store: m.store, subject, audit: { backend: audit } };

  const result = await nyelviValtozat(f, { utak: ['/landing'], nyelvek: [MARKER] });

  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.kod, 'ervenytelen-keres', 'the refusal code is unchanged');
  assert.equal(result.hiba.includes(MARKER), false, `the request is echoed: ${result.hiba}`);
  assert.equal(JSON.stringify(result).includes(MARKER), false, 'nowhere in the result');
  assert.equal(nyelviValtozatKovetkezoLepes(result).includes(MARKER), false, 'nor in the next step');
  // The text is one of the fixed sentences, whole: the unknown-language one, or the one-language one of either line.
  const fixed = LANGS.flatMap((lang) => [unknown(lang), withBase(own(lang), defaultLocale), withBase(operator(lang), defaultLocale)]);
  assert.ok(result.hiba.startsWith('[nyelvi-valtozat] '), result.hiba);
  assert.ok(fixed.includes(result.hiba.slice('[nyelvi-valtozat] '.length)), `not a fixed catalogue sentence: ${result.hiba}`);
  assert.equal(result.terv, undefined, 'no plan');
  assert.equal(result.tervAzonosito, undefined, 'no plan id');
  // Nothing was written.
  assert.equal(m.commits(), 0, 'no commit');
  assert.equal((await m.store.head()).oid, headBefore, 'the head did not move');
  assert.equal(m.snapshot(), before, 'the store is unchanged');
});
