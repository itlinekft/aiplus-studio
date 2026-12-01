import type { Locale } from '@/i18n/routing';
import type { LandingFaqProps } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';
import { richText } from './solutions/richText';
import { Cimke, Szakasz } from './tema/Szakasz';
import { GyikLista } from './tema/GyikLista';

// A FŐOLDAL GYIK-JE — a „technologia" téma kéthasábos lenyílói: balra címke és cím, jobbra
// a kérdések (`GyikLista`). A terv főoldala nem visz GYIK-et; az alak a megoldás-lapé.
// A válasz a `richText` jelölést viheti (link, kiemelés).
export default function FAQ({
  props: c,
  locale,
  blockId: b,
}: {
  props: LandingFaqProps;
  locale: Locale;
  blockId?: string;
}) {
  return (
    <Szakasz id={b} innerClassName="grid gap-x-20 gap-y-10 grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))]">
      <div>
        <Cimke />
        <h2 className="tema-h2 tema-h2--sm">
          <Mezo b={b} ut="heading">{c.heading}</Mezo>
        </h2>
      </div>
      <GyikLista
        items={c.items.map((item, i) => ({
          key: item.key,
          q: <Mezo b={b} ut={`items/${i}/q`}>{item.q}</Mezo>,
          a: <Mezo b={b} ut={`items/${i}/a`}>{richText(item.a, locale)}</Mezo>,
        }))}
      />
    </Szakasz>
  );
}
