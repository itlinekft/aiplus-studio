/**
 * THE PAGE SAVE'S LINK CHECK — `link-target-edit` D1, D2, D5. Server side: `mentLapot` calls it before the commit.
 *
 * Only `href` fields are judged (a prose field's markdown link is not), and only those whose value is new under the
 * same block: the comparison is a multiset of (block id, value), so a card reorder judges nothing. Each changed link
 * gets the form rule (`link-form.ts`), then the target: a site path through the link audit on an environment of the
 * changed targets only; a same-page `#id` against the new document's block ids and `anchor` values; `https:`,
 * `mailto:`, `tel:` by form only. A version restore only warns.
 *
 * ⚠ The imports are RELATIVE (loaded by Node tests).
 */
import type { AssetStore, ContentStore } from '../content-store/contract.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { linkAudit, type LinkOk } from '../link-audit/audit.ts';
import { celUt, linkKornyezetCelokra } from '../link-audit/futtat.ts';
import { LINK_FORMA_OKOK, linkFajta, linkFormaHiba, type LinkFormaOk } from '../link/link-form.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';

const CIMKE = '[lap-mentes]';
const FEJ = '(fej)';

export type LinkMezo = { readonly blockId: string; readonly mezo: string; readonly ertek: string };
export type LinkItelet = LinkMezo & { readonly ok: LinkFormaOk | LinkOk | 'horgony-nincs'; readonly uzenet: string };

/** The audit codes that refuse a save (D2); the rest of the audit's findings warn. */
const ELUTASITO: ReadonlySet<string> = new Set([
  'nincs-ilyen-lap',
  'nincs-ilyen-nyelven',
  'archivalt-lap',
  'nincs-ilyen-cikk',
  'nincs-ilyen-fajl',
  'rossz-alak',
  'dupla-nyelvi-elotag',
]);
/** Audit codes that are not a finding for the person (the store did not answer). */
const CSENDES: ReadonlySet<string> = new Set(['nem-ellenorizheto']);
const FORMA: ReadonlySet<string> = new Set(LINK_FORMA_OKOK);

function bejar(ertek: unknown, ut: string[], blockId: string, ki: LinkMezo[]): void {
  if (Array.isArray(ertek)) {
    ertek.forEach((v, i) => bejar(v, [...ut, String(i)], blockId, ki));
  } else if (ertek !== null && typeof ertek === 'object') {
    for (const [k, v] of Object.entries(ertek as Record<string, unknown>)) {
      if (k === 'href' && typeof v === 'string') ki.push({ blockId, mezo: [...ut, k].join('/'), ertek: v });
      else bejar(v, [...ut, k], blockId, ki);
    }
  }
}

/** Every `href` string leaf of a page document: the header and each block's props, with its field path. */
export function hrefMezok(doc: Pick<PageDocument, 'blocks'> & { header?: unknown }): LinkMezo[] {
  const ki: LinkMezo[] = [];
  if (doc.header !== undefined) bejar(doc.header, ['fej'], FEJ, ki);
  for (const b of doc.blocks ?? []) bejar(b.props, [], b.id, ki);
  return ki;
}

/** The links of `uj` that are not in `alap` under the same block (a multiset: positions do not count). */
export function valtozottLinkek(uj: LinkMezo[], alap: LinkMezo[] | null): LinkMezo[] {
  const meglevo = new Map<string, number>();
  for (const m of alap ?? []) meglevo.set(`${m.blockId}\u0000${m.ertek}`, (meglevo.get(`${m.blockId}\u0000${m.ertek}`) ?? 0) + 1);
  const ki: LinkMezo[] = [];
  for (const m of uj) {
    const k = `${m.blockId}\u0000${m.ertek}`;
    const n = meglevo.get(k) ?? 0;
    if (n > 0) meglevo.set(k, n - 1);
    else ki.push(m);
  }
  return ki;
}

