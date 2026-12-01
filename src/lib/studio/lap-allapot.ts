/**
 * A LAP KÉT TENGELYE A FELÜLETEN — `page-draft-layer` 3.2, 3.4 · spec „A lap-állapot és a
 * dokumentum-változat két külön tengely".
 *
 *   LAP-ÁLLAPOT (a publikált dokumentum `publishAt`-ja): él · nem él · ütemezett · nincs publikált
 *   VÁLTOZAT (a szerkesztés rétegei):  mentetlen (ez a gép) · mentett, nem közzétett · közzétett
 *
 * ⚠ A kettő FÜGGETLEN, és a felület mindkettőt kimondja. Egy élő lapot, amelynek draftja van,
 * a felület NEM nevez draftnak: a lap él, és van publikálatlan változása.
 *
 * ⚠ TISZTA MODUL: a Studio szerver-oldala, a kliens-sáv és a selftest ugyanezt hívja.
 */
import type { PageDocument } from '../blocks/block-model.ts';
import { isPublished } from '../blocks/block-model.ts';

export type LapAllapot = 'el' | 'nem-el' | 'utemezett' | 'nincs-publikalt';
export type ValtozatAllapot = 'mentetlen' | 'mentett-nem-kozzetett' | 'kozzetett';


/** A PUBLIKÁLT dokumentum állapota. `null` = a lapnak csak draftja van. */
export function lapAllapot(publikalt: PageDocument | null, now: Date = new Date()): LapAllapot {
  if (publikalt === null) return 'nincs-publikalt';
  if (isPublished(publikalt, now)) return 'el';
  return publikalt.publishAt === null ? 'nem-el' : 'utemezett';
}

/** A három változat-állapot: a mentetlen munka ELŐZI a mentett draftot — az a frissebb. */
export function valtozatAllapot(a: { mentetlen: boolean; draftVan: boolean }): ValtozatAllapot {
  if (a.mentetlen) return 'mentetlen';
  return a.draftVan ? 'mentett-nem-kozzetett' : 'kozzetett';
}
