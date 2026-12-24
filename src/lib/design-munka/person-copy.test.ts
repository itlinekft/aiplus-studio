import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { COPY_LANGS, resolveCopy, type CopyLang, type CopyVars } from '../copy-resolver.ts';
import type { EditorRole } from '../studio/types.ts';
import { FINDING_CAUSES } from './findings.ts';
import { MUNKA_ALLAPOTOK, MUNKA_HIBA_KODOK } from './munka.ts';

// The person's copy of the „Kinézet" section, the back control and the header's role. The section builds its keys at
// run time (`studio.appearance.state.<state>`, `.jobError.<code>.*`, `.findingCause.<cause>`), so a key missing from a
// catalogue would show as a bracketed key path on the screen. This file pins the catalogues alone: every key exists in
// both languages, and no sentence of the section carries what only the person's Claude reads (a tool name, a gate
// code, a design file name, a colour code) or sends the person to somebody else.

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../../..');

type Tree = { readonly [key: string]: string | Tree };

/** The core catalogue of a language, as stored. */
function core(lang: CopyLang): Tree {
  return JSON.parse(readFileSync(join(ROOT, 'messages', 'mag', `${lang}.json`), 'utf8')) as Tree;
}

/** The stored value at a dotted key; fails when the key is absent in that language (the resolver would fall back). */
function stored(lang: CopyLang, key: string): string | Tree {
  let at: string | Tree = core(lang);
  for (const part of key.split('.')) {
    assert.ok(typeof at === 'object' && part in at, `${lang} ${key} is missing`);
    at = (at as Tree)[part]!;
  }
  return at;
}

/** Every sentence under a dotted key, with its own key. */
function sentences(lang: CopyLang, key: string): [string, string][] {
  const at = stored(lang, key);
  if (typeof at === 'string') return [[key, at]];
  return Object.keys(at).flatMap((k) => sentences(lang, `${key}.${k}`));
}

