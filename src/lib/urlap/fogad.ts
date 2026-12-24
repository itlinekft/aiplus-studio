/**
 * THE FORM ROUTE'S CORE — `first-tenant-fixes` 1.4, design D2/D5, spec `site-contact`.
 *
 * `POST /api/urlap/` takes `{ oldal, nyelv, blokk, mezok, _csapda }`. Order of the checks, and why:
 *   1. the per-address limit (5 / 10 min, `urlap:<ip>`) — first, so a burst costs no store read;
 *   2. the honeypot — filled: answered as accepted, nothing sent, counted as `csapda`;
 *   3. the PUBLISHED document by page and locale, the block by id, a contact type that carries `urlap` —
 *      else `ismeretlen_urlap` (a draft-only block is unknown to the public);
 *   4. the fields against that block's declared list (`ellenoriz.ts`);
 *   5. the settings and the delivery — a missing setting or a provider failure is `nem_kuldheto`, never a
 *      fake success (principle 2).
 *
 * Answers: `200 {ok:true}` · `400 {kod[, mezo]}` · `429 {kod:'tul_sok'}` · `503 {kod:'nem_kuldheto'}`. The client
 * turns the code into a catalogue sentence; no answer echoes the request.
 *
 * Logs: one line per request, `[urlap] <kod> host=<host>` plus the missing setting's NAME when that is the
 * cause (principle 8: codes, never a field value). The console's 30-day counts read these lines.
 */
import type { PageDocument } from '../blocks/block-model.ts';
import type { Throttle } from '../studio/login-throttle.ts';
import type { ResendEredmeny } from '../studio/mail.ts';
import { ellenorizBekuldest } from './ellenoriz.ts';
import type { Erdeklodes, UrlapBeallitas } from './kuldes.ts';
import { holds } from './conditions.ts';
import { KAPCSOLAT_TIPUSOK, dokumentumUt, submissionCondition, urlapMezoi, type Urlap } from './mezok.ts';

export const URLAP_FEK = { mode: 'memory', limit: 5, windowSeconds: 600 } as const;
export const URLAP_TORZS_MAX = 32_000;

export const URLAP_KODOK = ['elkuldve', 'csapda', 'tul_sok', 'ismeretlen_urlap', 'hibas_mezo', 'tul_hosszu', 'nem_kuldheto'] as const;
export type UrlapKod = (typeof URLAP_KODOK)[number];

export type UrlapValasz = { readonly status: number; readonly body: { ok: true; thanks?: string } | { kod: UrlapKod; mezo?: string } };

/** D5: a source tag is a short word; anything else is dropped. */
export const SOURCE_TAG = /^[A-Za-z0-9_-]{1,40}$/;

export type FogadDeps = {
  readonly dokumentum: (ut: string, nyelv: string) => Promise<PageDocument | null>;
  readonly nyelvek: readonly string[];
  readonly fek: Throttle;
  readonly beallitas: () => { ok: true; b: UrlapBeallitas } | { ok: false; hianyzik: string[] };
  readonly kuld: (b: UrlapBeallitas, e: Erdeklodes) => Promise<ResendEredmeny>;
  readonly oldalNev: string;
  readonly host: string;
  readonly log: (sor: string) => void;
  readonly most?: () => Date;
};

const szoveg = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

export async function urlapFogad(nyers: unknown, ip: string, d: FogadDeps): Promise<UrlapValasz> {
  const valasz = (status: number, kod: UrlapKod, extra = ''): UrlapValasz => {
    d.log(`[urlap] ${kod} host=${d.host}${extra}`);
    return { status, body: kod === 'elkuldve' || kod === 'csapda' ? { ok: true } : { kod } };
  };

  if (!d.fek.tryConsume(`urlap:${ip}`, d.most?.())) return valasz(429, 'tul_sok');

  const b = typeof nyers === 'object' && nyers !== null && !Array.isArray(nyers) ? (nyers as Record<string, unknown>) : null;
  if (b === null) return valasz(400, 'ismeretlen_urlap');
  if (typeof b._csapda === 'string' && b._csapda.trim() !== '') return valasz(200, 'csapda');
  if (!szoveg(b.oldal, 300) || !b.oldal.startsWith('/') || !szoveg(b.nyelv, 8) || !d.nyelvek.includes(b.nyelv) || !szoveg(b.blokk, 120)) {
    return valasz(400, 'ismeretlen_urlap');
  }

  let doc: PageDocument | null;
  try {
    doc = await d.dokumentum(dokumentumUt(b.oldal), b.nyelv);
  } catch (e) {
    // a broken stored document is the operator's problem; the visitor gets the stated failure
    d.log(`[urlap] ⚠ a lap nem olvasható host=${d.host} (${e instanceof Error ? e.name : 'hiba'})`);
    return valasz(503, 'nem_kuldheto');
  }
  const blokk = doc?.blocks.find((x) => x.id === b.blokk);
  const urlap = blokk && KAPCSOLAT_TIPUSOK.includes(blokk.type) ? ((blokk.props as { urlap?: Urlap }).urlap ?? null) : null;
  if (!blokk || urlap === null) return valasz(400, 'ismeretlen_urlap');

  const e = ellenorizBekuldest(urlapMezoi(urlap), b.mezok);
  if (!e.ok) {
    const r = valasz(400, e.kod);
    return e.mezo ? { status: r.status, body: { kod: e.kod, mezo: e.mezo } } : r;
  }

  const beallitas = d.beallitas();
  if (!beallitas.ok) return valasz(503, 'nem_kuldheto', ` hianyzik=${beallitas.hianyzik.join(',')}`);
  const k = await d.kuld(beallitas.b, { oldalNev: d.oldalNev, host: d.host, oldal: b.oldal, blokk: blokk.id, mezok: e.mezok,
    ...(typeof b.source === 'string' && SOURCE_TAG.test(b.source) ? { source: b.source } : {}),
    ...(urlap.subject ? { subjectSuffix: urlap.subject } : {}),
  });
  if (!k.ok) return valasz(503, 'nem_kuldheto', k.hiba === 'http' ? ` szolgaltato=http-${k.status}` : ' szolgaltato=elerhetetlen');
  const ok = valasz(200, 'elkuldve');
  // D4: the block's own paragraphs for these answers; none holds: the page's catalogue sentence
  const mezok = urlapMezoi(urlap);
  const thanks = (urlap.thanks ?? [])
    .filter((r) => {
      const c = submissionCondition(mezok, r.showWhen);
      return c !== undefined && holds(c, e.answers);
    })
    .map((r) => r.text.trim())
    .join('\n\n');
  return thanks ? { status: ok.status, body: { ok: true, thanks } } : ok;
}
