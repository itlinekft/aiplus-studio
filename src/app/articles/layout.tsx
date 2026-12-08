import type { Metadata } from 'next';
import { ArticleDocumentShell } from 'studio-article-frame';
import { SITE_URL, verificationMetadata } from '@/lib/seo';
import { CIKK_NYELV } from '@/lib/cms/cikk-nyelv';
import { routing, type Locale } from '@/i18n/routing';
import { demoNoindex } from '@/lib/demo-ceg';

// Articles are documents of their own (in the tenant's article language, `CIKK_NYELV`, D16), served outside the
// [locale] segment at their `.html` URLs (design D4), so this layout provides html and body. What they look like is the
// article frame's: the standalone reading page (`article.css`), or, under an installed design, the site's own look
// (`components/oldal-keret/article-frame/`, chosen at build time).
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  ...verificationMetadata(),
  // Demó-cég mód: a cikk sem kerülhet a keresőbe (a lap-szintű metaadat ezt felülírhatja; az
  // `X-Robots-Tag` fejléc a `next.config.ts`-ben akkor is áll).
  ...(demoNoindex() ? { robots: { index: false, follow: false } } : {}),
};

export default function ArticlesLayout({ children }: { children: React.ReactNode }) {
  const locale = ((routing.locales as readonly string[]).includes(CIKK_NYELV) ? CIKK_NYELV : routing.defaultLocale) as Locale;
  return (
    <ArticleDocumentShell lang={CIKK_NYELV} locale={locale}>
      {children}
    </ArticleDocumentShell>
  );
}
