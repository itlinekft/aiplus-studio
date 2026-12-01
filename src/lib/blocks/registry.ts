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
} from './solution-blocks.ts';
import type {
  ContentCardsProps,
  ContentDifferenceProps,
  ContentItemsProps,
  ContentSectionProps,
  ContentTableProps,
} from './content-blocks.ts';
import type {
  LandingHeroProps,
  LandingMetricsProps,
  LandingEvidenceProps,
  LandingWorkflowProps,
  LandingPersonaProps,
  LandingSolutionsProps,
  LandingNotForYouProps,
  LandingFaqProps,
  LandingAboutProps,
  LandingContactProps,
} from './landing-blocks.ts';
import type {
  ExplainerSectionProps,
  ExplainerCtaProps,
  McpConnectorProps,
  ContactSectionProps,
  MaterialsGridProps,
} from './explainer-blocks.ts';

// A BLOKK-TÍPUSOK REGISZTERE — „mi LÉTEZIK".
//
// Tézis: `openspec/changes/block-model-foundation/design.md` D2.
// Referencia: `a referencia `src/components/blokkok/registry.ts`.
//
// ─────────────────────────────────────────────────────────────────────────────
// A KÉT TENGELY, és miért nem egy
// ─────────────────────────────────────────────────────────────────────────────
//   „mi létezik"        → EZ a fájl. Globális, NYITOTT: egy új típus egy sor.
//   „mi megengedett itt" → `PageDocument.allow`, a SABLON tulajdonsága, szűkít.
//
// Azért két tengely, mert két különböző ember két különböző ütemben mozgatja őket:
// a regisztert a fejlesztő (új komponens született), az `allow`-t a sablon gazdája
// (mit szabad ezen a laptípuson). Egybeolvasztva minden új blokk-típus azonnal
// megjelenne MINDEN lapon — a készlet bővítése némán kitágítana minden sablont.
//
// ⚠ A REGISZTER 2026-09-23-IG SZÁNDÉKOSAN ÜRES VOLT. A `block-model-foundation`
// a SZERZŐDÉST hozta be, nem a blokkokat. Az első 12 bejegyzést a
// `solution-page-blocks` 1.4 taszkja teszi bele — ez az.
//
// ⚠ MIÉRT PONT 12, ÉS MIÉRT NEM 9+3. A mérés
// (`docs/knowledge/meresek/megoldas-csalad-2026-09-23.md`) kilenc slotot talált
// mind az öt lapon: `meta`, `situation`, `build`, `cases`, `notIncluded`,
// `figure`, `cta`, `definition`, `faq`. Ebből a `meta` NEM lesz blokk-típus: az a
// lap SEO-ja, és a 4.4 taszk szerint a `PageDocument.seo` mezőjéből jön a
// `generateMetadata`. Blokként a lap címe a szekciók KÖZÉ kerülhetne, ahol a
// metaadat-generálás nem látja. Tehát:
//
//   8  közös blokk-típus      (a kilenc mért slot mínusz a `meta`)
//   3  egyedi szekció         (`why-separate`, `modules`, `proof` — proposal)
//   1  index-lap kártyarács   (`branch-cards` — a D7 miatt kerül be az index-lap)
//   ──
//   12

/**
 * Egy blokk-típus definíciója a regiszterben.
 *
 * A `P` típusparaméter a blokk PROPJAINAK alakja. Ma egyetlen bejegyzés sincs,
 * tehát nincs mit paraméterezni; a `solution-page-blocks` a blokk-komponensek
 * propjaival tölti fel, és onnantól a `BlockOf<>` unió példányonként AZ ADOTT
 * blokk propjaira szűkít — vagyis egy rossz prop a `tsc`-n bukik, nem futásidőben.
 *
 * ⚠ A `props` mező itt szándékosan CSAK TÍPUS (`never`-rel inicializálva a
 * `propsType` fantom-mezőn keresztül), nem futásidejű séma. Ez a change nem hoz
 * futásidejű prop-validációt: a `validatePage` a TÍPUS LÉTEZÉSÉT és az `allow`-t
 * méri, a propok alakját a fordító. Ha később kell futásidejű prop-ellenőrzés
 * (Studio-írás, MCP), az külön mező lesz, és külön change mondja ki.
 */
