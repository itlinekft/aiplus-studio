/**
 * The site's own hosts: an absolute link to one of them is `sajat-domain-abszolut` (`port-audits`). One place for the
 * `audit_links` tool and the go-live check (golive-dead-links D1).
 */
import { SITE_URL } from '@/lib/seo';

export function sajatHostok(): string[] {
  const h = new URL(SITE_URL).hostname.toLowerCase();
  return [...new Set([h, h.startsWith('www.') ? h.slice(4) : `www.${h}`])];
}
