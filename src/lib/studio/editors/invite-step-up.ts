/**
 * THE INVITATION STEP-UP — `invitation-step-up` D1, D2.
 *
 * In Cowork the person's Claude can drive the Studio pane with the person's session, so a pane click is not proof that
 * the person acted (the `invite-colleague` security review, H-1). A credential-making step therefore needs the one
 * thing the model does not know: the signed-in admin's own password. Wrong guesses are throttled with the login
 * throttle's limits; a throttled attempt runs the same check against a dummy hash and answers like a wrong password,
 * so neither the code nor the timing tells them apart. Nothing here logs the password, its length or the hash.
 */
import { DUMMY_HASH } from '../login.ts';
import { createThrottle, type Throttle, type ThrottleConfig } from '../login-throttle.ts';
import { NEVEK } from '../../tenant-nevek.ts';
import { verifyPassword } from '../password.ts';

export type StepUpResult = 'ok' | 'wrong_password' | 'password_required';
export type StepUp = (password: unknown) => Promise<StepUpResult>;

/** The throttle key; separate from the login's e-mail keys, so the two never spend each other's tries. */
export const stepUpKey = (editorId: string): string => `invite-step-up:${editorId}`;

/**
 * The step-up's throttle (D2): the login throttle's limits, in an instance of its own. `platform` means a WAF rule
 * throttles the login routes, and no such rule covers this server action, so here it falls back to the in-process
 * throttle; only an explicit `off` turns it off (security review). Its own instance, because the login's
 * `sharedThrottle` keeps one instance per config and would drop this one's counts whenever the configs differ.
 * On `globalThis`, so the page's server actions and any other bundle layer share it (as the login does).
 */
const STEP_UP_STORE = Symbol.for(NEVEK.symbolKulcs('inviteStepUpThrottle'));

export function stepUpThrottleConfig(config: ThrottleConfig): ThrottleConfig {
  return config.mode === 'platform' ? { ...config, mode: 'memory' } : config;
}

export function stepUpThrottle(config: ThrottleConfig): Throttle {
  const effective = stepUpThrottleConfig(config);
  const key = JSON.stringify(effective);
  const g = globalThis as { [STEP_UP_STORE]?: { key: string; throttle: Throttle } };
  const held = g[STEP_UP_STORE];
  if (held !== undefined && held.key === key) return held.throttle;
  const fresh = { key, throttle: createThrottle(effective) };
  g[STEP_UP_STORE] = fresh;
  return fresh.throttle;
}

/** The step-up check for one signed-in admin (D2). */
export function stepUpFor(input: {
  readonly editorId: string;
  readonly passwordHash: string | null | undefined;
  readonly throttle: Throttle;
  readonly now?: () => Date;
  readonly verify?: (password: string, stored: string) => Promise<boolean>;
}): StepUp {
  const verify = input.verify ?? verifyPassword;
  return async (password) => {
    // No password set: nothing to guess, so no try is spent; the refusal names the provider as the way out.
    if (input.passwordHash === undefined || input.passwordHash === null || input.passwordHash === '') return 'password_required';
    const allowed = input.throttle.tryConsume(stepUpKey(input.editorId), input.now?.() ?? new Date());
    const typed = typeof password === 'string' ? password : '';
    // ⚠ The dummy check is not optional: a throttled attempt must take as long as a real one.
    const ok = await verify(typed, allowed ? input.passwordHash : DUMMY_HASH);
    return allowed && ok && typed !== '' ? 'ok' : 'wrong_password';
  };
}
