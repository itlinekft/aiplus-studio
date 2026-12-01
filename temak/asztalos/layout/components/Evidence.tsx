import { Fragment } from 'react';
import type { EvidenceMetric, KeySplit, LandingEvidenceProps } from '@/lib/blocks/landing-blocks';
import { landingNumber } from '@/lib/blocks/landing-number';
import { Mezo } from './blocks/Mezo';
import LineMark from './motion/LineMark';
import RuleCard from './motion/RuleCard';
import SpineTick from './motion/SpineTick';

// Evidence — a bizonyíték-szekció. ÚJ: a főoldalon eddig NULLA mért
// ügyféleredmény volt (15 szekció, 12 208 px, egyetlen szám sem éles üzemből).
//
// Brief: márka-brief §2/3 — „a bizonyíték a MECHANIZMUS és a MÉRT HATÁS,
//        nem a méret és nem az ügyféllista" · §8 — a névtelenített
//        bizonyíték-kártya formája: iparág + méret + mért változás ·
//        §11.5 — a kiemelés az akcentussal történik, nem félkövérrel ·
//        §11.6 — a cégről szóló méret- és pénzügyi szám TILOS
// CSS:   src/tenant/layout/styles/motion.css — `.mtc` (katalógus 04/K1 + 05), `.tx__key`
//        (03/C), `.rule-card` / `.lm` (LineMark). Itt nincs @keyframes, nincs
//        `animationDelay` és nincs `data-animate`: a mozgás a görgetés
//        százalékos állását követi, és visszafelé visszapörög (§6/2).
//
// A SZÁMOK FORRÁSA ÉS HATÁRA. Mind a marketing-tár felderítéséből való, dátummal és
// mérési alappal. Amit szándékosan NEM tartalmaz:
//  · ügyfélnév — írásos hozzájárulás nincs, csak szóbeli. Iparág + méret megy ki.
//  · a korábban kommunikált 83,8% elsőre-helyes arány: VISSZAVONVA, részhalmazon
//    készült. A 241 éles rendelésen mért 78,6% → 80,6% az érvényes.
//  · a cég árbevétele és mérete (§11.6, 2026-08-18-i megbeszélés)
//  · a „3–5× kevesebb emberi óra" állítás — belső becslés, nem független mérés
//
// A HIBAARÁNY BENNE VAN, és ez nem szerénység. A 3,7% termék nélkül maradt
// tételsor nélkül a többi szám sem hihető: egy 100%-ot állító bizonyíték-blokk
// pontosan az a marketingszöveg, amit a §7 slop-definíciója leír.
//
// 2026-08-27 — A SZEKCIÓ CÍME ÉS FELÜTÉSE ÚJ (weboldal-terv/01-fooldal.md §02).
// A cím „Bizonyíték" helyett „Ami éppen fut": a régi cím a MŰFAJT nevezte meg,
// az új azt, amit a látogató kap. A szekció elejére bekerült a három éles
// rendszer — cégtípussal, cégnév nélkül (00-dontesek.md §7) —, a szövegük a
// `src/data/runningSystems.ts` modulban. A mért blokkok (éles üzem · ár azonos
// scope-on · a gyártósor mögötte) VÁLTOZATLANOK: a terv nem kérte a
// lekerülésüket, és mért adatot nem dobunk el terv nélkül.
//
// ⚠ A SZÖVEG EGYELŐRE ITT ÉL, nem a katalógusban. A `messages/hu.json` és
// `messages/en.json` ebben a körben tiltott fájl volt; a lenti `COPY` literált
// át kell emelni az `evidence` névtérbe, és a komponenst `getTranslations`-re
// állítani. A SZÁMOKAT ne vidd át: azok mérések, nem fordítandó szöveg — ezért
// állnak külön konstansban, nyelvtől függetlenül.

