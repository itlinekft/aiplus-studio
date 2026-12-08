import type { ReactNode } from 'react';

// The fonts before the stylesheets, as in the page layout (the order decides how the CSS is split).
import { htmlClassName } from '@/tenant/fonts';
import { NextIntlClientProvider } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { MotionMode } from '@/tenant/layout/gyoker';
import '@/components/oldal-keret/core-base.css';
import './article-design.css';
import DemoCegSav from '@/components/DemoCegSav';
import GoogleAnalytics from '@/components/GoogleAnalytics';
import { clientMessages } from '@/i18n/clientMessages';
import type { Locale } from '@/i18n/routing';
import SiteFrame from '@/tenant/layout/SiteFrame';

/**
 * THE ARTICLE FRAME OF A SITE WITH AN INSTALLED DESIGN: the site's styles and fonts, its header and
 * footer, and an article body drawn from the page tokens (`article-design.css`). The article keeps its own markup
 * (`ArticleShell`, tenant-owned); nothing here needs the tenant's copy to change.
 */
export async function ArticleDocumentShell({ lang, locale, children }: { lang: string; locale: Locale; children: ReactNode }) {
  setRequestLocale(locale);
  const messages = await clientMessages();
  return (
    <html lang={lang} className={htmlClassName}>
      <body className="min-h-screen bg-bg-primary text-text-primary antialiased">
        <MotionMode />
        <DemoCegSav locale={lang} />
        <NextIntlClientProvider locale={locale} messages={messages}>
          {children}
        </NextIntlClientProvider>
        <GoogleAnalytics />
      </body>
    </html>
  );
}

/** The site frame around one article. The caller has set the request locale, which the header reads. */
export function ArticleFrame({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <SiteFrame locale={locale}>
      <div className="article-page">{children}</div>
    </SiteFrame>
  );
}
