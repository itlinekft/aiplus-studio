'use client';

/**
 * THE „MÁRKA" SECTION on the „Indulás" tab — `marka-keszlet` D8 (principle 16). The brand kit the client's Claude
 * saved: the logo, the four colours, the fonts, the voice summary; whether the draft is live; the apply state with its
 * error sentence; the preview link; and the person's go-live request.
 *
 * „Élesítem a márkát" is TWO-PHASE, like the look's go-live: the first click fetches the fresh plan, „Megerősítem" sends
 * its id back, and the server re-checks it. The click only marks the record; the worker runs the go-live minutes later.
 *
 * ⚠ The logo is shown as an image (`<img src="data:…">`): no script in an SVG runs in an image.
 */
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { markaElesitesAction, markaTervAction } from '@/app/[locale]/(studio)/studio/actions';
import type { MarkaKeszlet } from '@/lib/marka/keszlet';
import type { MarkaAllapot, MarkaHibaKod, MarkaMunka } from '@/lib/marka/munka';
import type { MarkaElesitesTerv } from '@/lib/marka/tar';

const JOB_STATE_KEY = {
  varakozik: 'studio.brand.jobState.varakozik',
  fut: 'studio.brand.jobState.fut',
  elonezeten: 'studio.brand.jobState.elonezeten',
  'elesites-kerve': 'studio.brand.jobState.elesites-kerve',
  elesitve: 'studio.brand.jobState.elesitve',
  hiba: 'studio.brand.jobState.hiba',
} as const satisfies Record<MarkaAllapot, string>;

const JOB_ERROR_KEY = {
  alkalmazas_bukott: 'studio.brand.jobError.alkalmazas_bukott',
  elesites_bukott: 'studio.brand.jobError.elesites_bukott',
  kinezet_elonezeten: 'studio.brand.jobError.kinezet_elonezeten',
  elonezet_elavult: 'studio.brand.jobError.elonezet_elavult',
  piszkozat_hianyzik: 'studio.brand.jobError.piszkozat_hianyzik',
  futtato_megszakadt: 'studio.brand.jobError.futtato_megszakadt',
} as const satisfies Record<MarkaHibaKod, string>;

const GOMB = 'border border-neutral-600 px-3 py-1.5 text-xs font-semibold text-neutral-100 hover:bg-neutral-800 disabled:opacity-40';
const FO_GOMB = 'border border-neutral-600 bg-neutral-100 px-3 py-1.5 text-xs font-semibold text-neutral-950 disabled:opacity-40';

const ido = (iso: string, lang: string) => new Date(iso).toLocaleString(lang === 'hu' ? 'hu-HU' : 'en-GB', { timeZone: 'Europe/Budapest', dateStyle: 'medium', timeStyle: 'short' });

const SZIN_KULCS = {
  accent: 'studio.brand.color.accent',
  accentOnDark: 'studio.brand.color.accentOnDark',
  hatter: 'studio.brand.color.background',
  tinta: 'studio.brand.color.ink',
} as const satisfies Record<keyof MarkaKeszlet['szinek'], string>;

export type MarkaPanelAdat = {
  readonly keszlet: MarkaKeszlet | null;
  readonly forras: 'piszkozat' | 'elo' | null;
  readonly piszkozatEl: boolean;
  readonly vanElo: boolean;
  readonly munka: MarkaMunka | null;
  readonly logoSvg: string | null;
};

