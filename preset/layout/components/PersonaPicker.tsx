import type { Locale } from '@/i18n/routing';
import type { LandingPersonaProps } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';
import { urlFor } from '@/lib/site-map';
import LineMark from './motion/LineMark';
import RuleCard from './motion/RuleCard';
import SpineTick from './motion/SpineTick';

// PersonaPicker — a belépő-szűrő. Öt helyzet, a látogató megtalálja a sajátját.
//
// Brief:  a márka-brief (docs/knowledge/) §3 (a vonal a keret) · §6 (kemény
//         szabályok) · §7 (a slop MÉRT definíciója)
// Nyelv:  src/tenant/layout/components/Hero.tsx (a kanonikus példa) · motion/RuleCard.tsx
//
// AMI INNEN KIKERÜLT, és miért. Mind mért slop-jel volt ezen a 15 szekciós,
// 12 208 px-es főoldalon, ahol MINDEN szekció ugyanaz a „középre zárt cím +
// körbekeretezett, lekerekített kártyarács":
//
//  1. `text-center` a teljes szekción (a főoldal 33 központosított blokkjából
//     egy). Most minden BALRA zárt: a vonal balról jobbra rajzol, a szöveg
//     onnan indul — a kettő egy irány.
//  2. `data-animate` + `data-animate-delay={i * 80}` az öt kártyán. Ez a
//     főoldal 49 staggerelt felúszásából öt volt. A slop definíciója
//     (2026-08-18) nem színről szól, hanem mozgásról: minden vizuális
//     elem, ami be-, ki- vagy átcsúszik, bejön vagy kimegy. A helyére a
//     `seq` lép: a blokkok VONALA rajzolódik egymás után, a görgetés
//     százalékos állására — nem a kártya érkezik, hanem a keret készül el.
//  3. A kártyadoboz: `bg-bg-card border border-border rounded-xl` +
//     `hover:-translate-y-1` + `hover:shadow-[0_0_30px_rgba(59,130,246,0.18)]`.
//     A fényudvar ráadásul a RÉGI kék akcentus (#3b82f6) beégetett RGB-je
//     volt, tehát a B irányú tokencserét túl is élte volna. A keret most a
//     szignatúra-vonal (RuleCard), a felemelkedés pedig elmarad: a doboz nem
//     mozog.
//  4. Az ikon-dobozok: 48 px-es `rounded-xl bg-accent/10 border-accent/30`
//     négyzet öt stock lucide-glifával (rocket, workflow…). Ez két tiltott
//     dolgot csinált egyszerre — doboz volt, és a „vállalkozó = rakéta"
//     képes beszéd pont az a dísz, ami mögött nincs állítás. A cím a
//     vonallal jelöl; ikon nélkül is öt sorban végigfut a szem. Az adat
//     (`persona.ts` `icon` mezője) érintetlen — csak nem rajzoljuk ki.
//  5. A `rounded-full` pirula-gombok a másodlagos linkeknél. Ugyanaz a doboz,
//     kicsiben. Most vonal van alattuk, és a HOVER JELE a vonal színe.
//
// AMIÉRT MÁR NEM `'use client'`: a szekció interaktivitása kizárólag
// horgony-linkelés volt. A `scrollIntoView({ behavior: 'smooth' })` pontosan
// azt adta, amit a `html { scroll-behavior: smooth }` amúgy is ad (globals.css
// 84. sor) — csak fő szálon futó JS-ből. Az öt `<button onClick>` ezért öt
// `<a href="#…">` lett: működik JS nélkül, megnyitható új lapon, és a
// görgetés végig a látogatóé (brief §6/1).
//
// ⚠ Ezzel elmaradt a `section-highlight` (2 s-os `box-shadow` gyűrű a
// célszekció körül, globals.css 95.). Nem pótoltam: (a) egy 2 px-es keret a
// szekció köré pont az a doboz, amit az egész átírás megszüntet; (b) a
// pótlása `:target`-szabály lenne, az viszont a globals.css-be tartozik, amit
// nem én írok. A célszekció megtalálásának jele a horgony-ugrás maga.
//
// AMI HIÁNYZIK, és látszik is: a szolgáltatás-kártya hover-mozdulata (a vonal
// végigmegy az alsó élen, sarokban fordul, felszalad — katalógus 04/K3) nincs
// megírva a motion.css-ben. Amíg nincs, a blokk hover-jele a CÍM akcentusra
// váltása; ez állapotváltás, nem beúszás, tehát megfelel a §6-nak, de nem a
// szignatúra. Ha a K3 elkészül, a `titleClassName` hover-osztályai kicserélhetők
// a vonal-mozdulatra, minden más marad.

/**
 * A `target` mezőből kész href. Hash-only marad, ahogy van; útvonal + hash
 * esetén a `urlFor()` teszi rá a locale prefixet és a trailing slasht.
 *
 * ⚠ A prefixet NEM írjuk kézzel (`locale === 'hu' ? '' : '/en'`): a
 * `trailingSlash: true` mellett a slash nélküli alak egy fölösleges 308-at
 * fűzne minden kattintás elé, és a nyilvántartás a `siteMap.ts`-ben van.
 */
