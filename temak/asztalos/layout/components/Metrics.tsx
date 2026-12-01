import type { LandingMetricsProps } from '@/lib/blocks/landing-blocks';
import { landingNumber } from '@/lib/blocks/landing-number';
import { Mezo } from './blocks/Mezo';
import LineMark from './motion/LineMark';
import { HandCircle } from './figures/primitives';
import SpineTick from './motion/SpineTick';

// „Számokban" — a mért állítások szekciója.
//
// Brief:  a márka-brief (docs/knowledge/) §3 („the bottom line" = a mért
//         eredmény) · §6/2 (scroll-linked, visszafelé is) · §7 (a slop
//         mozgás-definíciója)
// CSS:    src/tenant/layout/styles/motion.css → 04/K1 + 05 (`.mtc`) — itt nincs @keyframes
// Minta:  src/tenant/layout/components/Hero.tsx (balra zárt, a vonal balról jobbra rajzol)
//
// AMI INNEN KIKERÜLT, és miért:
//
//  1. `MetricsCounters.tsx` (88 sor, 'use client'). Egy IntersectionObserver
//     EGYSZER indított egy 2000 ms-os easeOutQuad számlálót. Két külön hiba
//     volt benne: (a) az idő hajtotta, nem a görgetés — a brief §6/2 szerint
//     az elemnek a görgetés SZÁZALÉKOS állását kell követnie, és visszafelé
//     görgetve vissza kell pörögnie; (b) `requestAnimationFrame` a fő szálon,
//     pont amíg a hero még tölt. A `.mtc` primitív ugyanezt nulla
//     JavaScripttel viszi, ezért a komponens újra szerver-komponens.
//  2. `text-center` háromszor (cím, kártya, tagline). A főoldalon 33 helyen
//     volt középre zárás — ez a monoton, központosított oszlop maga a
//     sablon-alak. A vonal balról jobbra rajzol, a szöveg is onnan indul.
//  3. `data-animate` a szekción + `data-animate-delay={i * 150}` mind a négy
//     kártyán. A MÉRT 63 felúszó elemből 4 itt volt, mind a 4 staggerelve.
//  4. `p-6` kártya-belsőméret. Nincs kártya: egyetlen éle van a blokknak, az
//     ALSÓ vonal. Ezért fekszik itt alul, míg a `RuleCard`-nál felül — ott a
//     vonal keret, itt eredmény („the bottom line", brief §3).
//
// AMIÉRT A NÉGY VONAL EGY VONALLÁ ÁLL ÖSSZE: a rács alapértelmezett
// `align-items: stretch`-e egyforma magasra húzza a négy `.mtc`-t, az alsó
// vonal pedig mindegyikben abszolút a doboz aljára ül — tehát a négy szakasz
// EGY vízszintesbe kerül, és balról jobbra, egymás után rajzolódik (`--seq`).
// Ez a gyártósor-olvasat (brief §3), nem négy külön dísz.
//
// A TAGLINE ELŐRE KERÜLT, a cím alá. A szövegen nem változtattam — csak a
// helyén: felvezetésként megmondja, mit számolunk, és így a szekciót a négy
// mért szám és a saját vonaluk zárja le, nem egy magyarázó mondat.

// A SZÁMOLÁS OPT-IN (motion.css 05: „Csak MÉRT szám számol"). A `.mtc__num`
// alapból statikus; `--mtc-from` nélkül a végérték áll ott. Melyik számol:
//
//  · 2004 — évszám, nem mennyiség. Rögzített időpont, nem halmozódik; ha
//    felszámolna, az az odométer-hatás lenne, dísz állítás nélkül. STATIKUS.
//  · 4 — négy egész lépés a teljes görgetési sávon. Ez villanás, nem mozgás:
//    a `<integer>` szintaxis miatt a szám ugrál, nem fut. STATIKUS.
//  · 28+ / 720+ — halmozódó, mért mennyiség (eltöltött év, futott óra). Itt a
//    számolás MAGA az állítás: a szám azért nő, mert a mennyiség is nőtt.
//  · 10 000+ — mért, de KEREKÍTETT. A felszámolás mért haladást mutatna egy
//    olyan számon, aminek az utolsó három jegye definíció szerint nem mért.
//    STATIKUS — lásd a tagolást a `GROUP_FROM`-nál.
//
// A küszöb ezért a jegyek olvashatóságából jön, nem ízlésből.
const COUNT_MIN_STEPS = 10;

