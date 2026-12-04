/**
 * The sign-in code beside the mail link — `studio-sign-in-code` D3.
 *
 * The code is STATELESS: an HMAC over the editor id, its `tokenVersion`, its `signInCodeUses` counter and a 30-second
 * step. Nothing is stored at request time. It is made ONE-USE by the caller: a successful sign-in steps the counter in
 * the same store write, which changes every input of every code still in flight for that editor.
 *
 * ⚠ The code is a credential. It never goes into a log line, a URL, an error message or the store.
 * ⚠ Node only (`node:crypto`), like `password.ts`; never imported by the edge proxy.
 */
import crypto from 'node:crypto';

import type { Editor } from './types.ts';

/** One step of the code clock. A code minted in a step is accepted for `ttl / STEP` steps, never longer than the ttl. */
export const SIGN_IN_CODE_STEP_SECONDS = 30;

/** Crockford base32: no I, L, O, U, so a typed code is not misread. 8 symbols = 40 bits. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const LENGTH = 8;
const NORMALIZED = /^[0-9A-HJKMNP-TV-Z]{8}$/;

/** The inputs a code is bound to. */
export type SignInCodeSubject = Pick<Editor, 'id' | 'tokenVersion' | 'signInCodeUses'>;

/** A placeholder subject for an unknown address, so that path runs the same loop (enumeration). */
const PLACEHOLDER: SignInCodeSubject = { id: '\u0000no-editor', tokenVersion: 0, signInCodeUses: 0 };

/** A derived key: no code input can ever be the same bytes as a session signature made with the raw secret. */
function codeKey(secret: string): Buffer {
  if (secret === '') throw new Error('[studio/sign-in-code] the session secret is empty — no code can be derived');
  return crypto.createHmac('sha256', secret).update('studio-sign-in-code').digest();
}

function step(now: Date): number {
  return Math.floor(now.getTime() / 1000 / SIGN_IN_CODE_STEP_SECONDS);
}

/** The 8 raw symbols for one step. */
function codeAt(key: Buffer, s: SignInCodeSubject, at: number): string {
  const mac = crypto
    .createHmac('sha256', key)
    .update(`v1\u0000${s.id}\u0000${s.tokenVersion}\u0000${s.signInCodeUses ?? 0}\u0000${at}`)
    .digest();
  // The first 40 bits, 5 bits per symbol.
  let bits = 0n;
  for (let i = 0; i < 5; i += 1) bits = (bits << 8n) | BigInt(mac[i]!);
  let out = '';
  for (let i = LENGTH - 1; i >= 0; i -= 1) out += ALPHABET[Number((bits >> BigInt(i * 5)) & 31n)];
  return out;
}

/** The code for the mail, as `XXXX-XXXX`. */
export function issueSignInCode(secret: string, subject: SignInCodeSubject, now: Date): string {
  const raw = codeAt(codeKey(secret), subject, step(now));
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

/**
 * The typed code in its canonical form, or `null` when it cannot be a code. Case, spaces and hyphens do not matter;
 * `O` reads as `0`, `I` and `L` as `1` (Crockford).
 */
export function normalizeSignInCode(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 32) return null;
  const s = raw
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  return NORMALIZED.test(s) ? s : null;
}

/**
 * Does `code` (normalised, or `null`) match a code minted for `subject` within the last `ttlSeconds`?
 *
 * ⚠ Every step of the window is computed and compared in constant time, with no early exit, and a `null` subject or
 * code still runs the loop against a placeholder: the answer time does not tell a real address from an unknown one.
 */
export function signInCodeMatches(
  secret: string,
  subject: SignInCodeSubject | null,
  code: string | null,
  now: Date,
  ttlSeconds: number,
): boolean {
  const key = codeKey(secret);
  const typed = Buffer.from(code ?? '00000000', 'utf8');
  const steps = Math.max(1, Math.floor(ttlSeconds / SIGN_IN_CODE_STEP_SECONDS));
  const current = step(now);
  let hit = false;
  for (let i = 0; i < steps; i += 1) {
    const candidate = Buffer.from(codeAt(key, subject ?? PLACEHOLDER, current - i), 'utf8');
    if (crypto.timingSafeEqual(candidate, typed)) hit = true;
  }
  return hit && subject !== null && code !== null;
}
