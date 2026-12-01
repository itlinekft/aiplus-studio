import assert from 'node:assert/strict';
import { test } from 'node:test';

import { passwordProblems } from './password.ts';

const HU_ACCENT = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;

test('PASSWORD-EN: the objections are English, and the Hungarian is pinned byte for byte', () => {
  const hu = passwordProblems(' aa', { email: null, displayName: null });
  assert.deepEqual(hu, [
    `Legalább ${(hu[0]!.match(/Legalább (\d+)/) ?? [])[1]} karakter kell — ez 3.`,
    'Ne kezdődjön és ne végződjön szóközzel.',
    'Túl kevés különböző karakter van benne.',
  ]);
  const en = passwordProblems(' aa', {}, 'en');
  assert.equal(en.length, 3);
  assert.match(en[0]!, /^At least \d+ characters required — this is 3\.$/);
  assert.equal(en[1], 'Must not start or end with a space.');
  assert.equal(en[2], 'Too few distinct characters.');
  for (const p of en) assert.doesNotMatch(p, HU_ACCENT);
  const sajat = passwordProblems('Kovacs-Janos-2026!', { displayName: 'Kovacs' }, 'en');
  assert.deepEqual(sajat, ['Must not contain your name, the first part of your email, or the company name.']);
  assert.deepEqual(passwordProblems('Kovacs-Janos-2026!', { displayName: 'Kovacs' }), ['Ne tartalmazza a nevet, az e-mail-cím elejét vagy a cégnevet.']);
});
