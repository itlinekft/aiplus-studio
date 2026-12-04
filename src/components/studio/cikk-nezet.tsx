'use client';

/**
 * A STUDIO CIKK-NÉZETE — `article-lifecycle` 4.3, 4.4.
 *
 * A lap-szerkesztő párja a cikkre: draft-first előnézet (`studio/elonezet-cikk/<szlug>/`), UGYANAZ a
 * művelet-sáv (Publikálás… · Élesítés · Elrejtés… · Archiválás…, Elvetés…), és az ajtó a
 * cikk-kezelővel (`cikkAjtoKezelo`, 1.8.0).
 *
 * ⚠ NINCS SZÖVEG-SZERKESZTŐ, és ez döntés (D4, „életciklus most, törzs később"): a cikk törzse
 * markdown, a `cikk_blokk_ir` MCP-tool írja a DRAFTBA. A nézet ezért a mentést nem kínálja — a sáv
 * Mentés-gombja nem aktív, mert mentetlen munka itt nem keletkezhet.
 *
 * ⚠ Az Élesítés és az Elrejtés itt is a szerver végrehajtóján megy (`cikkMuveletAction`), az
 * Archiválás a kétfázisú úton (`destruktivAjtonAction`), a szerver figyelmeztetésével — ugyanaz a
 * két út, mint a lapé.
 */
import { CIKK_NYELV } from '@/lib/cms/cikk-nyelv';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import {
  archivumAction,
  cikkElvetAction,
  cikkMuveletAction,
  cikkValtozasokAction,
  destruktivAjtonAction,
  menuSzerkesztAjtonAction,
} from '@/app/[locale]/(studio)/studio/actions';
import { AJTO_KOTEGES, AJTO_LAPOK } from './ajto-lapok';
import { regisztralAjto, telepitAjto, type AjtoCikk, type AjtoSzoveg } from '@/lib/studio/ajto';
import { cikkAjtoKezelo } from '@/lib/studio/ajto-kezelo';
import type { LapAllapot } from '@/lib/studio/lap-allapot';
import type { MentesValasz } from '@/lib/studio/lap-mentes';
import Elonezet, { ELONEZET_FRISSITES } from './elonezet';
import MuveletSav from './muvelet-sav';

export type CikkNezetProps = {
  cikk: AjtoCikk;
  elonezetUrl: string;
  /** Agent-nézet (`mod=agent`) — a sáv megjelenése nézetenként külön beállítás. */
  panel: boolean;
  /** A Studio főlapja (a mód megőrzésével) — a „← Studio" link. */
  studioHref: string;
  /** Pre-resolved door strings for the AI-surface language (D9). */
  ajtoSzoveg?: AjtoSzoveg;
  /** `scheduled-publish`: the go-live time (UTC) of a scheduled article. */
  utemezettIdo?: string | null;
  /** Claude's planned time (UTC), for the schedule dialog. */
  idopontAjanlat?: string | null;
  /** Whether the signed-in editor holds `content.publish` (the action bar holds the publish-class buttons without it). */
  publikalhat?: boolean;
};

const LAP_ALLAPOT: Record<AjtoCikk['allapot'], LapAllapot> = {
  elo: 'el',
  utemezett: 'utemezett',
  rejtett: 'nem-el',
};

const frissit = (v: MentesValasz): MentesValasz => {
  if (v.ok) window.dispatchEvent(new Event(ELONEZET_FRISSITES));
  return v;
};

