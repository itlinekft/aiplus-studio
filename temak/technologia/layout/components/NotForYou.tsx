import type { Locale } from '@/i18n/routing';
import { urlFor } from '@/lib/site-map';
import type { LandingNotForYouProps } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';
import { Cimke, Szakasz } from './tema/Szakasz';

// „KINEK NEM VALÓ" — a „technologia" téma kizáró listája. A terv főoldala nem visz ilyet;
// az alak a megoldás-lap „Ami nincs benne" szakaszáé: keretes sorok, mono akcentus `✕`-szel,
// a második földön. A link a `/kinek-nem-valo` lapra visz (a preset célja, változatlanul).
export default function NotForYou({
  props: c,
  locale,
  blockId: b,
}: {
  props: LandingNotForYouProps;
  locale: Locale;
  blockId?: string;
}) {
  return (
    <Szakasz id="kinek-nem-valo" alt>
      <Cimke />
      <h2 className="tema-h2 tema-h2--sm mb-4">
        <Mezo b={b} ut="heading">{c.heading}</Mezo>
      </h2>
      <p className="tema-intro mb-10">
        <Mezo b={b} ut="lede">{c.lede}</Mezo>
      </p>

      <ul className="m-0 p-0 list-none grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))]">
        {c.items.map((item, i) => (
          <li key={item.key} className="flex gap-4 border border-border p-5">
            <span className="font-mono text-accent" aria-hidden="true">✕</span>
            <span className="text-base leading-[1.5]">
              <Mezo b={b} ut={`items/${i}/heading`}>{item.heading}</Mezo>
            </span>
          </li>
        ))}
      </ul>

      {c.moreLink ? (
        <p className="m-0 mt-10">
          <a
            href={urlFor('/kinek-nem-valo', locale)}
            className="text-[15px] font-medium text-accent hover:text-text-primary transition-colors"
          >
            <Mezo b={b} ut="moreLink">{c.moreLink}</Mezo>
          </a>
        </p>
      ) : null}
    </Szakasz>
  );
}
