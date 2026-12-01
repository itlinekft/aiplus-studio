/**
 * THE AI-READINESS CHECKLIST, AS THE STUDIO SHOWS IT — `kereshetoseg-mag` D6. Pure: the score's result in, one row
 * per check out, with one Hungarian sentence for the PERSON about what to do. The agent's `javitas` texts name tools
 * and fields; these name the Studio's tabs. No new scoring: the rows only restate `aiKeszultseg()`.
 *
 * ⚠ Imports RELATIVE with extensions: `node --test` loads it.
 */
import type { AiEredmeny } from './pontozas.ts';
import { vonalSzoveg } from '../studio/sajat-vonal.ts';

export type StudioSorAllapot = 'rendben' | 'hibas' | 'nem-merheto';

export type StudioSor = {
  readonly kod: string;
  readonly cim: string;
  readonly allapot: StudioSorAllapot;
  readonly teendo: string;
};

/** What the person can do when a check fails — one sentence each, in the Studio's words. */
export const TEENDO: Readonly<Record<string, string>> = {
  'seo-meta': 'Nyisd meg a jelzett lapot, és a SEO fülön írj neki címet meg rövid leírást, aztán publikáld.',
  sitemap: 'Egy menüpont olyan lapra mutat, amely nem létezik vagy rejtett. Igazítsd a menüt a Menü fülön, vagy élesítsd a lapot.',
  'llms-txt': 'A kimaradt lapnak vagy cikknek adj címet és leírást. Ha a cég rövid leírása hiányzik, azt a Cégadatok fülön pótolhatod.',
  'nyelvi-par': 'Van lap, amely csak az egyik nyelven látható. Kérd meg a Claude-ot, hogy készítse el a másik nyelvi változatot, utána élesítsd.',
  'jsonld-szervezet': 'A cég elérhetősége hiányzik a gépi cégadatokból. A telefonszámot vagy az e-mail címet a Cégadatok fülön adhatod meg.',
  'jsonld-sameas':
    'A Cégadatok fülön add meg a cég saját profiljait, például a Google Cégprofil linkjét vagy a Facebook-oldalt, hogy a keresők az oldalhoz kössék őket.',
  'jsonld-cikk': 'Az egyik publikált cikknek nincs címe vagy összefoglalója. A Tartalmak fülön, a cikk szerkesztőjében pótolhatod.',
  'tiszta-szoveg': 'Valamelyik szövegben láthatatlan vezérlőkarakter maradt. Kérd meg a Claude-ot, hogy keresse meg és törölje.',
  // studio-self-host-mode D8: on the own line the code is the person's
  get robots() {
    return vonalSzoveg(
      'Amíg az oldal épül, ez várható, mert a sitemapet csak élesítés után adjuk meg a keresőknek. Élő oldalon szólj az üzemeltetőnek, mert ez a kódban javítható.',
      'robotsOwn',
    );
  },
  'minta-gepi-felulet': 'Néhány cégadat még a sablon mintaszövege. Írd át a cég saját szavaival a Cégadatok fülön, a kezdőlap címét pedig a SEO fülön.',
  'jsonld-ervenyes':
    'A keresőknek szóló rejtett cégadatokban vagy a gyakori kérdések között hiányzik valami, például egy válasz szövege vagy a székhely irányítószáma. Kérd meg a Claude-ot, hogy mutassa meg, melyik az, és pótold.',
};

/**
 * The row titles the PERSON reads. The scorer's `label` names the machine surfaces (JSON-LD, sitemap, llms.txt), which
 * suits the agent and the MCP audit, but not a small-business editor (rehearsal on a Windows test machine, 2026-11-06). Same check, plain
 * words; a code missing here falls back to the scorer's label.
 */
export const CIM: Readonly<Record<string, string>> = {
  'seo-meta': 'Minden látható lapnak van a keresőknek szóló címe és rövid leírása',
  sitemap: 'A keresők minden menüpont lapját megtalálják',
  'llms-txt': 'Az AI-asszisztenseknek szóló laplista minden lapot és cikket leírással sorol',
  'nyelvi-par': 'Minden látható lap minden nyelven elérhető',
  'jsonld-szervezet': 'A keresőknek szóló cégadatokban ott a név, a webcím, a logó és egy elérhetőség',
  'jsonld-sameas': 'A keresőknek szóló cégadatok felsorolják a cég saját profiljait',
  'jsonld-cikk': 'Minden publikált cikk gépi adataiban ott a cím és az összefoglaló',
  'tiszta-szoveg': 'A keresőknek szóló szövegekben nincs láthatatlan vezérlőkarakter',
  robots: 'Az oldal beengedi a keresőket, és megmutatja nekik a lapok listáját',
  'minta-gepi-felulet': 'A keresőknek szóló adatokban nem maradt sablonszöveg',
  'jsonld-ervenyes': 'A keresőknek szóló cégadatok hibátlanok a Google szabályai szerint',
};

/** Used for a check the map does not know yet (a newer scorer): the person is pointed at their Claude, never left blank. */
const ALTALANOS = 'Kérd meg a Claude-ot, hogy futtassa az AI-készültség ellenőrzését: megmondja, mit kell javítani.';

export function studioSorok(e: AiEredmeny): StudioSor[] {
  return e.checks.map((c) => ({
    kod: c.code,
    cim: CIM[c.code] ?? c.label,
    allapot: !c.applicable ? 'nem-merheto' : c.passed ? 'rendben' : 'hibas',
    teendo: c.applicable && !c.passed ? (TEENDO[c.code] ?? ALTALANOS) : '',
  }));
}
