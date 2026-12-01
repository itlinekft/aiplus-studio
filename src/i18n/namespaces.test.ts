import assert from 'node:assert/strict';
import { test } from 'node:test';

import { studioMessages } from '../lib/copy-resolver.ts';
import { GLOBAL_CLIENT_NAMESPACES, pickNamespaces } from './namespaces.ts';

// `studio-i18n-en` 1.1, design D2: the reason the Studio layout once kept no catalogue, as a test. The global client
// list hands every public page `nav` and `error` only; the Studio's `studio` and the model-facing `mcp` never.

test('the global client namespaces are nav and error only', () => {
  assert.deepEqual([...GLOBAL_CLIENT_NAMESPACES], ['nav', 'error']);
  for (const lang of ['hu', 'en'] as const) {
    const all = studioMessages(lang);
    assert.ok(Object.hasOwn(all, 'studio'), `the ${lang} catalogue has a studio namespace`);
    const picked = pickNamespaces(all, GLOBAL_CLIENT_NAMESPACES);
    assert.deepEqual(Object.keys(picked).sort(), ['error', 'nav']);
    assert.equal(Object.hasOwn(picked, 'studio'), false);
    assert.equal(Object.hasOwn(picked, 'mcp'), false);
  }
});

test('pickNamespaces skips a missing name and never reads the prototype', () => {
  assert.deepEqual(pickNamespaces({ nav: 1 } as Record<string, unknown>, ['nav', 'error', '__proto__', 'toString']), { nav: 1 });
});
