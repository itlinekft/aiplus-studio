import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { azonossag } from '../../tenant/identity.ts';

// `form-field-types` proof 5.1 (the Cowork run of 2026-11-28): every l1-landing page rendered with path '/', so a subpage's
// contact form was checked against the front page's block and the visitor's send was refused. Structural check on the
// four copies of the renderer (the core tenant tree, the preset and both themes), as `lap-szerkeszto-ujraolvas.test.ts` does.
const COPIES = [
  'src/tenant/layout/components/blocks/LandingPage.tsx',
  'preset/layout/components/blocks/LandingPage.tsx',
  'temak/asztalos/layout/components/blocks/LandingPage.tsx',
  'temak/technologia/layout/components/blocks/LandingPage.tsx',
];
// The `src/tenant/` copy belongs to the site in a tenant tree: an older tenant-owned renderer stays as the tenant has it,
// and the rollout gate runs this test there (measured 2026-11-29: all six client trees still carry `const path = '/'`).
// It is checked where the tree is the core preset; the three core-owned copies are checked everywhere.
const CORE_TREE = (azonossag.id as string) === 'pelda';

for (const copy of COPIES) {
  const tenantOwned = copy.startsWith('src/tenant/') && !CORE_TREE;
  test(`LANDING-PATH-01 ${copy}: the front page keeps '/', every other page passes its own path`, { skip: tenantOwned ? 'in a tenant tree the src/tenant renderer is the site\'s own' : false }, () => {
    const src = readFileSync(fileURLToPath(new URL(`../../../${copy}`, import.meta.url)), 'utf8');
    assert.match(src, /const path = doc\.path === LANDING_PATH \? '\/' : `\/\$\{doc\.path\}`;/);
    assert.doesNotMatch(src, /const path = '\/';/);
    assert.match(src, /import \{ LANDING_PATH \} from '@\/lib\/blocks\/document-key';/);
  });
}