/** The ids a same-page `#id` may name: block ids and every `anchor` prop value (`BlokkHorgony id={block.id}`). */
export function horgonyok(doc: Pick<PageDocument, 'blocks'>): Set<string> {
  const ki = new Set<string>();
  const anchor = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(anchor);
    else if (v !== null && typeof v === 'object')
      for (const [k, w] of Object.entries(v as Record<string, unknown>)) {
        if (k === 'anchor' && typeof w === 'string' && w !== '') ki.add(w);
        else anchor(w);
      }
  };
  for (const b of doc.blocks ?? []) {
    ki.add(b.id);
    anchor(b.props);
  }
  return ki;
}

const kulcs = (ok: string) => ok.replaceAll('-', '_');

export type LinkCheckEredmeny = { readonly hibak: LinkItelet[]; readonly figyelmeztetesek: LinkItelet[]; readonly valtozott: number };

/** D2: judge the changed `href` fields of `uj` against `alap` (the stored draft, else the published document). */
export async function linkekItelete(
  tar: { store: ContentStore; assets: AssetStore | null },
  uj: PageDocument,
  alap: PageDocument | null,
  opts: { readonly locale: string; readonly nyelvek: readonly string[]; readonly alapNyelv: string; readonly visszaallitas: boolean; readonly lang?: CopyLang; readonly most?: Date; readonly sajatHostok: readonly string[] },
): Promise<LinkCheckEredmeny> {
  const valtozott = valtozottLinkek(hrefMezok(uj), alap === null ? null : hrefMezok(alap));
  const iteletek: LinkItelet[] = [];
  const figyelo: LinkItelet[] = [];
  const mondat = (ok: string) => resolveCopy(`studio.save.link.${kulcs(ok)}`, {}, opts.lang);
  const utak: LinkMezo[] = [];
  const sajatHorgonyok = horgonyok(uj);
  for (const m of valtozott) {
    const forma = linkFormaHiba(m.ertek, opts.nyelvek);
    if (forma !== null) {
      iteletek.push({ ...m, ok: forma, uzenet: mondat(forma) });
      continue;
    }
    const fajta = linkFajta(m.ertek);
    if (fajta === 'horgony') {
      // A warning, not a refusal: the layouts also hard-code section ids (`#kapcsolat` in the contact section).
      if (!sajatHorgonyok.has(m.ertek.slice(1))) figyelo.push({ ...m, ok: 'horgony-nincs', uzenet: mondat('horgony_nincs') });
    } else if (fajta === 'ut') utak.push(m);
  }
  if (utak.length > 0) {
    const k = await linkKornyezetCelokra(tar, utak.map((m) => celUt(m.ertek)), {
      nyelvek: opts.nyelvek,
      alapNyelv: opts.alapNyelv,
      sajatHostok: opts.sajatHostok,
      ...(opts.most ? { most: opts.most } : {}),
    });
    const forrasok = utak.map((m) => ({ fajta: 'lap' as const, forras: uj.path, nyelv: opts.locale, reteg: 'draft' as const, hely: { blockId: m.blockId, mezo: m.mezo }, ertek: m.ertek, csatorna: 'lap' as const }));
    for (const l of linkAudit(forrasok, k).leletek) {
      if (CSENDES.has(l.kod)) continue;
      iteletek.push({ blockId: l.hely.blockId ?? FEJ, mezo: l.hely.mezo ?? '', ertek: l.ertek, ok: l.kod, uzenet: mondat(l.kod) });
    }
  }
  const sulyos = (i: LinkItelet) => !opts.visszaallitas && (ELUTASITO.has(i.ok) || FORMA.has(i.ok));
  iteletek.push(...figyelo);
  const hibak = iteletek.filter(sulyos);
  const figyelmeztetesek = iteletek.filter((i) => !sulyos(i));
  if (valtozott.length > 0)
    console.info(`${CIMKE} links checked: ${valtozott.length} changed, ${hibak.length} refused, ${figyelmeztetesek.length} warned on ${uj.path}.${opts.locale}`);
  return { hibak, figyelmeztetesek, valtozott: valtozott.length };
}

/** The refusal sentence of the first refused link (D5): the field, the value and why, from the catalogue. */
export function linkHibaMondat(i: LinkItelet, lang?: CopyLang): string {
  return resolveCopy('studio.save.linkRefused', { mezo: `${i.blockId}/${i.mezo}`, ertek: i.ertek, miert: i.uzenet }, lang);
}
