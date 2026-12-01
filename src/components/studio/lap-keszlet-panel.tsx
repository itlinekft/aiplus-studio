'use client';

/**
 * A LAP-KÉSZLET PANELJE — `studio-page-create` 3.1–3.3 · D2.
 *
 *   Új lap…            forrás + új út → TERV → Létrehozom        (klón, nem publikált)
 *   Nyelvi változat…   hiányzó nyelv → TERV → Létrehozom         (a lap csak azon a nyelven hiányzik)
 *   Törlés…            TERV → az út begépelése → Törlöm          (a draft is megy, a menüpont marad)
 *
 * ⚠ A TERV A SZERVERÉ. A panel a tervből csak a horgonyt és a dokumentum-listát küldi vissza; a
 * szerver újratervez, és ha más dokumentumokat érintene, nem ír (`lap-keszlet.ts` fejléc).
 *
 * ⚠ A panel csak `content.publish`-szal renderelődik (a Studio lapja dönt), de ez KÉNYELEM: a
 * szerver a képességet a táblából ellenőrzi, a rejtett gomb nem védelem.
 *
 * A megerősítés a LAPON van, nem `window.confirm()`-ban — ugyanaz az indok, mint a művelet-sávé.
 */
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';

import { keszletTervAction, keszletVegrehajtAction } from '@/app/[locale]/(studio)/studio/actions';
import type { KeszletTerv, KeszletTervValasz } from '@/lib/studio/lap-keszlet';
import type { MentesValasz } from '@/lib/studio/lap-mentes';
import type { Locale } from '@/i18n/routing';
import { Porgo } from './toltes-jelzo';

// ⚠ Az archiválás NINCS itt (`studio-door-1-7` D4): a sáv kétfázisú archiváló gombja az EGY út —
// két gomb, két különböző megerősítéssel, két műveletnek látszott.
type Muvelet = 'letrehozas' | 'nyelvi-valtozat';

export type LapKeszletPanelProps = {
  /** A megnyitott lap, vagy `null` a Tartalmak fülön (ott csak az Új lap… van). */
  aktualisLap: string | null;
  /** A választható forrás-lapok (a tár lapjai). */
  lapok: readonly string[];
  /** A megnyitott lap hiányzó nyelvei. */
  hianyzoNyelvek: readonly string[];
  /** Az alapnyelv — a nyelvi változat forrása. */
  alapNyelv: string;
  /** A Studio útjának nyelvi előtagja (`''` az alapnyelven, `/en` egyébként). */
  elotag: string;
};

const GOMB = 'rounded border border-neutral-600 px-2 py-1 text-xs text-neutral-200 hover:bg-neutral-800 disabled:opacity-50';
const FO_GOMB = 'rounded border border-neutral-300 px-2 py-1 text-xs font-semibold text-neutral-100 hover:bg-neutral-700 disabled:opacity-50';
const MEZO = 'w-full rounded border border-neutral-700 bg-neutral-900 px-2 py-1 font-mono text-xs text-neutral-100';