function Keszlet({ k, logoSvg }: { k: MarkaKeszlet; logoSvg: string | null }) {
  const t = useTranslations();
  return (
    <div className="mt-3 grid gap-3 text-xs text-neutral-200 sm:grid-cols-2" data-marka-keszlet>
      <div>
        <p className="text-neutral-400">{t('studio.brand.logo')}</p>
        {logoSvg ? (
          <img
            className="mt-1 max-h-12 w-auto bg-white p-1"
            src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(logoSvg)}`}
            alt={t('studio.brand.logoAlt')}
            data-marka-logo
          />
        ) : (
          <p className="mt-1">{t('studio.brand.noLogo')}</p>
        )}
      </div>
      <div>
        <p className="text-neutral-400">{t('studio.brand.colors')}</p>
        <ul className="mt-1 space-y-1" data-marka-szinek>
          {(Object.keys(SZIN_KULCS) as (keyof MarkaKeszlet['szinek'])[]).map((m) => (
            <li key={m} className="flex items-center gap-2">
              <span className="inline-block h-3 w-3 border border-neutral-600" style={{ backgroundColor: k.szinek[m] }} />
              <span>{t(SZIN_KULCS[m])}</span>
              <span className="font-mono text-neutral-400">{k.szinek[m]}</span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="text-neutral-400">{t('studio.brand.fonts')}</p>
        <p className="mt-1" data-marka-betuk>
          {k.betuk.mono
            ? t('studio.brand.fontsLineWithLabel', { heading: k.betuk.cim, body: k.betuk.torzs, label: k.betuk.mono })
            : t('studio.brand.fontsLine', { heading: k.betuk.cim, body: k.betuk.torzs })}
        </p>
      </div>
      <div>
        <p className="text-neutral-400">{t('studio.brand.voice')}</p>
        <p className="mt-1" data-marka-hang>
          {k.hang.leiras}
        </p>
        <p className="mt-1 text-neutral-400">
          {t(k.kepStilus ? 'studio.brand.voiceSummaryWithImageStyle' : 'studio.brand.voiceSummary', {
            rules: k.hang.szabalyok.length,
            banned: k.hang.tilos.length,
            samples: k.hang.mintak.length,
          })}
        </p>
      </div>
    </div>
  );
}

export default function MarkaPanel({ adat, publikalhat }: { adat: MarkaPanelAdat; publikalhat: boolean }) {
  const t = useTranslations();
  const lang = useLocale();
  const router = useRouter();
  const [fut, inditas] = useTransition();
  const [terv, setTerv] = useState<MarkaElesitesTerv | null>(null);
  const [uzenet, setUzenet] = useState<{ szoveg: string; hiba: boolean } | null>(null);
  const { keszlet: k, munka: m } = adat;

  if (!k) {
    return (
      <div className="mt-4 border border-neutral-800 bg-neutral-950 p-3" data-marka data-allapot="nincs">
        <p className="text-sm text-neutral-100">{t('studio.brand.title')}</p>
        <p className="mt-1 text-xs text-neutral-400">
          {t('studio.brand.noKit')}
        </p>
      </div>
    );
  }

  function tervKer() {
    setUzenet(null);
    inditas(async () => {
      const v = await markaTervAction();
      if (v.ok && v.fazis === 'terv') setTerv(v.terv);
      else if (!v.ok) setUzenet({ szoveg: v.uzenet, hiba: true });
    });
  }

  function megerosit() {
    if (!terv) return;
    inditas(async () => {
      const v = await markaElesitesAction(terv.tervAzonosito);
      if (v.ok) {
        setTerv(null);
        setUzenet({ szoveg: t('studio.brand.sent'), hiba: false });
        router.refresh();
      } else {
        setTerv(v.terv);
        setUzenet({ szoveg: v.uzenet, hiba: true });
      }
    });
  }

  const el = adat.forras === 'elo' || adat.piszkozatEl;
  return (
    <div className="mt-4 border border-neutral-800 bg-neutral-950 p-3" data-marka data-allapot={m?.allapot ?? 'nincs-munka'}>
      <p className="text-sm text-neutral-100">
        {t('studio.brand.title')}{' '}
        <span className={`ml-1 text-xs ${el ? 'text-emerald-300' : 'text-amber-200'}`} data-marka-el={el ? 'igen' : 'nem'}>
          {el ? t('studio.brand.live') : adat.vanElo ? t('studio.brand.draftOldLive') : t('studio.brand.draftNotLive')}
        </span>
      </p>
      {m ? (
        <p className="mt-1 text-xs text-neutral-300" data-marka-allapot>
          {t(JOB_STATE_KEY[m.allapot])} <span className="text-neutral-500">{t('studio.brand.savedAt', { saved: ido(m.kerve, lang), changed: ido(m.frissitve, lang) })}</span>
        </p>
      ) : null}
      {m?.elonezet && (m.allapot === 'elonezeten' || m.allapot === 'elesites-kerve') ? (
        <p className="mt-2 text-xs text-neutral-200">
          {t('studio.brand.preview')}{' '}
          <a className="underline" href={m.elonezet} target="_blank" rel="noreferrer" data-marka-elonezet>
            {m.elonezet}
          </a>
        </p>
      ) : null}
      {m?.hiba ? (
        <p className="mt-2 text-xs text-amber-200" data-marka-hiba={m.hiba.kod}>
          {t(JOB_ERROR_KEY[m.hiba.kod])}
        </p>
      ) : null}
      <Keszlet k={k} logoSvg={adat.logoSvg} />
      {m?.allapot === 'elonezeten' ? (
        <div className="mt-4">
          {terv ? (
            <div className="border-l-2 border-sky-500 pl-2 text-xs text-neutral-200" data-marka-terv>
              <ol className="list-decimal space-y-1 pl-4">
                {terv.lepesek.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ol>
              <div className="mt-3 flex gap-2">
                <button type="button" className={FO_GOMB} disabled={fut || !publikalhat} onClick={megerosit} data-marka-megerosit>
                  {t('studio.brand.confirm')}
                </button>
                <button type="button" className={GOMB} disabled={fut} onClick={() => setTerv(null)}>
                  {t('studio.brand.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className={FO_GOMB} disabled={fut || !publikalhat} onClick={tervKer} data-marka-elesites>
                {t('studio.brand.goLive')}
              </button>
              {!publikalhat ? <span className="text-xs text-neutral-400">{t('studio.brand.goLiveNeedsRight')}</span> : null}
            </div>
          )}
        </div>
      ) : null}
      {uzenet ? (
        <p role="status" className={`mt-2 text-xs ${uzenet.hiba ? 'text-amber-200' : 'text-neutral-200'}`}>
          {uzenet.szoveg}
        </p>
      ) : null}
    </div>
  );
}
