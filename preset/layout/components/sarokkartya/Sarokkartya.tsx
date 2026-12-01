'use client';

import { useEffect, useState } from 'react';

import './sarokkartya.css';
import { JELEK } from './jelek';
import type { JelNev } from '@/lib/sarokkartya/kartya';

export type SarokkartyaProps = {
  kulcs: string;
  href: string;
  felirat: string;
  alcim: string;
  bezar: string;
  jel: JelNev;
};

/** A böngészőben tárolt állapot, KÁRTYÁNKÉNT: `closed` — a látogató elrejtette, és rejtve marad. */
const rejtettKulcs = (kulcs: string) => `sarokkartya:${kulcs}`;
/** Munkamenetenként EGY „bekukucskálás" asztali gépen, az egész oldalon — nem ismétlődő figyelemrablás. */
const PEEK_KEY = 'sarokkartya:peek';
const PEEK_DELAY_MS = 3000;

function read(store: 'local' | 'session', key: string): string | null {
  try {
    return (store === 'local' ? window.localStorage : window.sessionStorage).getItem(key);
  } catch {
    return null;
  }
}

function write(store: 'local' | 'session', key: string, value: string): void {
  try {
    (store === 'local' ? window.localStorage : window.sessionStorage).setItem(key, value);
  } catch {
    // Privát ablak vagy tiltott tárolás: a kártya akkor is működik, csak nem emlékszik.
  }
}

/**
 * A SAROKKÁRTYA — `sarokkartya` change. Legyezett kártya a képernyő jobb alsó sarkában, mindig
 * látszik (sticky). A tartalma (felirat, alcím, cél, jel) tár-dokumentumból jön; HOL jelenik meg, azt
 * a lap választása dönti el (`SarokkartyaHely`), nem ez a komponens.
 * CSAK a képernyő síkjában forog (a jobb alsó sarka körül); álló, kártya-arányú lap; a jobb szél
 * mögül balra fordul ki; behajolva csak a bal alsó sarka lóg be, rajta a jel.
 *
 * - Asztali gép (`hover: hover`): alapból behajolva, csak a jel látszik; hoverre / fókuszra
 *   kifordul, és kattintható. Munkamenetenként egyszer, 3 mp után magától kicsit kifordul és
 *   vissza („bekukucskál") — többször soha.
 * - Érintőképernyő (`hover: none`): a kihajlás a görgetéssel EGYENESEN ARÁNYOS — 0% görgetés =
 *   behajolva, 75% = teljesen kint (natív CSS `animation-timeline: scroll()`, JS nélkül; brief
 *   §6/2: a görgetést követi, nem veszi el, visszafelé visszahajol).
 * - Mindig elrejthető (×); az elrejtés a böngészőben megmarad.
 * - `prefers-reduced-motion`: nincs mozgás — asztalon kint áll, mobilon kint áll.
 *
 * WCAG 1.4.13: a hoverre megjelenő tartalom hoverelhető (a kártya maga az), és Esc-re
 * visszahajlik, amíg a mutató el nem hagyja.
 */
export default function Sarokkartya({ kulcs, href, felirat, alcim, bezar, jel }: SarokkartyaProps) {
  const jelDef = JELEK[jel];

  // SSR-en rendereljük (nincs utólagos megjelenés, nincs layout-ugrás); a „closed" állapot
  // csak a kliensen ismert, ezért az elrejtett kártya egy pillanatig ott lehet — ez a jobb
  // irány, mint egy késve beugró elem.
  const [closed, setClosed] = useState(false);
  const [peek, setPeek] = useState(false);
  const [escaped, setEscaped] = useState(false);

  useEffect(() => {
    if (read('local', rejtettKulcs(kulcs)) === 'closed') setClosed(true);
  }, [kulcs]);

  useEffect(() => {
    if (closed) return;
    if (!window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return;
    if (read('session', PEEK_KEY) !== null) return;
    const t = window.setTimeout(() => {
      write('session', PEEK_KEY, '1');
      setPeek(true);
    }, PEEK_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [closed]);

  useEffect(() => {
    if (closed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEscaped(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closed]);

  if (closed) return null;

  const hide = () => {
    write('local', rejtettKulcs(kulcs), 'closed');
    setClosed(true);
  };

  return (
    <div
      className="sk"
      style={{ ['--sk-jel-szin' as string]: jelDef.szin }}
      data-peek={peek ? 'true' : undefined}
      data-escaped={escaped ? 'true' : undefined}
      onMouseLeave={() => setEscaped(false)}
      onBlur={() => setEscaped(false)}
    >
      <div className="sk__card" onAnimationEnd={() => setPeek(false)}>
        <a className="sk__link" href={href}>
          <span className="sk__text">
            <span className="sk__label">{felirat}</span>
            <span className="sk__sub">
              {alcim}
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 12h15" />
                <path d="M13 6l6 6-6 6" />
              </svg>
            </span>
          </span>
          {jelDef.rajz()}
        </a>
        <button type="button" className="sk__close" aria-label={bezar} onClick={hide}>
          <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}
