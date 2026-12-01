import type { Locale } from '@/i18n/routing';
import type { ProofBlock } from '@/lib/blocks/types';
import PageSection, { SECTION_TITLE } from '@/tenant/layout/components/PageSection';
import { richText } from './richText';
import { Mezo, torve } from '@/tenant/layout/components/blocks/Mezo';

// A MÉRT SZÁMOK — a „technologia" téma „Mérve / Előtte és utána" táblája
// (`Megoldas-email-rendelesek.dc.html` #merve): soronként a mérőszám felirata balra, a szám
// jobbra, nagy betűvel; a sorok között szegély-vonal.
//
// ⚠ ELŐTTE → UTÁNA. A mag `ProofFigure`-je EGY értéket visz. Ha az érték `→`-t tartalmaz
// („[X] perc → [X] mp"), a téma két oszlopra bontja: a bal (előtte) halk, a jobb (utána)
// tinta és közepes súly — ahogy a terv. Nyíl nélkül egy oszlop marad. A mező-horgony az
// egész értéken áll, tehát a Studio-szerkesztés egy mezőt ír, ahogy eddig.
//
// A `basis` (mit, hol, mikor mértünk) a tábla alatt áll, SOHA nem marad el.
export default function Proof({
  block,
  locale,
  alt = false,
  blokkId,
}: {
  block: ProofBlock;
  locale: Locale;
  alt?: boolean;
  /** `studio-preview-editing`: a `block/…` mezők horgonya. */
  blokkId?: string;
}) {
  const sorok = block.figures.map((f) => {
    const [elotte, utana] = f.value.split(/\s*→\s*/, 2);
    return { f, elotte, utana };
  });
  const ketOszlop = sorok.some((s) => s.utana !== undefined);
  const racs = ketOszlop
    ? 'grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]'
    : 'grid-cols-[minmax(0,2fr)_minmax(0,1fr)]';

  return (
    <PageSection
      id={blokkId}
      alt={alt}
      wide
      title={
        <h2 className={SECTION_TITLE}>
          <Mezo b={blokkId} ut="block/heading">
            {torve(block.heading[locale])}
          </Mezo>
        </h2>
      }
    >
      <dl className="m-0 flex flex-col border-t border-border">
        {sorok.map(({ f, elotte, utana }, i) => (
          <div key={`${i}-${f.value}`} className={`grid ${racs} items-baseline gap-4 py-[22px] border-b border-border`}>
            <dt className="text-[17px]">
              <Mezo b={blokkId} ut={`block/figures/${i}/label`}>
                {torve(f.label[locale])}
              </Mezo>
            </dt>
            <dd className={`m-0 ${ketOszlop ? 'col-span-2' : ''}`}>
              <Mezo b={blokkId} ut={`block/figures/${i}/value`}>
                {utana === undefined ? (
                  <span className="text-[clamp(22px,2.6vw,34px)] font-medium tracking-[-0.02em]">{f.value}</span>
                ) : (
                  <span className="grid grid-cols-2 items-baseline gap-4">
                    <span className="text-[clamp(22px,2.6vw,34px)] tracking-[-0.02em] text-text-secondary">{elotte}</span>
                    <span className="text-[clamp(22px,2.6vw,34px)] font-medium tracking-[-0.02em]">
                      <span className="sr-only">→ </span>
                      {utana}
                    </span>
                  </span>
                )}
              </Mezo>
            </dd>
          </div>
        ))}
      </dl>
      <p className="m-0 mt-6 font-mono text-[13px] leading-relaxed text-text-muted">
        <Mezo b={blokkId} ut="block/basis">
          {torve(block.basis[locale])}
        </Mezo>
      </p>
      {block.note ? (
        <p className="m-0 mt-4 max-w-[60ch] text-text-secondary leading-relaxed">
          <Mezo b={blokkId} ut="block/note">
            {torve(block.note[locale], (s) => richText(s, locale))}
          </Mezo>
        </p>
      ) : null}
    </PageSection>
  );
}
