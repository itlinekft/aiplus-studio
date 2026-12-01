/**
 * The articles the article self-tests measure — the tenant's stored ones, or the seed's sample article when the
 * tenant has none.
 *
 * Measured 2026-10-31: the v0.7.4 release stopped on a client tenant whose only article (the setup-day sample) had
 * been archived. Seven self-tests read `content/articles` and either found no folder or indexed an empty list. A
 * tenant with no article is valid, so the tests fall back to `teszt-cikk.json` (a copy of the seed's
 * `content/articles/elso-cikk.json`): every property is still exercised on a real stored body.
 *
 * Test-only: no product code imports this.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import tesztCikk from './teszt-cikk.json' with { type: 'json' };

export function tesztCikkek<T = Record<string, unknown>>(root: string): T[] {
  const mappa = join(root, 'content', 'articles');
  const fajlok = existsSync(mappa) ? readdirSync(mappa).filter((f) => f.endsWith('.json')).sort() : [];
  if (fajlok.length === 0) return [structuredClone(tesztCikk) as T];
  return fajlok.map((f) => JSON.parse(readFileSync(join(mappa, f), 'utf8')) as T);
}