function hrefFor(target: string, locale: Locale): string {
  if (target.startsWith('#')) return target;
  const [path, hash] = target.split('#');
  return hash ? `${urlFor(path, locale)}#${hash}` : urlFor(path, locale);
}

export default function PersonaPicker({
  props: c,
  locale,
  blockId: b,
}: {
  props: LandingPersonaProps;
  locale: Locale;
  blockId?: string;
}) {

  return (
    <section className="bg-bg-secondary px-4 sm:px-6 lg:px-8 py-12 md:py-16">
      <div className="max-w-6xl mx-auto">
        {/* A szakaszjelölő. A konténer vízszintes padding NÉLKÜLI (a padding a
            szekción van), tehát a bal éle BETŰRE a szövegoszlop éle — ugyanaz,
            amihez a `Spine` igazodik. A geometriát a MOTION-SPINE-006 méri. */}
        <SpineTick />
        {/* A szakaszcím ugyanaz a mozdulat, csak a keret a tartalmi sáv
            (frame="fill"). `wrap`: a cím 320 px-en két sorba törhet, és a
            rajzoló fej ilyenkor egy sor magas marad — enélkül a `nowrap`-es
            szó kilógna a konténerből, és a lap vízszintes görgetősávot kapna. */}
        <LineMark as="h2" frame="fill" wrap className="text-2xl sm:text-3xl font-bold">
          <Mezo b={b} ut="heading">{c.heading}</Mezo>
        </LineMark>

        {/* Öt egyenrangú lehetőség — ezért lista, és ezért NINCS sorszámuk:
            a `proc` lépéssor a sorrendet állítja, itt viszont nincs sorrend.
            A `seq` csak a RAJZOLÁS sorrendje (a vonalak egymás után készülnek
            el, gyártósor-olvasat), nem a tartalmi rangsoré. */}
        <ul
          id="persona-picker"
          className="mt-12 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-10"
        >
          {c.options.map((option, i) => (
            <li key={option.key}>
              <a
                href={hrefFor(option.href, locale)}
                className="group block focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                {/* A cím a vonal FÖLÖTT ül, a vonal a blokk felső éle, a leírás
                    alatta lóg.

                    ⚠ `wrap` — 2026-08-29-től KÖTELEZŐ itt. A LineMark alapból
                    `nowrap` (a rajzoló fej a szó VÉGÉN fordul el), a rács eleme
                    pedig `min-width: auto`: ha a cím szélesebb az oszlopnál, a
                    rács nem tördel, hanem SZÉTFESZÜL, és a lap vízszintes
                    görgetősávot kap. Az előző öt cím ezért volt 32 karakter
                    alatt, és ezért állt itt egy em-alapú méréstáblázat.
                    A §13.4-es átírással a cím HELYZET-MONDAT lett a látogató
                    szájából — ugyanaz a forma, mint a `solutionsIndex` öt
                    mondata —, és egy helyzet-mondat nem fér 32 karakterbe. A
                    RuleCard `wrap` mezője pontosan erre az esetre van
                    (RuleCard.tsx, 2026-08-19): a levágott cím rosszabb, mint a
                    gyengébb mozdulat. A méréstáblázat így tárgytalan; a
                    hosszra ezentúl nincs felső korlát, a szélességre a `wrap`
                    válaszol. */}
                <RuleCard
                  as="h3"
                  seq={i}
                  wrap
                  title={<Mezo b={b} ut={`options/${i}/label`}>{option.label}</Mezo>}
                  titleClassName="text-base lg:text-lg font-semibold transition-colors group-hover:text-accent group-focus-visible:text-accent"
                >
                  {/* text-secondary, nem text-muted: a brief §7 tiltólistájának
                      második tétele a halvány szürke törzsszöveg. */}
                  <p className="text-sm leading-relaxed text-text-secondary">
                    <Mezo b={b} ut={`options/${i}/description`}>{option.description}</Mezo>
                  </p>
                </RuleCard>
              </a>
            </li>
          ))}
        </ul>

        {/* A két kilépő út. Vonal alattuk, nem pirula körülöttük — és a hover
            jele a vonal színe, tehát ugyanaz a szignatúra a legkisebb léptékben. */}
        <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-3">
          {c.secondaryLinks.map((link, i) => (
            <a
              key={link.key}
              href={hrefFor(link.href, locale)}
              className="border-b-2 border-border pb-1 text-sm text-text-secondary transition-colors hover:border-accent hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
            >
              <Mezo b={b} ut={`secondaryLinks/${i}/label`}>{link.label}</Mezo>
            </a>
          ))}
        </div>

        <p className="mt-8 text-sm text-text-secondary"><Mezo b={b} ut="bypass">{c.bypass}</Mezo></p>
      </div>
    </section>
  );
}
