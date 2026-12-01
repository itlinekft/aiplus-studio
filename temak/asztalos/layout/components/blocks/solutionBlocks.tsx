import type { ReactNode } from 'react';

import type { Locale } from '@/i18n/routing';
import { nodeFor, urlFor } from '@/lib/site-map';
import { readPublishedPagePaths } from '@/lib/blocks/read';
import { getTranslations } from 'next-intl/server';
import { youtubeId } from '@/lib/youtube';
import YouTubeLejatszo from '@/components/YouTubeLejatszo';
import { Mezo, szoveg, torve } from './Mezo';
import { GlyphRow, cardGlyphs } from '@/components/glyphs/Glyphs';
import RuleCard from '@/tenant/layout/components/motion/RuleCard';
import Definition from '@/tenant/layout/components/solutions/Definition';
import BranchFigure from '@/tenant/layout/components/solutions/BranchFigure';
import Faq from '@/tenant/layout/components/solutions/Faq';
import Proof from '@/tenant/layout/components/solutions/Proof';
import { liftDefinition, liftFaq, liftFigure, liftProof } from '@/lib/blocks/lift';
import {
  ContentCardsBlock,
  ContentItemsBlock,
  ContentSectionBlock,
  ContentTableBlock,
  ContentDifferenceBlock,
} from './contentBlocks';
import {
  LandingAboutBlock,
  LandingContactBlock,
  LandingEvidenceBlock,
  LandingFaqBlock,
  LandingHeroBlock,
  LandingMetricsBlock,
  LandingNotForYouBlock,
  LandingPersonaBlock,
  LandingSolutionsBlock,
  LandingWorkflowBlock,
} from './landingBlocks';
import {
  ContactSectionBlock,
  ExplainerCtaBlock,
  ExplainerSectionBlock,
  MaterialsGridBlock,
} from './explainerBlocks';
import { McpConnectorBlock } from './mcpConnector';
import type { BlockPropsByType, BlockType } from '@/lib/blocks/registry';
import type {
  SolutionBranchCardsProps,
  SolutionBuildProps,
  SolutionCasesProps,
  SolutionCtaProps,
  SolutionDefinitionProps,
  SolutionFaqProps,
  SolutionFigureProps,
  SolutionModulesProps,
  SolutionNotIncludedProps,
  SolutionProofProps,
  SolutionProseProps,
  SolutionSituationProps,
  SolutionVideoProps,
  SolutionWhySeparateProps,
} from '@/lib/blocks/solution-blocks';
import { TartalomKepAbra } from './TartalomKepAbra';
import { CtaRow } from './CtaRow';

