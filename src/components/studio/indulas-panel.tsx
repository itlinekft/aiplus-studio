'use client';

/**
 * THE „INDULÁS" TAB — `first-run-in-desktop` 4.3 and 5.2, design D3 and D6.
 *
 * Shows the site's state, the first connection of the person's Claude, and the go-live checks. The button
 * „Élesítem az oldalt" is enabled only when nothing blocks and only for the roles that may publish. The server
 * re-runs the checks on the click (`elesitAction`), so a stale tab cannot go past a blocking finding.
 */
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { elesitAction } from '@/app/[locale]/(studio)/studio/actions';
import type { ElesitesEredmeny, Ellenorzes } from '@/lib/oldal/elesites';
import { DRAFT_WAITING_FINDING, blockersLeft, rereadAfterGoLive } from '@/lib/oldal/waiting-drafts';
import { aiSurfaceLanguageLine, uiDateTime, type StudioTranslate } from '@/lib/studio/ui-format';

export type IndulasAdat = {
  readonly allapot: 'epul' | 'elo';
  readonly elesitve: string | null;
  readonly elsoKapcsolat: string | null;
  readonly ellenorzes: ElesitesEredmeny;
  readonly publikalhat: boolean;
  /** `studio-i18n-en` D6: the site's AI-surface language (`berlo.json` `aiSurfaceLanguage`, `hu` when absent). */
  readonly aiSurfaceLanguage: 'hu' | 'en' | 'both';
  /** The own line's content token near or past its expiry (`content-store/token-expiry.ts`); null otherwise. */
  readonly tokenLejarat?: { readonly date: string; readonly days: number } | null;
};

function Pontok({ cim, pontok, sulyos }: { cim: string; pontok: readonly Ellenorzes[]; sulyos: boolean }) {
  if (pontok.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="text-xs font-semibold text-neutral-100">{cim}</p>
      <ul className={`mt-1 space-y-1 border-l-2 pl-2 text-xs ${sulyos ? 'border-amber-500 text-amber-200' : 'border-neutral-700 text-neutral-300'}`}>
        {pontok.map((p) => (
          <li key={p.kod} data-indulas-pont={p.kod}>
            {p.uzenet}
            {p.hol?.length ? <span className="mt-0.5 block font-mono text-[11px] text-neutral-400">{p.hol.join(', ')}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function IndulasPanel({ adat }: { adat: IndulasAdat }) {
  const router = useRouter();
  const t = useTranslations();
  const lang = useLocale();
  const ido = (iso: string) => uiDateTime(iso, lang);
  const [fut, startTransition] = useTransition();
  const [valasz, setValasz] = useState<string | null>(null);
  const e = adat.ellenorzes;
  /** `golive-waits-for-draft`: the places the person accepted; a list that changes on a refresh is asked again. */
  const [accepted, setAccepted] = useState<readonly string[]>([]);
  const waiting = e.blokkolo.find((b) => b.kod === DRAFT_WAITING_FINDING)?.hol ?? [];
  const mayGoLive = blockersLeft(e.blokkolo, accepted).length === 0;

  function elesit() {
    setValasz(null);
    startTransition(async () => {
      const v = await elesitAction(accepted);
      setValasz(v.ok ? t('studio.launch.nowLive') : v.uzenet);
      if (rereadAfterGoLive(v)) router.refresh();
    });
  }

  return (
    <div className="border border-neutral-800 bg-neutral-950 p-3" data-indulas data-allapot={adat.allapot}>
      <p className="text-sm text-neutral-100">
        {adat.allapot === 'elo'
          ? adat.elesitve
            ? t('studio.launch.liveSince', { since: ido(adat.elesitve) })
            : t('studio.launch.live')
          : t('studio.launch.building')}
      </p>
      <p className="mt-1 text-xs text-neutral-400" data-elso-kapcsolat={adat.elsoKapcsolat ?? ''}>
        {adat.elsoKapcsolat
          ? t('studio.launch.connected', { at: ido(adat.elsoKapcsolat) })
          : t('studio.launch.notConnected')}
      </p>
      <p className="mt-1 text-xs text-neutral-400" data-ai-nyelv={adat.aiSurfaceLanguage}>
        {aiSurfaceLanguageLine(t as unknown as StudioTranslate, adat.aiSurfaceLanguage)}
      </p>
      {adat.tokenLejarat ? (
        <p role="status" className="mt-2 border-l-2 border-amber-500 pl-2 text-xs text-amber-200" data-studio-token-lejarat={adat.tokenLejarat.date}>
          {adat.tokenLejarat.days < 0
            ? t('studio.launch.tokenExpired', { date: adat.tokenLejarat.date })
            : t('studio.launch.tokenExpirySoon', { date: adat.tokenLejarat.date, days: adat.tokenLejarat.days })}
        </p>
      ) : null}
      {adat.allapot === 'epul' ? (
        <>
          <Pontok cim={t('studio.launch.blockers')} pontok={e.blokkolo} sulyos />
          {waiting.length > 0 ? (
            <label className="mt-2 flex items-start gap-2 text-xs text-neutral-200" data-without-drafts>
              <input
                type="checkbox"
                checked={waiting.every((place) => accepted.includes(place))}
                disabled={!adat.publikalhat || fut}
                onChange={(ev) => setAccepted(ev.target.checked ? waiting : [])}
              />
              <span>{t('studio.launch.withoutDrafts')}</span>
            </label>
          ) : null}
          <Pontok cim={t('studio.launch.suggestions')} pontok={e.tanacs} sulyos={false} />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              /* `studio-elsodleges`: the overview's one primary step in the agent view (agent-tema.css); inert elsewhere */
              className="studio-elsodleges rounded-md border border-neutral-600 bg-neutral-100 px-3 py-1.5 text-sm font-semibold text-neutral-950 disabled:cursor-not-allowed disabled:opacity-40"
              disabled={!mayGoLive || !adat.publikalhat || fut}
              onClick={elesit}
              data-elesites-gomb
            >
              {t('studio.launch.goLive')}
            </button>
            {!adat.publikalhat ? <span className="text-xs text-neutral-400">{t('studio.launch.needsPublishRight')}</span> : null}
          </div>
        </>
      ) : null}
      {valasz ? (
        <p role="status" className="mt-2 text-xs text-neutral-200">
          {valasz}
        </p>
      ) : null}
    </div>
  );
}
