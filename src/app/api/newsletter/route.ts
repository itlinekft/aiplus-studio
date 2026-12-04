/**
 * `POST /api/newsletter/` — the site's newsletter signup (`studio-newsletter` D2). Public, no session.
 * The whole behaviour is `src/lib/newsletter/accept.ts`; this file only wires the platform pieces.
 */
import { readPublishedDocument } from '@/lib/blocks/read';
import { contentStore } from '@/lib/content-store/server';
import { readIntegrations } from '@/lib/integrations/document';
import { keroIp } from '@/lib/mcp/rata-fek';
import { NEWSLETTER_ADDRESS_LIMIT, NEWSLETTER_LIMIT, acceptSubscription, parseNewsletterBody } from '@/lib/newsletter/accept';
import { createBrevoProvider } from '@/lib/newsletter/brevo';
import { newsletterConfirmUrl, newsletterState } from '@/lib/newsletter/state';
import { createThrottle } from '@/lib/studio/login-throttle';
import { SITE_URL } from '@/lib/seo';
import { routing } from '@/i18n/routing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// per instance, like the contact form's limit
const LIMIT = createThrottle(NEWSLETTER_LIMIT);
const ADDRESS_LIMIT = createThrottle(NEWSLETTER_ADDRESS_LIMIT);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function POST(request: Request): Promise<Response> {
  const body = parseNewsletterBody(await request.text().catch(() => ''));
  const a = await acceptSubscription(body, keroIp(request), {
    document: (path, locale) => readPublishedDocument(path, locale),
    locales: routing.locales,
    limit: LIMIT,
    addressLimit: ADDRESS_LIMIT,
    state: async () => newsletterState(await readIntegrations(contentStore().store), process.env),
    provider: (st) => createBrevoProvider(st.key),
    confirmUrl: (locale, path) => newsletterConfirmUrl(SITE_URL, locale, routing.defaultLocale, path),
    host: new URL(SITE_URL).host,
    log: (line) => console.info(line),
  });
  return json(a.status, a.body);
}
