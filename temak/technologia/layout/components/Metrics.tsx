import type { LandingMetricsProps } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';
import { Cimke, Szakasz } from './tema/Szakasz';

// „SZÁMOKBAN" — a „technologia" téma számsora (`Fooldal.dc.html`, „Számokban").
//
// A terv: nincs nagy cím, csak a mono címke („04 — Számokban"); alatta négy szám, mindegyik
// bal oldalán 2 px-es akcentus-vonal, a szám nagy, a felirat halk.
//
// A PROPOK HELYE:
//   `heading` → a mono címke felirata (a sorszám után) · `tagline` → bevezető, ha van
//   `items[].value` + `suffix` → a nagy szám · `label` → a felirat alatta
//   `items[].circled` → a sor legerősebb állítása: a szám akcentus-színű
//
// ⚠ A SZÁM SZÖVEGKÉNT ÁLL, ÉS ÍGY IS RENDERELŐDIK. A preset számlálója egész számot várt
// (`landingNumber`, nem-számra dob); a terv viszont mért adat helyett KÉRDÉST mutat
// (`[XX]`), és a seed ezt kérdésként tartja (`design-hygiene.json` „helyorzo"). A téma
// nem animál számlálót, tehát nincs mit parszolnia: a mező szövege áll a lapon.
export default function Metrics({ props: c, blockId: b }: { props: LandingMetricsProps; blockId?: string }) {
  return (
    <Szakasz id={b} border={false} className="border-b border-border" innerClassName="!py-[clamp(48px,6vw,80px)]">
      <div className={c.tagline ? 'mb-4' : 'mb-8'}>
        <Cimke>
          <Mezo b={b} ut="heading">{c.heading}</Mezo>
        </Cimke>
      </div>
      {c.tagline ? (
        <p className="tema-intro mb-10">
          <Mezo b={b} ut="tagline">{c.tagline}</Mezo>
        </p>
      ) : null}

      <ul className="m-0 p-0 list-none grid gap-8 grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))]">
        {c.items.map((m, i) => (
          <li key={m.key} className="border-l-2 border-accent pl-5">
            <p
              className={`m-0 text-[clamp(40px,5vw,64px)] font-medium leading-none tracking-[-0.03em] ${
                m.circled ? 'text-accent' : 'text-text-primary'
              }`}
            >
              <Mezo b={b} ut={`items/${i}/value`}>{m.value}</Mezo>
              {/* Az utótag a szóközt maga hozza („ hét"), vagy nem („%") — a terv mindkettőt mutatja. */}
              {m.suffix ? <Mezo b={b} ut={`items/${i}/suffix`}>{m.suffix}</Mezo> : null}
            </p>
            <p className="m-0 mt-3 text-[15px] text-text-secondary">
              <Mezo b={b} ut={`items/${i}/label`}>{m.label}</Mezo>
            </p>
          </li>
        ))}
      </ul>
    </Szakasz>
  );
}
