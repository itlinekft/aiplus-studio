'use client';

import Script from 'next/script';
import { useEffect, useState } from 'react';

import {
  BAR_PRESENT_EVENT,
  BEALLITASOK_ESEMENY,
  gaTorloSorok,
  gtagIndito,
  meresBetoltheto,
  olvasValasz,
  valaszSor,
  type MeresKore,
  type Valasz,
} from '@/lib/suti-hozzajarulas';

// THE CONSENT BAR AND THE ONLY PLACE GA4 IS RENDERED (`src/lib/suti-hozzajarulas.ts`).
//
// Nothing of it is in the server-rendered page: the stored choice is read after hydration, so a static
// page serves every visitor the same HTML and the bar never shifts layout (it is `fixed`, and it does
// not animate in). Both buttons look the same: refusing is exactly as easy as accepting.

export type SutiSzovegek = {
  label: string;
  text: string;
  accept: string;
  reject: string;
  more: string;
  /** Only when the bar must offer its own reopen control (`port-integrations` D4: GA set in content, no footer button). */
  settings?: string;
};

type Props = {
  /** The GA4 measurement id, or null where GA must not run (previews, localhost, a tenant without GA). */
  measurementId: string | null;
  /** The tenant's scope: which Consent Mode signals an accept grants (`Integraciok.meresKore`). */
  kor: MeresKore;
  /** Count successful form and newsletter submits (`ga4.leadEvents`). */
  leadEvents?: boolean;
  /** The bar's words; without them only an earlier „Elfogadom” is honoured (the articles). */
  szovegek?: SutiSzovegek;
  privacyHref?: string;
};

const GOMB =
  'inline-flex min-w-[8.5rem] justify-center border border-text-secondary px-4 py-2 text-sm font-semibold hover:border-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export default function SutiHozzajarulas({ measurementId, kor, leadEvents, szovegek, privacyHref }: Props) {
  // undefined = not read yet (the server render and the first client render match: nothing).
  const [valasz, setValasz] = useState<Valasz | null | undefined>(undefined);
  const [nyitva, setNyitva] = useState(false);

  useEffect(() => {
    const v = olvasValasz(document.cookie);
    setValasz(v);
    setNyitva(v === null);
    const nyit = () => setNyitva(true);
    window.addEventListener(BEALLITASOK_ESEMENY, nyit);
    document.documentElement.dataset.sutiSav = '1';
    window.dispatchEvent(new Event(BAR_PRESENT_EVENT));
    return () => {
      window.removeEventListener(BEALLITASOK_ESEMENY, nyit);
      delete document.documentElement.dataset.sutiSav;
      window.dispatchEvent(new Event(BAR_PRESENT_EVENT));
    };
  }, []);

  const dont = (v: Valasz) => {
    const volt = valasz;
    document.cookie = valaszSor(v, location.protocol === 'https:');
    setValasz(v);
    setNyitva(false);
    if (v === 'elutasit' && volt === 'elfogad') {
      // Withdrawal: the measurement cookies go, and a reload unloads the script already running here.
      for (const sor of gaTorloSorok(document.cookie, location.hostname)) document.cookie = sor;
      location.reload();
    }
  };

  const ga = valasz !== undefined && meresBetoltheto(valasz, measurementId);

  return (
    <>
      {ga ? (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`} strategy="afterInteractive" />
          <Script id="ga-gtag" strategy="afterInteractive">
            {gtagIndito(measurementId!, kor, leadEvents)}
          </Script>
        </>
      ) : null}
      {szovegek && nyitva ? (
        <section
          role="region"
          aria-label={szovegek.label}
          data-suti-sav
          className="fixed inset-x-0 bottom-0 z-[45] border-t border-border bg-bg-card px-4 py-4 text-text-primary shadow-lg sm:inset-x-auto sm:bottom-4 sm:left-4 sm:max-w-md sm:rounded-md sm:border"
        >
          <p className="text-sm leading-relaxed text-text-secondary">
            {szovegek.text}{' '}
            {privacyHref ? (
              <a href={privacyHref} className="underline underline-offset-4 hover:text-text-primary">
                {szovegek.more}
              </a>
            ) : null}
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" className={GOMB} onClick={() => dont('elfogad')}>
              {szovegek.accept}
            </button>
            <button type="button" className={GOMB} onClick={() => dont('elutasit')}>
              {szovegek.reject}
            </button>
          </div>
        </section>
      ) : null}
      {szovegek?.settings && !nyitva && valasz ? (
        <button
          type="button"
          data-suti-beallitasok
          className="fixed bottom-2 left-2 z-[44] rounded border border-border bg-bg-card px-2 py-1 text-xs text-text-muted hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          onClick={() => setNyitva(true)}
        >
          {szovegek.settings}
        </button>
      ) : null}
    </>
  );
}

/**
 * The footer's „Süti-beállítások”: reopens the bar on this page. A tenant footer renders it only
 * when the tenant measures (`sutiSavKell(berlo.integraciok)`), with `t('consent.settings')` as label.
 * `port-integrations`: it shows only while a bar is mounted (the Studio may have turned GA off).
 */
export function SutiBeallitasokGomb({ label, className }: { label: string; className?: string }) {
  const [barPresent, setBarPresent] = useState(false);
  useEffect(() => {
    const check = () => setBarPresent(document.documentElement.dataset.sutiSav === '1');
    check();
    window.addEventListener(BAR_PRESENT_EVENT, check);
    return () => window.removeEventListener(BAR_PRESENT_EVENT, check);
  }, []);
  if (!barPresent) return null;
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(BEALLITASOK_ESEMENY))}>
      {label}
    </button>
  );
}
