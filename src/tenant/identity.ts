/** A bérlő azonossága (renderelve: `berlo:init`). A mezők jelentése: `src/lib/tenant-szerzodes.ts`. */
import { defaultLocale, locales } from './nyelvek.ts';
import { legalName, logoSvg, wordmark } from './szomarka.ts';

export const azonossag = {
  id: "pelda",
  displayName: "Példa",
  nevelo: "a",
  nevRol: "Példáról",
  nevOn: "Példán",
  legalName,
  wordmark,
  logoSvg,
  siteUrl: "https://www.pelda.hu",
  locales,
  defaultLocale,
  titleSuffix: " | Példa",
} as const;