// A MEGOLDÁS-BLOKKOK KOMPONENSEI — `solution-page-blocks` 2.1–2.3.
//
// ─────────────────────────────────────────────────────────────────────────────
// A SZERZŐDÉS, amit a 2.2 taszk kimond
// ─────────────────────────────────────────────────────────────────────────────
// Minden komponens szignatúrája UGYANAZ: `({ props, locale, path })`. A SZÖVEG
// kizárólag a `props`-ból jön, és SIMA STRING — a dokumentum egynyelvű
// (nyelvenként külön fájl, l. `lib/blocks/solution-blocks.ts` fejléce).
// A komponensen BELÜL nincs tartalmi `src/data` singleton és nincs `next-intl`
// hívás.
//
// ⚠ AKKOR MIÉRT KELL MÉGIS A `locale`? Két dologra, és egyik sem szöveg:
//   1. ÚTVONAL-lokalizálás (`urlFor`) — a link `/en/...` prefixe.
//   2. A négy bilingvis primitív indexelése — a `lift.ts` emelt alakját azzal
//      olvassa ki. L. ott, miért nem írjuk át inkább a primitíveket.
//
// ⚠ KÉT `src/data` IMPORT VAN, és egyik sem tartalom: az `urlFor` tiszta
// útvonal-függvény, a `cardGlyphs` pedig ÁBRA-hozzárendelés útvonal szerint, nem
// lap-szöveg. Tartalmi singletont (`import { situation } from '@/data/megoldasok/…'`)
// egyik komponens sem lát — épp ez a change tárgya.
//
// ─────────────────────────────────────────────────────────────────────────────
// MIÉRT NINCS `PageSection` A LEGTÖBB KOMPONENSBEN
// ─────────────────────────────────────────────────────────────────────────────
// A D5 szerint a FELÜLETET és a seamet a renderelő számolja. Ha a blokk maga írná
// ki a `<PageSection alt>`-et, a renderelő nem látná a felület-váltásokat, és a
// seam-számolás lehetetlen volna. Ezért a blokk a szakasz BELSEJE, a `PageSection`
// a renderelőé (4.1/4.3). Három kivétel — l. `OWNS_SECTION` a fájl alján.
//
// ─────────────────────────────────────────────────────────────────────────────
// MÉRT SODRÓDÁS, amit ez a fájl megszüntet
// ─────────────────────────────────────────────────────────────────────────────
// Az emfázis (`**…**`) renderelésére MA KÉT megvalósítás él:
//
//   `bold()`      — `src/lib/richText.tsx`, 2 lap használja. A sima szövegrészt
//                   `<Fragment>`-be teszi, tehát NEM ad DOM-elemet.
//   `emphasise()` — a `vallalatiranyitas/page.tsx` LOKÁLIS másolata. A sima részt
//                   `<span>`-be teszi, tehát AD egy DOM-elemet.
//
// Mérve 2026-09-23 (string-literálokban, nem `/**` kommentekben): valódi `**…**`
// jelölés `agent-vezerelt-feluletek` 31, `vallalatiranyitas` 9,
// `tartalom-agentekkel` 7, a másik kettőben 0.
//
// EZ A FÁJL A MEGOSZTOTT `bold()`-ot használja. ⚠ KÖVETKEZMÉNY a 6.1-re: a
// `vallalatiranyitas` lapon ezzel ELTŰNIK a sima szövegrészek `<span>` burkolata.
// Osztály nélküli inline `<span>`, tehát PIXELRE azonos — a 48 golden NEM fog
// mozdulni tőle. Vagyis a vizuális kapu ezt a változást NEM LÁTJA; ezért áll itt
// írásban.

/**
 * Minden blokk-komponens paraméter-alakja.
 *
 * ⚠ A `path` és a `locale` LAP-KONTEXTUS, nem tartalom — ezért nem a `props`-ban
 * áll. Így a `props` pontosan az, amit a dokumentum tárol, és a migrációs script
 * (3.1) egy az egyben abba képez.
 */
export type BlockComponentProps<P> = {
  props: P;
  locale: Locale;
  /** A lap útvonala vezető `/`-rel. Csak a `Definition` JSON-LD-je használja. */
  path: string;
  /**
   * A blokk azonosítója — a mező-horgonyok (`Mezo`) ebből és a props-útból állnak
   * (`studio-preview-editing` D2). Lap-kontextus, nem tartalom, ezért nem a `props`-ban.
   */
  blockId?: string;
};

/** A prózás szekciók közös bekezdés-alakja. Mérve: mind a négy lapon azonos. */
function Paragraphs({
  items,
  className,
  b,
  ut,
}: {
  items: readonly string[] | undefined;
  className: string;
  b?: string;
  /** A tömb útja a props-fában (`paragraphs`, `items`). */
  ut: string;
}): ReactNode {
  // ⚠ `?? []`: üres propnál NEM dob (2.4). Egy félig migrált dokumentum a
  // szekciót ÜRESEN adja, nem 500-as lapot.
  return (items ?? []).map((p, i) => (
    <p key={i} className={className}>
      <Mezo b={b} ut={`${ut}/${i}`}>
        {szoveg(p)}
      </Mezo>
    </p>
  ));
}

const PROSE = 'mt-6 lg:mt-0 text-text-secondary leading-relaxed';

// ── A nyolc közös blokk ───────────────────────────────────────────────────────

export function SolutionDefinitionBlock({
  props,
  locale,
  path,
  blockId,
}: BlockComponentProps<SolutionDefinitionProps>) {
  if (!props.def) return null;
  return (
    <Definition
      def={liftDefinition(props.def)}
      locale={locale}
      path={path}
      withGeo={props.withGeo}
      blockId={blockId}
    />
  );
}

