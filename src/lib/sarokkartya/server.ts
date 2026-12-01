/**
 * A szerver-oldali burok: a tiszta feloldó (`resolve.ts`) a valódi tárral és a publikáltság-olvasással.
 * A lap-renderelők (`SarokkartyaHely`) és a Studio-állapot hívja.
 */
import { contentStore } from '../content-store/server.ts';
import { readPublishedDocument } from '../blocks/read.ts';

import { readBeallitas, readKartya } from './read.ts';
import { resolveSarokkartya, type Feloldas } from './resolve.ts';

export function feloldLapKartyat(mezo: string | null | undefined, lapUt: string, nyelv: string): Promise<Feloldas> {
  const { store } = contentStore();
  return resolveSarokkartya(mezo, lapUt, {
    alap: async () => (await readBeallitas(store)).alap,
    kartya: (kulcs) => readKartya(store, kulcs, nyelv),
    publikalt: async (tarUt) => (await readPublishedDocument(tarUt, nyelv)) !== null,
  });
}
