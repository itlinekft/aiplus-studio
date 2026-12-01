import type { Locale } from '@/i18n/routing';
import type { LandingSolutionsProps } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';
import { Cimke, Szakasz, hrefFor } from './tema/Szakasz';

// „MIVEL ÉRKEZNEK HOZZÁNK" — a „technologia" téma helyzet-rácsa (`Fooldal.dc.html` #helyzetek).
//
// A terv: 1 px-es hézag-rács; minden kártya egy link — fent mono jel (`H/01`), lent a
// helyzet-mondat idézőjelben és a link-felirat. A rács UTOLSÓ kártyája a terv
// „gyűjtő" kártyája („Nálad valami más fáj?"): akcentus földön, sötét betűvel.
//
// A PROPOK HELYE:
//   `name`      → a mono jel a kártya tetején (`H/01`)
//   `situation` → a nagy helyzet-mondat
//   `build`     → a link-felirat a kártya alján (`Megoldás megtekintése →`)
//   `href`      → a kártya célja. Ha LAPRA mutat (nincs benne `#`), a felirat akcentus —
//                 a terv így különbözteti meg a kidolgozott megoldást a „beszéljünk róla"-tól.
export default function Solutions({
  props: c,
  locale,
  blockId: b,
}: {
  props: LandingSolutionsProps;
  locale: Locale;
  blockId?: string;
}) {
  const utolso = c.cards.length - 1;

  return (
    <Szakasz id={b}>
      <div className="mb-12">
        <Cimke />
        <h2 className="tema-h2">
          <Mezo b={b} ut="heading">{c.heading}</Mezo>
        </h2>
      </div>

      <ul className="tema-racs m-0 p-0 list-none grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))]">
        {c.cards.map((card, i) => {
          const gyujto = c.cards.length > 1 && i === utolso;
          const lapra = !card.href.includes('#');
          return (
            <li key={card.key} className="flex">
              <a
                href={hrefFor(card.href, locale)}
                className={`group flex w-full min-h-[260px] flex-col justify-between gap-10 px-7 py-8 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-text-primary ${
                  gyujto
                    ? 'bg-accent text-bg-primary hover:bg-text-primary hover:text-bg-primary'
                    : 'bg-bg-primary text-text-primary hover:bg-bg-card hover:text-text-primary'
                }`}
              >
                <span className={`font-mono text-[13px] ${gyujto ? 'text-bg-primary' : 'text-text-secondary'}`}>
                  <Mezo b={b} ut={`cards/${i}/name`}>{card.name}</Mezo>
                </span>
                <span className="flex flex-col gap-5">
                  <span className="text-[22px] font-medium leading-[1.3] tracking-[-0.01em] text-pretty">
                    <Mezo b={b} ut={`cards/${i}/situation`}>{card.situation}</Mezo>
                  </span>
                  <span
                    className={`text-[15px] font-medium ${
                      gyujto ? 'text-bg-primary' : lapra ? 'text-accent' : 'text-text-secondary group-hover:text-text-primary'
                    }`}
                  >
                    <Mezo b={b} ut={`cards/${i}/build`}>{card.build}</Mezo>
                  </span>
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </Szakasz>
  );
}
