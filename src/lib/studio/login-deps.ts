/**
 * A PRODUKCIÓS `LoginDeps` — `studio-mcp-surface` 1.5.
 *
 * Az `api-deps.ts` párja: ott a KÉRÉS hitelesítése, itt a BELÉPÉS. Külön modul, mert a
 * két útnak más a függősége (fék és levélküldés kontra OAuth és gép-token), és mert a
 * belépési út az EGYETLEN, ami `node:crypto`-t futtat a jelszó-ághoz.
 *
 * ## ⚠ A fék módja INDULÁSKOR látszik
 *
 * A `login-throttle.ts` maga mondja ki, hogy a `memory` mód per-példány, tehát
 * serverlessen gyenge. Ez a modul gondoskodik róla, hogy ez a mondat el is JUSSON a
 * naplóba — különben a figyelmeztetés ott marad a forrásban, és senki nem olvassa.
 *
 * ## A jelszavas ág — `studio-password-login`
 *
 * A két korábban nyitott kérdés (kell-e jelszó; hol lakik a hash) 2026-09-25-én eldőlt: a
 * tulajdonos a jelszavas utat kérte, a hash a szerkesztő-rekordban él (`Editor.passwordHash`,
 * D1). A hívó a belépő lap server actionje (`studio/belepes/actions.ts`).
 *
 * ## ⚠⚠ A FÉK EGY PÉLDÁNY, NEM KÉRÉSENKÉNT ÚJ — mérve 2026-09-25
 *
 * Eddig a `studioLoginDeps` MINDEN hívása új `createThrottle`-t adott, és a magic link
 * route-ja kérésenként hívta. A `memory` fék számlálója így minden kérésnél ÜRESEN indult:
 * a fék nem per-worker volt, ahogy a `login-throttle.ts` fejléce állítja, hanem
 * per-KÉRÉS — vagyis sosem fogott. A `sharedThrottle` ezt zárja, és egyben a 4.3-at is:
 * a két belépési út UGYANAZT a számlálót fogyasztja, ugyanazzal a `throttleKey`-jel.
 * ⚠ A per-worker korlát ettől megmarad: serverlessen ez továbbra sem valódi védelem.
 */
import { after } from 'next/server.js';
import { MAGIC_LINK_TTL_SECONDS, type LoginDeps } from './login.ts';
import type { EditorStore } from './editors/store.ts';
import { createThrottle, describeThrottle, parseThrottleConfig, type Throttle, type ThrottleConfig } from './login-throttle.ts';
import { createMailSender, describeMail, parseMailMode, parseResendConfig, type MailMode, type MailSender, type ResendConfig } from './mail.ts';
import type { StudioEnv } from './api-deps.ts';
import { NEVEK } from '../tenant-nevek.ts';
import { sessionLifetimeSeconds } from './session-renewal.ts';

export type StudioLoginConfig = {
  readonly sessionSecret: string;
  readonly throttle: ThrottleConfig;
  readonly mail: MailMode;
  /** The `resend` mode's key and sender; `null` in the other modes. */
  readonly resend: ResendConfig | null;
  /**
   * The lifetime of a new session in seconds (`studio-session-sliding-renewal` D6): 43200, or the shorter value of
   * `STUDIO_SESSION_TTL_SECONDS`. Optional so a config built by hand needs none; absent means 43200.
   */
  readonly sessionLifetimeSeconds?: number;
};

export function readStudioLoginConfig(env: StudioEnv = process.env): StudioLoginConfig {
  const sessionSecret = env.STUDIO_SESSION_SECRET?.trim();
  if (sessionSecret === undefined || sessionSecret === '') {
    throw new Error(
      '[studio/login] STUDIO_SESSION_SECRET is missing — no magic link can be signed. ' +
        'Without it every link sent would be invalid, and the error would show only at REDEMPTION, ' +
        'one step after the cause.',
    );
  }
  // ⚠ Mindkét almodul DOB az elgépelt értékre. Itt nem kapjuk el: a hibás konfiguráció
  // ne induljon el félig.
  const config = {
    sessionSecret,
    throttle: parseThrottleConfig(env.STUDIO_LOGIN_THROTTLE),
    mail: parseMailMode(env.STUDIO_MAIL),
  };
  return { ...config, resend: parseResendConfig(config.mail, env), sessionLifetimeSeconds: sessionLifetimeSeconds(env) };
}

