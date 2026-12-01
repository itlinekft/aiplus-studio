'use client';

/**
 * AZ ARCHÍVUM-LISTA — `studio-door-1-7` 2.2.
 *
 * Az archivált lapok (út + nyelvek), soronként egy „Visszaállítás…" gombbal. A gomb ugyanazt a
 * kétfázisú utat járja, mint az ajtó `lapVisszaallit`-ja és a sáv Archiválás… gombja: előbb a
 * SZERVER terve és figyelmeztetése, és csak a megerősítés után ír.
 *
 * ⚠ MIÉRT ITT, és nem a lap-szerkesztőben: archivált lapot nem lehet megnyitni — a visszaállítás
 * ezért a LISTÁBÓL indul, az útjával (D1).
 *
 * ⚠ A visszaállított lap REJTETT. A siker-üzenet ezt kimondja, és linket ad a lapra, hogy a
 * szerkesztő megnézhesse, mit hozott vissza, mielőtt élesíti.
 */
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { destruktivAjtonAction } from '@/app/[locale]/(studio)/studio/actions';
import type { AjtoArchivaltLap, AjtoTerv } from '@/lib/studio/ajto';
import { modotMegorzo, type StudioMod } from '@/lib/studio/mod';
import TorlesParbeszed, { tervValaszbol } from './torles-parbeszed';

export type ArchivumListaProps = {
  lapok: readonly AjtoArchivaltLap[];
  /** A `content.publish` képesség — nélküle a lista csak mutat. ⚠ Kényelem: a szerver dönt. */
  visszaallithat: boolean;
  /** A nyelvi előtag (`''` vagy `/en`) — a visszaállított lap Studio-linkjéhez. ⚠ Függvény nem
   *  lehet: a szerver-komponens nem ad át függvényt a kliensnek. */
  elotag: string;
  mod: StudioMod;
};

export default function ArchivumLista({ lapok, visszaallithat, elotag, mod }: ArchivumListaProps) {
  const t = useTranslations();
  // ⚠ A cikk is itt áll (`article-lifecycle` 4.5), `articles/<szlug>` úttal — a linkje a cikk-nézet.
  const lapHref = (lap: string) => {
    const cikk = /^articles\/(.+)$/.exec(lap)?.[1];
    return modotMegorzo(cikk === undefined ? `${elotag}/studio/?lap=${lap}` : `${elotag}/studio/?cikk=${cikk}`, mod);
  };
  const [nyitott, setNyitott] = useState<string | null>(null);
  const [terv, setTerv] = useState<AjtoTerv | null>(null);
  const [hiba, setHiba] = useState<string | null>(null);
  const [fut, setFut] = useState(false);
  const [statusz, setStatusz] = useState<{ lap: string; szoveg: string; ok: boolean } | null>(null);

  const nyit = async (lap: string) => {
    setNyitott(lap);
    setTerv(null);
    setHiba(null);
    setStatusz(null);
    const v = tervValaszbol(await destruktivAjtonAction('visszaallitas', lap), t);
    setTerv(v.terv);
    setHiba(v.hiba);
  };

  const megerosit = async (lap: string, tervAzonosito: string) => {
    setFut(true);
    try {
      const v = await destruktivAjtonAction('visszaallitas', lap, tervAzonosito);
      if (v.ok && v.fazis === 'alkalmazva') {
        setNyitott(null);
        setStatusz({ lap, szoveg: v.uzenet, ok: true });
        // ⚠ NINCS `router.refresh()`: a server action maga revalidál (`frissitStudiot`), és a lista ettől
        // frissül — MÉRVE 2026-09-27: a hívás törlése a RESTORE-001-et zölden hagyta, tehát halott kód volt.
      } else if (v.ok && v.fazis === 'elavult') {
        // ⚠ Az elavult terv ÚJ tervet hoz — azt kell megmutatni és újra megerősíttetni.
        setTerv(v.terv);
        setHiba(null);
      } else {
        setHiba(v.ok ? t('studio.archive.unexpectedResponse') : `${v.hiba} — ${v.uzenet}`);
      }
    } finally {
      setFut(false);
    }
  };

  return (
    <section className="mt-6" aria-label={t('studio.archive.label')} data-archivum-lista>
      <h3 className="text-sm font-semibold text-neutral-300">{t('studio.archive.label')}</h3>
      {lapok.length === 0 ? (
        <p className="mt-1 text-sm text-neutral-500">{t('studio.archive.empty')}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {lapok.map(({ lap, nyelvek }) => (
            <li key={lap} data-archivum-sor={lap}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm text-neutral-300" data-user-content>{lap}</span>
                <span className="text-xs text-neutral-500">{nyelvek.join(', ')}</span>
                {visszaallithat ? (
                  <button
                    type="button"
                    className="rounded border border-neutral-500 px-2 py-0.5 text-xs text-neutral-100 hover:bg-neutral-800"
                    data-archivum-visszaallit={lap}
                    disabled={fut}
                    onClick={() => void nyit(lap)}
                  >
                    {t('studio.archive.restore')}
                  </button>
                ) : null}
              </div>
              {nyitott === lap ? (
                <TorlesParbeszed
                  lap={lap}
                  terv={terv}
                  hiba={hiba}
                  fut={fut}
                  megerosit={(id) => void megerosit(lap, id)}
                  megse={() => setNyitott(null)}
                  kerdes={
                    lap.startsWith('articles/')
                      ? t('studio.archive.confirmArticle', { lap })
                      : t('studio.archive.confirmPage', { lap })
                  }
                  igenSzoveg={t('studio.archive.confirmYes')}
                  muveletNev={t('studio.archive.actionName')}
                  osztaly="mt-2 border border-neutral-500 bg-neutral-900 p-3 text-xs text-neutral-100"
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {statusz !== null ? (
        <p role="status" className="mt-2 text-sm text-neutral-200" data-archivum-statusz>
          {statusz.szoveg}{' '}
          <a className="underline underline-offset-2" href={lapHref(statusz.lap)}>
            {t('studio.archive.openPage')}
          </a>
        </p>
      ) : null}
    </section>
  );
}
