import type { ContentDifferenceProps } from '@/lib/blocks/content-blocks';
import { Mezo } from './blocks/Mezo';
import { cn } from '@/lib/utils';
import LineMark from './motion/LineMark';
import RuleCard from './motion/RuleCard';
import SpineTick from './motion/SpineTick';

// Difference — HÁROM szekció EGY állítássá.
//
// Brief:  a márka-brief (docs/knowledge/) §1 (a forma az állítás) · §3 (a vonal)
//         · §4 (a B irány önmagában sablon — a szerkezet a megkülönböztetés)
//         · §7 (a slop mért definíciója)
// Minta:  src/tenant/layout/components/Hero.tsx — az első szekció ezen a nyelven.
//
// AMIT MÉRTÜNK, és amiért ez a fájl létezik:
//
//  A főoldalon HÁROM külön szekció mondta ugyanazt, 1781 px-en:
//    CopilotVsAgentic (590 px) · MaturityLevels (605 px) · OldVsNewModel (586 px).
//  Nem hasonlót — UGYANAZT, olykor szó szerint. Az `oldVsNew` „régi" oszlopa
//  szerint „Kódsoronként épül a szoftver"; a `copilotColumn` leírása szerint
//  „Soronként épül a kód, az ember dönt minden lépésben". A `new` oszlop
//  „Specifikációból kész rendszer"; az `agenticColumn` „spec-vezérelt
//  rendszerépítés… A specifikáció a program". Két szekció, egy mondat.
//
//  Ezért a `oldVsNew` három dimenziója NEM külön szekció lett, hanem a KÉT
//  MUNKAMÓD oszlopába költözött be: a „régi" sor a Copilot-oszlop alá, az „új"
//  a AGENTIC-oszlop alá. Ez maga a bizonyítás — ha a két adathalmaz egymásba
//  illeszthető, akkor eddig kétszer volt kitéve ugyanaz.
//
//  A `maturity` 0–3 marad önálló bizonyíték, mert az MÁS állítás: nem kétoldali
//  szembeállítás, hanem LÉPCSŐ. Erre a 07 · Folyamat primitív való — ez az
//  egyetlen hely az oldalon, ahol a sorszám nem dísz, hanem maga a sorrend
//  az állítás (brief §3 „gyártósor").
//
// A KÉRDÉS a címben, a VÁLASZ a lead-ben. A `maturity.comparison2` szó szerint
// az, amit ez a szekció végigvisz — eddig a harmadik szekció aljára volt
// eltemetve, középre zárva.
//
// 2026-08-27 (4.5) — A BELÉPÉS ONNAN INDUL, AHOL A VEVŐ ÁLL. A szekció eddig
// egy absztrakcióval nyitott, és a két oszlop ezért úgy olvasódott, mint két
// idegen kategória. A `copilotVsAgentic.lede` új bekezdés a látogató MAI
// eszközét nevezi meg (Copilot a fejlesztőknél, n8n az irodában), és onnan
// vezet a kérdéshez. Egyetlen szám sem került bele, és egyetlen meglévő mondat
// sem került le — a `comparison2` eggyel hátrébb csúszott.
//
// AMI KIKERÜLT, és miért — mind a négy MÉRT slop-jel volt:
//
//  1. Három `text-center` szekciófej + egy `text-center` záróblokk. A főoldalon
//     33 helyen volt középre zárás; a monoton, központosított oszlop maga a
//     sablon-alak. Minden balra zárt: a vonal balról jobbra rajzol.
//  2. Kilenc `border … rounded-lg bg-bg-card` doboz (2 + 4 + 6 kártya). A keret
//     most a szignatúra-vonal (RuleCard), a lépcsőnél a folyamat-sín.
//  3. `data-animate` a három szekción + `data-animate-delay={i * 80}` a négy
//     érettségi kártyán. Ez a slop mozgás-definíciója: „minden érkezik
//     valahonnan". A sorrendet most eltolt `animation-range` viszi (`seq`),
//     görgetéshez kötve, visszafelé visszapörögve (brief §6/2).
//  4. A márkanév-sarokcímke (`absolute … rounded-bl-lg` az AGENTIC dobozon).
//     Doboz-ornamens volt; a tulajdonjelet most az akcentus viszi — az a MOZGÓ
//     piros szerepe (brief §3) —, plusz a `sajatJelveny` a 3-as szinten.
//
// SZÍNVÁLTÁS: az érettségi 3-as szint korábban `text-success` (zöld) volt.
// Akcentusra vált, két okból: (a) a brief §3 szerint az akcentus jelöli, ami
// a MIÉNK és aktív; (b) a brief §10/2 nyitott kérdése szerint a piros–zöld
// páros a férfiak ~8%-ának megkülönböztethetetlen — nem építünk rá jelentést.

