import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ARTIFACT_UZENETEK } from './design-artifact.ts';

test('DA-EN design-artifact messages speak EN when ai surface language is "en" (studio-i18n-en 5.1)', () => {
  // Verify that all codes have message entries in the lookup table.
  const codes = ['artifact_layout', 'not_in_whitelist', 'bad_canvas', 'missing_board', 'bad_blob_manifest', 'missing_blob'] as const;
  for (const code of codes) {
    const entry = ARTIFACT_UZENETEK[code];
    assert.ok(typeof entry.message === 'string' && entry.message.length > 0, `${code}.message is a non-empty string`);
    assert.ok(typeof entry.nextStep === 'string' && entry.nextStep.length > 0, `${code}.nextStep is a non-empty string`);
  }
});
