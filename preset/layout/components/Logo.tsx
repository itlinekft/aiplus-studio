import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import LineMark from './motion/LineMark';
import { legalName, logoSvg, wordmark } from '@/tenant/szomarka';

const sizes = {
  sm: 'text-xl',
  md: 'text-2xl',
  lg: 'text-4xl',
} as const;

// Ported from Logo.astro. The Astro version computed the home href from the URL
// prefix; next-intl <Link href="/"> resolves to `/` (HU) or `/en/` (EN) itself.
export default function Logo({
  className = '',
  size = 'md',
  animated = false,
}: {
  className?: string;
  size?: keyof typeof sizes;
  /** A szignatúra-mozdulat: a vonal kirajzolja a szót, fordul, aláhúz.
   *  A keret itt a SZÓ szélessége (`frame="tight"`) — a fejléc-léptékű
   *  példány a HeaderRule, a kártya-léptékű a `size="sm"`.
   *  Lásd a mozgás-tézis (docs/knowledge/) → anchors[primitive: "wordmark"] */
  animated?: boolean;
}) {
  // A bérlő SVG-logója, ha van (studio-packaging 3.3). A szöveg-logó mozdulata nem fut rajta:
  // a LineMark a szó szélességét és a betű-alapvonalat méri, egy rajzolt logónak egyik sincs.
  // ⚠ <img> + data-URI, nem beágyazott SVG: képként betöltve az SVG-ben semmilyen szkript nem fut,
  // a leíró-kapu (check:tenant B1) mellett ez a második zár. Inline stílus, nem Tailwind-osztály —
  // egy új osztály a szöveg-logós bérlőknél is bekerülne a közös CSS-be (mérve: check:azonossag).
  if (logoSvg) {
    return (
      <Link href="/" className={cn('inline-flex items-center', sizes[size], className)}>
        <img
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(logoSvg)}`}
          alt={legalName}
          style={{ height: '1em', width: 'auto' }}
        />
      </Link>
    );
  }

  const word = (
    <Link href="/" className={cn('font-mono font-bold tracking-tight', sizes[size], className)}>
      {/* A brief §3 szerepkiosztása, 2026-08-19-én cserélve:
          IT = AKCENTUS (a piros, ami mozog: a vonal, a fej, a kiemelés)
          line = TINTA (amit a vonal már lerakott: a kész, olvasható szöveg)
          Eddig fordítva volt, és emiatt a logó mást mondott, mint a kártyák. */}
      <span className="text-accent">{wordmark.accent}</span>
      <span className="text-text-primary">{wordmark.rest}</span>
    </Link>
  );

  if (!animated) return word;

  return (
    <LineMark
      frame="tight"
      timing="load"
      size={size === 'lg' ? 'md' : 'sm'}
      rule="external"
    >
      {word}
    </LineMark>
  );
}