// EZRES TAGOLÁS. A `counter()`-nek nincs csoportosítása: nyers egészt fest,
// tehát a számsorban „10000+" állna. A magyar tipográfia négy jegytől tagol,
// és a saját forrásunk is tagoltan írja (a megbízói esettanulmány adatmodulja → „10 000+").
//
// A megoldás nem a számlálóban van, hanem a BONTÁSBAN: a `counter()` a vezető
// csoportot festi, a maradék három jegy pedig — nem törhető szóközzel — az
// utótagba kerül, ott, ahol a „+" is áll. Ezért nem számolhat fel: a maradék
// jegyek nem mozdulnának a vezető csoporttal együtt, és „1 000+"-ból ugorna
// „10 000+"-ba, ami tízszeres tévedést mutatna egy pillanatra.
//
// ⚠ Csak KEREKÍTETT számra jó. Ha ide valaha pontos ötjegyű szám kerül
// (12 480), a maradék jegyek nem nullák, és ez a bontás hazudna — akkor a
// `value`-t kell két mezőre bontani, nem ezt a küszöböt megemelni.
const GROUP_FROM = 10_000;

export default function Metrics({ props: c, blockId }: { props: LandingMetricsProps; blockId?: string }) {
  const metrics = c.items.map((m, i) => ({
    ...m,
    value: landingNumber(m.value, `${blockId ?? 'metrics'}/items/${i}/value`),
  }));

  return (
    <section className="px-4 sm:px-6 lg:px-8 py-12 md:py-16 bg-bg-secondary">
      <div className="max-w-6xl mx-auto">
        {/* A szakaszjelölő. A konténer vízszintes padding NÉLKÜLI (a padding a
            szekción van), tehát a bal éle BETŰRE a szövegoszlop éle — ugyanaz,
            amihez a `Spine` igazodik. A geometriát a MOTION-SPINE-006 méri. */}
        <SpineTick />
        <LineMark as="h2" frame="fill" className="text-2xl sm:text-3xl font-bold">
          <Mezo b={blockId} ut="heading">{c.heading}</Mezo>
        </LineMark>

        <p className="mt-6 measure text-lg text-text-secondary leading-relaxed">
          <Mezo b={blockId} ut="tagline">{c.tagline}</Mezo>
        </p>

        <ul className="mt-12 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-8 gap-y-10">
          {metrics.map((m, i) => {
            const grouped = m.value >= GROUP_FROM;
            const countsUp = !grouped && m.suffix === '+' && m.value >= COUNT_MIN_STEPS;
            // A számláló célértéke a VEZETŐ csoport, az utótag hozza a maradékot.
            const target = grouped ? Number(String(m.value).slice(0, -3)) : m.value;
            const unit = grouped ? `\u00a0${String(m.value).slice(-3)}${m.suffix}` : m.suffix;

            // Egyedi tulajdonságok, nem `animationDelay`: a mozgást a CSS
            // idővonala hajtja, a komponens csak a MÉRT értékeket adja át.
            const num: Record<string, string | number> = { '--mtc-to': target };
            if (countsUp) num['--mtc-from'] = 0;
            // A `content`-be kerülő utótag CSS-string kell legyen. A „+" a
            // számhoz tapad, tehát a jegyszám nőttével jobbra lép — ezt a
            // motion.css 05 vállalja; a mértékegység emiatt van külön sorban.
            if (unit) num['--mtc-unit'] = `"${unit}"`;

            // `--seq` a rács indexe: eltolt `animation-range`, nem delay.
            const card: Record<string, string | number> = { '--seq': i };

            return (
              <li key={m.key} className="mtc" style={card as React.CSSProperties}>
                {/* A szám SZÖVEGKÉNT is ott van (`.mtc__val`), a kiírt végértékkel —
                    2026-09 előtt a DOM üres volt és csak `aria-label` hordozta,
                    tehát a keresők és az AI-retrieval a számot nem látták
                    (seo-geo-visibility D3, lathatosag-strategia §7/4). A látható
                    jegyeket továbbra is a CSS-számláló festi a `::after`-be; a
                    szövegcsomópont ugyanazt az értéket hordozza, a festésből
                    kivágva. A számláló tartalmának üres alt-szövege van, így a
                    felolvasó egyszer mondja a számot, nem kétszer. */}
                {/* A burkoló `inline-block`, tehát a SZÁM szélességére zsugorodik —
                    a rácscelláéra nem. Enélkül a kézírásos ellipszis a fél
                    oszlopot körberajzolná. A levegőt a HandCircle negatív
                    insete adja, nem itt a padding — így a szám a rácsban a
                    helyén marad, és nem csúszik el a másik háromhoz képest. */}
                <span className="relative inline-block">
                  <p
                    className="mtc__num font-mono text-4xl sm:text-5xl font-bold"
                    style={num as React.CSSProperties}
                  >
                    <span className="mtc__val">{`${target}${unit}`}</span>
                  </p>
                  {m.circled ? <HandCircle /> : null}
                </span>
                <p className="mtc__u mt-3 text-sm sm:text-base leading-snug">
                  <Mezo b={blockId} ut={`items/${i}/label`}>{m.label}</Mezo>
                </p>
                <span className="mtc__line" aria-hidden />
              </li>
            );
          })}
        </ul>

      </div>
    </section>
  );
}
