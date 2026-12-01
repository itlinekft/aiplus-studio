'use client';

import KapcsolatUrlap, { type UrlapAdat } from '@/components/urlap/KapcsolatUrlap';

// A kapcsolati űrlap a MAGÉ (`first-tenant-fixes` D1): mezők, küldés a `/api/urlap/`-ra, csapda-mező,
// őszinte eredmény. Ez a fájl csak a KINÉZET — a téma itt adja az osztályokat, és semmi mást.
// ⚠ Ide ne kerüljön saját `action`, `fetch` vagy külső szolgáltató: a T8 kapu bukatja.
//
// 2026-08-19 — a MEZŐK KERETE. Brief §3: a keret a vonal, nem a doboz. Átlátszó mező, alatta EGY
// vonal; alap halk (`border`), fókuszban akcentus — a szignatúra a legkisebb léptékben.
// A címke gépi szöveg-lépték: mono, verzál, ritkítva — ugyanaz, mint a metrika-kártya kickeréé.
// A gomb ugyanaz, mint a hero CTA-ja; `text-bg-primary`, mert a fehér az akcentuson bukja az AA-t.
export default function ContactForm({ adat }: { adat: UrlapAdat }) {
  return (
    <KapcsolatUrlap
      adat={adat}
      osztaly={{
        urlap: 'space-y-5',
        cimke: 'block font-mono text-xs uppercase tracking-[0.11em] text-text-secondary mb-1.5',
        mezo: 'w-full bg-transparent border-b-2 border-border px-0 py-3 text-text-primary placeholder-text-muted focus:outline-none focus:border-accent transition-colors',
        szoveg: 'resize-y',
        valaszto: 'bg-bg-secondary',
        gomb: 'w-full px-6 py-3 bg-accent hover:bg-accent-hover text-bg-primary font-semibold transition-colors disabled:opacity-60',
        gombSor: 'space-y-3',
        adatkezeles: 'text-sm text-text-secondary',
        siker: 'text-success text-sm',
        hiba: 'text-sm text-text-primary border-l-2 border-accent pl-3',
      }}
    />
  );
}
