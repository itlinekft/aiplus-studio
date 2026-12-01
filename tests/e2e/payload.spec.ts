import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

/**
 * MOTION-PAYLOAD-001 — `studio-i18n-en` 1.1, design D1, D2. The public pages' payload and headers stay the site's:
 *
 * - `/` and `/en` carry none of the catalogue's `studio` and `mcp` messages, in the HTML or its RSC payload. The probe
 *   is each key's own name together with the start of its value, both taken from the catalogue, not a bare prefix
 *   that site prose or a URL could match;
 * - no public response sets a cookie or varies on one (the Studio's language cookie is read by the Studio only).
 *
 * The unit half is `src/i18n/namespaces.test.ts` (the global client list is `nav` and `error` only).
 */

const ROOT = join(import.meta.dirname, '..', '..');

function probes(): string[] {
  const out = new Set<string>();
  const walk = (node: unknown, key: string) => {
    if (typeof node === 'string') {
      const start = JSON.stringify(node).slice(1, 17);
      if (start.length >= 4) out.add(`"${key}":"${start}`);
    } else if (node !== null && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) walk(v, k);
    }
  };
  for (const lang of ['hu', 'en']) {
    const core = JSON.parse(readFileSync(join(ROOT, 'messages', 'mag', `${lang}.json`), 'utf8')) as Record<string, unknown>;
    walk(core.studio, 'studio');
    walk(core.mcp, 'mcp');
  }
  return [...out];
}

test.describe('MOTION-PAYLOAD-001: the public pages carry no Studio catalogue and set no cookie @smoke', () => {
  const PROBES = probes();

  test('the probes come from the catalogue', () => {
    expect(PROBES.length).toBeGreaterThan(10);
  });

  for (const ut of ['/', '/en']) {
    test(`${ut}`, async ({ request }) => {
      const v = await request.get(ut, { headers: { Cookie: 'studio_ui_lang=en' } });
      if (ut === '/en' && v.status() === 404) return; // a Hungarian-only site has no `/en`
      expect(v.status(), ut).toBe(200);
      const headers = v.headers();
      expect(headers['set-cookie'], `${ut} sets a cookie`).toBeUndefined();
      expect(headers['vary'] ?? '', `${ut} varies on a cookie or the language`).not.toMatch(/cookie|accept-language/i);
      // The RSC payload sits in the HTML as escaped JSON strings: unescape the quotes once.
      const html = (await v.text()).replace(/\\"/g, '"');
      for (const p of PROBES) expect(html.includes(p), `${ut} carries ${p}`).toBe(false);
      expect(html).not.toContain('data-ui-lang-switch');
    });
  }
});
