#!/usr/bin/env node
// A KÓDBELI ROUTE-OK LISTÁJA — `studio-page-create` 1.1.
//
// A `[locale]/[...rest]` a legalacsonyabb elsőbbségű route: egy tárbeli lap, aminek az útja egy
// kódbeli route-éval egyezik, NÉMÁN árnyékban marad. A `check:pages` ezt a fán méri; a Studio
// lap-létrehozása viszont FUTÁSIDŐBEN dönt, ahol a `src/app` fa nincs a lemezen. Ezért a lista
// generált, commitolt fájl, és a `check:pages` bukik, ha elavult.
//
// ⚠ Két halmaz, mert két külön árnyékolás van:
//   · `statikus` — pontos út (`/kapcsolat` → `src/app/[locale]/kapcsolat/page.tsx`);
//   · `dinamikusElotagok` — egy dinamikus gyerek szegmens a szülő alatt MINDENT elnyel
//     (`/kamara` → `kamara/[slug]`): a `/kamara/x` tár-lap is árnyékban maradna.
//
//   npm run pages:utak      # újragenerálja a fájlt
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const APP = join(ROOT, 'src', 'app', '[locale]');
export const KIMENET = join(ROOT, 'src', 'lib', 'pages', 'statikus-utak.generated.json');

/** A fa bejárása: statikus utak és dinamikus-gyerekes előtagok, rendezve. */
export function kodbeliUtak(dir = APP) {
  const statikus = new Set();
  const dinamikus = new Set();
  const bejar = (d, ut) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (!e.isDirectory()) {
        if (e.name === 'page.tsx' && ut !== '') statikus.add(ut);
        continue;
      }
      if (e.name.startsWith('[')) {
        // A gyökér `[...rest]` maga a tár-route — az nem árnyékol, az a tár.
        if (ut !== '') dinamikus.add(ut);
        continue;
      }
      // A csoport (`(studio)`) az út része nem.
      bejar(join(d, e.name), e.name.startsWith('(') ? ut : `${ut}/${e.name}`);
    }
  };
  bejar(dir, '');
  return { statikus: [...statikus].sort(), dinamikusElotagok: [...dinamikus].sort() };
}

export const sorosit = (utak) => `${JSON.stringify(utak, null, 2)}\n`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const utak = kodbeliUtak();
  writeFileSync(KIMENET, sorosit(utak));
  console.log(
    `[pages:utak] INFO ${utak.statikus.length} statikus út, ${utak.dinamikusElotagok.length} dinamikus előtag → ${KIMENET}`,
  );
}
