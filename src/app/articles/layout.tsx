import type { Metadata } from 'next';
import './article.css';
import GoogleAnalytics from '@/components/GoogleAnalytics';
import { SITE_URL, verificationMetadata } from '@/lib/seo';
import { CIKK_NYELV } from '@/lib/cms/cikk-nyelv';
import DemoCegSav from '@/components/DemoCegSav';
import { demoNoindex } from '@/lib/demo-ceg';

// Articles are standalone documents (in the tenant's article language, `CIKK_NYELV`, D16)
// served outside the [locale] segment
// at their existing `.html` URLs (design D4). They provide their own html/body
// (the root layout is a passthrough) and load only article.css — deliberately
// NOT the site's Tailwind globals — so the rendered output matches the original
// pandoc pages byte-for-byte. All six articles are lang="en" (task 6.10).
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  ...verificationMetadata(),
  // Demó-cég mód: a cikk sem kerülhet a keresőbe (a lap-szintű metaadat ezt felülírhatja; az
  // `X-Robots-Tag` fejléc a `next.config.ts`-ben akkor is áll).
  ...(demoNoindex() ? { robots: { index: false, follow: false } } : {}),
};

export default function ArticlesLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang={CIKK_NYELV}>
      <body>
        <DemoCegSav locale={CIKK_NYELV} sajatStilus />
        {children}
        <GoogleAnalytics />
      </body>
    </html>
  );
}
