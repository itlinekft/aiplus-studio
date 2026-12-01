/** A bérlő app-belépője: a nyilvános katalógus (MCP, `llms.txt`). Renderelve: `berlo:init`. */
import type { BerloApp, KatalogusAdat } from '@/lib/tenant-szerzodes';
import { szukit } from '@/lib/blocks/types';

export const berloApp = {
  katalogus: {
    llmsIntro: szukit({ hu: 'MINTA: egy mondat arról, mit csinál a cég.', en: 'SAMPLE: one sentence on what the company does.' }),
    llmsServices: [szukit({ hu: 'MINTA: szolgáltatás', en: 'SAMPLE: service' })],
    // ⚠ Kimondott típus az üres tömbökön (a `satisfies` különben `never[]`-t hagyna).
    llmsAssistantNotes: [] as KatalogusAdat['llmsAssistantNotes'],
    services: [
      {
        id: 'minta',
        title: szukit({ hu: 'MINTA: szolgáltatás', en: 'SAMPLE: service' }),
        description: szukit({ hu: 'MINTA: a szolgáltatás leírása.', en: 'SAMPLE: what the service is.' }),
      },
    ],
    solutionBranchCards: [
      {
        path: '/szolgaltatasok/minta',
        name: szukit({ hu: 'MINTA: szolgáltatás', en: 'SAMPLE: service' }),
        summary: szukit({ hu: 'MINTA: egy mondat.', en: 'SAMPLE: one sentence.' }),
      },
    ],
    techEcosystem: [] as KatalogusAdat['techEcosystem'],
  },
} satisfies BerloApp;
