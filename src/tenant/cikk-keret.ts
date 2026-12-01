/**
 * The tenant's article frame (rendered by `berlo:init`). An empty value hides its part of the article page; fill it
 * with the tenant's real text. The empty list is typed, since `satisfies` keeps a bare `[]` as `never[]`.
 */
import type { BerloCikkKeret } from '@/lib/tenant-szerzodes';

export const cikkKeret = {
  // A cikkek nyelve (D16): alapból a bérlő alapnyelve.
  nyelv: "hu",
  felsoLinkek: [{ href: '/', cimke: "pelda.hu" }],
  fejlecMarka: { nev: "Példa", url: "https://www.pelda.hu/" },
  kapcsolodo: { cim: '', linkek: [] as BerloCikkKeret['kapcsolodo']['linkek'] },
  kolofon: {
    szerzo: { nev: "Példa Admin", url: "https://www.pelda.hu/" },
    ceg: { nev: "Példa Kft.", url: "https://www.pelda.hu/" },
    cegLeiras: '',
    visszajelzes: "info@pelda.hu",
  },
} satisfies BerloCikkKeret;
