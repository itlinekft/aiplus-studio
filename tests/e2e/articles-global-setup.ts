import { cikkDokumentumok, cikkUt } from './helpers/articles.ts';
import { TAR_KLON } from './helpers/berlo.ts';

/**
 * ELŐFELTÉTEL-PRÓBA A CIKK-E2E ELŐTT — `studio-native-articles` 6.2.
 *
 * Ugyanaz a minta, mint az `mcp-global-setup.ts`-nél, MÁS előfeltétellel. A tanulság
 * forrása ugyanaz: a strukturális referencia e2e-szabálya, ahol MÉRVE 29 hamis piros
 * keletkezett abból, hogy a suite egy alkalmatlan, már futó szervert vett át némán.
 *
 * ## ⚠⚠ AMIT ITT MEG KELL ELŐZNI: a 404, ami a LAPRA mutat, holott a SORREND hibás
 *
 * A cikk-route SSG, és a `generateStaticParams` a TÁRBÓL olvas, BUILD IDŐBEN. Egy build,
 * ami a dokumentumok feltöltése ELŐTT futott, üres listát kapott — és a hat cikk 404
 * marad, akkor is, ha a tár azóta rendben van. Mérve 2026-09-25: 25 percnyi 404 a deven,
 * mind a hat cikkre.
 *
 * ⚠ Enélkül a próba nélkül a suite MINDEN tesztje pirosodna, és a piros a renderelésre
 * mutatna. Egy próbakérés, egy nevesített bukás, a kilábalás megnevezésével.
 *
 * ⚠ **NEM indít szervert és nem ír sehova.** A cikk-felület csak olvas; ez a setup is.
 */

const BASE_URL = process.env.ARTICLES_E2E_URL ?? 'http://localhost:3000';

function bukas(cim: string, miert: string, mitTegyek: string): never {
  throw new Error(
    `\n\n⛔ CIKK-E2E ELŐFELTÉTEL: ${cim}\n` +
      `   cél: ${BASE_URL}\n` +
      `   ok:  ${miert}\n` +
      `   tedd: ${mitTegyek}\n\n` +
      '   ⚠ Ez NEM a cikk-lap hibája — a mérés előfeltétele sérült.\n',
  );
}

export default async function globalSetup(): Promise<void> {
  const dokumentumok = cikkDokumentumok();
  if (dokumentumok.length === 0) {
    bukas(
      'a repó tükrében egyetlen cikk-dokumentum sincs',
      'a `content/articles/` üres, tehát a suite-nak nincs mit mérnie — és az ÜRES ' +
        'halmaz nem zöld.',
      'npm run content:sync (a tárból), majd: npm run check:content-mirror',
    );
  }

  const elso = dokumentumok[0].slug;
  let valasz: Response;
  try {
    valasz = await fetch(`${BASE_URL}${cikkUt(elso)}`, { redirect: 'follow' });
  } catch (err) {
    bukas(
      'a példány nem érhető el',
      (err as Error).message,
      `Indíts példányt, és mutass rá:\n` +
        '        npx next start -p 3200\n' +
        '        ARTICLES_E2E_URL=http://localhost:3200 npm run test:e2e:articles',
    );
  }

  if (valasz.status === 404) {
    bukas(
      `a(z) ${cikkUt(elso)} 404`,
      'a lap SSG, és a listája BUILD IDŐBEN áll elő a tárból. Ha a build a dokumentumok ' +
        'feltöltése ELŐTT futott, a lap SOSEM állt elő — a tár utólagos feltöltése ezen ' +
        'NEM segít, mert a revalidáció nem tud létrehozni nem létező lapot.',
      `(1) tár: git -C ${TAR_KLON} push origin main\n` +
        '         (2) és csak UTÁNA: új build. ⚠ Lokálisan ez a hiba NEM látszik — ott az\n' +
        '             alapértelmezett backend a repó content/ TÜKRÉT olvassa.',
    );
  }

  if (valasz.status !== 200) {
    bukas(
      `a(z) ${cikkUt(elso)} HTTP ${valasz.status}`,
      'a cikk-lapnak 200-zal kell felelnie; enélkül minden további mérés a hibát ismételné.',
      'Nézd meg a példány logját — a tár-olvasás dobhatott (l. `article-read.ts`).',
    );
  }
}
