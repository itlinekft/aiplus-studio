import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { legalName, logoSvg, wordmark } from '@/tenant/szomarka';

// A szómárka a téma alakjában (asztalos-terv fejléce): a név Newsreaderben, utána — ha a
// szómárka második fele külön szó — kicsi, verzál, ritkított alcím („Fenyves ASZTALOSMŰHELY").
//
// ⚠ A szómárka két fele bérlő-adat (`szomarka.ts`): az `accent` és a `rest`. Ha a `rest`
// szóközzel kezdődik, külön szó — az lesz az alcím; ha nem (a minta-bérlő „Pél"+„da"-ja), a
// két fél EGY szó, és egyben, Newsreaderben áll. Így a téma bármely szómárkán helyes.
//
// Az `animated` prop a preset szignatúra-mozdulatáé volt; a téma nem rajzol, a prop a hívók
// kedvéért marad.

const sizes = {
  sm: { name: 'text-[22px]', sub: 'text-[12px]' },
  md: { name: 'text-[26px]', sub: 'text-[13px]' },
  lg: { name: 'text-4xl', sub: 'text-sm' },
} as const;

export default function Logo({
  className = '',
  size = 'md',
  tone = 'ink',
}: {
  className?: string;
  size?: keyof typeof sizes;
  /** A preset mozdulat-kapcsolója — a témában hatástalan. */
  animated?: boolean;
  /** `light`: sötét alapon (lábléc). */
  tone?: 'ink' | 'light';
}) {
  if (logoSvg) {
    return (
      <Link href="/" className={cn('inline-flex items-center', sizes[size].name, className)}>
        <img
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(logoSvg)}`}
          alt={legalName}
          style={{ height: '1em', width: 'auto' }}
        />
      </Link>
    );
  }

  const kulonSzo = /^\s/.test(wordmark.rest);
  const nameColor = tone === 'light' ? 'text-[var(--color-on-dark-strong)]' : 'text-text-primary';
  const subColor = tone === 'light' ? 'text-[var(--color-on-dark-muted)]' : 'text-text-muted';

  return (
    <Link
      href="/"
      className={cn('inline-flex flex-wrap items-baseline gap-x-2.5 no-underline', nameColor, className)}
    >
      <span
        className={cn('font-medium tracking-[-0.01em] leading-none', sizes[size].name)}
        style={{ fontFamily: 'var(--font-display)' }}
      >
        {kulonSzo ? wordmark.accent : `${wordmark.accent}${wordmark.rest}`}
      </span>
      {kulonSzo ? (
        <span className={cn('uppercase tracking-[0.14em]', sizes[size].sub, subColor)}>{wordmark.rest.trim()}</span>
      ) : null}
    </Link>
  );
}
