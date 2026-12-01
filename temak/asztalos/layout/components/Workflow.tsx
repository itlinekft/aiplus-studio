import type { Locale } from '@/i18n/routing';
import type { LandingWorkflowProps } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';

// A FOLYAMAT — a téma (asztalos-terv „Hogyan dolgozunk" szakasza): címsor, alatta a lépések
// rácsban; minden lépés fölött 2 px-es akcentus-vonal, nagy Newsreader-szám, félkövér cím,
// leírás.
//
// A MEZŐK HELYE (a `landing-workflow` propjai, változatlanul):
//   heading          → a szakaszcím
//   keyMessage       → ha nem üres: a címsor melletti, jobbra zárt felütés
//   steps/*          → a lépések (`note`, ha van: halk sor a leírás alatt)
//   paradigmShift    → ha nem üres: záró mondat a rács alatt
//
// ⚠ A `photo` és a `figure` (előtte/most ábra) a preset szakaszáé; a terv lépés-sorában nincs
// kép és ábra, ezért a téma nem rajzolja őket — a mezők a dokumentumban maradnak. A `moreLink`
// a preset egy rögzített aloldalára (`/hogyan-dolgozunk`) mutatott, ami ebben a témában nincs:
// a felirat ezért szintén nem renderelődik (l. a jelentést).
export default function Workflow({
  props: c,
  blockId: b,
}: {
  props: LandingWorkflowProps;
  locale?: Locale;
  blockId?: string;
}) {
  return (
    <section id={b ?? 'folyamat'} className="scroll-mt-16">
      <div className="tema-container py-16 md:py-24 flex flex-col gap-14">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h2 className="tema-h2">
            <Mezo b={b} ut="heading">{c.heading}</Mezo>
          </h2>
          {c.keyMessage.trim() ? (
            <p className="m-0 max-w-[420px] text-base leading-[1.6] text-text-secondary">
              <Mezo b={b} ut="keyMessage">{c.keyMessage}</Mezo>
            </p>
          ) : null}
        </div>
        <ol className="m-0 p-0 list-none grid gap-x-8 gap-y-10 grid-cols-[repeat(auto-fit,minmax(min(100%,230px),1fr))]">
          {c.steps.map((step, i) => (
            <li key={step.key} className="flex flex-col gap-3.5 pt-[22px] border-t-2 border-accent">
              <span
                className="text-[44px] leading-none text-[var(--color-accent-num)]"
                style={{ fontFamily: 'var(--font-display)' }}
                aria-hidden="true"
              >
                {i + 1}
              </span>
              <h3 className="m-0 text-lg font-semibold text-text-primary">
                <Mezo b={b} ut={`steps/${i}/title`}>{step.title}</Mezo>
              </h3>
              <p className="m-0 text-[15px] leading-[1.6] text-text-secondary">
                <Mezo b={b} ut={`steps/${i}/description`}>{step.description}</Mezo>
              </p>
              {step.note ? (
                <p className="m-0 text-[13px] leading-normal text-text-muted">
                  <Mezo b={b} ut={`steps/${i}/note`}>{step.note}</Mezo>
                </p>
              ) : null}
            </li>
          ))}
        </ol>
        {c.paradigmShift.trim() ? (
          <p className="m-0 max-w-[640px] text-xl leading-snug text-text-primary" style={{ fontFamily: 'var(--font-display)' }}>
            <Mezo b={b} ut="paradigmShift">{c.paradigmShift}</Mezo>
          </p>
        ) : null}
      </div>
    </section>
  );
}
