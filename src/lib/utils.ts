import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** shadcn/ui class-name merge helper — clsx for conditionals, tailwind-merge to
 * resolve conflicting Tailwind utilities. The primitive layer (components/ui/*)
 * and our ported components share it. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