// ⚠ 2026-09-26 (`landing-page-blocks`) — A SZÖVEG ÉS A SZÁMOK A DOKUMENTUMBAN ÁLLNAK
// (`pages/landing.<nyelv>.json`, `landing-evidence` blokk). A fenti jegyzetek a
// számok FORRÁSÁRÓL és HATÁRÁRÓL érvényesek maradnak — a szerkesztő ott írja át
// őket, ahol eddig a kódot kellett. Ami a régi konstansokról megmaradt:
//  · `WEEKLY` → `ops.weekly`. ⚠ 296-ot ad ki, nem 300-at, és ez így helyes: a mérési
//    ablak (06-14 – 08-03) hét teljes hétnél hosszabb, a maradék négy a peremre esik.
//  · `OPS_FIGURES` → `ops.cards[].to/from`. Az `1` NEM számol (`from` nélkül): a
//    „300-ból 1" két külön mennyiség, egy 300→1 számolás a 300 zsugorodását hazudná.
//    Az 1082 nulláról számol, mert a hét hét alatt tényleg nulláról gyűlt össze.
//  · `LINE_FIGURES` és a `c.line` — NEM került át: a blokk 2026-08-27 óta nem
//    renderel (l. lent), és egy szerkeszthető mező, ami nem jelenik meg, félrevezet.
//    Az adat a git-történetben van.

const cssVars = (v: Record<string, string | number>) => v as React.CSSProperties;

// Metrika-kártya. A szám a DOM-ban ÜRES: a `.mtc__num::after` festi a CSS-
// számlálóval. Ezért kell rá `aria-label` a végértékkel — a `::after`
// tartalmát nem minden képernyőolvasó adja vissza (motion.css a11y-jegyzet).
// A `role="img"` azért kell, hogy az `aria-label` egy generikus `<p>`-n is
// érvényes akadálymentes név legyen, ne néma attribútum.
function Metric({
  card,
  seq,
  b,
  ut,
}: {
  card: EvidenceMetric;
  seq: number;
  b: string | undefined;
  ut: string;
}) {
  const to = landingNumber(card.to, `${b ?? 'evidence'}/${ut}/to`);
  const num: Record<string, number> = { '--mtc-to': to };
  if (card.from !== undefined) num['--mtc-from'] = landingNumber(card.from, `${b ?? 'evidence'}/${ut}/from`);

  return (
    <div className="mtc" style={cssVars({ '--seq': seq })}>
      <p className="mtc__k"><Mezo b={b} ut={`${ut}/k`}>{card.k}</Mezo></p>
      {/* A végérték szövegként (`.mtc__val`), a számláló festi — l. Metrics.tsx
          és seo-geo-visibility D3. */}
      <p
        className="mtc__num mt-3 text-4xl sm:text-5xl font-semibold tracking-tight"
        style={cssVars(num)}
      >
        <span className="mtc__val">{String(to)}</span>
      </p>
      <p className="mtc__u mt-2 text-sm leading-snug"><Mezo b={b} ut={`${ut}/u`}>{card.u}</Mezo></p>
      <span className="mtc__line" aria-hidden />
    </div>
  );
}

// A mért szám kiemelése törzsszövegben (03/C). A szó tinta-fényerőre vált, az
// akcentust a VONAL viszi alatta — nem félkövér és nem színes betű (§11.5).
// Blokkonként legfeljebb egy: ha minden ki van emelve, semmi sincs kiemelve.
function KeyLine({
  text,
  className = '',
  b,
  ut,
}: {
  text: KeySplit;
  className?: string;
  b: string | undefined;
  ut: string;
}) {
  return (
    <p className={className}>
      <Mezo b={b} ut={`${ut}/before`}>{text.before}</Mezo>
      <span className="tx__key"><Mezo b={b} ut={`${ut}/highlight`}>{text.highlight}</Mezo></span>
      <Mezo b={b} ut={`${ut}/after`}>{text.after}</Mezo>
    </p>
  );
}

