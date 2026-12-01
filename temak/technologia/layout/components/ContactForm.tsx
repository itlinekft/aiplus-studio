'use client';

import KapcsolatUrlap, { type UrlapAdat } from '@/components/urlap/KapcsolatUrlap';

// A kapcsolati űrlap a MAGÉ (`first-tenant-fixes` D1): mezők, küldés a `/api/urlap/`-ra, csapda-mező,
// őszinte eredmény. Ez a fájl csak a KINÉZET. ⚠ Saját `action`, `fetch` vagy külső szolgáltató ide nem
// kerülhet: a T8 kapu bukatja.
//
// A „technologia" téma: mono címke, telt mező erős kerettel, akcentus-gomb.
export default function ContactForm({ adat }: { adat: UrlapAdat }) {
  return (
    <KapcsolatUrlap
      adat={adat}
      osztaly={{
        urlap: 'flex flex-col gap-5',
        cimke: 'block font-mono text-xs text-text-secondary mb-2',
        mezo: 'w-full bg-bg-primary border border-border-strong px-3.5 py-3.5 text-base text-text-primary placeholder-text-muted focus:outline-none focus:border-accent transition-colors',
        szoveg: 'resize-y',
        gomb: 'tema-btn tema-btn--accent px-7 cursor-pointer disabled:opacity-60',
        gombSor: 'mt-1 flex flex-col gap-3',
        adatkezeles: 'm-0 font-mono text-xs text-text-secondary',
        siker: 'text-success text-sm',
        hiba: 'text-sm text-text-primary border-l-2 border-accent pl-3',
      }}
    />
  );
}
