import type { ReactNode } from 'react';

import type { Locale } from '@/i18n/routing';
import { urlFor } from '@/lib/site-map';

// A „TECHNOLOGIA" TÉMA KÖZÖS SZAKASZ-ELEMEI — a terv minden szakasza ugyanígy áll:
//
//   <section> a két föld egyikén (#131210 / #1a1916), felül szegély-vonallal,
//     1240 px-es sáv, a terv függőleges levegőjével
//     mono akcentus-címke: „01" — a sorszámot a `main` CSS-számlálója adja
//     a szakaszcím (`tema-h2`)
//
// A sorszám azért CSS és nem prop: a dokumentum sorrendje dönti el, nem a szerkesztő, és
// egy átrendezett lapon sem csúszik el.

/** Egy szakasz a téma földjén. `alt` = a második föld (#1a1916). */
export function Szakasz({
  id,
  alt = false,
  border = true,
  className = '',
  innerClassName = '',
  children,
}: {
  id?: string;
  alt?: boolean;
  border?: boolean;
  className?: string;
  innerClassName?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={`tema-szakasz relative ${alt ? 'bg-bg-secondary' : 'bg-bg-primary'} ${border ? 'border-t border-border' : ''} ${className}`.trim()}
    >
      <div className={`tema-wrap tema-pad ${innerClassName}`.trim()}>{children}</div>
    </section>
  );
}

/** A szakasz mono címkéje. A sorszám CSS-ből jön; a `children` a „ — " utáni felirat. */
export function Cimke({ children }: { children?: ReactNode }) {
  return <div className="tema-eyebrow">{children ? <>{' — '}{children}</> : null}</div>;
}

/**
 * Egy tartalmi `href` kész URL-lé. Hash-only marad; útvonal + hash esetén a `urlFor()` teszi
 * rá a nyelvi előtagot és a záró perjelet. Külső (`http…`, `mailto:`, `tel:`) érintetlen.
 */
export function hrefFor(target: string, locale: Locale): string {
  if (target.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(target)) return target;
  const [path, hash] = target.split('#');
  return hash ? `${urlFor(path || '/', locale)}#${hash}` : urlFor(path, locale);
}
