import { cn } from '@/lib/utils';

// A LineMark — a „technologia" témában LAPOS.
//
// A preset szignatúra-mozdulata (a vonal kirajzolja a szót, 90°-ban fordul, aláfekszik) a
// témában nincs: a terv címei sík szövegek, a tagolást a mono címke és a szegély-vonal adja.
// Az API változatlan, hogy a maradék hívók (Difference, MaterialsCard …) fordítás nélkül
// maradjanak; a komponens a kért elemet rendereli a kapott osztályokkal.
//
// Az LCP-jelölés (`data-lcp`, `data-still`) megmarad: az állítás, nem díszítés.

export type LineMarkProps = {
  children: React.ReactNode;
  frame?: 'tight' | 'fill' | 'card';
  timing?: 'load' | 'scroll' | 'none';
  size?: 'md' | 'sm';
  lcp?: boolean;
  still?: boolean;
  rule?: 'own' | 'external';
  wrap?: boolean;
  measure?: string;
  seq?: number;
  className?: string;
  as?: 'span' | 'h1' | 'h2' | 'h3' | 'p';
};

export default function LineMark({
  children,
  lcp = false,
  still = false,
  className = '',
  as: Tag = 'span',
  measure,
}: LineMarkProps) {
  return (
    <Tag
      className={cn('m-0 font-medium tracking-[-0.02em] text-balance', className)}
      style={measure ? { maxWidth: measure } : undefined}
      {...(lcp ? { 'data-lcp': '' } : {})}
      {...(lcp || still ? { 'data-still': '' } : {})}
    >
      {children}
    </Tag>
  );
}
