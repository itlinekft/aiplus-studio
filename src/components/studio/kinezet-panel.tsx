'use client';

/**
 * THE „KINÉZET" SECTION on the „Indulás" tab — `design-onallo` D9. The newest design job: its state, the preview link,
 * what the redesign carried from the current site and what it could not, the error's sentence, and the person's
 * go-live request.
 *
 * The state, the error and the findings are said in the person's words, from the catalogue. The job's own sentences and
 * the measured findings are for the person's Claude (`get_design_job`).
 *
 * „Élesítem az új kinézetet" is TWO-PHASE, like the social post approval: the first click fetches the fresh plan from
 * the server; „Megerősítem" sends that plan's id back, and the server re-checks it against the stored job. The click
 * only marks the job: the provisioner's worker runs the go-live a few minutes later. Shown only on a preview, enabled
 * only for a role that may publish.
 *
 * „Elvetem az új kinézetet…" (`design-preview-discard` D6) is two-phase the same way: the plan says what leaves the
 * preview and which drafts go; „Igen, elvetem" sends its id back. The worker then resets `dev` and closes the job.
 */
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { answered } from '@/components/studio/answered';
import { useEffect, useState, useTransition } from 'react';

import { kinezetElesitesAction, kinezetElvetesAction, kinezetElvetesTervAction, kinezetTervAction } from '@/app/[locale]/(studio)/studio/actions';
import { discardBlocked, keptPagesShown, requestPending, type DesignMunka } from '@/lib/design-munka/munka';
import type { ElesitesTerv, ElvetesTerv } from '@/lib/design-munka/tar';
import type { FindingLine } from '@/lib/design-munka/findings-person';

const GOMB = 'studio-button';
const FO_GOMB = 'studio-button studio-elsodleges';
/** How often the panel re-reads a job whose request waits for the worker. */
const REREAD_MS = 15_000;

const ido = (iso: string, lang: string) => new Date(iso).toLocaleString(lang === 'hu' ? 'hu-HU' : 'en-GB', { timeZone: 'Europe/Budapest', dateStyle: 'medium', timeStyle: 'short' });

