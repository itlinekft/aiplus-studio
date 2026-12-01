/**
 * A DESIGN MADE AS A „DESIGN" ARTIFACT IN CLAUDE — `design-utod` D1, D2.
 *
 * The standalone Claude Design closes on 2026-12-14; new designs are artifacts (`docs/beta/design-utod-meres.md`). The
 * artboards are the same `.dc.html`, but the layout differs: everything sits under `project/`, the board list is
 * `project/canvas.json`, an installed design system is copied to `project/ds/<folder>/`, and images and fonts are
 * asset uploads referenced as `/_blob/<id>`. The client's Claude reads those files and assets with its Artifact tool
 * and zips them; this module checks that package and makes it a plain archive.
 *
 * - **A closed list of paths** (`ARTIFACT_UTAK`), under `project/` only. Anything else is refused by name.
 * - **`canvas.json` is read, not trusted**: an object with at least one board, every board a flat `*.dc.html` with a
 *   positive width and height, and every board's file in the zip.
 * - **`blobs.json` accounts for every fetched asset**: `{"blobs": {"<id>": "blobs/<file>"}}`, no other key, every
 *   `project/blobs/` file listed, every entry pointing at a file in the zip.
 * - **The references are rewritten** to paths relative to the referencing file, so the box's flattening, the corpus
 *   and the theme kit read plain files exactly as from a standalone archive. An unknown id in a file that renders
 *   (`.dc.html`, `.css`) refuses; in a note or a token file it stays as written.
 * - It runs on the zip in memory, before anything is stored, and logs nothing: the caller logs the outcome.
 */
import { posix } from 'node:path';

import { resolveCopy } from '../copy-resolver.ts';
import type { ZipFajl } from './design-feltoltes.ts';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { mcpNext } from './mcp-copy.ts';

/** The package's root folder inside the zip. */
export const ARTIFACT_GYOKER = 'project/';
/** The canvas index and the blob map, each. */
export const MAX_ARTIFACT_INDEX_BAJT = 256 * 1024;

export type ArtifactHibaKod = 'artifact_layout' | 'not_in_whitelist' | 'bad_canvas' | 'missing_board' | 'bad_blob_manifest' | 'missing_blob';

/** The person-facing sentences, keyed by code (principle 6: each names the way out and never echoes the request). */
export const ARTIFACT_UZENETEK: Readonly<Record<ArtifactHibaKod, { readonly message: string; readonly nextStep: string }>> = {
  artifact_layout: {
    get message() {
      return resolveCopy('mcp.designArtifact.artifactLayout', null, resultLang(aiSurfaceLanguage()));
    },
    get nextStep() {
      return mcpNext('designArtifact.artifactLayout');
    },
  },
  not_in_whitelist: {
    get message() {
      return resolveCopy('mcp.designArtifact.notInWhitelist', null, resultLang(aiSurfaceLanguage()));
    },
    get nextStep() {
      return mcpNext('designArtifact.notInWhitelist');
    },
  },
  bad_canvas: {
    get message() {
      return resolveCopy('mcp.designArtifact.badCanvas', null, resultLang(aiSurfaceLanguage()));
    },
    get nextStep() {
      return mcpNext('designArtifact.badCanvas');
    },
  },
  missing_board: {
    get message() {
      return resolveCopy('mcp.designArtifact.missingBoard', null, resultLang(aiSurfaceLanguage()));
    },
    get nextStep() {
      return mcpNext('designArtifact.missingBoard');
    },
  },
  bad_blob_manifest: {
    get message() {
      return resolveCopy('mcp.designArtifact.badBlobManifest', null, resultLang(aiSurfaceLanguage()));
    },
    get nextStep() {
      return mcpNext('designArtifact.badBlobManifest');
    },
  },
  missing_blob: {
    get message() {
      return resolveCopy('mcp.designArtifact.missingBlob', null, resultLang(aiSurfaceLanguage()));
    },
    get nextStep() {
      return mcpNext('designArtifact.missingBlob');
    },
  },
};

type ArtifactFajta = 'canvas' | 'blobok' | 'futtato' | 'tabla' | 'jegyzet' | 'ds' | 'blob';