/**
 * A KIEMELT ZÁRÓ MONDAT sávja. A `className` a `gyartoszoftver/page.tsx` 125. sorából
 * MÉRVE, nem újraírva — a `border-l-2 border-accent pl-4` az a három osztály, amit a
 * golden hordoz. L. a `ProseEmphasis` indoklását: ez a mező egyszer már némán elveszett.
 */
function Emphasis({ text, b }: { text: string | undefined; b?: string }) {
  if (!text) return null;
  return (
    <p className="mt-8 border-l-2 border-accent pl-4 leading-relaxed">
      <Mezo b={b} ut="emphasis">
        {torve(text)}
      </Mezo>
    </p>
  );
}

export function SolutionSituationBlock({ props, blockId }: BlockComponentProps<SolutionSituationProps>) {
  return (
    <>
      <Paragraphs items={props.paragraphs} className={PROSE} b={blockId} ut="paragraphs" />
      <Emphasis text={props.emphasis} b={blockId} />
    </>
  );
}

export function SolutionBuildBlock({ props, blockId }: BlockComponentProps<SolutionBuildProps>) {
  return (
    <>
      <Paragraphs items={props.items} className={PROSE} b={blockId} ut="items" />
      <Emphasis text={props.emphasis} b={blockId} />
    </>
  );
}

/**
 * `modules` — leltár, NEM sorrend. Ezért nem számozott lista: „a számozás itt
 * olyan fázis-rendet sugallna, amit a felmérés dönt el, nem a lap"
 * (`vallalatiranyitas/page.tsx`).
 */
