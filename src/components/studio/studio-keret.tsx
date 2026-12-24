'use client';

/**
 * A STUDIO KERETE ÉS A PANEL-NÉZET — `studio-ui` 3.1, 3.2, 3.3, 3.4, 3.5 · D4.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ A REJTÉS CSS, NEM FELTÉTELES RENDERELÉS
 * ══════════════════════════════════════════════════════════════════════════
 * Panel-nézetben (`?mod=agent`) a keret eltűnik, hogy a Studio elférjen a böngésző-sáv
 * keskeny hasábjában. De MINDEN gyerek mountolva marad, és ez nem ízlés kérdése:
 *
 * Az ajtó (`window.itStudio`) a mező-fa panelből regisztrál. Ha a panel unmountolódna,
 * minden ajtó-hívás `nincs_szerkeszto`-t adna — és ez a FELÜLETEN NEM LÁTSZANA, mert a
 * felület panel-nézetben épp ezt a panelt nem mutatja. A hiba csak az agentnél jelenne
 * meg, egy olyan hibakód formájában, ami azt sugallja, hogy a lap nem töltött be.
 *
 * Ezért itt sehol nincs `{mod === 'teljes' && <Valami/>}`. A rejtés `hidden`, a DOM-fa
 * teljes. Egy jövőbeli „optimalizálás", ami ezt feltételes rendereléssé alakítja,
 * pontosan azt a hibát hozza vissza, amiért ez a fejléc megíródott.
 */
import { useTranslations } from 'next-intl';
import { useEffect, type ReactNode } from 'react';

import {
  ALAP_MOD,
  ismeretlenModUzenet,
  irjModot,
  modSutiSor,
  modotMegorzo,
  type StudioMod,
} from '@/lib/studio/mod';
import { BackIcon } from './muvelet-ikonok';

export type StudioKeretProps = {
  mod: StudioMod;
  /** A KIÍRT, de nem létező mód-érték. `null`, ha nem volt ilyen. */
  ismeretlen: string | null;
  /** A keret fejléce — panel-nézetben ez rejtőzik el. */
  fejlec: ReactNode;
  /** A mező-fa panel. SOHA nem rejtőzik el és SOHA nem unmountolódik. */
  mezoFa: ReactNode;
  /** The agent view's tab row (`studio-agent-pane-layout` D2); the page passes it only in the agent branches. */
  agentTabs?: ReactNode;
  /** A page is open in the editor: only then has the full view's footer somewhere to go back from. */
  pageOpen?: boolean;
};

export default function StudioKeret({ mod, ismeretlen, fejlec, mezoFa, agentTabs, pageOpen = false }: StudioKeretProps) {
  /*
   * 3.4 — a mód a MUNKAMENETBEN emlékszik. ⚠ A `sessionStorage` privát ablakban dobhat;
   * az `irjModot` ezt elnyeli, és a felület e nélkül is működik.
   */
  useEffect(() => {
    irjModot(typeof window === 'undefined' ? null : window.sessionStorage, mod);
    // A szerver ebből tudja, hogy a mód nélküli kérést panel-nézetbe vigye (D4).
    if (typeof document !== 'undefined') document.cookie = modSutiSor(mod);
  }, [mod]);

  const panel = mod === 'agent';
  const t = useTranslations();

  return (
    <div>
      {/*
        3.3 — AZ ISMERETLEN MÓD KIMONDVA. ⚠ Ez a sáv a keretben van, de NEM rejtőzik el
        panel-nézetben: aki elgépelte a módot, épp azért nem látja a panelt, amiért
        tudnia kell róla.
      */}
      {ismeretlen === null ? null : (
        <p
          role="status"
          className="mb-4 rounded-md border border-amber-500/60 bg-amber-500/10 px-3 py-2 text-sm text-amber-200"
        >
          {(() => {
            const u = ismeretlenModUzenet(ismeretlen);
            return t(u.kod, u.vars);
          })()}
        </p>
      )}

      {/* ⚠ `hidden`, NEM feltételes renderelés — l. a fájl fejlécét. */}
      <div hidden={panel}>{fejlec}</div>

      {/* The agent tab row: above the screen, so on a page it sits above the sticky page bar. A plain wrapper carries
          `hidden`, because a display utility on the row itself could defeat it. */}
      {agentTabs === undefined ? null : <div hidden={!panel}>{agentTabs}</div>}

      {/*
        A mező-fa: az ajtó innen regisztrál. Mindig mountolva, mindig látszik.
        ⚠ A hasáb-elrendezést (mező-fa | előnézet) a SZERKESZTŐ adja, mert az előnézet
        határa a szerkesztő ÉLŐ állapotából mérendő — egy testvér-komponens azt nem látja.
      */}
      <div>{mezoFa}</div>

      {/* 3.4 — a belső linkek megtartják a módot. */}
      {/* Agent-nézetben a felső sáv viszi a vissza-gombot — itt a panel alján csak zaj volna. */}
      {/* A főlapon nincs hova visszamenni, a cikk-nézetnek pedig saját vissza-gombja van. */}
      <nav hidden={panel} className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-800 pt-3 text-xs">
        {pageOpen ? (
          <a
            className="studio-button"
            href={modotMegorzo('/studio/', mod)}
            aria-label={t('studio.chrome.backToStudioLabel')}
            title={t('studio.chrome.backToStudioLabel')}
          >
            <BackIcon />
            {t('studio.chrome.backToStudio')}
          </a>
        ) : null}
        <span className="text-neutral-600">
          {/* studio-screen-polish 1.9: the view's catalogue name, never the raw mode value. */}
          {t(mod === ALAP_MOD ? 'studio.chrome.viewFull' : 'studio.chrome.viewAgent')}
        </span>
      </nav>
    </div>
  );
}
