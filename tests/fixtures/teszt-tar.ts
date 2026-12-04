/**
 * A MAG TESZT-TÁRA — `studio-packaging` 4.7. Csak tesztek importálják.
 *
 * A `tests/fixtures/tar/` a mag befagyasztott, márka-mentesített fixture-tára (l.
 * `scripts/studio-core/teszt-tar.mjs`). A mag selftestjei EZT olvassák, nem a bérlő élő
 * `content/`-jét — így egy tartalom-szerkesztés nem buktathatja a mag tesztjeit, és a
 * studio-core ugyanezen a tárán mér.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { validateNavDocument, type NavDocument } from '../../src/lib/nav/nav-model.ts';

export const TESZT_TAR = join('tests', 'fixtures', 'tar');

/**
 * Whether the fixture store is present. It is not shipped (it is out of `ownership.json` `coreOther`), so a tenant tree
 * or the public core has no `tests/fixtures/tar/`; there the tests that read it skip with `TEST_STORE_SKIP` as their reason.
 */
export const TEST_STORE_PRESENT = existsSync(join(TESZT_TAR, 'nav.hu.json'));

/** The `skip` option for a test that reads the fixture store: `false` when it is present, else the stated reason. */
export const TEST_STORE_SKIP: false | string = TEST_STORE_PRESENT
  ? false
  : 'tests/fixtures/tar/ is absent: the fixture store is not shipped in this tree';

/** A teszt-tár menü-dokumentuma, validálva — a `loadNavDocument` párja. */
export function tesztNav(locale: string): NavDocument {
  return validateNavDocument(JSON.parse(readFileSync(join(TESZT_TAR, `nav.${locale}.json`), 'utf8')), `nav.${locale}.json`);
}
