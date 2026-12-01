import type { Locale } from '@/i18n/routing';
import type { LandingWorkflowProps } from '@/lib/blocks/landing-blocks';
import { urlFor } from '@/lib/site-map';
import { Mezo } from './blocks/Mezo';
import { Cimke, Szakasz } from './tema/Szakasz';

// „HOGYAN DOLGOZUNK" — a „technologia" téma lépéssora (`Fooldal.dc.html` #folyamat).
//
// A terv: a második földön cím, alatta egy vízszintes lépéssor — felül vonal, a lépések
// között függőleges elválasztó; lépésenként mono sorszám, cím, egy mondat. Mobilon a sor
// egymás alá tördel (auto-fit rács), az elválasztó ott alsó vonal.
//
// A PROPOK HELYE:
//   `heading` → a szakaszcím · `keyMessage` → a bevezető (ha van)
//   `steps[].title/description` → a lépés
//   `steps[].note` → a KIEMELT lépés jele: a sorszám akcentus, a jegyzet mono sor alatta
//                    (a terv a harmadik lépést — „AI agentek építik" — így emeli ki)
//   `paradigmShift`, `moreLink` → záró sor és átvezető link, ha a dokumentum ad
//   `photo`, `figure` → ⚠ a terv lépéssora fotó és ábra nélküli; a téma NEM rendereli őket
//                    (a mezők a dokumentumban maradnak, a mag típusa kötelezővé teszi).
export default function Workflow({
  props: c,
  locale,
  blockId: b,
}: {
  props: LandingWorkflowProps;
  locale: Locale;
  blockId?: string;
}) {
  return (
    <Szakasz id={b} alt border={false}>
      <Cimke />
      <h2 className={`tema-h2 ${c.keyMessage ? 'mb-4' : 'mb-14'}`}>
        <Mezo b={b} ut="heading">{c.heading}</Mezo>
      </h2>
      {c.keyMessage ? (
        <p className="tema-intro mb-14">
          <Mezo b={b} ut="keyMessage">{c.keyMessage}</Mezo>
        </p>
      ) : null}

      <ol className="m-0 p-0 list-none grid border-t border-border grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))]">
        {c.steps.map((step, i) => (
          <li
            key={step.key}
            className="flex flex-col gap-3.5 py-7 pr-6 border-b border-border sm:border-b-0 sm:border-r sm:pl-6 sm:first:pl-0 sm:last:border-r-0"
          >
            <span className={`font-mono text-[13px] ${step.note ? 'text-accent' : 'text-text-secondary'}`}>{i + 1}</span>
            <h3 className="m-0 text-[22px] font-medium tracking-[-0.01em]">
              <Mezo b={b} ut={`steps/${i}/title`}>{step.title}</Mezo>
            </h3>
            <p className="m-0 text-[15px] leading-[1.55] text-text-lead">
              <Mezo b={b} ut={`steps/${i}/description`}>{step.description}</Mezo>
            </p>
            {step.note ? (
              <p className="m-0 font-mono text-xs text-accent">
                <Mezo b={b} ut={`steps/${i}/note`}>{step.note}</Mezo>
              </p>
            ) : null}
          </li>
        ))}
      </ol>

      {c.paradigmShift || c.moreLink ? (
        <div className="mt-14 flex flex-col gap-6">
          {c.paradigmShift ? (
            <p className="m-0 max-w-[40ch] text-[22px] font-medium leading-[1.35]">
              <Mezo b={b} ut="paradigmShift">{c.paradigmShift}</Mezo>
            </p>
          ) : null}
          {c.moreLink ? (
            <p className="m-0">
              <a
                href={urlFor('/hogyan-dolgozunk', locale)}
                className="text-[15px] font-medium text-accent hover:text-text-primary transition-colors"
              >
                <Mezo b={b} ut="moreLink">{c.moreLink}</Mezo>
              </a>
            </p>
          ) : null}
        </div>
      ) : null}
    </Szakasz>
  );
}
