/**
 * A TÁROLT DESIGN VISSZAKÉRÉSE — `design-upload` D3 (döntés: a design visszakérhető).
 *
 * Egy új beszélgetés ott folytatja a designt, ahol az előző abbahagyta: a `get_design` a tárolt verziót adja vissza.
 *
 * - **Csak szöveg, kerettel.** Verzió nélkül a lista. Verzióval a `DESIGN.md`, az `ATADAS.md` és a lapok (`*.dc.html`),
 *   összesen legfeljebb 200 KB szöveg; ami ezen túl van, az úttal listázva, és a `files` argumentum kéri le.
 * - **A kép soha nem megy soron belül:** úttal és mérettel listázva, a bájtja a repóban marad.
 * - Csak olvas, és nincs kapuzva (7. elv): a meglévő design mindig olvasható.
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { mcpNext, mcpParam } from './mcp-copy.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';

import type { ContentStore } from '../content-store/contract.ts';
import { DESIGN_GYOKER, designManifest, designVerziok, manifestForma, type DesignForma } from './design-feltoltes.ts';

const CIMKE = '[studio/design]';

/** A visszaadott szöveg felső határa egy hívásban (design D3). */
export const DESIGN_SZOVEG_KERET = 200 * 1024;

export const GetDesignSchema = {
  version: z.number().int().positive().optional().describe(mcpParam('get_design', 'version')),
  files: z
    .array(z.string().min(1))
    .max(50)
    .optional()
    .describe(mcpParam('get_design', 'files')),
};

const KEP_RE = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?)$/i;
const SZOVEG_RE = /\.(html?|css|m?js|json|md|txt|xml|ya?ml)$/i;

export type DesignFajlFajta = 'szoveg' | 'kep' | 'egyeb';
const fajta = (ut: string): DesignFajlFajta => (KEP_RE.test(ut) ? 'kep' : SZOVEG_RE.test(ut) ? 'szoveg' : 'egyeb');

export type DesignOlvasasHibaKod = 'no_such_version' | 'no_such_file' | 'not_text';

export const DESIGN_OLVASAS_UZENETEK: Readonly<Record<DesignOlvasasHibaKod, { readonly nextStep: string }>> = {
  no_such_version: {
    get nextStep() {
      return mcpNext('designRead.noSuchVersion');
    },
  },
  no_such_file: {
    get nextStep() {
      return mcpNext('designRead.noSuchFile');
    },
  },
  not_text: {
    get nextStep() {
      return mcpNext('designRead.notText');
    },
  },
};

export type DesignOlvasasHiba = { ok: false; error: DesignOlvasasHibaKod; message: string; nextStep: string; fajl?: string };
const OLVASAS_KULCS: Record<DesignOlvasasHibaKod, string> = {
  no_such_version: 'mcp.designRead.noSuchVersion',
  no_such_file: 'mcp.designRead.noSuchFile',
  not_text: 'mcp.designRead.notText',
};
const hiba = (error: DesignOlvasasHibaKod, fajl?: string, lang?: CopyLang): DesignOlvasasHiba => ({
  ok: false,
  error,
  message: resolveCopy(OLVASAS_KULCS[error], {}, lang),
  ...DESIGN_OLVASAS_UZENETEK[error],
  ...(fajl ? { fajl } : {}),
});

/** `forma` (`design-utod` D3): the shape the version came in, `archivum` or `artifact`. */
export type DesignListaElem = { verzio: number; feltoltve: string; forma: DesignForma; fajlok: number; kiserok: string[] };
export type DesignFajlSor = { ut: string; bajt: number; sha256: string; fajta: DesignFajlFajta };
export type DesignTartalom = { ut: string; sha256: string; szoveg: string };

export type DesignOlvasasEredmeny =
  | { ok: true; verziok: DesignListaElem[]; nextStep: string }
  | {
      ok: true;
      verzio: number;
      feltoltve: string;
      szerkeszto: string;
      forma: DesignForma;
      archivum: { sha256: string; bajt: number };
      tartalom: DesignTartalom[];
      /** Szöveg, ami a keretbe már nem fért: a `files` kéri le. */
      kimaradt: string[];
      fajlok: DesignFajlSor[];
      nextStep: string;
    }
  | DesignOlvasasHiba;

