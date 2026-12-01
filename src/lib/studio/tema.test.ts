import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ALAP_TEMA, STUDIO_TEMA_COOKIE, feloldTema, masikTema, temaSutiSor } from './tema.ts';

// `studio-agent-view-light` 1.1 — the theme cookie.

test('TEMA-01: missing, empty and unknown values resolve to the light default', () => {
  assert.equal(ALAP_TEMA, 'vilagos');
  for (const v of [undefined, null, '', '  ', 'dark', 'SOTET', 'teljes']) assert.equal(feloldTema(v), 'vilagos');
  assert.equal(feloldTema('sotet'), 'sotet');
  assert.equal(feloldTema(' vilagos '), 'vilagos');
});

test('TEMA-02: the cookie line is a lasting, site-wide, Lax preference', () => {
  const sor = temaSutiSor('sotet');
  assert.ok(sor.startsWith(`${STUDIO_TEMA_COOKIE}=sotet;`));
  assert.match(sor, /; Path=\/;/);
  assert.match(sor, /SameSite=Lax/);
  assert.match(sor, /Max-Age=31536000\b/);
  assert.doesNotMatch(sor, /HttpOnly|Domain=/i);
});

test('TEMA-03: the switch flips between the two themes', () => {
  assert.equal(masikTema('vilagos'), 'sotet');
  assert.equal(masikTema('sotet'), 'vilagos');
});
