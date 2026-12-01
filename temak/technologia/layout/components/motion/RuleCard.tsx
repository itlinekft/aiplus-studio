import { cn } from '@/lib/utils';
import LineMark from './LineMark';

// A RuleCard — a „technologia" témában: a kártya fölött egy szegély-vonal, alatta a cím és
// a tartalom (a terv idősorának és lépéssorának sora). A preset rajzoló vonala nincs.
// Az API változatlan.

export type RuleCardProps = {
  title: React.ReactNode;
  children: React.ReactNode;
  as?: 'h2' | 'h3' | 'p' | 'span';
  seq?: number;
  timing?: 'scroll' | 'none';
  wrap?: boolean;
  id?: string;
  className?: string;
  titleClassName?: string;
};

export default function RuleCard({
  title,
  children,
  as = 'h3',
  id,
  className = '',
  titleClassName = '',
}: RuleCardProps) {
  return (
    <div className={cn('border-t border-border pt-5', className)} id={id}>
      <LineMark as={as} className={cn('mb-3 block', titleClassName)}>
        {title}
      </LineMark>
      {children}
    </div>
  );
}
