/**
 * The canonical site URL — hosted-tenants D29 / 6.3a.
 *
 * The tenant's identity carries the URL `tenant:init` derived (`https://<siteHost>`). When the
 * tenant's own domain is verified later, the provisioner sets `STUDIO_SITE_URL` on the Vercel
 * project and redeploys: from then on the canonical links, sitemap, robots, JSON-LD and llms.txt
 * use the own domain, and the hosted subdomain 308s to it (a Vercel domain redirect).
 *
 * ⚠ Read at BUILD time (static pages bake it in). A malformed value fails the build loudly — a
 * silently wrong canonical host is the kind of fault that only search engines notice, weeks later.
 *
 * Pure, alias-free: Node tests import it directly.
 */
const ALAK = /^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

export function siteUrlFeloldas(env: Record<string, string | undefined>, alap: string): string {
  const ertek = env.STUDIO_SITE_URL?.trim();
  if (!ertek) return alap;
  if (!ALAK.test(ertek)) {
    throw new Error(`[site-url] STUDIO_SITE_URL must be https://<lowercase host>, no path, port or trailing slash — got ${JSON.stringify(ertek)}`);
  }
  if (ertek !== alap) console.info(`[site-url] canonical host overridden by STUDIO_SITE_URL: ${alap} → ${ertek}`);
  return ertek;
}
