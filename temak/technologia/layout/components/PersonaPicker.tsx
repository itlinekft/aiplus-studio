import type { Locale } from '@/i18n/routing';
import type { LandingPersonaProps } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';
import { Cimke, Szakasz, hrefFor } from './tema/Szakasz';

// „MI VAN A FIÓKODBAN?" — a „technologia" téma ötlet-kártyái (`Fooldal.dc.html`, „A fiók").
//
// A terv: a második földön cím, bevezető, alatta kis kártyák — fent mono sorszám szaggatott
// vonal fölött, alatta a kártya címe és egy mondat. Egyenrangú lehetőségek: nincs rangsor.
//
// A PROPOK HELYE:
//   `heading`                → a szakaszcím
//   `bypass`                 → a bevezető-bekezdés a cím alatt
//   `options[].label/description` → a kártya címe és mondata; a kártya link (`href`)
//   `secondaryLinks`         → a rács alatti kilépő utak (a tervben nincs; ha van, ott állnak)
export default function PersonaPicker({
  props: c,
  locale,
  blockId: b,
}: {
  props: LandingPersonaProps;
  locale: Locale;
  blockId?: string;
}) {
  return (
    <Szakasz id={b} alt>
      <Cimke />
      <h2 className="tema-h2 mb-4">
        <Mezo b={b} ut="heading">{c.heading}</Mezo>
      </h2>
      {c.bypass ? (
        <p className="tema-intro mb-12">
          <Mezo b={b} ut="bypass">{c.bypass}</Mezo>
        </p>
      ) : (
        <div className="mb-12" />
      )}

      <ul id="persona-picker" className="m-0 p-0 list-none grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))]">
        {c.options.map((option, i) => (
          <li key={option.key} className="flex">
            <a
              href={hrefFor(option.href, locale)}
              className="group flex w-full flex-col gap-3.5 border border-border bg-bg-primary p-6 text-text-primary transition-colors hover:border-accent hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <span className="border-b border-dashed border-border-strong pb-3 font-mono text-xs text-text-secondary">
                #{i + 1}
              </span>
              <h3 className="m-0 text-[19px] font-medium leading-[1.3] group-hover:text-accent transition-colors">
                <Mezo b={b} ut={`options/${i}/label`}>{option.label}</Mezo>
              </h3>
              <p className="m-0 text-[15px] leading-[1.5] text-text-secondary">
                <Mezo b={b} ut={`options/${i}/description`}>{option.description}</Mezo>
              </p>
            </a>
          </li>
        ))}
      </ul>

      {c.secondaryLinks.length ? (
        <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-3">
          {c.secondaryLinks.map((link, i) => (
            <a
              key={link.key}
              href={hrefFor(link.href, locale)}
              className="text-[15px] font-medium text-accent hover:text-text-primary transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
            >
              <Mezo b={b} ut={`secondaryLinks/${i}/label`}>{link.label}</Mezo>
            </a>
          ))}
        </div>
      ) : null}
    </Szakasz>
  );
}