/** The stored sentence, proven to be the one the screen gets: present in the language, not empty, no fallback. */
function sentence(lang: CopyLang, key: string, vars: CopyVars = {}): string {
  const raw = stored(lang, key);
  assert.equal(typeof raw, 'string', `${lang} ${key} is a group, not a sentence`);
  const logged: string[] = [];
  const orig = console.warn;
  console.warn = (...a: unknown[]) => void logged.push(a.map(String).join(' '));
  let text: string;
  try {
    text = resolveCopy(key, vars, lang);
  } finally {
    console.warn = orig;
  }
  assert.deepEqual(logged, [], `${lang} ${key} resolved through a fallback`);
  assert.notEqual(text.trim(), '', `${lang} ${key} is empty`);
  assert.doesNotMatch(text, /\{/, `${lang} ${key} left a placeholder`);
  assert.doesNotMatch(text, /\[(mcp|studio)\./, `${lang} ${key} shows its key path`);
  return text;
}

/** The keys of a group, as stored. */
function keysOf(lang: CopyLang, key: string): string[] {
  const at = stored(lang, key);
  assert.equal(typeof at, 'object', `${lang} ${key} is not a group`);
  return Object.keys(at).sort();
}

const ERROR_KEYS = [...MUNKA_HIBA_KODOK, 'discardBlocked'] as const;
const KINDS = ['overflow', 'colour'] as const;
const WHERES = ['design', 'none'] as const;
/** Closed by the type: a new role fails the type check here until its word is in the catalogues. */
const ROLES: Readonly<Record<EditorRole, true>> = { admin: true, publikalo: true, szerkeszto: true, olvaso: true };

/** The groups whose sentences the section shows for a failed job. */
const GUARDED_GROUPS = ['jobError', 'findingCause', 'findingKind', 'findingWhere'] as const;

/** What only the person's Claude reads: a tool name, a design file name, a colour code, a gate code. */
const INTERNALS: readonly (readonly [string, RegExp])[] = [
  ['a tool name', /get_/],
  ['a design file name', /\.dc\.html/],
  ['a colour code', /#[0-9a-f]{3,6}/i],
  ['a gate code', /\bT\d\b/],
];

/** The send-off expression of the design job's own sweep (`findings.test.ts`), kept the same by the test below. */
const SEND_OFF_RE = /csapat|üzemeltet|fejlesztő|meghívott|szólj annak|\boperator\b|\bteam\b|\bdeveloper\b|invited you/i;

test('PC-01 every job state has its sentence in both languages, and no state is left over', () => {
  for (const lang of COPY_LANGS) {
    for (const state of MUNKA_ALLAPOTOK) sentence(lang, `studio.appearance.state.${state}`);
    assert.deepEqual(keysOf(lang, 'studio.appearance.state'), [...MUNKA_ALLAPOTOK].sort(), `${lang} states`);
  }
});

test('PC-02 every job error code and the blocked discard have a sentence and a next step in both languages', () => {
  for (const lang of COPY_LANGS) {
    for (const code of ERROR_KEYS) {
      sentence(lang, `studio.appearance.jobError.${code}.message`);
      sentence(lang, `studio.appearance.jobError.${code}.nextStep`);
      assert.deepEqual(keysOf(lang, `studio.appearance.jobError.${code}`), ['message', 'nextStep'], `${lang} ${code}`);
    }
    assert.deepEqual(keysOf(lang, 'studio.appearance.jobError'), [...ERROR_KEYS].sort(), `${lang} error codes`);
  }
});

test('PC-03 every cause, kind and place of a finding has its words, and the row puts the place before the kind', () => {
  for (const lang of COPY_LANGS) {
    for (const cause of FINDING_CAUSES) sentence(lang, `studio.appearance.findingCause.${cause}`);
    for (const kind of KINDS) sentence(lang, `studio.appearance.findingKind.${kind}`);
    for (const where of WHERES) sentence(lang, `studio.appearance.findingWhere.${where}`);
    assert.deepEqual(keysOf(lang, 'studio.appearance.findingCause'), [...FINDING_CAUSES].sort(), `${lang} causes`);
    assert.deepEqual(keysOf(lang, 'studio.appearance.findingKind'), [...KINDS].sort(), `${lang} kinds`);
    assert.deepEqual(keysOf(lang, 'studio.appearance.findingWhere'), [...WHERES].sort(), `${lang} places`);
    const kind = sentence(lang, 'studio.appearance.findingKind.overflow');
    assert.equal(sentence(lang, 'studio.appearance.findingLine', { where: '/kapcsolat', kind }), `/kapcsolat: ${kind}`, `${lang} row`);
  }
  // the two rows of the red job the owner saw, in the person's words
  const row = (where: string, kind: string) => resolveCopy('studio.appearance.findingLine', { where, kind }, 'hu');
  assert.equal(row('/kapcsolat', sentence('hu', 'studio.appearance.findingKind.overflow')), '/kapcsolat: telefonon nem fér el a szélességben');
  assert.equal(
    row(sentence('hu', 'studio.appearance.findingWhere.design'), sentence('hu', 'studio.appearance.findingKind.colour')),
    'a design egyik lapja: eltér a terv színétől',
  );
});

test('PC-04 the four role words exist in both languages, and the publisher is not shown by its key', () => {
  for (const lang of COPY_LANGS) {
    for (const role of Object.keys(ROLES)) sentence(lang, `studio.editors.role.${role}`);
    assert.deepEqual(keysOf(lang, 'studio.editors.role'), Object.keys(ROLES).sort(), `${lang} roles`);
    assert.notEqual(sentence(lang, 'studio.editors.role.publikalo'), 'publikalo', `${lang} publisher`);
  }
  assert.equal(sentence('hu', 'studio.editors.role.publikalo'), 'publikáló');
  assert.equal(sentence('en', 'studio.editors.role.publikalo'), 'publisher');
});

test('PC-05 no sentence of a failed job shows a tool name, a design file name, a colour code or a gate code', () => {
  let read = 0;
  for (const lang of COPY_LANGS) {
    for (const group of GUARDED_GROUPS) {
      for (const [key, text] of sentences(lang, `studio.appearance.${group}`)) {
        read += 1;
        for (const [what, re] of INTERNALS) assert.doesNotMatch(text, re, `${lang} ${key} shows ${what}`);
        assert.doesNotMatch(text, SEND_OFF_RE, `${lang} ${key} sends the person to somebody else`);
      }
    }
  }
  // 10 errors × 2 sentences, 4 causes, 2 kinds, 2 places, in two languages
  assert.equal(read, 2 * (ERROR_KEYS.length * 2 + FINDING_CAUSES.length + KINDS.length + WHERES.length), 'the sweep reads the copy');
});

test('PC-06 the send-off expression is the one the design job sweeps its own sentences with', () => {
  const source = readFileSync(join(HERE, 'findings.test.ts'), 'utf8');
  assert.ok(source.includes(`const SEND_OFF_RE = ${String(SEND_OFF_RE)};`), 'findings.test.ts holds another expression');
});

test('PC-07 a job that ended red on its checks: the live site is unchanged, a new job runs only after the yes', () => {
  const step = (lang: CopyLang) => sentence(lang, 'studio.appearance.jobError.kapu_piros.nextStep');
  assert.match(sentence('hu', 'studio.appearance.jobError.kapu_piros.message'), /nem ment át az ellenőrzéseken/);
  assert.match(step('hu'), /Az élő oldal változatlan/);
  assert.match(step('hu'), /Claude-od/);
  assert.match(step('hu'), /teljes újabb futás, ezért csak a te igened után indul/);
  assert.match(sentence('en', 'studio.appearance.jobError.kapu_piros.message'), /did not pass its checks/);
  assert.match(step('en'), /The live site is unchanged/);
  assert.match(step('en'), /Your Claude/);
  assert.match(step('en'), /whole new run, so it starts only after your yes/);
});

test('PC-08 a blocked discard: a retry does not help, a go-live publishes the whole preview, a new look replaces it', () => {
  const asks: Record<CopyLang, readonly RegExp[]> = {
    hu: [
      /Az élő oldal és a publikált tartalom változatlan/,
      /az elvetés újrakérése most nem segít/,
      /az elvetés gombja visszajön/,
      /Ha addig élesítesz, minden kimegy, ami az előnézeten van, ezért előtte nézd meg/,
      /kérj a Claude-odtól új kinézetet: az új előnézet leváltja ezt/,
    ],
    en: [
      /The live site and the published content are unchanged/,
      /asking for the discard again does not help now/,
      /the discard button comes back/,
      /everything on the preview goes out, so look at it first/,
      /ask your Claude for a new one meanwhile: the new preview replaces this one/,
    ],
  };
  for (const lang of COPY_LANGS) {
    const step = sentence(lang, 'studio.appearance.jobError.discardBlocked.nextStep');
    for (const re of asks[lang]) assert.match(step, re, lang);
    // the blocked discard does not offer what cannot succeed; the plain failed discard still does
    assert.notEqual(step, sentence(lang, 'studio.appearance.jobError.elvetes_bukott.nextStep'), lang);
  }
  assert.match(sentence('hu', 'studio.appearance.jobError.discardBlocked.message'), /most nem vethető el/);
  assert.match(sentence('en', 'studio.appearance.jobError.discardBlocked.message'), /cannot be discarded now/);
  assert.match(sentence('hu', 'studio.appearance.jobError.elvetes_bukott.nextStep'), /újra kérheted/);
  assert.match(sentence('en', 'studio.appearance.jobError.elvetes_bukott.nextStep'), /ask for the discard again/);
});

test('PC-09 every error whose own text says so keeps that the live site is unchanged', () => {
  const unchanged: Record<CopyLang, RegExp> = { hu: /Az élő oldal (és a publikált tartalom )?változatlan/, en: /The live site (and the published content )?(is|are) unchanged/ };
  for (const lang of COPY_LANGS) {
    for (const code of ['kapu_piros', 'telepites_bukott', 'futtato_hiba', 'futtato_megszakadt', 'pack_not_answered', 'elvetes_bukott', 'discard_stuck', 'discardBlocked'] as const) {
      assert.match(sentence(lang, `studio.appearance.jobError.${code}.nextStep`), unchanged[lang], `${lang} ${code}`);
    }
  }
  assert.match(sentence('hu', 'studio.appearance.jobError.elesites_bukott.nextStep'), /Az élő oldal a régi kinézettel fut tovább/);
  assert.match(sentence('en', 'studio.appearance.jobError.elesites_bukott.nextStep'), /The live site keeps running with the old appearance/);
});

test('PC-10 the section is English in English: no state or error sentence is the Hungarian one', () => {
  const keys = [
    ...MUNKA_ALLAPOTOK.map((s) => `studio.appearance.state.${s}`),
    ...ERROR_KEYS.flatMap((c) => [`studio.appearance.jobError.${c}.message`, `studio.appearance.jobError.${c}.nextStep`]),
    ...FINDING_CAUSES.map((c) => `studio.appearance.findingCause.${c}`),
    ...KINDS.map((k) => `studio.appearance.findingKind.${k}`),
    ...WHERES.map((w) => `studio.appearance.findingWhere.${w}`),
  ];
  for (const key of keys) {
    assert.notEqual(sentence('en', key), sentence('hu', key), key);
    assert.doesNotMatch(sentence('en', key), /[áéíóöőúüű]/i, `en ${key} has a Hungarian letter`);
  }
});

test('PC-11 the back control: no typed arrow, and its visible word is inside its name', () => {
  for (const lang of COPY_LANGS) {
    const word = sentence(lang, 'studio.chrome.backToStudio');
    const name = sentence(lang, 'studio.chrome.backToStudioLabel');
    assert.equal(word, 'Studio', lang);
    assert.ok(name.includes(word), `${lang}: the name holds the visible word`);
    for (const text of [word, name]) assert.doesNotMatch(text, /[←‹<]/, `${lang}: a typed arrow`);
  }
  assert.equal(sentence('hu', 'studio.chrome.backToStudioLabel'), 'Vissza a Studio kezdőlapjára');
  assert.equal(sentence('en', 'studio.chrome.backToStudioLabel'), 'Back to the Studio home');
});
