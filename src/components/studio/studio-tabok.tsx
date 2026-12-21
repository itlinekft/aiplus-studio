'use client';

/**
 * A STUDIO FÜL-SORA — `studio-menu-structure` D1, a referencia (a referencia-implementáció
 * `studio-tabok.tsx`) portja.
 *
 * ⚠ A FÜL CSAK LÁTHATÓSÁGOT KAPCSOL. Minden panel szerver-renderelt `ReactNode`, és mountolva
 * marad (`hidden`): az ajtó (`window.itStudio`) a lap-szerkesztőből regisztrál, egy unmount
 * minden ajtó-hívást `nincs_szerkeszto`-ra futtatna.
 *
 * ⚠ A11Y: valódi `tablist`/`tab`/`tabpanel`, `aria-selected`/`aria-controls`, nyíl/Home/End.
 *
 * ⚠ MÉLYLINK: az aktív fül a `?tab=`-ben él, `history.replaceState`-tel — újratöltés nincs, a
 * könyvjelző és a vissza-gomb azt mondja, amit a felület mutat.
 */
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { LAP_TABOK, STUDIO_TABOK, TAB_AKTIV_ESEMENY, TAB_KULCS, TAB_LABEL_KEY, TAB_VALTAS_ESEMENY, type StudioTab } from '@/lib/studio/studio-tab';

export type StudioFulPanel = { id: StudioTab; tartalom: ReactNode };

/**
 * ⚠ A LAP-FÜLEK (Előnézet · Aktuális Tartalom · SEO) EGY KÖZÖS területet mutatnak: a
 * lap-szerkesztő EGY példányát, ami a `TAB_AKTIV_ESEMENY`-ből tudja, melyik nézetét mutassa
 * (D2). Két példány két tárat — két mentetlen állapotot — jelentene ugyanarra a lapra.
 */
export default function StudioTabok({
  panelek,
  lapTerulet,
  kezdeti,
}: {
  /** A NEM lap-fülek panelei (Menü, Tartalmak). */
  panelek: StudioFulPanel[];
  lapTerulet: ReactNode;
  kezdeti: StudioTab;
}) {
  const fulek = STUDIO_TABOK;
  const lapFul = (id: StudioTab) => LAP_TABOK.includes(id);
  const [aktiv, setAktiv] = useState<StudioTab>(kezdeti);
  const t = useTranslations();
  const gombok = useRef<(HTMLButtonElement | null)[]>([]);

  /* Kifelé is szól — a lap-szerkesztő ebből rejti a mező-fát vagy az előnézetet (D2). */
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(TAB_AKTIV_ESEMENY, { detail: { id: aktiv } }));
  }, [aktiv]);

  /* Befelé is hallgat — az ajtó `mezoMutat`-ja erre vált fület (D6). Ismeretlen fül-id: nem történik semmi. */
  useEffect(() => {
    const fogad = (e: Event) => {
      const id = (e as CustomEvent<{ id?: StudioTab }>).detail?.id;
      if (id !== undefined && STUDIO_TABOK.includes(id)) valt(id);
    };
    window.addEventListener(TAB_VALTAS_ESEMENY, fogad);
    return () => window.removeEventListener(TAB_VALTAS_ESEMENY, fogad);
  }, []);

  function valt(id: StudioTab) {
    setAktiv(id);
    const url = new URL(window.location.href);
    url.searchParams.set(TAB_KULCS, id);
    // `null` state: with Next's own state its patched replaceState skips the router sync, see `dropPlanParam`.
    window.history.replaceState(null, '', url);
  }

  function billentyu(e: KeyboardEvent) {
    const i = fulek.indexOf(aktiv);
    const n = fulek.length;
    const kov =
      e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
    if (kov === null) return;
    e.preventDefault();
    valt(fulek[kov]);
    gombok.current[kov]?.focus();
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label={t('studio.tabs.listLabel')}
        onKeyDown={billentyu}
        className="mb-6 flex flex-wrap gap-1 border-b border-neutral-800 pb-2"
      >
        {fulek.map((id, i) => {
          const ez = id === aktiv;
          return (
            <button
              key={id}
              ref={(el) => {
                gombok.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`studio-tab-${id}`}
              aria-selected={ez}
              aria-controls={lapFul(id) ? 'studio-panel-lap' : `studio-panel-${id}`}
              tabIndex={ez ? 0 : -1}
              onClick={() => valt(id)}
              // `agent-tema.css` draws every tab (size, radius) and the current one (underline, weight, colour):
              // only the colour of a tab that is not current stays here
              className={ez ? undefined : 'text-neutral-400 hover:text-neutral-100'}
            >
              {t(TAB_LABEL_KEY[id])}
            </button>
          );
        })}
      </div>
      {panelek.map((p) => (
        <div
          key={p.id}
          role="tabpanel"
          id={`studio-panel-${p.id}`}
          aria-labelledby={`studio-tab-${p.id}`}
          hidden={p.id !== aktiv}
        >
          {p.tartalom}
        </div>
      ))}
      <div
        role="tabpanel"
        id="studio-panel-lap"
        aria-labelledby={`studio-tab-${lapFul(aktiv) ? aktiv : 'elonezet'}`}
        hidden={!lapFul(aktiv)}
      >
        {lapTerulet}
      </div>
    </div>
  );
}
