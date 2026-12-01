'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

// MotionMode — a szignatúra-mozdulat INDÍTÁSI MODELLJE.
//
//   ?motion=enter   (ALAPÉRTELMEZÉS, 2026-08-25) — a görgetés csak TRIGGEREL.
//       Amint a szakasz belép a nézetbe, a mozdulat saját tempóban végigfut,
//       és nem kell tovább görgetni hozzá. Egyszer fut le, nem ismétlődik.
//   ?motion=scroll  — a régi modell: a görgetés HAJTJA az animációt.
//       A haladás a görgetés függvénye: ha megállsz félúton, a mozdulat is
//       félúton áll meg. Ez a `view()` idővonal természete, és ez volt a hiba:
//       a szakaszcím félbevágva maradt, a MÉRT SZÁM pedig rossz értéken állt.
//       Csak összehasonlításra tartjuk meg.
//
// A CSS oldala a motion.css `:root[data-motion="enter"]` blokkjaiban van: ott
// `data-in` nélkül NINCS animáció, csak a kezdőállapot; a `data-in`-t az itteni
// observer teszi ki.
//
// KÉT VISELKEDÉS, szándékosan:
//   · a `TRIGGERS` lista elemenként EGYSZER fut le (metrika-számláló, gerinc,
//     gyártósor) — ezek újrafutása zaj lenne, nem információ;
//   · a `.lm--scroll` címsorok ISMÉTLŐDNEK: kilépéskor a vonal visszahúzódik,
//     visszatéréskor újrarajzolódik. 2026-08-26 óta a vonal
//     belépéskor és kilépéskor is animál. Enélkül a kilépés csak egyszer látszana, és
//     visszagörgetve a címsor vonal nélkül maradna.
//
// ⚠ Ha nincs JS, az attribútum sem kerül fel — akkor a `view()` idővonal marad
// érvényben, tehát a mozgás nem vész el, csak a régi modell szerint fut.
//
// ⚠ A PATHNAME AZ EFFECT FÜGGŐJE — 2026-09-04, mért hiba. Ez a komponens a
// gyökér-layoutban ül, tehát EGYSZER mountol; az observerek az első render
// DOM-csonkjait figyelték. A logó viszont next-intl `<Link>` — kliens-oldali
// navigáció —, tehát egy logó-kattintás után az új főoldal
// metrika-kártyái ÚJ node-ok voltak, `data-in` SOHA nem érkezett meg rájuk,
// és a szám a kezdőállapotban ragadt: „0 év szoftverfejlesztési tapasztalat"
// állt a lapon, örökre. A `pathname` függőség minden útvonalváltásnál
// újraköti a figyelőket az aktuális DOM-ra.

const MODES = ['enter', 'scroll'] as const;
type Mode = (typeof MODES)[number];

/** Amit a belépés indít. Mindegyik a SAJÁT `data-in`-jét kapja meg.
 *  Nincs köztük a `.spine__fill` alapváltozata: az a lap-görgetés MUTATÓJA
 *  (`scroll(root block)`), tehát ott a görgetés-kötés a jelentés maga. */
// ⚠ A `.lm--scroll` NINCS ITT — annak saját, ISMÉTLŐDŐ figyelője van lentebb.
//    Ezek egyszer futnak le: a metrika-kártya számlálója például zavaró lenne,
//    ha minden elgörgetésnél újraszámolna.
const TRIGGERS = [
  '.mtc', // metrika-kártya: a SZÁM és az alsó vonal
  '.spine--section', // szakasz-gerinc
  '.spine-tick', // szakaszjelölő
  '.proc__fill', // a gyártósor függőleges sínje
  '.proc__num', // a lépésszám kifutó vonala (::after)
  '.tx__key', // a törzsszövegben kiemelt mért szám aláhúzása
  '.surface-seam', // a kettős felület varrata (2026-08-28) — egyszer fut le
].join(',');

function readMode(): Mode {
  const q = new URLSearchParams(window.location.search).get('motion');
  return (MODES as readonly string[]).includes(q ?? '') ? (q as Mode) : 'enter';
}

export default function MotionMode() {
  const pathname = usePathname();

  useEffect(() => {
    const root = document.documentElement;
    const mode = readMode();
    root.dataset.motion = mode;
    if (mode !== 'enter') return;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const targets = Array.from(document.querySelectorAll<HTMLElement>(TRIGGERS));
    const observers: IntersectionObserver[] = [];

    const fire = (el: Element) => {
      (el as HTMLElement).dataset.in = '';
      observers.forEach((o) => o.unobserve(el));
    };
    const onIntersect: IntersectionObserverCallback = (entries) => {
      for (const e of entries) if (e.isIntersecting) fire(e.target);
    };

    // 1. FŐ kioldó: `threshold: 0` + negatív alsó margó — az elem TETEJE lépi át
    //    a nézet 85%-át. Magas elemre is működik; egy százalékos küszöb (0.2)
    //    egy viewportnál magasabb sínen sosem teljesülne, és a mozdulat némán
    //    elmaradna. (A katalógus 07 mért tanulságának párja.)
    observers.push(new IntersectionObserver(onIntersect, {
      threshold: 0,
      rootMargin: '0px 0px -15% 0px',
    }));
    // 2. ZÁRÓ kioldó: ami a lap ALJÁN, a fenti margón BELÜL áll, sosem lépné át
    //    a 85%-ot, mert nincs hova görgetni. Ha egyben látszik, induljon.
    //    Enélkül a lap utolsó metrika-kártyája 0-n ragadna — pont a hiba,
    //    ami miatt ez a mód készült.
    observers.push(new IntersectionObserver(onIntersect, { threshold: 1 }));

    targets.forEach((el) => observers.forEach((o) => o.observe(el)));

    // ── A címsorok: be ÉS ki, ismételhetően ────────────────────────────────
    // Nincs `unobserve`: ez az egyetlen figyelő, ami végig dolgozik. A két
    // attribútum kizárja egymást, ezért egyszerre mindig pontosan EGY animáció
    // van az elemen — enélkül a belépő `both` fill-je felülírná a kilépőt.
    //
    // A margó itt SZŰKEBB, mint a belépő kioldóé: a vonal ne kezdjen
    // visszahúzódni, amikor a címsor még félig látszik. A kilépés akkor
    // kilépés, ha az elem tényleg elhagyta a nézetet.
    const headings = Array.from(document.querySelectorAll<HTMLElement>('.lm--scroll'));
    const headObserver = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const el = e.target as HTMLElement;
          if (e.isIntersecting) {
            delete el.dataset.out;
            el.dataset.in = '';
          } else if ('in' in el.dataset) {
            // Csak azután húzódhat vissza, hogy egyszer már kirajzolódott.
            // Enélkül a lap alján lévő, még sosem látott címsorok azonnal
            // „kilépő" állapotba kerülnének, és a belépésük elmaradna.
            delete el.dataset.in;
            el.dataset.out = '';
          }
        }
      },
      { threshold: 0, rootMargin: '0px' },
    );
    headings.forEach((el) => headObserver.observe(el));

    return () => {
      observers.forEach((o) => o.disconnect());
      headObserver.disconnect();
    };
  }, [pathname]);

  return null;
}
