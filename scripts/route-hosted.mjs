// A KÓD-ROUTE ÁLTAL RENDERELT DOKUMENTUMOK TÁBLÁJA — a `.mjs` kapuknak (`content-pages-wave3` 3.1).
//
// A tábla EGY helyen él: `src/lib/blocks/document-key.ts` `ROUTE_HOSTED`. A sima `node`-dal futó
// kapuk a `.ts`-t nem importálhatják, ezért SZÖVEGKÉNT olvassák ki — és üres eredményre DOBNAK,
// mert egy át nem nevezett minta különben néma üres halmazt adna (és a kivétel eltűnne).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function routeHosted(root) {
  const src = readFileSync(join(root, 'src/lib/blocks/document-key.ts'), 'utf8');
  const body = /export const ROUTE_HOSTED[^{]*\{([^}]*)\}/.exec(src)?.[1];
  const entries = [...(body ?? '').matchAll(/^\s*'?([\w-]+)'?:\s*'([^']+)',/gm)].map((m) => [m[1], m[2]]);
  if (entries.length === 0) {
    throw new Error('[route-hosted] a ROUTE_HOSTED tábla nem olvasható ki a document-key.ts-ből — a minta elavult.');
  }
  return new Map(entries);
}