/**
 * A TÍPUS → PROP-TÍPUS leképezés. EZ a regiszter típus-tengelye.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ⚠ MIÉRT SIMA LEKÉPEZETT TÍPUS, ÉS MIÉRT NEM `BlockDefinition<P>` BURKOLÓ
 * ═════════════════════════════════════════════════════════════════════════════
 * 2026-09-24-ig ez egy `BlockDefinition<P>` burkoló volt, `propsType?: P`
 * FANTOM-MEZŐVEL és bejegyzésenkénti `as` kényszerítéssel. Tulajdonosi döntés
 * váltotta le (2026-09-24), mert a szerkezet SAJÁT HIBAOSZTÁLYT termelt:
 *
 *   a fantom-mező KOVARIÁNS pozícióban állt, ezért `BlockDefinition<SolutionCtaProps>`
 *   nem volt értékadható `BlockDefinition<never>`-nek — ebből lett a `never` → `unknown`
 *   szélesítés (`nyitott-dontesek.md` 7.1).
 *
 * ⚠ A 7.1 MÉRÉSE HELYES VOLT, A SZERKEZET NEM: a referencia
 * (`a referencia `src/components/blokkok/registry.ts`) ezt a problémát FEL SEM VETI,
 * mert ott nincs megőrzendő típusparaméter — a propok a komponensből származnak
 * (`ComponentProps<(typeof REGISZTER)[K]>`). Sima leképezett típussal itt sincs
 * megőrzendő paraméter, tehát a 7.1 tárgytalan, és a 13 `as` kényszerítés elesik.
 *
 * ⚠ AMIÉRT ITT MÉGIS KÉT TÁBLA VAN, A REFERENCIA EGYE HELYETT: a `node --test`
 * a típusokat lefejti, a JSX-et NEM tudja értelmezni (mérve 2026-09-24:
 * `ERR_UNKNOWN_FILE_EXTENSION` egy `.tsx` importra). A selftestek ezt a fájlt
 * importálják, tehát ide komponens NEM jöhet. A komponens-tábla ezért
 * `solutionBlocks.tsx`-ben áll, és a kettő egyezését a `check:blocks` MÉRI.
 * A szétválasztás a FUTTATÓ kényszere, nem tervezési döntés.
 *
 * ⚠ AMI SZÁNDÉKOSAN NINCS ITT: `label` / `summary`. A burkoló vitte őket egy
 * Studio-blokkválasztónak, ami nem létezik; a referencia Studiója a TÍPUSKULCSOK
 * ellen validál (`sablon-muvelet.ts:294`, `uj.type in REGISZTER`). Ha a választó
 * megépül, a címkék külön katalógusba kerülnek — nem a típus-tengelyre.
 */