export default function CikkNezet({ cikk, elonezetUrl, panel, studioHref, ajtoSzoveg, utemezettIdo = null, idopontAjanlat = null, publikalhat = true }: CikkNezetProps) {
  const t = useTranslations();
  useEffect(() => {
    const leKezelo = regisztralAjto(
      cikkAjtoKezelo({
        cikk,
        destruktiv: async (fajta, tervAzonosito, ut, opciok) => {
          const v = await destruktivAjtonAction(fajta, ut ?? `articles/${cikk.szlug}`, tervAzonosito, opciok);
          if (v.ok && v.fazis === 'alkalmazva') window.dispatchEvent(new Event(ELONEZET_FRISSITES));
          return v;
        },
        archivum: () => archivumAction(),
        // ⚠ A menü a keret része: az alkalmazott menü-írás után az előnézet újratölt (a fejléc változott).
        menu: async (muveletek, tervAzonosito) => {
          const v = await menuSzerkesztAjtonAction(muveletek, tervAzonosito);
          if (v.ok && v.fazis === 'alkalmazva') window.dispatchEvent(new Event(ELONEZET_FRISSITES));
          return v;
        },
        tr: (key, vars) => (t as unknown as (k: string, v?: Record<string, string | number>) => string)(key, vars),
        lapok: AJTO_LAPOK,
        koteges: AJTO_KOTEGES,
      }),
    );
    const leAjto = telepitAjto(window, ajtoSzoveg);
    return () => {
      leAjto();
      leKezelo();
    };
  }, [cikk]);

  /*
   * The view follows a draft written from the chat, like the page editor (`paneFollows`): when the person comes back to
   * the pane, the article's draft state is read, and only when the draft appeared or went away is the view refreshed (a draft equal
   * to the live article has no change rows, so the rows are not the test). The
   * article view holds no unsaved work, so the refresh never throws anything away. Event-driven, no timer.
   */
  const router = useRouter();
  useEffect(() => {
    let fut = false;
    const kovet = async () => {
      if (fut || document.visibilityState === 'hidden') return;
      fut = true;
      try {
        const v = await cikkValtozasokAction(cikk.szlug);
        if (v.ok && v.draftVan !== cikk.draftVan) {
          router.refresh();
          window.dispatchEvent(new Event(ELONEZET_FRISSITES));
        }
      } finally {
        fut = false;
      }
    };
    window.addEventListener('focus', kovet);
    document.addEventListener('visibilitychange', kovet);
    return () => {
      window.removeEventListener('focus', kovet);
      document.removeEventListener('visibilitychange', kovet);
    };
  }, [cikk.szlug, cikk.draftVan, router]);

  const nincsMentes = async (): Promise<MentesValasz> => ({
    ok: false,
    hiba: 'nem_tamogatott',
    uzenet: t('studio.article.noSaveMessage'),
  });

  return (
    <section aria-label={t('studio.article.viewLabel')} className="text-sm" data-cikk-nezet={cikk.szlug}>
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <a className="text-xs text-neutral-400 underline-offset-2 hover:text-neutral-100 hover:underline" href={studioHref}>
          {t('studio.chrome.backToStudio')}
        </a>
        <span className="rounded border border-neutral-700 px-1.5 font-mono text-[10px] uppercase tracking-wide text-neutral-400">
          {t('studio.article.badge')}
        </span>
        <h2 className="text-base font-semibold text-neutral-100" data-user-content>{cikk.cim}</h2>
        <span className="font-mono text-xs text-neutral-500">{cikk.url}</span>
      </div>
      <p className="mb-3 text-xs text-neutral-400">
        {t.rich('studio.article.bodyNote', { kod: () => <code className="font-mono">cikk_blokk_ir</code> })}
      </p>

      <Elonezet
        url={elonezetUrl}
        uzenetek={[cikk.draftVan ? t('studio.article.draftMessage') : t('studio.article.noDraftMessage')]}
        agent={panel}
      />

      <MuveletSav
        nezet={panel ? 'agent' : 'szerkeszto'}
        mentesVan={false}
        publikalhat={publikalhat}
        lap={`articles/${cikk.szlug}`}
        mentetlen={false}
        mentetlenUzenet=""
        lapAllapot={LAP_ALLAPOT[cikk.allapot]}
        // the site's article language (D16), not a fixed one: a Hungarian article's draft read „draft: en” here
        draftNyelvek={cikk.draftVan ? [CIKK_NYELV] : []}
        ment={nincsMentes}
        valtozasok={() => cikkValtozasokAction(cikk.szlug)}
        kozzetesz={async () => frissit(await cikkMuveletAction('kozzetetel', cikk.szlug))}
        elvet={async () => frissit(await cikkElvetAction(cikk.szlug))}
        lathatova={async (idopont) => frissit(await cikkMuveletAction('lathatova', cikk.szlug, idopont))}
        utemezettIdo={utemezettIdo}
        idopontAjanlat={idopontAjanlat}
        visszavon={async () => frissit(await cikkMuveletAction('visszavonas', cikk.szlug))}
        archival={(tervAzonosito) => destruktivAjtonAction('archivalas', `articles/${cikk.szlug}`, tervAzonosito)}
      />
    </section>
  );
}
