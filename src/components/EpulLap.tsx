import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import type { Locale } from '@/i18n/routing';
import { cegKapcsolat } from '@/lib/oldal/ceg';
import { cegAdat } from '@/lib/oldal/server';

import { legalName, logoSvg, wordmark } from '@/tenant/szomarka';

/**
 * The construction page (`first-run-in-desktop` 2.2, design D2): what a public visitor sees while the
 * site is `epul`. The tenant's name and wordmark, one catalogue sentence, nothing else. No rendered descriptor value
 * appears here, because a new tenant's descriptor still holds the sample („MINTA:") lines. The contact lines come
 * from `ceg.json` only (task 3.1): a validated file, so never a sample value.
 *
 * Each public page returns this itself instead of its content: a layout that skipped `children` would still ship the
 * page's server output in the RSC payload, so the unfinished site would be in the HTML source.
 */
export default async function EpulLap({ locale, sajatStilus = false }: { locale: Locale; sajatStilus?: boolean }) {
  const t = await getTranslations({ locale, namespace: 'epul' });
  const kapcsolat = cegKapcsolat(await cegAdat());
  // The articles tree loads no Tailwind: there the page carries its own inline style (as `DemoCegSav` does).
  const s = (osztaly: string, stilus: React.CSSProperties) => (sajatStilus ? { style: stilus } : { className: osztaly });
  return (
    <main
      data-epul-lap=""
      {...s('flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-center', {
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '24px',
        padding: '0 24px',
        textAlign: 'center',
      })}
    >
      <h1 {...s('font-mono text-4xl font-bold tracking-tight', { fontFamily: 'monospace', fontSize: '36px', fontWeight: 700 })}>
        {logoSvg ? (
          <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(logoSvg)}`} alt={legalName} style={{ height: '1em', width: 'auto' }} />
        ) : (
          <>
            <span {...s('text-accent', {})}>{wordmark.accent}</span>
            <span {...s('text-text-primary', {})}>{wordmark.rest}</span>
            <span className="sr-only" style={sajatStilus ? { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' } : undefined}>
              {' '}
              {legalName}
            </span>
          </>
        )}
      </h1>
      <p {...s('max-w-xl text-lg text-text-secondary', { maxWidth: '36rem', fontSize: '18px' })}>{t('mondat')}</p>
      {kapcsolat ? (
        <p data-epul-kapcsolat="" {...s('flex flex-col gap-1 text-base', { display: 'flex', flexDirection: 'column', gap: '4px' })}>
          {kapcsolat.telefon ? (
            <span>
              {t('telefon')}: <a href={`tel:${kapcsolat.telefon.replace(/[^\d+]/g, '')}`}>{kapcsolat.telefon}</a>
            </span>
          ) : null}
          {kapcsolat.email ? (
            <span>
              {t('email')}: <a href={`mailto:${kapcsolat.email}`}>{kapcsolat.email}</a>
            </span>
          ) : null}
        </p>
      ) : null}
    </main>
  );
}

/** The construction page's `<head>`: the tenant's name, the sentence, and `noindex` on every gated page. */
export async function epulMetadata(locale: Locale): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: 'epul' });
  const leiras = t('mondat');
  // Open Graph and Twitter are replaced too: the layout's come from the tenant catalogue, which may hold sample text.
  return {
    title: { absolute: legalName },
    description: leiras,
    robots: { index: false, follow: false },
    openGraph: { title: legalName, description: leiras },
    twitter: { title: legalName, description: leiras },
  };
}
