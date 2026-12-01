import type { ReactNode } from 'react';

import type { Locale } from '@/i18n/routing';
import Header from '@/tenant/layout/components/Header';
import Footer from '@/tenant/layout/components/Footer';

/** The site frame around a core page with no block document (`site-search` 5.3): the same wrapper as `LandingPage`. */
export default function SiteFrame({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="relative flex-1">{children}</main>
      <Footer locale={locale} />
    </div>
  );
}
