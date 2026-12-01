/**
 * THE SITE'S PROOF OF ITS CONTENT REPO — `kereso-konzol` D3.
 *
 * The central Search Console reader serves one service account to every tenant, so it must know that a requested site
 * belongs to the repo that signed the request. The live site answers `GET /api/kereso-konzol/kotes` with
 * `hex(HMAC-SHA256(STUDIO_CONTENT_TOKEN_SECRET, LABEL + host))`. On Production that secret is the repo's READ secret,
 * which only this repo's deployments and the token service hold; the service recomputes the value from its registry.
 *
 * The value is public by design (like the IndexNow key, `kereshetoseg-mag` D3): HMAC is a PRF, so it reveals nothing
 * about the secret, and the label separates this use. The secret never appears.
 *
 * Pure: `node --test` loads it. ⚠ Imports RELATIVE with extensions.
 */
import { createHmac } from 'node:crypto';

export const KOTES_CIMKE = 'aiplus-kereso-konzol-kotes:v1:';

/** The proof for the canonical host, or `null` (→ 404) without a secret (a tenant on the App-key path). */
export function kotesErtek(titok: string | undefined, siteUrl: string): string | null {
  if (!titok || titok.trim() === '') return null;
  return createHmac('sha256', titok.trim()).update(`${KOTES_CIMKE}${new URL(siteUrl).host}`).digest('hex');
}