/**
 * A verzió mappájához viszonyított utak sorrendje az alap-válaszban: a külön küldött kísérők, aztán az archívum
 * felső szintű `.md` fájljai, aztán a lapok ábécében. Mérve 2026-10-26 egy valódi exporton: a Claude Design a
 * `DESIGN.md`-t és az átadási jegyzetet magába az archívumba teszi, a zip gyökerébe. An artifact's `canvas.json` (the
 * board list with each board's size, `design-utod` D4) comes right before the pages.
 */
const alapSorrend = (utak: readonly string[]) => {
  const archivum = utak.filter((u) => u.startsWith('archivum/'));
  const felso = (u: string) => {
    const r = u.slice('archivum/'.length).split('/');
    return r.length === 1 || (r.length === 2 && archivum.every((a) => a.split('/')[1] === r[0]));
  };
  return [
    ...['DESIGN.md', 'ATADAS.md'].filter((u) => utak.includes(u)),
    ...archivum.filter((u) => u.endsWith('.md') && felso(u)).sort(),
    ...archivum.filter((u) => u.endsWith('/canvas.json') && felso(u)),
    ...archivum.filter((u) => u.endsWith('.dc.html')).sort(),
  ];
};

export async function designOlvas(
  store: ContentStore,
  be: { readonly version?: number; readonly files?: readonly string[] } = {},
  lang?: CopyLang,
): Promise<DesignOlvasasEredmeny> {
  const verziok = await designVerziok(store);
  if (be.version === undefined) {
    const lista: DesignListaElem[] = [];
    for (const v of verziok) {
      const m = await designManifest(store, v);
      if (m === null) {
        console.warn(`${CIMKE} v${v}: a manifest nem olvasható, kihagyva a listából`);
        continue;
      }
      lista.push({ verzio: v, feltoltve: m.feltoltve, forma: manifestForma(m), fajlok: m.fajlok.length, kiserok: m.kiserok });
    }
    return {
      ok: true,
      verziok: lista,
      nextStep:
        lista.length === 0 ? mcpNext('designRead.none') : mcpNext('designRead.latest', { version: lista.at(-1)!.verzio }),
    };
  }

  const m = verziok.includes(be.version) ? await designManifest(store, be.version) : null;
  if (m === null) return hiba('no_such_version', undefined, lang);
  const alap = `${DESIGN_GYOKER}/v${m.verzio}`;
  const fajlok: DesignFajlSor[] = [
    ...m.kiserok.map((k) => ({ ut: k, bajt: -1, sha256: '', fajta: 'szoveg' as const })),
    ...m.fajlok.map((f) => ({ ut: `archivum/${f.ut}`, bajt: f.bajt, sha256: f.sha256, fajta: fajta(f.ut) })),
  ];
  const ismert = new Set(fajlok.map((f) => f.ut));

  const kert = be.files === undefined || be.files.length === 0 ? alapSorrend([...ismert]) : [...be.files];
  for (const u of kert) {
    if (!ismert.has(u)) return hiba('no_such_file', u, lang);
    if (fajlok.find((f) => f.ut === u)!.fajta !== 'szoveg') return hiba('not_text', u, lang);
  }

  const tartalom: DesignTartalom[] = [];
  const kimaradt: string[] = [];
  let osszes = 0;
  for (const u of kert) {
    const d = await store.read(`${alap}/${u}`);
    if (d === null) {
      console.warn(`${CIMKE} v${m.verzio}: a manifestben szereplő ${u} hiányzik a tárból`);
      kimaradt.push(u);
      continue;
    }
    if (osszes + d.bytes.byteLength > DESIGN_SZOVEG_KERET) {
      kimaradt.push(u);
      continue;
    }
    osszes += d.bytes.byteLength;
    const sha256 = createHash('sha256').update(d.bytes).digest('hex');
    tartalom.push({ ut: u, sha256, szoveg: new TextDecoder().decode(d.bytes) });
    const sor = fajlok.find((f) => f.ut === u)!;
    if (sor.bajt < 0) Object.assign(sor, { bajt: d.bytes.byteLength, sha256 });
  }
  console.info(`${CIMKE} get_design v${m.verzio}: ${tartalom.length} fájl, ${osszes} bájt, ${kimaradt.length} kimaradt`);

  return {
    ok: true,
    verzio: m.verzio,
    feltoltve: m.feltoltve,
    szerkeszto: m.szerkeszto,
    forma: manifestForma(m),
    archivum: m.archivum,
    tartalom,
    kimaradt,
    fajlok,
    nextStep:
      kimaradt.length > 0 ? mcpNext('designRead.omitted', { count: kimaradt.length }) : mcpNext('designRead.complete'),
  };
}
