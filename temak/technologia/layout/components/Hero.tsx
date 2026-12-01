import type { LandingHeroProps } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';

// A FŐOLDAL HEROJA — a „technologia" téma (`Fooldal.dc.html`, „Hero" szakasz).
//
// A terv: mono, verzál fölcímke; alatta a lap legnagyobb sora (a második fele akcentus);
// alatta kéthasábos rács — balra a bevezető, jobbra a gomb(ok).
//
// A PROPOK HELYE:
//   `h1`               → a mono fölcímke, és EZ a lap `<h1>`-e (a mag kulcsszavas-H1
//                        konvenciója: kicsi, mono, a nagy mondat fölött)
//   `tagline1/2`       → a nagy sor; a második fele akcentus — `<p>`, mert a H1 a fölcímke
//   `subtitle`         → a bevezető-bekezdés
//   `cta`              → a kitöltött akcentus-gomb, a lap kapcsolat-szakaszára (`#kapcsolat`)
//   `beliefs`          → a terv heroja nem visz ilyet; ha a dokumentum ad, mono sorként áll
//                        a gombok alatt, `/` elválasztóval (a fölcímke alakjában)
//
// A nagy sor az LCP-elem: nem animálódik, első festéskor teljes átlátszatlansággal áll.
export default function Hero({ props: c, blockId }: { props: LandingHeroProps; blockId?: string }) {
  return (
    <section className="tema-wrap pt-[clamp(64px,10vw,128px)] pb-[clamp(56px,8vw,96px)]">
      <h1 className="m-0 mb-8 font-mono text-[13px] font-normal uppercase tracking-[0.04em] text-text-secondary">
        <Mezo b={blockId} ut="h1">{c.h1}</Mezo>
      </h1>

      <p className="m-0 max-w-[15ch] text-[clamp(40px,6.6vw,92px)] font-medium leading-[1.02] tracking-[-0.035em] text-balance [font-family:var(--font-heading)]">
        <Mezo b={blockId} ut="tagline1">{c.tagline1}</Mezo>{' '}
        <span className="text-accent">
          <Mezo b={blockId} ut="tagline2">{c.tagline2}</Mezo>
        </span>
      </p>

      <div className="mt-12 grid items-end gap-10 grid-cols-[repeat(auto-fit,minmax(min(100%,360px),1fr))]">
        <p className="m-0 max-w-[52ch] text-[clamp(18px,1.6vw,21px)] leading-[1.5] text-text-lead text-pretty">
          <Mezo b={blockId} ut="subtitle">{c.subtitle}</Mezo>
        </p>
        <div className="flex flex-wrap gap-3">
          <a href="#kapcsolat" className="tema-btn tema-btn--accent">
            <Mezo b={blockId} ut="cta">{c.cta}</Mezo>
          </a>
        </div>
      </div>

      {c.beliefs.length ? (
        <ul className="mt-12 flex flex-wrap gap-x-4 gap-y-2 p-0 list-none font-mono text-[13px] text-text-secondary">
          {c.beliefs.map((belief, i) => (
            <li key={belief.key} className="flex gap-4">
              {i > 0 ? <span className="text-accent" aria-hidden="true">/</span> : null}
              <Mezo b={blockId} ut={`beliefs/${i}/text`}>{belief.text}</Mezo>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
