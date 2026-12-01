import { expect, type APIRequestContext } from '@playwright/test';

import { signBody } from '../../../src/lib/content-store/tar-webhook.ts';

/**
 * A signed GitHub-style push to an instance's content webhook (`/api/cms/revalidate/`), as the content repo sends it
 * after a write. `fajlok` are repo paths (`content/…`). Returns the route's answer, already checked for 200.
 */
export async function tarPush(request: APIRequestContext, titok: string, fajlok: readonly string[], baseURL?: string) {
  const body = new TextEncoder().encode(JSON.stringify({ commits: [{ added: [], removed: [], modified: [...fajlok] }] }));
  const v = await request.post(`${baseURL ?? ''}/api/cms/revalidate/`, {
    data: Buffer.from(body),
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': signBody(body, titok) },
  });
  expect(v.status(), `revalidate ${baseURL ?? ''}`).toBe(200);
  return (await v.json()) as { revalidated: boolean; minden?: boolean; utak?: string[] };
}
