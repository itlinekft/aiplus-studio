import type { ReactNode } from 'react';

import '@/app/articles/article.css';
import DemoCegSav from '@/components/DemoCegSav';
import GoogleAnalytics from '@/components/GoogleAnalytics';
import type { Locale } from '@/i18n/routing';

/**
 * THE ARTICLE FRAME OF A SITE WITH NO INSTALLED DESIGN: the standalone reading page (`article.css`), unchanged.
 * `next.config.ts` swaps this module for `designed.tsx` where the tenant tree holds an installed theme (`tema.css`).
 * Both export the same two components (`article-frame.d.ts`).
 */
export function ArticleDocumentShell({ lang, children }: { lang: string; locale: Locale; children: ReactNode }) {
  return (
    <html lang={lang}>
      <body>
        <DemoCegSav locale={lang} sajatStilus />
        {children}
        <GoogleAnalytics />
      </body>
    </html>
  );
}

export function ArticleFrame({ children }: { locale: Locale; children: ReactNode }) {
  return <>{children}</>;
}
