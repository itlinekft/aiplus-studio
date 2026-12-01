'use client';

/**
 * A KÉP-SLOT EMBERI FELTÖLTŐJE — `studio-images` D10.
 *
 * Ugyanaz a lánc, mint az agenté, csak munkamenettel: `POST /api/studio/assets` (bájt) → a szerver
 * MÉRI (`kepMeresAjtonAction`) → a kép a szerkesztő TÁRÁBA kerül (`kepIr`), mentetlenül; a Mentés
 * viszi a draftba, a mentés kép-őrével. ⚠ Nem az ajtón át: az ajtó gép-eredetet jelölne.
 *
 * Alt nélkül a gomb nem aktív — a kötelező alt a felületen is kötelező, nem csak a szerveren.
 * Az állapot-sor a gomb MELLETT áll, nem új sorban: a gombok nem ugranak (`no-layout-shift`).
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';

import type { AjtoKep } from '@/lib/studio/ajto';
import { utFeloldas } from '@/lib/studio/ajto';
import type { SzerkesztoTar } from '@/lib/studio/ajto-allapot';
import type { AjtoKezeloConfig } from '@/lib/studio/ajto-kezelo';

const ELFOGAD = 'image/png,image/jpeg,image/gif,image/webp,image/avif';

export function KepSlotFeltolto({
  blokkId,
  kep,
  tar,
  kepMeres,
}: {
  blokkId: string;
  kep: AjtoKep;
  tar: SzerkesztoTar;
  kepMeres: AjtoKezeloConfig['kepMeres'];
}) {
  const t = useTranslations();
  const [fajl, setFajl] = useState<File | null>(null);
  const [alt, setAlt] = useState(kep.alt ?? '');
  const [fut, setFut] = useState(false);
  const [uzenet, setUzenet] = useState<{ szoveg: string; hiba: boolean } | null>(null);

  async function beallit() {
    if (fajl === null || alt.trim() === '') return;
    setFut(true);
    setUzenet(null);
    try {
      const urlap = new FormData();
      urlap.set('file', fajl);
      const valasz = await fetch('/api/studio/assets', { method: 'POST', body: urlap, credentials: 'same-origin' });
      const torzs = (await valasz.json().catch(() => ({}))) as { ok?: boolean; asset?: { url: string }; message?: string };
      if (!valasz.ok || torzs.asset === undefined) {
        setUzenet({ szoveg: torzs.message ?? t('studio.imageSlot.uploadFailed', { status: valasz.status }), hiba: true });
        return;
      }
      const m = await kepMeres(torzs.asset.url);
      if (!m.ok) {
        setUzenet({ szoveg: m.uzenet, hiba: true });
        return;
      }
      const v = tar.kepIr(blokkId, utFeloldas(kep.ut), {
        url: torzs.asset.url,
        szelesseg: m.szelesseg,
        magassag: m.magassag,
        alt: alt.trim(),
        forras: 'feltoltes',
      });
      setUzenet(v.ok ? { szoveg: t('studio.imageSlot.setDone'), hiba: false } : { szoveg: v.uzenet, hiba: true });
      if (v.ok) setFajl(null);
    } finally {
      setFut(false);
    }
  }

  return (
    <div data-kep-feltolto={`${blokkId}:${kep.ut}`} className="rounded border border-neutral-800 p-2">
      <div className="flex items-center gap-2 text-xs text-neutral-400">
        <span className="uppercase tracking-wide">{t('studio.imageSlot.imageLabel')}</span>
        {kep.van && kep.url ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={kep.url} alt="" className="h-10 w-auto rounded border border-neutral-800" />
            <span className="truncate text-neutral-500">{kep.alt}</span>
          </>
        ) : (
          <span className="text-neutral-600">{t('studio.imageSlot.notSet')}</span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          type="file"
          accept={ELFOGAD}
          data-kep-fajl=""
          className="max-w-[14rem] text-xs text-neutral-400 file:mr-2 file:rounded file:border file:border-neutral-700 file:bg-transparent file:px-2 file:py-0.5 file:text-neutral-300"
          onChange={(e) => setFajl(e.target.files?.[0] ?? null)}
        />
        <input
          type="text"
          value={alt}
          maxLength={300}
          placeholder={t('studio.imageSlot.altPlaceholder')}
          aria-label={t('studio.imageSlot.altAriaLabel')}
          data-kep-alt=""
          className="min-w-[12rem] flex-1 rounded border border-neutral-700 bg-neutral-900 px-2 py-0.5 text-xs text-neutral-100 focus:border-neutral-400 focus:outline-none"
          onChange={(e) => setAlt(e.target.value)}
        />
        <button
          type="button"
          data-kep-gomb=""
          disabled={fajl === null || alt.trim() === '' || fut}
          className="rounded border border-neutral-700 px-2 py-0.5 text-xs text-neutral-300 hover:border-neutral-500 disabled:opacity-40"
          onClick={beallit}
        >
          {fut ? t('studio.imageSlot.uploading') : t('studio.imageSlot.uploadAndSet')}
        </button>
        <span role="status" data-kep-allapot="" className={`text-xs ${uzenet?.hiba ? 'text-amber-300' : 'text-neutral-500'}`}>
          {uzenet?.szoveg ?? ''}
        </span>
      </div>
      <p data-kep-nyilvanos="" className="mt-1 text-xs text-neutral-500">
        {t('studio.imageSlot.publicNotice')}
      </p>
    </div>
  );
}
