import type { Locale } from '@/i18n/routing';
import type { BranchFigure as BranchFigureData } from '@/lib/blocks/types';
import BeforeAfter from '@/tenant/layout/components/figures/BeforeAfter';
import type { GlyphName } from '@/components/glyphs/Glyphs';

// The localized data → the figure's plain props. One place, so the five solution
// pages render the before/after figure the same way.

const LEGEND = {
  hu: { manual: 'kézi lépés', struck: 'ami megszűnik' },
  en: { manual: 'a manual step', struck: 'what goes away' },
};

export default function BranchFigure({
  data,
  locale,
  className,
  blokkId,
}: {
  data: BranchFigureData;
  locale: Locale;
  className?: string;
  /** `studio-preview-editing`: a feliratok horgonya. */
  blokkId?: string;
}) {
  return (
    <BeforeAfter
      alt={data.alt[locale]}
      caption={data.caption?.[locale]}
      legend={LEGEND[locale]}
      className={className}
      blokkId={blokkId}
      rows={data.rows.map((row) => ({
        name: row.name[locale],
        nodes: row.nodes.map((n) => ({
          glyph: n.glyph as GlyphName | GlyphName[],
          label: n.label[locale],
          struck: n.struck,
          strong: n.strong,
        })),
        links: row.links.map((l) => ({
          none: l.none,
          manual: l.manual,
          by: l.by as GlyphName | undefined,
          label: l.label?.[locale],
        })),
      }))}
    />
  );
}