type Column = ContentDifferenceProps['columns'][number];
type Dimension = ContentDifferenceProps['dimensions'][number];

/**
 * 2026-09-26 (`content-pages-wave2`): a szöveg a `hogyan-dolgozunk` dokumentumából jön
 * (`content-difference` blokk). Eddig három katalógus-névtér (`copilotVsAgentic`, `maturity`,
 * `oldVsNew`) és három `src/data` modul adta. A két oszlop RÖGZÍTETT (múlt, mi).
 */
export default function Difference({ props: c, blockId: b }: { props: ContentDifferenceProps; blockId?: string }) {
  const [past, ours] = [c.columns.find((x) => x.side === 'past'), c.columns.find((x) => x.side === 'ours')];
  if (!past || !ours || c.columns.length !== 2) {
    throw new Error(`[Difference] pontosan egy "past" és egy "ours" oszlop kell — blokk: "${b}"`);
  }
  const col = (x: Column) => c.columns.indexOf(x);

  return (
    <section id="difference" className="px-4 sm:px-6 lg:px-8 py-12 md:py-16 bg-bg-secondary">
      {/* ⚠ 2026-08-19 — `max-w-5xl` volt: egy balra zárt lapon a bal él
          egyvonalúsága a legláthatóbb minőségjel, és mérve EZ AZ EGYETLEN
          szekció lógott ki (x=208 a többi 176-ja mellett).

          ⚠ 2026-08-29 — A KONVENCIÓ MEGFORDULT, és a régi jegyzet megfigyelése
          igaz maradt, csak a következtetése nem. Az akkori mérés helyesen
          mondta, hogy a paddinget a szekcióra téve a `mx-auto` a MÁR
          BESZŰKÍTETT sávban centrál újra, tehát a konténer 176 helyett 144-re
          kerül. Amiből akkor az következett, hogy a padding a konténerre való.
          Csakhogy a `Spine` és a `PageSection` pont a MÁSIK sorrendet használja
          (`px-…` a szekción, `max-w-6xl mx-auto` alatta) — tehát 144 a gerinc
          és az összes ALOLDAL szövegoszlopa, 176 pedig csak a főoldalé volt.
          A gerinc így 1280 px fölött 58 px-re futott a főoldal címeitől a 26
          helyett, és a főoldalnak más bal éle volt, mint az aloldalaknak.
          A lap konvenciója MOST: `px-…` a SZEKCIÓN, `max-w-6xl mx-auto` alatta,
          csupaszon — mind a 14 főoldali komponensben egyszerre átállítva.
          A szövegmérték ettől függetlenül szűkebb marad (`measure`). */}
      <div className="max-w-6xl mx-auto">
        {/* A szakaszjelölő. A konténer vízszintes padding NÉLKÜLI (a padding a
            szekción van), tehát a bal éle BETŰRE a szövegoszlop éle — ugyanaz,
            amihez a `Spine` igazodik. A geometriát a MOTION-SPINE-006 méri. */}
        <SpineTick />
        {/* A kérdés. `wrap` kötelező: a cím 34–40 karakter, és `nowrap` mellett
            375 px-es viewporton kilógna — a lap vízszintes görgetősávot kapna. */}
        <LineMark
          as="h2"
          frame="fill"
          wrap
          className="text-2xl sm:text-3xl font-bold tracking-tight"
        >
          <Mezo b={b} ut="heading">{c.heading}</Mezo>
        </LineMark>

        {/* 4.5 — A BELÉPÉS A VEVŐ MAI ESZKÖZÉBŐL, NEM ELMÉLETBŐL.
            Ez a bekezdés 2026-08-27-én került ide, és ez a szekció egyetlen új
            mondata. A szekció eddig a `comparison2` absztrakciójával nyitott
            („a különbség nem az, HOGY… hanem HOGYAN") — igaz mondat, de a
            látogató nem ott áll: nála Copilot fut a fejlesztőknél és n8n az
            irodában, és onnan nézve a két oszlop csak akkor mond valamit, ha
            előbb kimondjuk, hogy AZ IS AI. A `comparison2` nem került le, csak
            eggyel hátrébb: most a válasz, nem a felütés.
            ⚠ A mondat szándékosan nem nevez meg egy második platformot sem: a
            `check-content-dedup` pillér-lista mintája (n8n ÉS monday EGY
            sztringben) 2/2-n TELE van, és ez a szekció a harmadik lenne. */}
        <p className="mt-8 measure text-lg sm:text-xl leading-relaxed text-text-primary">
          <Mezo b={b} ut="lede">{c.lede}</Mezo>
        </p>

        {/* A válasz. Tinta-fényerőn, mert ez a szekció egyetlen állítása —
            nem halvány kísérőszöveg. */}
        <p className="mt-5 measure text-lg sm:text-xl leading-relaxed text-text-primary">
          <Mezo b={b} ut="lede2">{c.lede2}</Mezo>
        </p>

        {/* 1. BIZONYÍTÉK — a két munkamód, egymás mellett.
            A `seq` a rács indexe: a két vonal EGYMÁS UTÁN rajzolódik, nem
            egyszerre. Ez a gyártósor-olvasat, nem stagger-dekoráció. */}
        <div className="mt-14 md:mt-16 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-10">
          <ModeColumn column={past} dimensions={c.dimensions} seq={0} b={b} ut={`columns/${col(past)}`} />
          <ModeColumn column={ours} dimensions={c.dimensions} seq={1} b={b} ut={`columns/${col(ours)}`} />
        </div>

        {/* 2. BIZONYÍTÉK — a lépcső. */}
        <div className="mt-16 md:mt-20">
          <LineMark
            as="h3"
            frame="fill"
            size="sm"
            timing="none"
            wrap
            className="text-xl sm:text-2xl font-bold tracking-tight"
          >
            <Mezo b={b} ut="ladder/heading">{c.ladder.heading}</Mezo>
          </LineMark>

          {/* 07 · Folyamat. A sín EGYETLEN elem `scaleY`-nal — lépésenként
              külön szakasz esetén a köztük lévő rés végigkísérné a lapot.
              Azért `li` és nem `span`: az `ol` tartalmi modellje csak
              listaelemet enged, a sín pedig abszolút pozicionált, tehát
              kiesik a folyamból; `aria-hidden` tartja ki a fanézetből. */}
          <ol className="proc mt-8">
            <li className="proc__rail" aria-hidden="true">
              <span className="proc__fill" />
            </li>

            {c.ladder.levels.map((row, i) => {
              // A jelvény EXPLICIT mezőn ül, nem szint-számon. A `>= 3` addig
              // működött, amíg a hármas volt a legfelső fok — az ötödik fok
              // (2026-08-25) ugyanazzal a feltétellel a MI szintünknek látszott
              // volna. Ez a szekció rendereli a létrát a főoldalon, nem a
              // MaturityLevels.tsx: a kettőt együtt kell javítani.
              const ours = row.current === true;
              const ahead = row.ahead === true;
              return (
                <li key={row.key} className="proc__step">
                  {/* A sorszám a SZINT, nem a rács indexe — ezért nem
                      számoljuk, hanem az adatból jön. Két jegyre töltve,
                      mert mono, tabular-nums oszlopban áll. */}
                  <span className={cn('proc__num', ahead && 'text-text-muted')}>
                    {/* A létra a 0. szintről indul (autocomplete) — a sorszám maga a szint. */}
                    {String(i).padStart(2, '0')}
                  </span>

                  <h4
                    className={cn(
                      'text-base sm:text-lg font-semibold',
                      ours && 'text-text-primary',
                      ahead && 'text-text-muted',
                      !ours && !ahead && 'text-text-secondary',
                    )}
                  >
                    <Mezo b={b} ut={`ladder/levels/${i}/ai`}>{row.ai}</Mezo>
                    {ours && (
                      <span className="ml-3 font-mono text-xs font-normal tracking-widest text-accent">
                        <Mezo b={b} ut="ladder/sajatJelveny">{c.ladder.sajatJelveny}</Mezo>
                      </span>
                    )}
                    {/* A fölöttünk lévő fok jelölése halk: ha ugyanaz az
                        akcentus vinné, elértnek olvasódna. */}
                    {ahead && (
                      <span className="ml-3 font-mono text-xs font-normal tracking-widest text-text-muted">
                        <Mezo b={b} ut="ladder/aheadBadge">{c.ladder.aheadBadge}</Mezo>
                      </span>
                    )}
                  </h4>

                  {/* Címke–érték pár: a címke metaadat (mono, muted), az érték
                      olvasható szöveg. A régi kártyán ez két külön, azonos
                      súlyú sor volt, és nem derült ki, melyik melyik. */}
                  <p className="mt-1 text-xs">
                    <span className="font-mono uppercase tracking-widest text-text-muted">
                      <Mezo b={b} ut="ladder/humanLabel">{c.ladder.humanLabel}</Mezo>
                    </span>
                    <span className="ml-2 text-text-secondary"><Mezo b={b} ut={`ladder/levels/${i}/human`}>{row.human}</Mezo></span>
                  </p>

                  <p className="mt-2 measure text-sm leading-relaxed text-text-secondary">
                    <Mezo b={b} ut={`ladder/levels/${i}/tooltip`}>{row.tooltip}</Mezo>
                  </p>
                </li>
              );
            })}
          </ol>

          {/* A lépcső zárása: hol tart a piac, és hol tartunk mi. */}
          <p className="mt-8 measure text-base sm:text-lg leading-relaxed text-text-primary">
            <Mezo b={b} ut="ladder/closing">{c.ladder.closing}</Mezo>
          </p>
        </div>
      </div>
    </section>
  );
}

