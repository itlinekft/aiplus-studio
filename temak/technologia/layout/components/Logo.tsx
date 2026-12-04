import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { legalName, logoSvg, wordmark } from '@/tenant/szomarka';

// A LOGÓ — a „technologia" téma alakjában: egy akcentus-négyzet és a szómárka, félkövér
// sans-ban (a terv fejléce és lábléce). A négyzet a betűmérettel arányos (0,7em), így a
// fejléc (20 px → 14 px), a lábléc és a hibalap ugyanazt az alakot kapja más léptékben.
const sizes = {
  sm: 'text-base',
  md: 'text-xl',
  lg: 'text-4xl',
} as const;

export default function Logo({
  className = '',
  size = 'md',
  // A preset szignatúra-mozdulata (vonal-rajzolás) a témában nincs; a prop a hívók
  // kedvéért marad meg.
  animated: _animated = false,
}: {
  className?: string;
  size?: keyof typeof sizes;
  animated?: boolean;
}) {
  // A bérlő SVG-logója, ha van (studio-packaging 3.3) — <img> + data-URI, így az SVG-ben
  // semmilyen szkript nem fut (a check:tenant B1 mellett a második zár).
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

  return (
    <Link
      href="/"
      className={cn(
        'inline-flex items-center gap-[0.5em] font-semibold tracking-[-0.02em] text-text-primary hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent',
        sizes[size],
        className,
      )}
    >
      <span aria-hidden="true" className="block w-[0.7em] h-[0.7em] bg-accent" />
      <span>
        {wordmark.accent}
        {wordmark.rest}
      </span>
    </Link>
  );
}
