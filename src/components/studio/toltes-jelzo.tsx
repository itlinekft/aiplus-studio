'use client';

/**
 * TÖLTÉS-JELZŐK A STUDIÓBAN — szabály, 2026-09-25: a hosszú műveletek mellett töltés-animáció áll.
 *
 * Mérve ugyanaznap (a dev-hoszton): a Studio-lap letöltése 12,2 s, egy mentés a felületről 17,3 s
 * volt, és közben SEMMI nem mondta, hogy történik valami. A gyorsítás (`store-git.ts`
 * gyorsítótár) a várakozást rövidíti; ez a modul azt teszi láthatóvá, ami megmarad.
 *
 * ⚠ A mozgás itt FUNKCIÓ, nem dísz: „dolgozom" — és ezért a SZÖVEG is ott áll mellette. A
 * `motion-safe:` előtag a csökkentett mozgást kérő gépen a pörgést kikapcsolja; a felirat marad.
 */
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

/** Kis pörgő a gomb felirata előtt. Önmagában SOSEM áll: a hívó szöveget tesz mellé. */
export function Porgo({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block h-3 w-3 shrink-0 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin ${className}`}
    />
  );
}

/**
 * NAVIGÁCIÓS JELZŐ — a Studio linkjei (nyelvváltás, „Szerkesztés", mód-váltás) teljes lapbetöltést
 * indítanak, amit a Cowork-panel nem mutat. Kattintáskor azonnal megjelenik egy felső sáv, és a
 * következő lap kicseréli. Idegen, új lapon nyíló és módosító-billentyűs kattintásra nem jelez.
 */
export function NavigaciosToltes() {
  const [cel, setCel] = useState<string | null>(null);
  const t = useTranslations();

  useEffect(() => {
    const kattint = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (a === null || (a.target !== '' && a.target !== '_self') || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || !url.pathname.includes('/studio')) return;
      // Ugyanazon a lapon belüli horgony nem tölt.
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      setCel(a.textContent?.trim() || url.pathname);
    };
    // A vissza-gomb (bfcache) visszahozhatja a lapot a jelzővel együtt — ott eltüntetjük.
    const vissza = () => setCel(null);
    document.addEventListener('click', kattint);
    window.addEventListener('pageshow', vissza);
    return () => {
      document.removeEventListener('click', kattint);
      window.removeEventListener('pageshow', vissza);
    };
  }, []);

  if (cel === null) return null;
  return (
    <div role="status" aria-live="polite" className="fixed inset-x-0 top-0 z-[100]" data-studio-toltes>
      <div className="h-0.5 w-full overflow-hidden bg-neutral-800">
        <div className="h-full w-1/3 bg-success motion-safe:animate-[studio-toltes_1.2s_ease-in-out_infinite]" />
      </div>
      {/* the badge role in the themed views; the utilities keep the same note on the sign-in and invitation pages */}
      <div className="mr-3 mt-1 flex justify-end">
        <p className="studio-jelveny flex w-fit items-center gap-2 rounded border border-neutral-700 bg-neutral-950/95 px-2 py-1 text-xs text-neutral-200">
          <Porgo /> {t('studio.loading.loading')} <span className="max-w-48 truncate text-neutral-500">{cel}</span>
        </p>
      </div>
      <style>{'@keyframes studio-toltes{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}'}</style>
    </div>
  );
}