// Egy munkamód oszlopa. A két oszlop szerkezete azonos, a KÜLÖNBSÉG a
// fényerőben és az akcentusban van: ami a miénk, az tinta-fényerőn áll és
// akcentus-vonalkát kap; ami a régi mód, az másodlagos fényerőn és halk
// `border`-vonalkán. Nem doboz, nem szín-háttér, nem keret — a brief §3
// szerint a piros csak vonal, jel és kiemelés lehet, felület soha.
function ModeColumn({
  column,
  dimensions,
  seq,
  b,
  ut,
}: {
  column: Column;
  /** A dimenziólista (a régi `oldVsNew`) — mindkét oszlop ugyanazt a sort mutatja, a saját válaszával. */
  dimensions: readonly Dimension[];
  seq: number;
  b: string | undefined;
  ut: string;
}) {
  const ours = column.side === 'ours';
  const body = ours ? 'text-text-primary' : 'text-text-secondary';

  return (
    <RuleCard
      as="h3"
      seq={seq}
      title={<Mezo b={b} ut={`${ut}/title`}>{column.title}</Mezo>}
      // `lm--wrap` kézzel: a RuleCard nem enged `wrap` propot tovább, a hosszabb
      // cím pedig 37 karakter („AGENTIC: spec-vezérelt rendszerépítés"), ami
      // `nowrap` mellett 375 px-es viewporton kilóg a kártya éléből, és a LAP
      // kap vízszintes görgetősávot. Ez a LineMark saját, dokumentált osztálya,
      // nem új CSS.
      titleClassName={cn(
        'lm--wrap text-base sm:text-lg font-semibold',
        ours ? 'text-text-primary' : 'text-text-secondary',
      )}
    >
      <p className={cn('text-sm leading-relaxed', body)}><Mezo b={b} ut={`${ut}/description`}>{column.description}</Mezo></p>

      {/* A felsorolásjel a legkisebb léptékű szignatúra: vonalka, nem pötty.
          Ugyanaz a döntés, mint a Hero három állításánál. A régi mód vonalkája
          `border` (1,4:1 — suttogó), a miénk akcentus. */}
      <ul className="mt-5 flex flex-col gap-3">
        {column.bullets.map((bullet, i) => (
          <li key={i} className="flex items-start gap-3">
            <span
              className={cn('mt-2.5 h-0.5 w-4 flex-shrink-0', ours ? 'bg-accent' : 'bg-border')}
              aria-hidden="true"
            />
            <span className={cn('text-sm leading-relaxed', body)}><Mezo b={b} ut={`${ut}/bullets/${i}`}>{bullet}</Mezo></span>
          </li>
        ))}
      </ul>

      {/* Ide költözött be az egykori OldVsNewModel szekció: ugyanaz a három
          dimenzió, de nem harmadszor kitéve, hanem a hozzá tartozó munkamód
          alatt. A dimenzió neve metaadat (mono, uppercase), az érték a szöveg. */}
      <p
        className={cn(
          'mt-8 font-mono text-xs uppercase tracking-widest',
          ours ? 'text-accent' : 'text-text-muted',
        )}
      >
        <Mezo b={b} ut={`${ut}/modelLabel`}>{column.modelLabel}</Mezo>
      </p>
      <dl className="mt-3 flex flex-col gap-3">
        {dimensions.map((row, i) => (
          <div key={row.key}>
            <dt className="font-mono text-xs uppercase tracking-widest text-text-muted">
              <Mezo b={b} ut={`dimensions/${i}/label`}>{row.label}</Mezo>
            </dt>
            <dd className={cn('mt-0.5 text-sm leading-relaxed', body)}>
              <Mezo b={b} ut={`dimensions/${i}/${ours ? 'new' : 'old'}`}>{ours ? row.new : row.old}</Mezo>
            </dd>
          </div>
        ))}
      </dl>
    </RuleCard>
  );
}
