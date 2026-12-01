import type { Locale } from '@/i18n/routing';
import type { LandingSolutionsProps } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';
import { temaHref } from './temaHref';

// A SZOLGÁLTATÁS-KÁRTYÁK — a téma (asztalos-terv „Amivel foglalkozunk" szakasza): világos
// szalag, sorszámozott kártyák rácsban; az UTOLSÓ kártya a sötét, kiemelt felhívás.
//
// A MEZŐK HELYE (a `landing-solutions` propjai, változatlanul):
//   heading           → a szakaszcím
//   cards/*/name      → a kártya címe (Newsreader) — a cím a hivatkozás
//   cards/*/build     → a leírás
//   cards/*/situation → a kártya alsó sora a vonal alatt (a tervben: „Irányár: … Ft-tól");
//                       a kiemelt kártyán ez a felhívás felirata, nyíllal
//   cards/*/href      → a cím (és a kiemelt kártya felhívásának) célja
//
// ⚠ A terv a címsor mellé egy jobbra zárt bevezető mondatot is tesz; a blokk-típusnak nincs
// rá mezője, ezért a téma nem rajzolja (l. a jelentést).
export default function Solutions({
  props: c,
  locale,
  blockId: b,
}: {
  props: LandingSolutionsProps;
  locale: Locale;
  blockId?: string;
}) {
  const kiemeltIdx = c.cards.length > 1 ? c.cards.length - 1 : -1;
  return (
    <section id={b ?? 'megoldasok'} className="bg-bg-secondary border-y border-[oklch(0.88_0.018_70)] scroll-mt-16">
      <div className="tema-container py-16 md:py-[88px] flex flex-col gap-12">
        <h2 className="tema-h2">
          <Mezo b={b} ut="heading">{c.heading}</Mezo>
        </h2>
        <ul className="m-0 p-0 list-none grid gap-5 grid-cols-[repeat(auto-fit,minmax(min(100%,250px),1fr))]">
          {c.cards.map((card, i) => {
            const kiemelt = i === kiemeltIdx;
            const href = temaHref(card.href, locale);
            return (
              <li
                key={card.key}
                className={
                  kiemelt
                    ? 'flex flex-col gap-4 p-7 rounded-md bg-[var(--color-bg-dark)] text-[var(--color-on-dark)]'
                    : 'flex flex-col gap-4 p-7 rounded-md border border-border bg-bg-card'
                }
              >
                <span
                  className={`font-mono text-xs ${kiemelt ? 'text-[var(--color-on-dark-num)]' : 'text-[var(--color-accent-num)]'}`}
                >
                  {String(i + 1).padStart(2, '0')}
                </span>
                <h3 className="m-0 text-[26px] font-medium leading-tight" style={{ fontFamily: 'var(--font-display)' }}>
                  {kiemelt ? (
                    <Mezo b={b} ut={`cards/${i}/name`}>{card.name}</Mezo>
                  ) : (
                    <a href={href} className="text-inherit hover:text-accent transition-colors">
                      <Mezo b={b} ut={`cards/${i}/name`}>{card.name}</Mezo>
                    </a>
                  )}
                </h3>
                <p
                  className={`m-0 flex-1 text-[15px] leading-[1.6] ${kiemelt ? 'text-[var(--color-on-dark-soft)]' : 'text-text-secondary'}`}
                >
                  <Mezo b={b} ut={`cards/${i}/build`}>{card.build}</Mezo>
                </p>
                {kiemelt ? (
                  <a
                    href={href}
                    className="pt-4 border-t border-[oklch(0.45_0.03_55)] text-[15px] font-medium text-[var(--color-on-dark-accent)] hover:text-[var(--color-on-dark-strong)] transition-colors"
                  >
                    <Mezo b={b} ut={`cards/${i}/situation`}>{card.situation}</Mezo> <span aria-hidden="true">→</span>
                  </a>
                ) : (
                  <p className="m-0 pt-4 border-t border-border text-[15px] font-semibold text-text-primary">
                    <Mezo b={b} ut={`cards/${i}/situation`}>{card.situation}</Mezo>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
