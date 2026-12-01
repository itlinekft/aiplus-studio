import type { LandingHeroProps } from '@/lib/blocks/landing-blocks';
import type { Locale } from '@/i18n/routing';
import { Mezo } from './blocks/Mezo';

// A FŐOLDAL HERO-JA — a téma (asztalos-terv, „osztott" változat): balra a szöveg-oszlop,
// jobbra egy 4:5-ös képhelyőrző. A terv `heroVariant` kapcsolójának „széles" ága nincs
// átvéve: a blokk-típusnak nincs változat-mezője, és mezőt a téma nem ad hozzá.
//
// A MEZŐK HELYE:
//   h1        → a fölcímke-sor (kicsi, verzál) — ez a lap valódi <h1>-e, a keresők szava
//   tagline1/2 → a nagy Newsreader-mondat, egyben (a terv egyszínű; a 2. fél nem akcentus)
//   subtitle  → a bevezető bekezdés
//   cta       → a teli gomb (a lap kapcsolat-szakaszára ugrik)
//   beliefs   → a terv nem ismeri: csak ha van tétele, akkor halk sorként a gombok alatt
//
// A nagy mondat továbbra is az LCP-elem: nem animálódik, az első festéskor ott van.
//
// ⚠ A másodlagos, körvonalas gomb („Munkáink megtekintése") a téma saját felirata — a
// blokk-típusnak nincs rá mezője. A lap galéria-szakaszára (`#munkaink`) ugrik.
const MASODLAGOS: Record<string, string> = { hu: 'Munkáink megtekintése', en: 'See our work' };

export default function Hero({
  props: c,
  blockId,
  locale,
}: {
  props: LandingHeroProps;
  blockId?: string;
  locale?: Locale;
}) {
  return (
    <section className="pt-16">
      <div className="tema-container pt-14 pb-16 md:pt-[72px] md:pb-[88px] grid items-center gap-14 grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))]">
        <div className="flex flex-col gap-7">
          <h1 className="tema-sans tema-eyebrow font-normal">
            <Mezo b={blockId} ut="h1">{c.h1}</Mezo>
          </h1>
          <p
            data-lcp=""
            className="m-0 text-[clamp(42px,5.6vw,72px)] leading-[1.04] tracking-[-0.02em] text-text-primary text-balance"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <Mezo b={blockId} ut="tagline1">{c.tagline1}</Mezo>{' '}
            <Mezo b={blockId} ut="tagline2">{c.tagline2}</Mezo>
          </p>
          <p className="m-0 max-w-[520px] text-lg leading-[1.6] text-text-secondary text-pretty">
            <Mezo b={blockId} ut="subtitle">{c.subtitle}</Mezo>
          </p>
          <div className="flex flex-wrap gap-3.5">
            <a href="#kapcsolat" className="tema-btn">
              <Mezo b={blockId} ut="cta">{c.cta}</Mezo>
            </a>
            <a href="#munkaink" className="tema-btn-ghost">
              {MASODLAGOS[locale ?? 'hu'] ?? MASODLAGOS.en}
            </a>
          </div>
          {c.beliefs.length > 0 ? (
            <ul className="m-0 p-0 list-none flex flex-wrap gap-x-6 gap-y-2 text-[15px] text-text-muted">
              {c.beliefs.map((belief, i) => (
                <li key={belief.key} className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                  <Mezo b={blockId} ut={`beliefs/${i}/text`}>{belief.text}</Mezo>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div className="tema-ph aspect-[4/5]" aria-hidden="true" />
      </div>
    </section>
  );
}
