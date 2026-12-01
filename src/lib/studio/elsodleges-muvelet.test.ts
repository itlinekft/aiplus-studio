import assert from 'node:assert/strict';
import { test } from 'node:test';

import { elsodlegesMuvelet } from './elsodleges-muvelet.ts';
import type { LapAllapot } from './lap-allapot.ts';

// `studio-agent-view-light` 3.1 — every combination of unsaved work, draft, page state and save offered.

const ALLAPOTOK: LapAllapot[] = ['el', 'nem-el', 'utemezett', 'nincs-publikalt'];

function vart(mentetlen: boolean, draftVan: boolean, lapAllapot: LapAllapot, mentesVan: boolean) {
  if (mentetlen && mentesVan) return 'ment';
  if (draftVan) return 'kozzetesz';
  if (lapAllapot === 'nem-el' || lapAllapot === 'utemezett') return 'lathatova';
  return mentesVan ? 'ment' : null;
}

test('ELSO-01: the full table', () => {
  for (const mentetlen of [false, true])
    for (const draftVan of [false, true])
      for (const lapAllapot of ALLAPOTOK)
        for (const mentesVan of [false, true])
          assert.equal(
            elsodlegesMuvelet({ mentetlen, draftVan, lapAllapot, mentesVan }),
            vart(mentetlen, draftVan, lapAllapot, mentesVan),
            JSON.stringify({ mentetlen, draftVan, lapAllapot, mentesVan }),
          );
});

test('ELSO-02: the spec scenarios', () => {
  // An article with a draft (no save offered): Publikálás…
  assert.equal(elsodlegesMuvelet({ mentetlen: false, draftVan: true, lapAllapot: 'el', mentesVan: false }), 'kozzetesz');
  // A hidden article without a draft: Élesítés
  assert.equal(elsodlegesMuvelet({ mentetlen: false, draftVan: false, lapAllapot: 'nem-el', mentesVan: false }), 'lathatova');
  // A page with a draft and unsaved edits: Mentés
  assert.equal(elsodlegesMuvelet({ mentetlen: true, draftVan: true, lapAllapot: 'el', mentesVan: true }), 'ment');
  // A draft-only page has no Élesítés: with nothing to publish, saving is the step
  assert.equal(elsodlegesMuvelet({ mentetlen: false, draftVan: false, lapAllapot: 'nincs-publikalt', mentesVan: true }), 'ment');
  // A live page with a draft and nothing unsaved: Publikálás… (review 6.5: rows written from the spec, not the code)
  assert.equal(elsodlegesMuvelet({ mentetlen: false, draftVan: true, lapAllapot: 'el', mentesVan: true }), 'kozzetesz');
  // A draft-only page that has a draft: Publikálás…
  assert.equal(elsodlegesMuvelet({ mentetlen: false, draftVan: true, lapAllapot: 'nincs-publikalt', mentesVan: true }), 'kozzetesz');
  // A scheduled page without a draft or unsaved work: Élesítés
  assert.equal(elsodlegesMuvelet({ mentetlen: false, draftVan: false, lapAllapot: 'utemezett', mentesVan: true }), 'lathatova');
  // A live article, nothing pending: no primary
  assert.equal(elsodlegesMuvelet({ mentetlen: false, draftVan: false, lapAllapot: 'el', mentesVan: false }), null);
});
