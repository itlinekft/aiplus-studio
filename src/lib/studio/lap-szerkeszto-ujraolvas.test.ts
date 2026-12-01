import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// `page-version-history` proof 5.2 (the Cowork run of 2026-11-28): after an MCP
// restore and the door's in-place re-read, the pane showed the draft but „Publikálás…” stayed disabled, because the
// bar's draft languages came only from the server render. Structural check on the source, as `muvelet-sav.test.ts` does.

const forras = readFileSync(fileURLToPath(new URL('../../components/studio/lap-szerkeszto.tsx', import.meta.url)), 'utf8');
const kod = forras.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');

test('REREAD-DRAFT-01: the bar gets the draft languages the re-read measured, not only the server render', () => {
  assert.match(kod, /draftNyelvek=\{hatasosDraftNyelvek\}/);
  assert.doesNotMatch(kod, /draftNyelvek=\{draftNyelvek\}/);
});

test('REREAD-DRAFT-02: a re-read from the draft adds the locale, one from the published page removes it', () => {
  const kezdet = kod.indexOf('const ujraolvas = async (');
  assert.ok(kezdet >= 0, 'the re-read is found');
  const ujraolvas = kod.slice(kezdet, kod.indexOf('const mentes = ('));
  assert.match(ujraolvas, /setUjraolvasottDraft\(/);
  assert.match(ujraolvas, /v\.forras === 'draft'\s*\?\s*\(szerver\.nyelvek\.includes\(locale\) \? szerver\.nyelvek : \[\.\.\.szerver\.nyelvek, locale\]\)\s*:\s*szerver\.nyelvek\.filter\(\(n\) => n !== locale\)/);
});

test('REREAD-DRAFT-03: a new server render supersedes the re-read (keyed on the server languages)', () => {
  assert.match(kod, /ujraolvasottDraft\.kulcs === draftNyelvekKulcs \? ujraolvasottDraft\.nyelvek : draftNyelvek/);
});

test('REREAD-DRAFT-04: publishing, discarding or reverting the draft drops the re-read, so the bar leaves „mentett, nem publikált”', () => {
  assert.match(kod, /const resolveOpenPage = async \(v: MentesValasz, draftResolved = true, offerLocalDraft = true\): Promise<MentesValasz> => \{\s*if \(!v\.ok\) return v;\s*if \(draftResolved\) setUjraolvasottDraft\(null\);/);
  assert.match(kod, /kozzetesz=\{async \(override\) => resolveOpenPage\(/);
  assert.match(kod, /elvet=\{async \(\) => resolveOpenPage\(/);
  assert.match(kod, /visszavon=\{async \(\) => resolveOpenPage\(/);
});