export type BlockPropsByType = {
  // ── A nyolc közös megoldás-blokk ─────────────────────────────────────────────
  'solution-definition': SolutionDefinitionProps;
  'solution-situation': SolutionSituationProps;
  'solution-build': SolutionBuildProps;
  'solution-cases': SolutionCasesProps;
  'solution-not-included': SolutionNotIncludedProps;
  'solution-figure': SolutionFigureProps;
  'solution-cta': SolutionCtaProps;
  'solution-faq': SolutionFaqProps;

  'solution-prose': SolutionProseProps;

  // ── A három mért egyedi szekció (1.2) ────────────────────────────────────────
  'solution-why-separate': SolutionWhySeparateProps;
  'solution-modules': SolutionModulesProps;
  'solution-proof': SolutionProofProps;

  // ── Az index-lap kártyarácsa (1.0) ───────────────────────────────────────────
  'solution-branch-cards': SolutionBranchCardsProps;
  // Lejátszható videók (`public/videos/`) — l. `SolutionVideoProps`.
  'solution-video': SolutionVideoProps;

  // ── A tartalmi lap négy általános típusa (`content-page-blocks` 1.2) ─────────
  // ⚠ ALAKOT neveznek meg, nem lap-slotot — l. `content-blocks.ts` fejléce.
  'content-section': ContentSectionProps;
  'content-cards': ContentCardsProps;
  'content-items': ContentItemsProps;
  'content-table': ContentTableProps;
  'content-difference': ContentDifferenceProps;

  // `content-pages-wave3` — magyarázó lapok, csatlakozó-lap, kapcsolat, tudástár
  'explainer-section': ExplainerSectionProps;
  'explainer-cta': ExplainerCtaProps;
  'mcp-connector': McpConnectorProps;
  'contact-section': ContactSectionProps;
  'materials-grid': MaterialsGridProps;

  // `landing-page-blocks` 1.2 — a főoldal tíz szakasza (`l1-landing`)
  'landing-hero': LandingHeroProps;
  'landing-metrics': LandingMetricsProps;
  'landing-evidence': LandingEvidenceProps;
  'landing-workflow': LandingWorkflowProps;
  'landing-persona': LandingPersonaProps;
  'landing-solutions': LandingSolutionsProps;
  'landing-not-for-you': LandingNotForYouProps;
  'landing-faq': LandingFaqProps;
  'landing-about': LandingAboutProps;
  'landing-contact': LandingContactProps;
};

/** A regiszterben LÉTEZŐ típusok uniója. */
export type BlockType = keyof BlockPropsByType & string;

/**
 * A regiszter kulcsai FUTÁSIDŐBEN — a referencia `ISMERT_TIPUSOK`-jának megfelelője
 * (`a referencia `src/components/blokkok/registry.ts`). A hibaüzenetek ezt sorolják
 * fel, hogy az elgépelt típusnév mellé azonnal ott álljon, mi LETT VOLNA jó.
 *
 * ⚠ A LISTA ÉS A TÍPUS-TÉRKÉP EGYÜTT-MOZGÁSÁT A FORDÍTÓ ŐRZI, nem a fegyelem —
 * l. az alatta álló két kimerítőség-őrt. Egy kifelejtett sor `tsc`-hiba, nem néma
 * szűkülés.
 */
export const KNOWN_TYPES = [
  'solution-definition',
  'solution-situation',
  'solution-build',
  'solution-cases',
  'solution-not-included',
  'solution-figure',
  'solution-cta',
  'solution-faq',
  'solution-prose',
  'solution-why-separate',
  'solution-modules',
  'solution-proof',
  'solution-branch-cards',
  'solution-video',
  'content-section',
  'content-cards',
  'content-items',
  'content-table',
  'content-difference',
  'explainer-section',
  'explainer-cta',
  'mcp-connector',
  'contact-section',
  'materials-grid',
  'landing-hero',
  'landing-metrics',
  'landing-evidence',
  'landing-workflow',
  'landing-persona',
  'landing-solutions',
  'landing-not-for-you',
  'landing-faq',
  'landing-about',
  'landing-contact',
] as const satisfies readonly BlockType[];

/* ── KIMERÍTŐSÉG-ŐRÖK ────────────────────────────────────────────────────────
 * Tisztán típus-szintűek: futásidőben nincs költségük, a `tsc` viszont MINDKÉT
 * irányt méri. Hiányzó sor → az első `true` nem értékadható; fölös sor → a
 * második. A `check:blocks` szövegesen is méri ugyanezt, mert az `npm run check`
 * nem futtat `tsc`-t.
 */
type HianyzoAListabol = Exclude<BlockType, (typeof KNOWN_TYPES)[number]>;
type FolosAListaban = Exclude<(typeof KNOWN_TYPES)[number], BlockType>;
const _mindenTipusSzerepel: HianyzoAListabol extends never ? true : never = true;
const _nincsFolosTipus: FolosAListaban extends never ? true : never = true;
void _mindenTipusSzerepel;
void _nincsFolosTipus;