function Atvetel({ m }: { m: DesignMunka }) {
  const t = useTranslations();
  const a = m.atvetel;
  if (!a) return null;
  return (
    <div className="mt-3 text-xs" data-kinezet-atvetel>
      <p className="text-neutral-300">
        {t('studio.appearance.carried', { texts: a.szovegek, seo: a.seo, pages: a.lapok })}
      </p>
      {a.nemAtvitt.length > 0 ? (
        <>
          <p className="mt-2 text-amber-200">{t('studio.appearance.notCarried')}</p>
          <ul className="mt-1 space-y-1 border-l-2 border-amber-500 pl-2 text-amber-100" data-kinezet-nem-atvitt>
            {a.nemAtvitt.map((n, i) => (
              <li key={`${n.lap}-${n.blokk}-${n.mezo}-${i}`}>
                <span className="font-mono text-xs text-neutral-400">
                  {n.lap}
                  {n.blokk ? ` › ${n.blokk}` : ''} › {n.mezo}
                </span>{' '}
                {n.fajta === 'kep'
                  ? n.eleje
                    ? t('studio.appearance.itemImageWithStart', { start: n.eleje })
                    : t('studio.appearance.itemImage')
                  : n.fajta === 'lap'
                    ? t('studio.appearance.itemPage')
                    : t('studio.appearance.itemText', { start: n.eleje })}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

/** The pages the install left on an older draft (`design-job-names-kept-pages`), with the way to have them redone. */
function KeptPages({ m }: { m: DesignMunka }) {
  const t = useTranslations();
  const kept = keptPagesShown(m);
  if (!kept.length) return null;
  return (
    <div className="mt-3 text-xs" data-kinezet-kept>
      <p className="text-amber-200">{t('studio.appearance.keptTitle')}</p>
      <ul className="mt-1 space-y-1 border-l-2 border-amber-500 pl-2 font-mono text-xs text-amber-100">
        {kept.map((p) => (
          <li key={`${p.path}.${p.lang}`}>
            {p.path} ({p.lang})
          </li>
        ))}
      </ul>
      <p className="mt-1 text-neutral-300">{t('studio.appearance.keptRedo')}</p>
    </div>
  );
}

export default function KinezetPanel({
  munka,
  designForras = null,
  findings = [],
  unlistedFindings = 0,
  publikalhat,
}: {
  munka: DesignMunka | null;
  /** `design-utod` D7: what the job's design version came as (Project archive or artifact), named on the server. */
  designForras?: string | null;
  /** What the gates found, as the person's rows (`findings-person.ts`); empty for any other job. */
  findings?: readonly FindingLine[];
  /** How many findings the gates reported beyond the stored ones. */
  unlistedFindings?: number;
  publikalhat: boolean;
}) {
  const t = useTranslations();
  const lang = useLocale();
  const router = useRouter();
  const [fut, inditas] = useTransition();
  const [terv, setTerv] = useState<ElesitesTerv | null>(null);
  const [discardPlan, setDiscardPlan] = useState<ElvetesTerv | null>(null);
  const [uzenet, setUzenet] = useState<{ szoveg: string; hiba: boolean } | null>(null);
  // the worker answers on its own time: the job is re-read while a request waits for it
  const waiting = munka !== null && requestPending(munka.allapot);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => router.refresh(), REREAD_MS);
    return () => clearInterval(timer);
  }, [waiting, router]);

  if (!munka) {
    return (
      <div className="studio-box mt-4" data-kinezet data-allapot="nincs">
        <p className="studio-heading">{t('studio.appearance.title')}</p>
        <p className="mt-1 text-xs text-neutral-400">
          {t('studio.appearance.noJob')}
        </p>
      </div>
    );
  }
  const m = munka;
  // keys built at run time, so they are outside the typed key union
  const say = t as unknown as (key: string, vars?: Record<string, string>) => string;
  const errorKey = m.hiba ? `studio.appearance.jobError.${discardBlocked(m) ? 'discardBlocked' : m.hiba.kod}` : '';
  const findingRow = (f: FindingLine) =>
    say('studio.appearance.findingLine', {
      where: f.where === 'route' ? (f.path ?? '') : say(`studio.appearance.findingWhere.${f.where}`),
      kind: say(`studio.appearance.${f.kind === 'overflow' || f.kind === 'colour' ? 'findingKind' : 'findingCause'}.${f.kind}`),
    });

  function tervKer() {
    setUzenet(null);
    setDiscardPlan(null);
    inditas(async () => {
      const v = await answered(kinezetTervAction(m.id));
      if (v === null) return setUzenet({ szoveg: t('studio.requestFailed'), hiba: true });
      if (v.ok && v.fazis === 'terv') setTerv(v.terv);
      else if (!v.ok) setUzenet({ szoveg: v.uzenet, hiba: true });
    });
  }

  function megerosit() {
    if (!terv) return;
    inditas(async () => {
      const v = await answered(kinezetElesitesAction(m.id, terv.tervAzonosito));
      if (v === null) return setUzenet({ szoveg: t('studio.requestFailed'), hiba: true });
      if (v.ok) {
        setTerv(null);
        setUzenet({ szoveg: t('studio.appearance.sent'), hiba: false });
        router.refresh();
      } else {
        setTerv(v.terv);
        setUzenet({ szoveg: v.uzenet, hiba: true });
      }
    });
  }

  function requestDiscardPlan() {
    setUzenet(null);
    setTerv(null);
    inditas(async () => {
      const v = await answered(kinezetElvetesTervAction(m.id));
      if (v === null) return setUzenet({ szoveg: t('studio.requestFailed'), hiba: true });
      if (v.ok && v.fazis === 'terv') setDiscardPlan(v.terv);
      else if (!v.ok) setUzenet({ szoveg: v.uzenet, hiba: true });
    });
  }

  function confirmDiscard() {
    if (!discardPlan) return;
    inditas(async () => {
      const v = await answered(kinezetElvetesAction(m.id, discardPlan.tervAzonosito));
      if (v === null) return setUzenet({ szoveg: t('studio.requestFailed'), hiba: true });
      if (v.ok) {
        setDiscardPlan(null);
        setUzenet({ szoveg: t('studio.appearance.discardSent'), hiba: false });
        router.refresh();
      } else {
        setDiscardPlan(v.terv);
        setUzenet({ szoveg: v.uzenet, hiba: true });
      }
    });
  }

  return (
    <div className="studio-box mt-4" data-kinezet data-allapot={m.allapot}>
      <p className="studio-heading">{t('studio.appearance.title')}</p>
      <p className="mt-1 text-xs text-neutral-300" data-kinezet-allapot>
        {say(`studio.appearance.state.${m.allapot}`)} <span className="text-neutral-500">{t('studio.appearance.startedAt', { started: ido(m.kerve, lang), changed: ido(m.frissitve, lang) })}</span>
      </p>
      {designForras ? (
        <p className="mt-1 text-xs text-neutral-500" data-kinezet-forras>
          {t('studio.appearance.designSource', { version: m.verzio, source: designForras })}
        </p>
      ) : null}
      {m.elonezet && (m.allapot === 'elonezeten' || m.allapot === 'elesites-kerve' || m.allapot === 'elvetes-kerve') ? (
        <p className="mt-2 text-xs text-neutral-200">
          {t('studio.appearance.preview')}{' '}
          <a className="underline" href={m.elonezet} target="_blank" rel="noreferrer" data-kinezet-elonezet>
            {m.elonezet}
          </a>
        </p>
      ) : null}
      {m.hiba ? (
        <p className="mt-2 text-xs text-amber-200" data-kinezet-hiba={m.hiba.kod}>
          {say(`${errorKey}.message`)} {say(`${errorKey}.nextStep`)}
        </p>
      ) : null}
      {m.hiba?.kod === 'kapu_piros' && findings.length > 0 ? (
        <div className="mt-2 text-xs" data-kinezet-leletek>
          <p className="text-amber-200">{t('studio.appearance.findingsTitle')}</p>
          <ul className="mt-1 space-y-1 border-l-2 border-amber-500 pl-2 text-amber-100">
            {findings.map((f) => (
              <li key={`${f.where}-${f.path ?? ''}-${f.kind}`}>{findingRow(f)}</li>
            ))}
          </ul>
          {unlistedFindings > 0 ? (
            <p className="mt-1 text-neutral-400">{t('studio.appearance.findingsMore', { count: unlistedFindings })}</p>
          ) : null}
          <p className="mt-1 text-neutral-300">{t('studio.appearance.findingsHint')}</p>
        </div>
      ) : null}
      {m.allapot === 'elesitve' ? (
        <p className="mt-2 text-xs text-neutral-200">
          {t('studio.appearance.textsStillOld')}
        </p>
      ) : null}
      {m.allapot !== 'lecserelve' && m.allapot !== 'elvetve' ? (
        <>
          <KeptPages m={m} />
          <Atvetel m={m} />
        </>
      ) : null}
      {m.allapot === 'elonezeten' ? (
        <div className="mt-4">
          {terv ? (
            <div className="border-l-2 border-sky-500 pl-2 text-xs text-neutral-200" data-kinezet-terv>
              <ol className="list-decimal space-y-1 pl-4">
                {terv.lepesek.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ol>
              <div className="mt-3 flex gap-2">
                <button type="button" className={FO_GOMB} disabled={fut || !publikalhat} onClick={megerosit} data-kinezet-megerosit>
                  {t('studio.appearance.confirm')}
                </button>
                <button type="button" className={GOMB} disabled={fut} onClick={() => setTerv(null)}>
                  {t('studio.appearance.cancel')}
                </button>
              </div>
            </div>
          ) : discardPlan ? (
            <div className="border-l-2 border-red-500 pl-2 text-xs text-neutral-200" data-kinezet-elvetes-terv>
              <ol className="list-decimal space-y-1 pl-4">
                {discardPlan.lepesek.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ol>
              <div className="mt-3 flex gap-2">
                <button type="button" className={FO_GOMB} disabled={fut || !publikalhat} onClick={confirmDiscard} data-kinezet-elvetes-megerosit>
                  {t('studio.appearance.discardConfirm')}
                </button>
                <button type="button" className={GOMB} disabled={fut} onClick={() => setDiscardPlan(null)}>
                  {t('studio.appearance.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className={FO_GOMB} disabled={fut || !publikalhat} onClick={tervKer} data-kinezet-elesites>
                {t('studio.appearance.goLive')}
              </button>
              {m.atvetel !== null && !discardBlocked(m) ? (
                <button type="button" className={GOMB} disabled={fut || !publikalhat} onClick={requestDiscardPlan} data-kinezet-elvetes>
                  {t('studio.appearance.discard')}
                </button>
              ) : null}
              {!publikalhat ? <span className="text-xs text-neutral-400">{t('studio.appearance.goLiveNeedsRight')}</span> : null}
            </div>
          )}
        </div>
      ) : null}
      {/* a „sent” sentence holds only while the request waits; once the worker answers, the job itself says it */}
      {uzenet && (uzenet.hiba || waiting) ? (
        <p role="status" className={`mt-2 text-xs ${uzenet.hiba ? 'text-amber-200' : 'text-neutral-200'}`}>
          {uzenet.szoveg}
        </p>
      ) : null}
    </div>
  );
}