/**
 * The origin the magic link is built on (F27, 2026-10-24). A pinned `STUDIO_PUBLIC_ORIGIN` wins; the provisioner writes
 * it as the tenant's Studio host. Only without it does the link follow the request's forwarded headers (`tartalek`),
 * which is right for local development and was never measured behind Vercel's proxy. A pinned value that is not a bare
 * http(s) origin stops the request (principle 2): a link to the wrong host would send the editor where no session lives.
 */
export function belepoEredet(tartalek: string, env: StudioEnv = process.env): string {
  const nyers = env.STUDIO_PUBLIC_ORIGIN?.trim();
  if (!nyers) return tartalek;
  let u: URL | null = null;
  try {
    u = new URL(nyers);
  } catch {
    u = null;
  }
  if (u === null || !/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '')) {
    throw new Error('[studio/login] STUDIO_PUBLIC_ORIGIN is not a bare http(s) origin — fix it like this: https://<studio-host>');
  }
  return u.origin;
}

/** Egy sor mindkét almodultól — az indulási naplóba. */
export function describeStudioLogin(config: StudioLoginConfig): string {
  return `${describeThrottle(config.throttle)}\n${describeMail(config.mail)}`;
}

/**
 * ⚠ A `publicOrigin` a KÉRÉSBŐL jön, nem konstansból: a magic link URL-je ebből épül, és
 * egy rossz hosztra mutató link a szerkesztőt oda küldené, ahol nincs munkamenet.
 */
type Megosztott = { readonly kulcs: string; readonly throttle: Throttle };
const TAROLO = Symbol.for(NEVEK.symbolKulcs('loginThrottle'));

/**
 * A folyamat EGYETLEN fék-példánya az adott konfigurációra.
 *
 * ⚠⚠ `globalThis`-en, NEM modul-változóban. A Next a route handlert és a lap server
 * actionjét KÜLÖN bundle-rétegben tölti be, tehát egy modul-szintű `let` a két belépési
 * úton két KÜLÖN példány volna — és a 4.3 („ugyanaz a fék mindkét úton") csendben nem
 * teljesülne. A `Symbol.for` kulcs a folyamaton belül mindkét rétegből ugyanaz.
 *
 * ⚠ Konfiguráció-váltásra (a selftest más-más limittel hív) új példány jön; élesben a
 * konfiguráció a folyamat élete alatt nem változik.
 */
export function sharedThrottle(config: ThrottleConfig): Throttle {
  const g = globalThis as { [TAROLO]?: Megosztott };
  const kulcs = JSON.stringify(config);
  const meglevo = g[TAROLO];
  if (meglevo !== undefined && meglevo.kulcs === kulcs) return meglevo.throttle;
  const uj = { kulcs, throttle: createThrottle(config) };
  g[TAROLO] = uj;
  return uj.throttle;
}

/**
 * The send runs AFTER the response (review fix, 2026-10-24). `requestMagicLink` sends only to an existing, active
 * editor, so an awaited Resend round trip would make the answer for a real address measurably slower than for an
 * unknown one, which is exactly the enumeration the identical answer is there to prevent. Next's `after()` keeps the
 * serverless function alive until the send finishes; outside a request (a test, a script) it falls back to a
 * fire-and-forget promise. The sender never throws (`mail.ts` logs a failed send), so nothing is lost silently.
 */
export function hatterben(kuld: MailSender): MailSender {
  return async (to, url, lang, code) => {
    const f = () => kuld(to, url, lang, code).catch((e: unknown) => console.warn(`[studio/mail] ⚠ background send failed: ${e instanceof Error ? e.name : 'error'}`));
    try {
      after(f);
    } catch {
      void f();
    }
  };
}

export function studioLoginDeps(
  config: StudioLoginConfig,
  editors: EditorStore,
  publicOrigin: string,
): LoginDeps {
  return {
    editors,
    throttle: sharedThrottle(config.throttle),
    sessionSecret: config.sessionSecret,
    publicOrigin,
    sendMagicLink: hatterben(createMailSender(config.mail, console.warn, config.resend, { ttlPerc: Math.round(MAGIC_LINK_TTL_SECONDS / 60), info: console.info })),
    // Only when the config carries one: an absent lifetime stays absent, and the sign-in then uses 43200.
    ...(config.sessionLifetimeSeconds !== undefined ? { sessionLifetimeSeconds: config.sessionLifetimeSeconds } : {}),
  };
}