export default function LapKeszletPanel({ aktualisLap, lapok, hianyzoNyelvek, alapNyelv, elotag }: LapKeszletPanelProps) {
  const t = useTranslations();
  const [fut, indit] = useTransition();
  const [nyitott, setNyitott] = useState<Muvelet | null>(null);
  const [forras, setForras] = useState(aktualisLap ?? lapok[0] ?? '');
  const [ujUt, setUjUt] = useState('');
  const [nyelv, setNyelv] = useState(hianyzoNyelvek[0] ?? '');
  const [terv, setTerv] = useState<KeszletTervValasz | null>(null);
  const [valasz, setValasz] = useState<MentesValasz | null>(null);
  const [mi, setMi] = useState<string | null>(null);

  const nyit = (m: Muvelet) => {
    setNyitott(nyitott === m ? null : m);
    setTerv(null);
    setValasz(null);
  };

  const bemenet = () =>
    nyitott === 'letrehozas'
      ? { muvelet: 'letrehozas' as const, forras, ut: ujUt }
      : {
          muvelet: 'nyelvi-valtozat' as const,
          lap: aktualisLap ?? '',
          nyelv: nyelv as Locale,
          forrasNyelv: alapNyelv as Locale,
        };

  const tervez = () => {
    setValasz(null);
    setMi(t('studio.pages.plan'));
    indit(async () => {
      setTerv(await keszletTervAction(bemenet()));
      setMi(null);
    });
  };

  /** Siker után TELJES navigáció: a Studio lapja a szerverről olvassa újra a lap-készletet. */
  const utana = (terv: KeszletTerv) => {
    if (terv.muvelet === 'letrehozas') return `${elotag}/studio/?lap=${encodeURIComponent(terv.lap)}&tab=lapok`;
    if (terv.muvelet === 'nyelvi-valtozat') {
      const cel = nyelv === alapNyelv ? '' : `/${nyelv}`;
      return `${cel}/studio/?lap=${encodeURIComponent(terv.lap)}&tab=lapok`;
    }
    return `${elotag}/studio/`;
  };

  const vegrehajt = (terv: KeszletTerv) => {
    setMi(t('studio.pages.creating'));
    indit(async () => {
      const v = await keszletVegrehajtAction(bemenet(), { horgony: terv.horgony, dokumentumok: terv.dokumentumok });
      setValasz(v);
      setMi(null);
      if (v.ok) window.location.assign(utana(terv));
    });
  };

  const tervNezet = (terv: KeszletTerv) => (
    <div className="mt-3 text-xs" data-keszlet-terv={terv.muvelet}>
      <p className="font-semibold text-neutral-100">
        {t('studio.pages.willCreate', { lap: terv.lap, nyelvek: terv.nyelvek.join(', ') })}
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-4 font-mono text-[11px] text-neutral-300">
        {terv.dokumentumok.map((d) => (
          <li key={d} data-user-content>{d}</li>
        ))}
      </ul>
      {terv.menupontok.length > 0 ? (
        <p className="mt-2 text-neutral-400">{t('studio.pages.menuPointsKept', { menupontok: terv.menupontok.join(', ') })}</p>
      ) : null}
      {terv.figyelmeztetesek.length > 0 ? (
        <ul className="mt-2 space-y-1 border-l-2 border-amber-500 pl-2 text-amber-200">
          {terv.figyelmeztetesek.map((f) => (
            <li key={f} data-user-content>{f}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );

  const allapotSor = fut ? (
    <p role="status" className="mt-2 flex items-center gap-2 text-xs text-neutral-200" data-keszlet-fut>
      <Porgo /> {t('studio.pages.inProgress', { mi: mi ?? t('studio.pages.action') })}
    </p>
  ) : valasz !== null && !valasz.ok ? (
    <p role="status" className="mt-2 border-l-2 border-amber-500 pl-2 text-xs text-amber-200">
      {valasz.hiba} — {valasz.uzenet}
    </p>
  ) : valasz?.ok ? (
    <p role="status" className="mt-2 text-xs text-neutral-300">
      {valasz.uzenet ?? t('studio.pages.done')} {t('studio.pages.redirecting')}
    </p>
  ) : terv !== null && !terv.ok ? (
    <p role="status" className="mt-2 border-l-2 border-amber-500 pl-2 text-xs text-amber-200" data-keszlet-elutasitva={terv.hiba}>
      {terv.hiba} — {terv.uzenet}
    </p>
  ) : null;

  const kesz = terv?.ok ? terv.terv : null;

  return (
    <div className="mb-4 border border-neutral-800 bg-neutral-950 p-3" data-lap-keszlet>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-neutral-500">{t('studio.pages.pagesLabel')}</span>
        <button type="button" className={GOMB} onClick={() => nyit('letrehozas')} data-keszlet-gomb="letrehozas">
          {t('studio.pages.newPage')}
        </button>
        {aktualisLap !== null && hianyzoNyelvek.length > 0 ? (
          <button type="button" className={GOMB} onClick={() => nyit('nyelvi-valtozat')} data-keszlet-gomb="nyelvi-valtozat">
            {t('studio.pages.languageVariant')}
          </button>
        ) : null}
      </div>

      {nyitott === 'letrehozas' ? (
        <div className="mt-3 space-y-2 text-xs text-neutral-300">
          <label className="block">
            {t('studio.pages.sourcePage')}
            <select className={`${MEZO} mt-1`} value={forras} onChange={(e) => (setForras(e.target.value), setTerv(null))}>
              {lapok.map((l) => (
                <option key={l} value={l}>
                  /{l}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            {t('studio.pages.newPath')}
            <input
              className={`${MEZO} mt-1`}
              value={ujUt}
              placeholder="megoldasok/uj-lap"
              onChange={(e) => (setUjUt(e.target.value), setTerv(null))}
              data-keszlet-ut
            />
          </label>
          <div className="flex gap-2">
            <button type="button" className={GOMB} disabled={fut || ujUt.trim() === '' || forras === ''} onClick={tervez}>
              {t('studio.pages.plan')}
            </button>
            {kesz ? (
              <button type="button" className={FO_GOMB} disabled={fut} onClick={() => vegrehajt(kesz)} data-keszlet-vegrehajt>
                {t('studio.pages.create')}
              </button>
            ) : null}
          </div>
          {kesz ? tervNezet(kesz) : null}
        </div>
      ) : null}

      {nyitott === 'nyelvi-valtozat' ? (
        <div className="mt-3 space-y-2 text-xs text-neutral-300">
          <label className="block">
            {t('studio.pages.newLanguage', { nyelv: alapNyelv })}
            <select className={`${MEZO} mt-1`} value={nyelv} onChange={(e) => (setNyelv(e.target.value), setTerv(null))}>
              {hianyzoNyelvek.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            <button type="button" className={GOMB} disabled={fut || nyelv === ''} onClick={tervez}>
              {t('studio.pages.plan')}
            </button>
            {kesz ? (
              <button type="button" className={FO_GOMB} disabled={fut} onClick={() => vegrehajt(kesz)} data-keszlet-vegrehajt>
                {t('studio.pages.create')}
              </button>
            ) : null}
          </div>
          {kesz ? tervNezet(kesz) : null}
        </div>
      ) : null}

      {allapotSor}
    </div>
  );
}
