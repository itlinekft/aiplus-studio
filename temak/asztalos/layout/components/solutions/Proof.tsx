import type { Locale } from '@/i18n/routing';
import type { ProofBlock } from '@/lib/blocks/types';
import PageSection, { SECTION_TITLE } from '@/tenant/layout/components/PageSection';
import { richText } from './richText';
import { Mezo, torve } from '@/tenant/layout/components/blocks/Mezo';

// Measured proof on the page that ranks for it (search-content: "Proof on the
// page that ranks for it"). The numbers are plain text — no counter, no
// aria-only value (search-content: "Numbers are text") — and the basis line is
// not optional: a figure without what, where and when it was measured does not
// go out (site-rebuild tasks 346-352).
//
// ⚠ Content-dedup: a figure may stand in at most two sections of the site. The
// data modules pick figures with that in mind; see the note beside each block.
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
  return (
    <PageSection alt={alt} title={
        <h2 className={SECTION_TITLE}>
          <Mezo b={blokkId} ut="block/heading">
            {torve(block.heading[locale])}
          </Mezo>
        </h2>
      }
    >
      <dl className="mt-6 lg:mt-0 grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-8">
        {block.figures.map((f, i) => (
          // DOM order is term → value (what a <dl> means); `flex-col-reverse`
          // only paints the number on top, and `justify-end` (= TOP in a reversed column) keeps
          // numbers and labels on one line when one label wraps longer. No sr-only copy of the label: that
          // would be the hidden duplicate text lathatosag-strategia §3.3 warns of.
          <div key={f.value} className="flex flex-col-reverse justify-end border-b border-border pb-4">
            <dt className="mt-2 text-sm text-text-secondary leading-snug">
              <Mezo b={blokkId} ut={`block/figures/${i}/label`}>
                {torve(f.label[locale])}
              </Mezo>
            </dt>
            <dd className="font-mono text-4xl font-bold tabular-nums">
              <Mezo b={blokkId} ut={`block/figures/${i}/value`}>
                {f.value}
              </Mezo>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 text-sm text-text-muted leading-relaxed">
        <Mezo b={blokkId} ut="block/basis">
          {torve(block.basis[locale])}
        </Mezo>
      </p>
      {block.note ? (
        <p className="mt-4 text-text-secondary leading-relaxed">
          <Mezo b={blokkId} ut="block/note">
            {torve(block.note[locale], (s) => richText(s, locale))}
          </Mezo>
        </p>
      ) : null}
    </PageSection>
  );
}
