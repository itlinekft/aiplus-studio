import { cn } from '@/lib/utils';
import type { TimelineItem } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';

// A cég élete — vízszintes idősor (brief §13.1).
//
// Brief:  §13.1 (a forma) · §0 + §6 (mikor szabad a görgetésre épülő mozgás) ·
//         §7 (mit nem) · §3 (a vonal a tervezési anyag)
// Minta:  src/tenant/layout/components/About.tsx — ez a szekció alá kerül, ugyanaz a lépték
//
// MIÉRT SZABAD EZ, amikor a §7 tiltja a görgetésre felúszó elemeket. A tiltás a
// DEKORÁCIÓRA szól: mozgás állítás nélkül. Az idősor maga az állítás — a cég
// megalakult, állt, újraindult —, és a vízszintes vonal ezt az ívet rajzolja ki.
// A §0 felülírása pontosan ezt a kivételt fogalmazza meg. Ettől függetlenül itt
// SEMMI nem úszik be: a vonal statikus, a pontok statikusak. Ha később mozgást
// kap, az a vonal RAJZOLÓDÁSA lehet, nem a kártyák érkezése.
//
// A SZÜNET NEM LYUK. A 2010-es évek szaggatott szakasza a legfontosabb elem: a
// §13.1 szerint ez a válasz az árbevétel-kérdésre. Egy idősor, ami átugorja a
// szünetet, pont azt a folytonosságot állítaná, amit a §13.9/2 cáfol.
//
// MOBILON FÜGGŐLEGES. Öt pont vízszintesen 360 px-en olvashatatlan. A vonal
// iránya vált (bal→jobb helyett fent→lent), a szerepek nem: a vonal viszi a
// szerkezetet, a pont jelöli az eseményt.
//
// ⚠ AMI HIÁNYZIK: a 2004–2020 közti pontok (brief §13.7/1 — hiányzó input). Az
// idősornak emiatt egyetlen pontja van a szünet előtt. Ez így IGAZ, csak sovány;
// ha megvannak az évek, a `timeline.ts` bővül, ez a komponens nem változik.
export default function Timeline({
  items: timeline,
  blockId: b,
}: {
  items: readonly TimelineItem[];
  blockId?: string;
}) {
  return (
    <div className="mt-12">
      <ol
        className={cn(
          'relative flex flex-col gap-8',
          // Vízszintes csak ott, ahol öt pont tényleg elfér.
          'lg:flex-row lg:gap-0',
        )}
      >
        {timeline.map((e, i) => (
          <li key={e.key} className="relative flex-1 lg:pr-6">
            {/* A VONAL. Mobilon függőleges, nagyképernyőn vízszintes — és
                MINDKÉT irányban a ponton MEGY ÁT, nem mellette. A szünet
                szakasza szaggatott — ez a mondat vizuális fele.

                ⚠ A vonal 2 px vastag `border`, tehát a TENGELYE a doboz
                élétől 1 px-re van, nem az élén. A pont közepét ehhez az
                1 px-hez kell igazítani, nem a nullához — a két offset alább
                ebből jön, nem szemre lőve. */}
            <span
              aria-hidden
              className={cn(
                'absolute bg-transparent',
                'left-0 top-2 h-full w-0 border-l-2 lg:h-0 lg:w-full lg:border-l-0 lg:border-t-2',
                e.dormant ? 'border-dashed border-border' : 'border-solid border-accent',
              )}
            />
            <div className="pl-6 lg:pl-0 lg:pt-6">
              {/* A pont maga: tömör az eseményeken, üres a szüneten.
                  A pont 10 px, tehát a KÖZEPE a `left`/`top` + 5 px.

                  · mobil — a függőleges vonal tengelye x = 1 px, a pont
                    közepének is oda kell esnie: `left: 1 - 5 = -4px`.
                  · nagyképernyő — a vízszintes vonal tengelye y = 9 px
                    (`top-2` + a 2 px-es border fele), tehát `top: 9 - 5 = 4px`.
                    ⚠ Itt állt korábban `0.9375rem` = 15 px: a pont közepe 20-ra
                    esett, MÉRVE 11 px-rel a vonal alá, és a felirat dobozának
                    tetejét is 1 px-rel átfedte. A mobil-érték jó volt, a
                    desktop-érték nem a mobil szabályból származott.
                  · vízszintesen a pont bal éle marad a nullán, NEM a közepe:
                    a szekció gerince (a bal él) fontosabb, mint a pont
                    szimmetriája — kiközépezve 5 px-rel kilógna a szövegoszlop
                    bal éléből, amihez a lap minden szekciója igazodik. */}
              <span
                aria-hidden
                className={cn(
                  'absolute h-2.5 w-2.5 rounded-full border-2',
                  '-left-1 top-[0.3125rem] lg:left-0 lg:top-1',
                  e.dormant ? 'border-border bg-bg-primary' : 'border-accent bg-accent',
                )}
              />
              <div
                className={cn(
                  'font-mono text-xs uppercase tracking-[0.14em]',
                  e.dormant ? 'text-text-muted' : 'text-accent',
                )}
              >
                <Mezo b={b} ut={`timeline/${i}/label`}>{e.label}</Mezo>
              </div>
              <h3
                className={cn(
                  'mt-1.5 text-base font-semibold',
                  e.dormant ? 'text-text-secondary' : 'text-text-primary',
                )}
              >
                <Mezo b={b} ut={`timeline/${i}/title`}>{e.title}</Mezo>
              </h3>
              {e.detail && (
                <p className="mt-2 text-sm leading-relaxed text-text-secondary">
                  <Mezo b={b} ut={`timeline/${i}/detail`}>{e.detail}</Mezo>
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