export function SolutionModulesBlock({ props, blockId }: BlockComponentProps<SolutionModulesProps>) {
  return (
    <>
      {props.title ? (
        <h3 className="mt-12 text-lg font-bold">
          <Mezo b={blockId} ut="title">
            {torve(props.title)}
          </Mezo>
        </h3>
      ) : null}
      <ul className="mt-5 flex flex-col gap-3">
        {(props.items ?? []).map((m, i) => (
          <li key={i} className="grid grid-cols-[1rem_1fr] gap-x-3">
            <span className="text-accent pt-1" aria-hidden="true">
              ·
            </span>
            <span className="text-text-secondary leading-relaxed">
              <Mezo b={blockId} ut={`items/${i}`}>
                {torve(m)}
              </Mezo>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * `notIncluded` — a lap legerősebb szakasza, ezért a CTA ELŐTT áll (a sorrendet a
 * dokumentum adja, nem ez a komponens).
 *
 * ⚠ EGY ALAK. A négy mért markup-változatból a többségi: akcentus-szegély, `pl-4`.
 * L. a `SolutionNotIncludedProps` fejlécét, mi változik ezzel láthatóan.
 */
export function SolutionNotIncludedBlock({
  props,
  locale,
  blockId,
}: BlockComponentProps<SolutionNotIncludedProps>) {
  return (
    <>
      {(props.items ?? []).map((p, i) => (
        <p key={i} className="mt-6 lg:mt-0 border-l-2 border-accent pl-4 leading-relaxed">
          <Mezo b={blockId} ut={`items/${i}`}>
            {szoveg(p)}
          </Mezo>
        </p>
      ))}
      {props.crossLink ? (
        <p className="mt-6 text-sm text-text-muted">
          <Mezo b={blockId} ut="crossLink/lead">
            {torve(props.crossLink.lead)}
          </Mezo>{' '}
          <a href={urlFor(props.crossLink.href, locale)} className="link-cross">
            <Mezo b={blockId} ut="crossLink/label">
              {torve(props.crossLink.label)}
            </Mezo>
          </a>
        </p>
      ) : null}
    </>
  );
}

/**
 * `cases` — az esetek.
 *
 * ⚠ A STÁTUSZ A CÉGTÍPUS MELLETT ÁLL, nem alatta és nem a szöveg végén:
 * „elolvasható anélkül, hogy az esetet végigolvasnád". Az `ajánlatig jutott`
 * halványabb, de NEM rejtett — ugyanaz a lista, ugyanaz a sorrend.
 */
export function SolutionCasesBlock({ props, blockId }: BlockComponentProps<SolutionCasesProps>) {
  return (
    <div className="mt-10 flex flex-col gap-10">
      {(props.cases ?? []).map((c, i) => (
        <article key={c.key ?? c.id}>
          <h3 className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
            <span className="text-lg font-bold">
              <Mezo b={blockId} ut={`cases/${i}/who`}>
                {torve(c.who)}
              </Mezo>
            </span>
            <span
              className={`text-xs font-semibold uppercase tracking-[0.12em] rounded-full border px-3 py-1 ${
                c.status === 'delivered'
                  ? 'border-accent/50 text-accent'
                  : 'border-border text-text-muted'
              }`}
            >
              {c.statusLabel !== undefined ? (
                <Mezo b={blockId} ut={`cases/${i}/statusLabel`}>
                  {c.statusLabel}
                </Mezo>
              ) : props.statusLabels?.[c.status] !== undefined ? (
                <Mezo b={blockId} ut={`statusLabels/${c.status}`}>
                  {props.statusLabels[c.status]}
                </Mezo>
              ) : (
                ''
              )}
            </span>
          </h3>
          <p className="mt-3 text-text-secondary leading-relaxed">
            <Mezo b={blockId} ut={`cases/${i}/body`}>
              {szoveg(c.body)}
            </Mezo>
          </p>
          {c.statusNote ? (
            <p className="mt-2 text-sm text-text-muted">
              <Mezo b={blockId} ut={`cases/${i}/statusNote`}>
                {torve(c.statusNote)}
              </Mezo>
            </p>
          ) : null}
        </article>
      ))}
    </div>
  );
}

export function SolutionFigureBlock({ props, locale, blockId }: BlockComponentProps<SolutionFigureProps>) {
  if (!props.figure) return null;
  return <BranchFigure data={liftFigure(props.figure)} locale={locale} className="max-w-5xl" blokkId={blockId} />;
}

/** ⚠ Saját `PageSection`-t visz — l. `OWNS_SECTION`. */
export function SolutionProofBlock({ props, locale, blockId }: BlockComponentProps<SolutionProofProps>) {
  if (!props.block) return null;
  return <Proof block={liftProof(props.block)} locale={locale} blokkId={blockId} />;
}

/** ⚠ Saját `PageSection`-t visz — l. `OWNS_SECTION`. */
export function SolutionFaqBlock({ props, locale, blockId }: BlockComponentProps<SolutionFaqProps>) {
  return <Faq items={liftFaq(props.items ?? [])} locale={locale} alt={props.alt} blokkId={blockId} />;
}

/**
 * `cta` — a záró mondat és a vissza-hivatkozás.
 *
 * ⚠ EGY ALAK: `div.measure` + vonal-sor (`CtaRow`, 2026-09-30 óta; előtte akcentusos
 * szöveg-hivatkozás, a négy mért CTA-markupból a többségi). L. a `SolutionCtaProps` fejlécét, mi változik ezzel
 * láthatóan (`ugyviteli-rend` gombja, `vallalatiranyitas` szakaszcíme).
 *
 * ⚠ A cél ÁLLANDÓ (`#kapcsolat`), mert az űrlap a főoldalon él — külön
 * kapcsolat-útvonal nincs. A `urlFor` adja hozzá a locale-prefixet.
 */
/** A vonal-sor szemöldök-felirata. UI-címke, nem tartalom — ismeretlen nyelvre angol. */
const NEXT_STEP: Partial<Record<string, string>> & { en: string } = { hu: 'Következő lépés', en: 'Next step' };

export function SolutionCtaBlock({ props, locale, blockId }: BlockComponentProps<SolutionCtaProps>) {
  return (
    <div className="measure">
      {props.text ? (
        <CtaRow href={`${urlFor('/', locale)}#kapcsolat`} eyebrow={NEXT_STEP[locale] ?? NEXT_STEP.en}>
          <Mezo b={blockId} ut="text">
            {szoveg(props.text)}
          </Mezo>
        </CtaRow>
      ) : null}
      {props.backToIndex ? (
        <p className="mt-8">
          <a href={urlFor('/megoldasok', locale)} className="link-cross">
            <Mezo b={blockId} ut="backToIndex">
              {torve(props.backToIndex)}
            </Mezo>
          </a>
        </p>
      ) : null}
    </div>
  );
}

/**
 * `prose` — önleíró prózaszakasz. A címét a renderelő teszi ki a `PageSection`
 * `title`-jébe (mint a `situation`/`build` esetében), tehát itt csak a bekezdések.
 */
export function SolutionProseBlock({ props, blockId }: BlockComponentProps<SolutionProseProps>) {
  return (
    <>
      <Paragraphs items={props.paragraphs} className={PROSE} b={blockId} ut="paragraphs" />
      <TartalomKepAbra kep={props.kep} b={blockId} />
    </>
  );
}

// ── A három egyedi szekció ────────────────────────────────────────────────────

export function SolutionWhySeparateBlock({
  props,
  blockId,
}: BlockComponentProps<SolutionWhySeparateProps>) {
  if (!props.text) return null;
  return (
    <p className={PROSE}>
      <Mezo b={blockId} ut="text">
        {szoveg(props.text)}
      </Mezo>
    </p>
  );
}

// ── Az index-lap kártyarácsa ──────────────────────────────────────────────────

/**
 * `branch-cards` — öt EGYENRANGÚ ág, ezért lista és ezért nincs sorszámuk. A `seq`
 * csak a RAJZOLÁS sorrendje (a vonalak egymás után készülnek el), nem rangsor.
 *
 * ⚠ EGYNYELVŰ CÉLLAP (2026-10-04, `termekek/ai-adatvedelmi-atjaro`, csak magyarul). A
 * `check:lap-szerkezet` H3 a kártyák kulcs-sorrendjét nyelvenként AZONOSNAK követeli, tehát
 * az angol index is viszi a kártyát; a cél-lap viszont angolul nem létezik. Ugyanaz a szabály
 * áll itt, mint a fejléc menüjében (`studio-page-create` D4): a TÁR-LAPRA mutató kártya csak
 * akkor jelenik meg, ha a lap ezen a nyelven publikált, különben 404-re mutatna. A kódban élő
 * lap (`siteMap`-csomópont) mindig megjelenik. A szerkesztő-horgony (`cards/<i>`) a
 * DOKUMENTUM indexe marad; a `seq` a látható sorrend.
 */
export async function SolutionBranchCardsBlock({
  props,
  locale,
  blockId,
}: BlockComponentProps<SolutionBranchCardsProps>) {
  const elo = new Set((await readPublishedPagePaths(locale)).map((p) => `/${p}`));
  const cards = (props.cards ?? [])
    .map((card, i) => ({ card, i }))
    .filter(({ card }) => nodeFor(card.path) !== undefined || elo.has(card.path));
  return (
    <div>
      <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-10">
        {cards.map(({ card, i }, seq) => (
          <li key={card.key ?? card.path}>
            <a
              href={urlFor(card.path, locale)}
              className="group block focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
            >
              {cardGlyphs[card.path] ? (
                <GlyphRow steps={cardGlyphs[card.path]} className="mb-3 ml-5 md:ml-6" />
              ) : null}
              {/* `wrap`: a helyzet-mondat egész mondat, nem címke — két oszlopban
                  biztosan több sorba törik. Enélkül a nowrap-es cím szétfeszítené a
                  rácsot, és a lap vízszintes görgetősávot kapna. */}
              <RuleCard
                as="h2"
                seq={seq}
                wrap
                title={
                  <Mezo b={blockId} ut={`cards/${i}/situation`}>
                    {torve(card.situation)}
                  </Mezo>
                }
                titleClassName="text-base lg:text-lg font-semibold transition-colors group-hover:text-accent group-focus-visible:text-accent"
              >
                <p className="text-sm leading-relaxed text-text-secondary">
                  <Mezo b={blockId} ut={`cards/${i}/name`}>
                    {torve(card.name)}
                  </Mezo>
                </p>
                <p className="mt-2 text-sm leading-relaxed text-text-secondary">
                  <Mezo b={blockId} ut={`cards/${i}/summary`}>
                    {torve(card.summary)}
                  </Mezo>
                </p>
              </RuleCard>
            </a>
          </li>
        ))}
      </ul>
      {props.closing ? (
        <p className="mt-12 measure text-base leading-relaxed text-text-secondary">
          <Mezo b={blockId} ut="closing">
            {torve(props.closing)}
          </Mezo>
        </p>
      ) : null}
    </div>
  );
}

// ── Videók ────────────────────────────────────────────────────────────────────

/**
 * `video` — natív `<video controls>`, külső lejátszó nélkül.
 *
 * ⚠ `preload="none"` + `poster`: a lap betöltésekor EGY bájtot sem kér a videóból —
 * egy 7 MB-os mp4 különben minden látogatónak lejönne, aki le sem játssza.
 * ⚠ `width`/`height` attribútum: a doboz a betöltés ELŐTT a helyén áll, nincs ugrás.
 * ⚠ Nincs `autoPlay`: a brief szerint automatikusan induló videó nincs a lapon.
 * A `youtube` link wins over `src`: a still, and the YouTube player only after the visitor's click,
 * from youtube-nocookie.com (`YouTubeLejatszo`, the `video-embed` spec; CSP: `integraciok.csp.frame`).
 */
export async function SolutionVideoBlock({ props, blockId, locale }: BlockComponentProps<SolutionVideoProps>) {
  const videos = props.videos ?? [];
  if (videos.length === 0) return null;
  const t = await getTranslations({ locale, namespace: 'video' });
  return (
    <div>
      {props.lead ? (
        <p className={`${PROSE} mb-10`}>
          <Mezo b={blockId} ut="lead">
            {torve(props.lead)}
          </Mezo>
        </p>
      ) : null}
      {/* ⚠ NEM `span`: a `PageSection` span-ágon a szakaszcímet ELDOBJA. A videó a
          szöveg-hasábban áll, a cím a bal hasábban — mint minden próza-szakasznál.
          ⚠ Egymás ALATT, nem egymás mellett (tulajdonosi döntés, 2026-10-04): két
          videó egy sorban túl kicsi volt; az `intro` a kettő közé ad átvezetőt. */}
      <ul className="flex flex-col gap-y-12">
        {videos.map((v, i) => (
          <li key={v.key ?? v.youtube ?? v.src ?? i}>
            {v.intro ? (
              <p className="mb-4 text-sm leading-relaxed text-text-secondary">
                <Mezo b={blockId} ut={`videos/${i}/intro`}>
                  {torve(v.intro)}
                </Mezo>
              </p>
            ) : null}
            <figure>
              {youtubeId(v.youtube) ? (
                <YouTubeLejatszo
                  id={youtubeId(v.youtube)!}
                  title={v.title}
                  poster={v.poster}
                  width={v.width}
                  height={v.height}
                  playLabel={t('play', { title: v.title })}
                />
              ) : v.src ? (
                <video
                  controls
                  playsInline
                  preload="none"
                  poster={v.poster}
                  width={v.width}
                  height={v.height}
                  className="block w-full h-auto bg-bg-secondary"
                  aria-label={v.title}
                >
                  <source src={v.src} type="video/mp4" />
                </video>
              ) : null}
              <figcaption className="mt-4">
                <span className="block text-base lg:text-lg font-semibold">
                  <Mezo b={blockId} ut={`videos/${i}/title`}>
                    {torve(v.title)}
                  </Mezo>
                </span>
                {v.caption ? (
                  <span className="mt-2 block text-sm leading-relaxed text-text-secondary">
                    <Mezo b={blockId} ut={`videos/${i}/caption`}>
                      {torve(v.caption)}
                    </Mezo>
                  </span>
                ) : null}
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// A TÍPUS → KOMPONENS TÁBLA
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A tábla ALAKJA: a `REGISTRY` MINDEN kulcsára pontosan egy komponens, és annak
 * prop-típusa a regiszterben deklarált prop-típus.
 *
 * ⚠ EZ A KAPU FORDÍTÁSI IDŐBEN ÁLL, NEM SELFTESTBEN — és ez szándékos, nem
 * kényelem. A 2.4 taszk selftestet kért, de a `node --test` a TÍPUSOKAT lefejti, a
 * JSX-et viszont NEM tudja értelmezni: ez a fájl `.tsx`, tehát egy `node --test`-es
 * teszt nem is tudná importálni. A `satisfies` ennél ERŐSEBB állítást ad: egy
 * hiányzó kulcs, egy fölös kulcs és egy ROSSZ PROP-TÍPUS is `tsc`-hiba.
 *
 * ⚠ DE az `npm run check` NEM futtat `tsc`-t, csak a build. Ezért a
 * `check:blocks` SZÖVEGESEN is méri a fedést — ugyanaz az állítás, a kapuban, amit
 * tényleg futtatunk.
 *
 * Mutációval igazolva 2026-09-23: egy bejegyzés törlése → `tsc` hiba
 * („Property 'solution-cta' is missing") ÉS a kapu piros; rossz komponens a
 * kulcson → `tsc` hiba.
 */
type BlockComponentMap = {
  [K in BlockType]: (args: BlockComponentProps<BlockPropsByType[K]>) => ReactNode;
};

export const BLOCK_COMPONENTS = {
  'solution-definition': SolutionDefinitionBlock,
  'solution-situation': SolutionSituationBlock,
  'solution-build': SolutionBuildBlock,
  'solution-modules': SolutionModulesBlock,
  'solution-not-included': SolutionNotIncludedBlock,
  'solution-cases': SolutionCasesBlock,
  'solution-figure': SolutionFigureBlock,
  'solution-proof': SolutionProofBlock,
  'solution-faq': SolutionFaqBlock,
  'solution-cta': SolutionCtaBlock,
  'solution-prose': SolutionProseBlock,
  'solution-why-separate': SolutionWhySeparateBlock,
  'solution-branch-cards': SolutionBranchCardsBlock,
  'solution-video': SolutionVideoBlock,
  // A tartalmi lap négy általános típusa (`content-page-blocks` 2.1). A komponensek
  // a saját fájlukban állnak; a tábla EGY, mert a `check:blocks` fedés-lépése ezt olvassa.
  'content-section': ContentSectionBlock,
  'content-cards': ContentCardsBlock,
  'content-items': ContentItemsBlock,
  'content-table': ContentTableBlock,
  'content-difference': ContentDifferenceBlock,
  // `content-pages-wave3` — magyarázó lapok, csatlakozó-lap, kapcsolat, tudástár
  'explainer-section': ExplainerSectionBlock,
  'explainer-cta': ExplainerCtaBlock,
  'mcp-connector': McpConnectorBlock,
  'contact-section': ContactSectionBlock,
  'materials-grid': MaterialsGridBlock,
  // A főoldal tíz szakasza (`landing-page-blocks` 2.2) — illesztők a saját fájljukban.
  'landing-hero': LandingHeroBlock,
  'landing-metrics': LandingMetricsBlock,
  'landing-evidence': LandingEvidenceBlock,
  'landing-workflow': LandingWorkflowBlock,
  'landing-persona': LandingPersonaBlock,
  'landing-solutions': LandingSolutionsBlock,
  'landing-not-for-you': LandingNotForYouBlock,
  'landing-faq': LandingFaqBlock,
  'landing-about': LandingAboutBlock,
  'landing-contact': LandingContactBlock,
} as const satisfies BlockComponentMap;

/**
 * ⚠ ÚJRAEXPORT, NEM MÁSODIK PÉLDÁNY. A halmaz a `lib/blocks/owns-section.ts`-ben
 * lakik, mert a szekció-számoló selftestje is olvassa, az pedig `node --test`-tel fut,
 * ami a JSX-et nem értelmezi — egy `.tsx`-ből nem tudná importálni. Itt csak azért
 * jelenik meg, hogy a komponens-oldali hívónak ne kelljen két helyre néznie.
 *
 * Két példány esetén ez pontosan az a sodródás lenne, amit ez a change megszüntet.
 */
export { OWNS_SECTION_TYPES as OWNS_SECTION } from '@/lib/blocks/owns-section';
