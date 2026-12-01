/** A bérlő `llms.txt`-többlete: a lap-táblán kívüli lapok. Az alap-bérlőnek nincs ilyen. */
import type { BerloLlms, LlmsLap } from '@/lib/tenant-szerzodes';

export const llms = {
  // ⚠ Kimondott típus: a `satisfies` az üres tömböt `never[]`-nek hagyná, és a mag ráépülő
  // olvasása nem fordulna le.
  tobbletLapok: (_locale): readonly LlmsLap[] => [],
} satisfies BerloLlms;
