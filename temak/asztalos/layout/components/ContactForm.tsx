'use client';

import KapcsolatUrlap, { type UrlapAdat } from '@/components/urlap/KapcsolatUrlap';

// A kapcsolati űrlap a MAGÉ (`first-tenant-fixes` D1): mezők, küldés a `/api/urlap/`-ra, csapda-mező,
// őszinte eredmény. Ez a fájl csak a KINÉZET. ⚠ Saját `action`, `fetch` vagy külső szolgáltató ide nem
// kerülhet: a T8 kapu bukatja.
//
// A TÉMA (asztalos-terv űrlapja): dobozos mező halk kerettel, fókuszban akcentus-körvonal (`.tema-field`,
// tema.css); a címke 14 px-es, közepes súlyú, a mező fölött; a gomb jobbra zárt `tema-btn`.
export default function ContactForm({ adat }: { adat: UrlapAdat }) {
  return (
    <KapcsolatUrlap
      adat={adat}
      osztaly={{
        urlap: 'flex flex-col gap-7',
        mezoKeret: 'flex flex-col gap-2',
        cimke: 'text-sm font-medium text-text-primary',
        mezo: 'tema-field placeholder-text-muted',
        szoveg: 'leading-normal resize-y',
        gomb: 'tema-btn cursor-pointer disabled:opacity-60',
        gombSor: 'flex flex-wrap items-center justify-between gap-4 flex-row-reverse',
        adatkezeles: 'm-0 text-sm text-text-secondary',
        siker: 'text-success text-[15px]',
        hiba: 'text-[15px] text-text-primary border-l-2 border-accent pl-3',
      }}
    />
  );
}