export default function Evidence({ props: c, blockId: b }: { props: LandingEvidenceProps; blockId?: string }) {

  return (
    // Nincs `text-center`, nincs `data-animate`, nincs `.card-hover`: a szekció
    // balra zár, mert a vonal balról jobbra rajzol — a kettő egy irány.
    <section id="evidence" className="px-4 sm:px-6 lg:px-8 py-12 md:py-16">
      <div className="max-w-6xl mx-auto">
        {/* A szakaszjelölő. A konténer vízszintes padding NÉLKÜLI (a padding a
            szekción van), tehát a bal éle BETŰRE a szövegoszlop éle — ugyanaz,
            amihez a `Spine` igazodik. A geometriát a MOTION-SPINE-006 méri. */}
        <SpineTick />
        <LineMark as="h2" frame="fill" className="text-2xl sm:text-3xl font-bold">
          <Mezo b={b} ut="heading">{c.heading}</Mezo>
        </LineMark>

        <p className="mt-8 measure text-lg text-text-secondary leading-relaxed"><Mezo b={b} ut="lead">{c.lead}</Mezo></p>

        {/* A HÁROM FUTÓ RENDSZER — cégnév nélkül, cégtípussal.
            Terv: docs/knowledge/weboldal-terv/01-fooldal.md §02 ·
            döntés: 00-dontesek.md §7 („az oldalon egyetlen megbízó sem szerepel
            néven"). A szöveg a `src/data/runningSystems.ts` modulban áll, mert
            strukturált tartalom — a lenti `COPY` literál átmeneti állapot, oda
            nem növesztünk újat.

            MIÉRT A SZEKCIÓ ELEJÉN. Előbb az látszik, MI fut, és csak azután,
            hogy mit mérünk rajta: a mérés nem érthető anélkül, hogy tudnánk,
            min készült. A három bekezdésben SZÁNDÉKOSAN nincs szám — a mért
            adat a lenti három blokkban áll, mérési ablakkal és alappal. */}
        <ul className="mt-12 grid gap-x-10 gap-y-12 md:grid-cols-3">
          {c.systems.map((sys, i) => (
            <li key={sys.key}>
              <RuleCard
                as="h3"
                seq={i}
                wrap
                title={<Mezo b={b} ut={`systems/${i}/title`}>{sys.title}</Mezo>}
                titleClassName="text-base sm:text-lg font-semibold"
              >
                <p className="text-sm leading-relaxed text-text-secondary"><Mezo b={b} ut={`systems/${i}/body`}>{sys.body}</Mezo></p>
              </RuleCard>
            </li>
          ))}
        </ul>

        {/* --- Éles üzem ------------------------------------------------- */}
        <div className="mt-16">
          <LineMark as="h3" frame="fill" size="sm" timing="none" wrap className="text-lg sm:text-xl font-semibold">
            <Mezo b={b} ut="ops/heading">{c.ops.heading}</Mezo>
          </LineMark>

          <p className="mt-6 measure text-text-secondary leading-relaxed"><Mezo b={b} ut="ops/intro">{c.ops.intro}</Mezo></p>

          {/* A `--seq` a rács indexe: az alsó vonalak EGYMÁS UTÁN rajzolódnak,
              nem egyszerre. Ez a gyártósor-olvasat (brief §3), és nem
              `animation-delay` — az görgetés-idővonalon nem működik. */}
          <div className="mt-10 grid gap-x-10 gap-y-12 sm:grid-cols-3">
            {c.ops.cards.map((card, i) => (
              <Metric key={card.key} card={card} seq={i} b={b} ut={`ops/cards/${i}`} />
            ))}
          </div>

          {/* A heti bontás gépi adat, ezért mono (brief §5: „ahol adat van, ott
              mono"). A pontok elválasztók, nem felsorolásjelek. */}
          <p className="mt-10 measure text-text-secondary">
            <Mezo b={b} ut="ops/weeklyLabel">{c.ops.weeklyLabel}</Mezo>:{' '}
            <span className="font-mono text-text-primary tabular-nums"><Mezo b={b} ut="ops/weekly">{c.ops.weekly}</Mezo></span>{' '}
            <Mezo b={b} ut="ops/weeklyNote">{c.ops.weeklyNote}</Mezo>
          </p>

          <KeyLine
            text={c.ops.accuracy}
            b={b}
            ut="ops/accuracy"
            className="mt-4 measure text-text-secondary leading-relaxed"
          />

          <p className="mt-4 measure text-text-secondary leading-relaxed"><Mezo b={b} ut="ops/errors">{c.ops.errors}</Mezo></p>
        </div>

        {/* --- Ár, azonos scope-on --------------------------------------- */}
        <div className="mt-16">
          <LineMark as="h3" frame="fill" size="sm" timing="none" wrap className="text-lg sm:text-xl font-semibold">
            <Mezo b={b} ut="price/heading">{c.price.heading}</Mezo>
          </LineMark>

          <p className="mt-6 measure text-text-secondary leading-relaxed"><Mezo b={b} ut="price/intro">{c.price.intro}</Mezo></p>

          {/* A két eset vonalfejes blokk, nem doboz: a cím a vonal fölött ül, a
              tételek alatta lógnak. A kártyacím rövid, mert a `.lm__word`
              `nowrap` — hosszú cím vízszintes túlcsordulást okozna. */}
          <div className="mt-10 grid gap-x-10 gap-y-10 sm:grid-cols-2">
            {c.price.cases.map((cs, i) => (
              // `as="p"`, nem `h4`: a LineMark szemantikai szintjei h3-ig
              // mennek, és egy ár-tétel címe amúgy sem dokumentumszakasz,
              // hanem fogalom — a szekció szintjeit a h2/h3 viszi.
              <RuleCard
                key={cs.key}
                title={<Mezo b={b} ut={`price/cases/${i}/title`}>{cs.title}</Mezo>}
                as="p"
                seq={i}
                titleClassName="text-base sm:text-lg font-semibold"
              >
                {/* Az iparág a névtelenített bizonyíték-kártya kötelező eleme
                    (§8) — ügyfélnév helyett ez azonosít. Metaadat, ezért
                    mono/muted, ugyanaz a szerep, mint a `.mtc__k`-nál. */}
                <p className="font-mono text-[0.6875rem] uppercase tracking-[0.11em] text-text-muted">
                  <Mezo b={b} ut={`price/cases/${i}/industry`}>{cs.industry}</Mezo>
                </p>

                {/* Az érték-oszlop szélessége a leghosszabb címkéhez igazodik
                    (`auto 1fr`), így a két eset számai egy vonalban állnak —
                    beégetett szélesség nélkül, magyarul és angolul is. */}
                <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                  {cs.rows.map((r, ri) => (
                    <Fragment key={r.key}>
                      <dt className="text-text-muted"><Mezo b={b} ut={`price/cases/${i}/rows/${ri}/label`}>{r.label}</Mezo></dt>
                      {/* Az utolsó sor a mi számunk: tinta-fényerő, hogy a szem
                          a versenyajánlat MELLETT lássa, ne helyette. */}
                      <dd
                        className={
                          ri === cs.rows.length - 1
                            ? 'font-mono tabular-nums text-text-primary font-medium'
                            : 'font-mono tabular-nums text-text-secondary'
                        }
                      >
                        <Mezo b={b} ut={`price/cases/${i}/rows/${ri}/value`}>{r.value}</Mezo>
                      </dd>
                    </Fragment>
                  ))}
                </dl>
              </RuleCard>
            ))}
          </div>

          <KeyLine
            text={c.price.rate}
            b={b}
            ut="price/rate"
            className="mt-10 measure text-text-secondary leading-relaxed"
          />

          {/* Ez az egész szekció legerősebb állítása, ezért áll külön sorban és
              tinta-fényerőn. Kiemelést NEM kap: a `.tx__key` a MÉRT SZÁMÉ. */}
          <p className="mt-3 measure text-lg text-text-primary font-medium leading-relaxed">
            <Mezo b={b} ut="price/claim">{c.price.claim}</Mezo>
          </p>
        </div>

        {/* --- A gyártósor mögötte — ELTÁVOLÍTVA A FŐOLDALRÓL, 2026-08-27 ---
            Három szám állt itt a SAJÁT keretrendszerünkről: lezárt feature,
            commit-szám, és 109 000 sor kód. A főoldal tele volt tech számokkal, amik a
            vevőt nem érdeklik és nem érti: az üzleti részt kell kivillantani.

            A blokk NEM `hidden` osztállyal van elrejtve, hanem nem renderel: a
            `hidden` csak a szemnek rejt, a keresőnek és a képernyőolvasónak ott
            marad. Az adat és a markup a git-történetben — a helye a /hogyan-dolgozunk lap, ha visszakerül.

            Ezért a szekciót most az ÁR-blokk zárja, ami a legerősebb üzleti
            állításunk: azonos scope-on 4,0 M Ft a versenyajánlatok 5,5–16 M-jával
            szemben, piaci átlagon lévő napidíj mellett. */}
      </div>
    </section>
  );
}
