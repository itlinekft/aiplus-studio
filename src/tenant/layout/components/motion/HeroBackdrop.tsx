'use client';

import { useEffect, useRef } from 'react';
import type { SceneFactory, SceneParams } from './scenes/types';
import { W, H, NS } from './scenes/util';
import { network } from './scenes/network';
import { streams } from './scenes/streams';
import { circuit } from './scenes/circuit';
import { dashboard } from './scenes/dashboard';
import { lattice } from './scenes/lattice';
import { stations } from './scenes/stations';

// HeroBackdrop — az aloldalak jobb üres hasábjában ÉLŐ RAJZ ül, nem raszterkép.
//
// Mit vált ki: `<SectionBackdrop src="/hero/*.webp">`. Ugyanabba a
// `.section-backdrop` dobozba ül, tehát a maszkot, a `z-index: -1`-et, a
// `.surface-human` alatti és az `lg` alatti elrejtést VÁLTOZATLANUL a meglévő CSS
// adja — ez a fájl csak a tartalmat cseréli képről rajzolt geometriára.
//
// EGY GAZDA, ÖT JELENET. A rAF-hurok, a láthatóság-figyelés, a csökkentett
// mozgás és a képkocka-fogás MIND ITT van, egy példányban; a `scenes/` modulok
// csak geometriát és egy `draw(t, p)`-t adnak. Az első kiadás (LatticeBackdrop)
// még magában hordta a gazdát is — négy további hőssel ez négy MÁSOLAT lett volna
// ugyanabból az életciklus-kódból, és a hibát is négyszer kellett volna javítani.
//
// ⚠ EZ A MÁSODIK HELY A PROJEKTBEN, AHOL A MOZGÁSHOZ JS KELL (az első a
// HeaderRule). Nem CSS-szel: a csúcsok EGYENKÉNT mozognak, és minden él a két
// végpontja közt feszül — az élnek tehát minden képkockán a csúcsok ÚJ helyéből
// kell származnia. Deklaratív CSS ezt nem tudja: a `d` attribútumot nem lehet két
// másik elem pozíciójából levezetni. Tulajdonosi döntés 2026-08-30; a brief §7
// tiltólistája dekorációt tilt „állítás nélkül", és az állítás itt a lapé.
//
// AMI EBBŐL NEM KÖVETKEZIK: nincs parallax, nincs egérkövetés, nincs
// görgetés-kötés. A mozgás a látogatótól FÜGGETLEN, lassú és periodikus.
//
// HÁROM DOLOG, AMI MIATT NEM KERÜL SEMMIBE:
//   · `prefers-reduced-motion` alatt EGYETLEN képkocka rajzolódik, rAF sem indul
//     (brief §6/5: „nem enyhébb animáció — nincs animáció");
//   · IntersectionObserver: ha a szakasz kigörgött, a hurok leáll;
//     `visibilitychange`: ha a lap háttérbe kerül, szintén;
//   · 30 fps-re fogva — lassú mozgásnál a 60 nem látszik, a fele viszont mérhetően
//     kevesebb munka egy olyan elemen, amit senki nem néz egyenesen.
//
// A GEOMETRIA A KLIENSEN ÉPÜL, nem a szerveren. Így a HTML-válaszba nem kerül
// bele több ezer <path>/<circle>, és hidratálási eltérés sem lehet. Dekoratív,
// `aria-hidden` réteg: amíg nincs kész, nincs mit nézni rajta.

const FPS = 30;

type Variant = 'network' | 'streams' | 'circuit' | 'dashboard' | 'lattice' | 'stations';

/**
 * Melyik hőshöz melyik jelenet, és milyen beállítással.
 *
 * A `period` ITT HOSSZABB, mint a videóváltozatokban (a videó-projektben):
 * ott a klip önmagában áll és 12 másodperc alatt kell elmondania magát, itt
 * viszont SZÖVEG MÖGÖTT ül. Egy háttérnek nincs joga versenyezni a bekezdéssel,
 * amit hordoz — ezért lassabb és halkabb.
 */
const VARIANTS: Record<Variant, { scene: SceneFactory; params: SceneParams }> = {
  network:   { scene: network,   params: { period: 24, amount: 0.035, link: 104 } },
  streams:   { scene: streams,   params: { period: 22, amount: 0.04,  flow: 4 } },
  circuit:   { scene: circuit,   params: { period: 20, amount: 0.05,  lit: 40 } },
  dashboard: { scene: dashboard, params: { period: 22, amount: 0.04,  drift: 9 } },
  lattice:   { scene: lattice,   params: { period: 18, amount: 0.05 } },
  // A megállók hossza a ciklus törtjeként — négy megálló, mindegyik a kör ~6%-a.
  stations:  { scene: stations,  params: { period: 28, amount: 0.04,  dwell: 0.06 } },
};

export default function HeroBackdrop({
  variant,
  opacity = 0.6,
  align = 'xMidYMid',
}: {
  variant: Variant;
  /** A `.section-backdrop` alap-átlátszatlansága. */
  opacity?: number;
  /** `preserveAspectRatio` igazítás — a képes változat `background-position`-je. */
  align?: string;
}) {
  const host = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = host.current;
    if (!svg) return;

    // React StrictMode a fejlesztői módban kétszer futtatja az effektet; takarítás
    // nélkül a második futás a jelenetet MÉGEGYSZER beépítené ugyanabba az <svg>-be.
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    // A homályszűrő a gazdáé, mert mind az öt jelenet ezt kéri. Az azonosító
    // dokumentumszinten oldódik fel, de minden példány UGYANAZT a szűrőt írja le,
    // így két háttér egy lapon sem üti egymást.
    const defs = document.createElementNS(NS, 'defs');
    const filter = document.createElementNS(NS, 'filter');
    filter.setAttribute('id', 'hb-soft');
    filter.setAttribute('x', '-30%');
    filter.setAttribute('y', '-30%');
    filter.setAttribute('width', '160%');
    filter.setAttribute('height', '160%');
    const blur = document.createElementNS(NS, 'feGaussianBlur');
    blur.setAttribute('stdDeviation', '3.4');
    blur.setAttribute('result', 'b');
    const merge = document.createElementNS(NS, 'feMerge');
    for (const src of ['b', 'SourceGraphic']) {
      const node = document.createElementNS(NS, 'feMergeNode');
      node.setAttribute('in', src);
      merge.appendChild(node);
    }
    filter.appendChild(blur);
    filter.appendChild(merge);
    defs.appendChild(filter);
    svg.appendChild(defs);

    const { scene, params } = VARIANTS[variant];
    const drawer = scene(svg);
    const draw = (t: number) => drawer.draw(t, params);

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      draw(0);
      return;
    }

    let raf = 0;
    let last = -Infinity;
    const t0 = performance.now();
    const step = (now: number) => {
      if (now - last >= 1000 / FPS) {
        last = now;
        draw((now - t0) / 1000);
      }
      raf = requestAnimationFrame(step);
    };

    let onScreen = true;
    let visible = !document.hidden;
    const sync = () => {
      const run = onScreen && visible;
      if (run && !raf) raf = requestAnimationFrame(step);
      if (!run && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    const io = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      sync();
    });
    io.observe(svg);
    const onVisibility = () => {
      visible = !document.hidden;
      sync();
    };
    document.addEventListener('visibilitychange', onVisibility);

    draw(0);
    sync();

    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [variant]);

  return (
    <div aria-hidden="true" className="section-backdrop" style={{ opacity }}>
      <svg
        ref={host}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio={`${align} slice`}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      />
    </div>
  );
}
