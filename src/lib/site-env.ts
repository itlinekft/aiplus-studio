/**
 * The deploy kind, readable without Vercel — `studio-vps-mode` D2.
 *
 * `SITE_ENV` (`production` | `preview`) decides where it is set; `VERCEL_ENV` where it is not, so the Vercel line is
 * unchanged. A VPS sets `SITE_ENV` in each role's env file. A set but unknown `SITE_ENV` throws: a typo must not switch
 * measuring off silently.
 */
export type SiteEnv = 'production' | 'preview';

const KINDS: readonly SiteEnv[] = ['production', 'preview'];

export function siteEnv(env: Readonly<Record<string, string | undefined>>): SiteEnv | null {
  const own = env.SITE_ENV?.trim();
  if (own) {
    if ((KINDS as readonly string[]).includes(own)) return own as SiteEnv;
    throw new Error(`[site-env] SITE_ENV must be "production" or "preview", not ${JSON.stringify(own)}. Fix the value or remove it.`);
  }
  const vercel = env.VERCEL_ENV?.trim();
  return vercel === 'production' || vercel === 'preview' ? vercel : null;
}