/** The closed list of paths under `project/` (D1). */
const ARTIFACT_UTAK: readonly (readonly [RegExp, ArtifactFajta])[] = [
  [/^canvas\.json$/, 'canvas'],
  [/^blobs\.json$/, 'blobok'],
  [/^support\.js$/, 'futtato'],
  [/^[^/]+\.dc\.html$/, 'tabla'],
  [/^[^/]+\.md$/, 'jegyzet'],
  [/^ds\/[^/]+\/(?:[^/]+\/)*[^/]+\.(?:json|md|css|txt)$/i, 'ds'],
  [/^blobs\/[^/]+\.(?:png|jpe?g|webp|gif|svg|avif|woff2?|ttf|otf)$/i, 'blob'],
];
const TABLA_NEV = /^[^/\\]+\.dc\.html$/;
const BLOB_ID = /^[A-Za-z0-9_-]{1,128}$/;
/** A reference to an artifact asset, with or without the origin it was published under. */
const BLOB_HIVATKOZAS = /(?:https?:\/\/[^\s"'()<>/]+)?\/_blob\/([A-Za-z0-9_-]+)/g;
/** The text files whose references are rewritten. */
const ATIRT = /\.(?:dc\.html|css|json|md)$/i;
/** Those of them that render: an unknown id there refuses. */
const KOTELEZO_BLOB = /\.(?:dc\.html|css)$/i;

/** Is this zip an artifact package? A `canvas.json` at `project/` or at the root (the latter is refused by name). */
export const artifactCsomag = (fajlok: readonly ZipFajl[]): boolean =>
  fajlok.some((f) => f.ut === `${ARTIFACT_GYOKER}canvas.json` || f.ut === 'canvas.json');

export type ArtifactEredmeny =
  | { readonly ok: true; readonly fajlok: ZipFajl[]; readonly blobok: Record<string, string>; readonly atirasok: number }
  | { readonly ok: false; readonly error: ArtifactHibaKod; readonly fajl: string };

const jsonOlvas = (b: Uint8Array): unknown => {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b));
  } catch {
    return undefined;
  }
};
const objektum = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const meret = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x > 0;

export function artifactEllenoriz(fajlok: readonly ZipFajl[]): ArtifactEredmeny {
  const bukik = (error: ArtifactHibaKod, fajl: string): ArtifactEredmeny => ({ ok: false, error, fajl });
  const fajta = new Map<string, ArtifactFajta>();
  for (const f of fajlok) {
    if (!f.ut.startsWith(ARTIFACT_GYOKER)) return bukik('artifact_layout', f.ut);
    const talalat = ARTIFACT_UTAK.find(([re]) => re.test(f.ut.slice(ARTIFACT_GYOKER.length)));
    if (!talalat) return bukik('not_in_whitelist', f.ut);
    fajta.set(f.ut, talalat[1]);
  }
  const egy = (rel: string) => fajlok.find((f) => f.ut === `${ARTIFACT_GYOKER}${rel}`);

  const canvasFajl = egy('canvas.json')!;
  const canvas = canvasFajl.bajtok.byteLength > MAX_ARTIFACT_INDEX_BAJT ? undefined : jsonOlvas(canvasFajl.bajtok);
  const tablak = objektum(canvas) && objektum(canvas.boards) ? Object.entries(canvas.boards) : [];
  if (tablak.length === 0) return bukik('bad_canvas', canvasFajl.ut);
  for (const [nev, t] of tablak) {
    if (!TABLA_NEV.test(nev) || !objektum(t) || !meret(t.w) || !meret(t.h)) return bukik('bad_canvas', canvasFajl.ut);
    if (!egy(nev)) return bukik('missing_board', `${ARTIFACT_GYOKER}${nev}`);
  }

  const blobFajlok = fajlok.filter((f) => fajta.get(f.ut) === 'blob').map((f) => f.ut.slice(ARTIFACT_GYOKER.length));
  const terkepFajl = egy('blobs.json');
  const blobok: Record<string, string> = {};
  if (terkepFajl !== undefined) {
    const t = terkepFajl.bajtok.byteLength > MAX_ARTIFACT_INDEX_BAJT ? undefined : jsonOlvas(terkepFajl.bajtok);
    if (!objektum(t) || Object.keys(t).some((k) => k !== 'blobs') || !objektum(t.blobs)) return bukik('bad_blob_manifest', terkepFajl.ut);
    for (const [id, cel] of Object.entries(t.blobs)) {
      if (!BLOB_ID.test(id) || typeof cel !== 'string' || !blobFajlok.includes(cel)) return bukik('bad_blob_manifest', terkepFajl.ut);
      blobok[id] = cel;
    }
  }
  const felsorolt = new Set(Object.values(blobok));
  const kimaradt = blobFajlok.find((u) => !felsorolt.has(u));
  if (kimaradt !== undefined) return bukik('bad_blob_manifest', `${ARTIFACT_GYOKER}${kimaradt}`);

  let atirasok = 0;
  const ki: ZipFajl[] = [];
  for (const f of fajlok) {
    const k = fajta.get(f.ut);
    if (!ATIRT.test(f.ut) || k === 'canvas' || k === 'blobok') {
      ki.push(f);
      continue;
    }
    const szoveg = new TextDecoder().decode(f.bajtok);
    if (!szoveg.includes('/_blob/')) {
      ki.push(f);
      continue;
    }
    const mappa = posix.dirname(f.ut.slice(ARTIFACT_GYOKER.length));
    let hianyzo: string | null = null;
    const uj = szoveg.replace(BLOB_HIVATKOZAS, (egesz, id: string) => {
      const cel = blobok[id];
      if (cel === undefined) {
        if (hianyzo === null && KOTELEZO_BLOB.test(f.ut)) hianyzo = id;
        return egesz;
      }
      atirasok++;
      return posix.relative(mappa, cel);
    });
    if (hianyzo !== null) return bukik('missing_blob', `/_blob/${hianyzo}`);
    ki.push({ ut: f.ut, bajtok: new TextEncoder().encode(uj) });
  }
  return { ok: true, fajlok: ki, blobok, atirasok };
}
