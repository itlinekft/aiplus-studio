/**
 * A FŐOLDAL BLOKK-KOMPONENSEI — `landing-page-blocks` 2.2.
 *
 * Vékony illesztők: a tíz szakasz-komponens (`src/tenant/layout/components/Hero.tsx` … `Contact.tsx`)
 * a saját fájljában marad, a markupjuk és a kommentjeik a helyükön. Ez a réteg csak a
 * közös blokk-aláírást (`BlockComponentProps`) fordítja az ő propjaikra, hogy a
 * `BLOCK_COMPONENTS` tábla — és vele a `check:blocks` fedés-mérése — a főoldal típusait
 * is lássa.
 */
import Hero from '@/tenant/layout/components/Hero';
import Metrics from '@/tenant/layout/components/Metrics';
import Evidence from '@/tenant/layout/components/Evidence';
import Workflow from '@/tenant/layout/components/Workflow';
import PersonaPicker from '@/tenant/layout/components/PersonaPicker';
import Solutions from '@/tenant/layout/components/Solutions';
import NotForYou from '@/tenant/layout/components/NotForYou';
import FAQ from '@/tenant/layout/components/FAQ';
import About from '@/tenant/layout/components/About';
import Contact from '@/tenant/layout/components/Contact';
import type {
  LandingAboutProps,
  LandingContactProps,
  LandingEvidenceProps,
  LandingFaqProps,
  LandingHeroProps,
  LandingMetricsProps,
  LandingNotForYouProps,
  LandingPersonaProps,
  LandingSolutionsProps,
  LandingWorkflowProps,
} from '@/lib/blocks/landing-blocks';
import type { BlockComponentProps } from './solutionBlocks';

export const LandingHeroBlock = ({ props, blockId }: BlockComponentProps<LandingHeroProps>) => (
  <Hero props={props} blockId={blockId} />
);
export const LandingMetricsBlock = ({ props, blockId }: BlockComponentProps<LandingMetricsProps>) => (
  <Metrics props={props} blockId={blockId} />
);
export const LandingEvidenceBlock = ({ props, blockId }: BlockComponentProps<LandingEvidenceProps>) => (
  <Evidence props={props} blockId={blockId} />
);
export const LandingWorkflowBlock = ({ props, locale, blockId }: BlockComponentProps<LandingWorkflowProps>) => (
  <Workflow props={props} locale={locale} blockId={blockId} />
);
export const LandingPersonaBlock = ({ props, locale, blockId }: BlockComponentProps<LandingPersonaProps>) => (
  <PersonaPicker props={props} locale={locale} blockId={blockId} />
);
export const LandingSolutionsBlock = ({ props, locale, blockId }: BlockComponentProps<LandingSolutionsProps>) => (
  <Solutions props={props} locale={locale} blockId={blockId} />
);
export const LandingNotForYouBlock = ({ props, locale, blockId }: BlockComponentProps<LandingNotForYouProps>) => (
  <NotForYou props={props} locale={locale} blockId={blockId} />
);
export const LandingFaqBlock = ({ props, locale, blockId }: BlockComponentProps<LandingFaqProps>) => (
  <FAQ props={props} locale={locale} blockId={blockId} />
);
export const LandingAboutBlock = ({ props, blockId }: BlockComponentProps<LandingAboutProps>) => (
  <About props={props} blockId={blockId} />
);
// `kep` goes as a spread: a tenant that skinned Contact.tsx keeps its older half without the prop (merge=ours), and a
// plain prop would fail its type check; a spread is not checked for extra props.
export const LandingContactBlock = ({ props, locale, path, blockId }: BlockComponentProps<LandingContactProps>) => (
  <Contact locale={locale} heading={props.heading} blockId={blockId} path={path} urlap={props.urlap} kapcsolattartok={props.kapcsolattartok} {...(props.kep ? { kep: props.kep } : {})} />
);
