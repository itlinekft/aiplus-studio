import type { ReactNode } from 'react';

import type { Locale } from '@/i18n/routing';
import Header from '@/tenant/layout/components/Header';
import Footer from '@/tenant/layout/components/Footer';

/** The site frame around a core page with no block document (`site-search` 5.3): the same wrapper as `LandingPage`. */
export default function SiteFrame({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <>
      <Header />
      <main className="relative pt-16">{children}</main>
      <Footer locale={locale} />
    </>
  );
}
