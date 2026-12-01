import { bold } from '@/lib/richText';
import type { LandingAboutProps } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';
import { Cimke, Szakasz } from './tema/Szakasz';

// „RÓLUNK" — a „technologia" téma kéthasábos szakasza (`Fooldal.dc.html` #rolunk).
//
// A terv: balra címke, cím és egy bekezdés; jobbra idősor — soronként mono címke (120 px)
// és egy mondat, a sorok között szegély-vonal. Az UTOLSÓ sor címkéje akcentus („Ma").
//
// A PROPOK HELYE:
//   bal hasáb  → `heading`, `lead`; ha a dokumentum adja: `body`, `claim` (tinta-színű,
//                közepes súly), `setMention` + link, `partners` (halk, kisebb)
//   jobb hasáb → `timelineHeading` (mono, ha van), `timeline[].label` → a címke,
//                `title` → a mondat, `detail` → halk második sor; `dormant` → halk sor
//   `timeline[].source` → a szerkesztőnek szóló forrás-jegyzet, NEM renderelődik
export default function About({ props: c, blockId: b }: { props: LandingAboutProps; blockId?: string }) {
  const utolso = c.timeline.length - 1;

  return (
    <Szakasz id={b} innerClassName="grid gap-x-20 gap-y-12 grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))]">
      <div>
        <Cimke />
        <h2 className="tema-h2 mb-5">
          <Mezo b={b} ut="heading">{c.heading}</Mezo>
        </h2>
        <div className="flex flex-col gap-4 max-w-[44ch] text-[17px] leading-[1.55] text-text-secondary">
          <p className="m-0">
            <Mezo b={b} ut="lead">{bold(c.lead)}</Mezo>
          </p>
          {c.body ? (
            <p className="m-0">
              <Mezo b={b} ut="body">{bold(c.body)}</Mezo>
            </p>
          ) : null}
          {c.claim ? (
            <p className="m-0 font-medium text-text-primary">
              <Mezo b={b} ut="claim">{bold(c.claim)}</Mezo>
            </p>
          ) : null}
          {c.setMention ? (
            <p className="m-0">
              <Mezo b={b} ut="setMention">{bold(c.setMention)}</Mezo>
              {c.setLinkHref && c.setLinkLabel ? (
                <>
                  {' '}
                  <a href={c.setLinkHref} className="font-medium text-accent hover:text-text-primary transition-colors">
                    <Mezo b={b} ut="setLinkLabel">{c.setLinkLabel}</Mezo>
                  </a>
                </>
              ) : null}
            </p>
          ) : null}
          {c.partners ? (
            <p className="m-0 font-mono text-[13px] text-text-muted">
              <Mezo b={b} ut="partners">{c.partners}</Mezo>
            </p>
          ) : null}
        </div>
      </div>

      <div>
        {c.timelineHeading ? (
          <h3 className="m-0 mb-4 font-mono text-[13px] font-normal text-text-secondary">
            <Mezo b={b} ut="timelineHeading">{c.timelineHeading}</Mezo>
          </h3>
        ) : null}
        <ol className="m-0 p-0 list-none flex flex-col border-b border-border">
          {c.timeline.map((item, i) => (
            <li
              key={item.key}
              className="grid gap-5 py-[22px] border-t border-border grid-cols-[minmax(0,120px)_minmax(0,1fr)]"
            >
              <span className={`pt-[3px] font-mono text-[13px] ${i === utolso ? 'text-accent' : 'text-text-secondary'}`}>
                <Mezo b={b} ut={`timeline/${i}/label`}>{item.label}</Mezo>
              </span>
              <div className={item.dormant ? 'text-text-muted' : 'text-text-primary'}>
                <p className="m-0 text-[17px] leading-[1.5]">
                  <Mezo b={b} ut={`timeline/${i}/title`}>{item.title}</Mezo>
                </p>
                {item.detail ? (
                  <p className="m-0 mt-2 text-[15px] leading-[1.5] text-text-secondary">
                    <Mezo b={b} ut={`timeline/${i}/detail`}>{item.detail}</Mezo>
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </Szakasz>
  );
}
