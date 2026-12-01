/**
 * The ops console's signed status query (`first-run-in-desktop` D6a), for E2E. Built here, not imported from the
 * console: this helper ships with studio-core and the console does not. That the console builds the same envelope is
 * proven by its own test (`services/ops-console/src/lib/oldal-allapot.test.ts`), which verifies it with the Studio's
 * verifier.
 */
import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';

/** A throwaway key pair: the private PEM (the console's `OPS_KONZOL_ALAIRO_KULCS`) and the Studio's env value. */
export function konzolKulcspar(kid: string): { readonly pem: string; readonly studioEnv: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pub = Buffer.from(publicKey.export({ format: 'der', type: 'spki' }).subarray(12)).toString('base64url');
  return { pem: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(), studioEnv: JSON.stringify({ [kid]: pub }) };
}

/** The request body the console would POST for `berloId`, signed with `pem` under `kid`. */
export function konzolKerdes(berloId: string, kid: string, pem: string, most: Date = new Date()): string {
  const payload = Buffer.from(JSON.stringify({ type: 'site-status', v: 1, berloId, issuedAt: most.toISOString() }));
  return JSON.stringify({ kid, payload: payload.toString('base64url'), sig: sign(null, payload, createPrivateKey(pem)).toString('base64url') });
}
