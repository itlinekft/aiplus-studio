import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

// Locale-aware navigation primitives replacing the Astro helpers
// (getLang / stripLangPrefix / buildLangHref / getAlternateLangs). `Link`
// automatically prefixes `/en` for the non-default locale and leaves HU bare,
// so switching preserves the current path (task 3.11).
export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);
