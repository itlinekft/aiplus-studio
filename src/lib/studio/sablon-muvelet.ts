/**
 * KOMPOZÍCIÓ-VÁLTOZAT EGY LÉTEZŐ SABLONON — `page-read-create` D6, a referencia `create_page_template` /
 * `sablonLetrehoz` alakjában (`elhagy` · `sorrend` · `felvesz` mintából).
 *
 * ⚠ ELTÉRÉS A REFERENCIÁTÓL, KÉNYSZERBŐL: a referencián a sablon-katalógus a megépült lapokból áll, és új
 * kulcs szabadon nyitható. Itt a sablon KÓD (`TEMPLATES`): a `readPage` (`allowFor`) és a
 * renderelő ismeretlen kulcsra DOB. Ezért a `sablon` kötelezően létező kulcs, az `allow` NEM adható meg
 * (a sablon-kulcsé), és egy új kulcs „fejlesztői munka" üzenettel utasít el — írás nélkül.
 *
 * ⚠ A négy zár közül kettő átjön: a hiányzó / nem engedett blokktípus NEVESÍTVE bukik
 * (`missingBlockTypes`), nem improvizál; és minden nyelv EGY commitban, ugyanazon a létrehozó úton, mint
 * a `create_page` (út-őr, `content.publish`, audit, CAS). A referencia `horgonyVesztesEngedve` zárja itt
 * nem kell: új útra nem mutat élő `#horgony`.
 */
import type { ContentStore } from '../content-store/contract.ts';
import type { BlockInstance, PageDocument } from '../blocks/block-model.ts';
import { documentKey, draftDocumentKey } from '../blocks/document-key.ts';
import { allowForBerlo, osszesSablonKulcs } from '../blocks/berlo-tipusok.ts';
import { defaultBlockProps } from '../blocks/default-block-props.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { routing, type Locale } from '../../i18n/routing.ts';
import { PageOpError } from '../pages/lifecycle.ts';
import { utNormal } from '../pages/ut-or.ts';
import { keszletTerv, keszletVegrehajt } from './lap-keszlet.ts';
import type { MentesFuggosegek } from './lap-mentes.ts';
import { alkalmazMezok, uritLapot, type MezoErtek } from './lap-letrehozas.ts';
import { lapUrl } from './lap-olvasas.ts';
import { uritSzovegeket } from './mezo-fa.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';
import { mapLegacyTenantName } from '../blocks/tenant-names.ts';

export type BlokkFelvetel = { type: string; id: string; utana?: string; mintaUt?: string; mintaBlokkId?: string };

export type SablonKeres = {
  forrasUt: string;
  ujUt: string;
  sablon: string;
  /** Alapból `true`, a referencia alapértéke. */
  uresSzovegekkel?: boolean;
  /** `"<blockId>/<field>"` / `"header/<field>"` → text or a per-locale record, applied after the block changes. */
  fields?: Readonly<Record<string, MezoErtek>>;
  eltres?: { elhagy?: readonly string[]; sorrend?: readonly string[]; felvesz?: readonly BlokkFelvetel[] };
};

export type SablonEredmeny =
  | {
      ok: true;
      ut: string;
      url: string;
      sablon: string;
      nyelvek: string[];
      blokkok: { id: string; type: string }[];
      diff: { dropped: string[]; added: string[] };
      uzenet: string;
      verzio?: string;
      /** Present when `fields` was asked for: what landed (`<field> (<locale>)`) and what was refused, with the reason. */
      writtenFields?: string[];
      refusedFields?: { field: string; reason: string }[];
    }
  | { ok: false; error: 'template_create_failed'; message: string; missingBlockTypes?: string[] };

const dec = new TextDecoder();
const bukas = (message: string, missingBlockTypes?: string[]): SablonEredmeny => ({
  ok: false,
  error: 'template_create_failed',
  message,
  ...(missingBlockTypes && missingBlockTypes.length > 0 ? { missingBlockTypes } : {}),
});

/** Draft-first dokumentum-olvasás (a `get_page_layout` ugyanezt mutatja az agentnek). */
async function olvasLapot(store: ContentStore, ut: string, l: string): Promise<PageDocument | null> {
  const raw = (await store.read(draftDocumentKey(ut, l))) ?? (await store.read(documentKey(ut, l)));
  return raw === null ? null : (parsePageDocument(raw.bytes));
}

/**
 * A blokk-lista átalakítása — TISZTA. Dob (`PageOpError`), ha az eltérés érvénytelen: ismeretlen
 * elhagyandó, foglalt új id, ismeretlen `utana`, hiányos vagy túlzó `sorrend`.
 */
export function alkalmazElterest(
  blokkok: readonly BlockInstance[],
  eltres: NonNullable<SablonKeres['eltres']>,
  mintak: ReadonlyMap<string, BlockInstance>,
  ures: boolean,
  lang?: CopyLang,
): BlockInstance[] {
  const elhagy = new Set(eltres.elhagy ?? []);
  for (const id of elhagy) {
    if (!blokkok.some((b) => b.id === id)) throw new PageOpError(resolveCopy('studio.templateOps.noDroppableBlock', { id }, lang));
  }
  let ki = blokkok.filter((b) => !elhagy.has(b.id)).map((b) => structuredClone(b));
  for (const f of eltres.felvesz ?? []) {
    if (ki.some((b) => b.id === f.id)) throw new PageOpError(resolveCopy('studio.templateOps.idAlreadyTaken', { id: f.id }, lang));
    const hasUt = typeof f.mintaUt === 'string' && f.mintaUt.trim() !== '';
    const hasId = typeof f.mintaBlokkId === 'string' && f.mintaBlokkId.trim() !== '';
    if (hasUt !== hasId) {
      throw new PageOpError(resolveCopy('studio.templateOps.incompleteSample', { id: f.id }, lang));
    }
    let uj: BlockInstance;
    if (hasUt && hasId) {
      const minta = mintak.get(`${utNormal(f.mintaUt!)}#${f.mintaBlokkId!}`);
      if (minta === undefined) throw new PageOpError(resolveCopy('studio.templateOps.noSourceBlock', { blockId: f.mintaBlokkId!, path: utNormal(f.mintaUt!) }, lang));
      if (minta.type !== f.type) throw new PageOpError(resolveCopy('studio.templateOps.typeMismatch', { type: minta.type, expectedType: f.type }, lang));
      uj = {
        ...structuredClone(minta),
        id: f.id,
        props: (ures ? uritSzovegeket(structuredClone(minta.props)) : structuredClone(minta.props)) as Record<string, unknown>,
      };
      delete (uj as { name?: unknown }).name;
    } else {
      const skeleton = defaultBlockProps(f.type);
      if (skeleton === null) {
        throw new PageOpError(resolveCopy('studio.templateOps.noDefaultSkeleton', { type: f.type }, lang));
      }
      uj = { id: f.id, type: f.type, props: skeleton };
    }
    if (f.utana === undefined) {
      ki.push(uj);
    } else {
      const i = ki.findIndex((b) => b.id === f.utana);
      if (i < 0) throw new PageOpError(resolveCopy('studio.templateOps.afterBlockNotFound', { afterId: f.utana }, lang));
      ki.splice(i + 1, 0, uj);
    }
  }
  if (eltres.sorrend !== undefined) {
    const idk = ki.map((b) => b.id).sort();
    const kert = [...eltres.sorrend].sort();
    if (JSON.stringify(idk) !== JSON.stringify(kert)) {
      throw new PageOpError(resolveCopy('studio.templateOps.orderMustCoverAll', { ids: ki.map((b) => b.id).join(', ') }, lang));
    }
    ki = eltres.sorrend.map((id) => ki.find((b) => b.id === id)!);
  }
  return ki;
}

export async function generaljSablont(f: MentesFuggosegek, nyers: SablonKeres): Promise<SablonEredmeny> {
  // A write input is mapped before validation (`english-public-names` D4): an older skill text may say `berlo-…`.
  const keres: SablonKeres = {
    ...nyers,
    sablon: mapLegacyTenantName(nyers.sablon),
    ...(nyers.eltres?.felvesz
      ? { eltres: { ...nyers.eltres, felvesz: nyers.eltres.felvesz.map((b) => ({ ...b, type: mapLegacyTenantName(b.type) })) } }
      : {}),
  };
  // The core's templates + the tenant's `tenant-*` templates (`tenant-extension-points`, task 3.3, the extension manifest).
  const ismert = osszesSablonKulcs();
  if (!ismert.includes(keres.sablon)) {
    return bukas(resolveCopy('studio.templateOps.unknownTemplate', { template: keres.sablon, existing: ismert.join(', ') }, f.lang));
  }
  const ures = keres.uresSzovegekkel ?? true;
  const eltres = keres.eltres ?? {};
  const forras = utNormal(keres.forrasUt);
  const alap = routing.defaultLocale;

  // A minták MINDEN nyelven előre betöltve: az `alakit` szinkron, nyelvenként fut.
  const mintak = new Map<string, Map<string, BlockInstance>>();
  for (const l of routing.locales) {
    const m = new Map<string, BlockInstance>();
    for (const fv of eltres.felvesz ?? []) {
      if (!fv.mintaUt || !fv.mintaBlokkId) continue;
      const d = await olvasLapot(f.store, utNormal(fv.mintaUt), l);
      const b = d?.blocks.find((x) => x.id === fv.mintaBlokkId);
      if (b) m.set(`${utNormal(fv.mintaUt)}#${fv.mintaBlokkId}`, b);
    }
    mintak.set(l, m);
  }

  // ELŐ-ELLENŐRZÉS az alapnyelvi forráson — írás ELŐTT, a nevesített kódokkal.
  const alapDoc = await olvasLapot(f.store, forras, alap);
  if (alapDoc === null) return bukas(resolveCopy('studio.templateOps.noSourcePage', { path: forras }, f.lang));
  let alapBlokkok: BlockInstance[];
  try {
    alapBlokkok = alkalmazElterest(alapDoc.blocks, eltres, mintak.get(alap)!, ures, f.lang);
  } catch (err) {
    return bukas(err instanceof Error ? err.message.replace(/^\[sablon\] /, '') : String(err));
  }
  if (alapBlokkok.length === 0) {
    return bukas(resolveCopy('studio.templateOps.emptyBlocks', {}, f.lang));
  }
  const allow = allowForBerlo(keres.sablon);
  const hianyzo = [...new Set(alapBlokkok.map((b) => b.type).filter((t) => !allow.includes(t)))];
  if (hianyzo.length > 0) {
    return bukas(resolveCopy('studio.templateOps.disallowedBlockTypes', { template: keres.sablon, types: hianyzo.join(', ') }, f.lang), hianyzo);
  }

  const normalizeHeader = (header: PageDocument['header']): PageDocument['header'] => {
    const h = header && typeof header === 'object' && !Array.isArray(header) ? { ...(header as Record<string, unknown>) } : undefined;
    if (keres.sablon === 'l4-content') {
      const backdrop = typeof h?.backdrop === 'string' && h.backdrop.trim() !== '' ? h.backdrop : 'lattice';
      const title = typeof h?.title === 'string' ? h.title : '';
      return { ...(h ?? {}), title, backdrop };
    }
    if (keres.sablon === 'l5-explainer' && !h) {
      return { title: '' };
    }
    return header;
  };

  const fields = keres.fields ?? {};
  const hasFields = Object.keys(fields).length > 0;
  // The plan and the write both run `alakit`; the last run per locale wins, so nothing is counted twice.
  const fieldResults = new Map<string, { irt: string[]; elutasitott: { mezo: string; ok: string }[] }>();
  const alakit = (d: PageDocument, l: Locale): PageDocument => {
    const alapLap = ures ? uritLapot(d) : d;
    const header = normalizeHeader(alapLap.header);
    const doc: PageDocument = {
      ...alapLap,
      ...(header !== undefined ? { header } : {}),
      template: keres.sablon,
      allow: [...allow],
      blocks: alkalmazElterest(alapLap.blocks, eltres, mintak.get(l) ?? new Map(), ures, f.lang),
    };
    if (!hasFields) return doc;
    const r = alkalmazMezok(doc, l, fields, f.lang);
    fieldResults.set(l, { irt: r.irt, elutasitott: r.elutasitott });
    return r.doc;
  };
  const bemenet = { muvelet: 'letrehozas' as const, forras, ut: keres.ujUt, alakit, szovegUritve: ures };
  const terv = await keszletTerv(f, bemenet);
  if (!terv.ok) return bukas(terv.uzenet);
  const v = await keszletVegrehajt(f, bemenet, terv.terv);
  if (!v.ok) return bukas(v.uzenet);

  const ut = utNormal(keres.ujUt);
  const forrasIdk = new Set(alapDoc.blocks.map((b) => b.id));
  const ujIdk = new Set(alapBlokkok.map((b) => b.id));
  const refused = new Map<string, { field: string; reason: string }>();
  const written: string[] = [];
  for (const r of fieldResults.values()) {
    written.push(...r.irt);
    for (const e of r.elutasitott) refused.set(`${e.mezo}\n${e.ok}`, { field: e.mezo, reason: e.ok });
  }
  return {
    ok: true,
    ut,
    url: lapUrl(ut, alap),
    sablon: keres.sablon,
    nyelvek: v.nyelvek ?? terv.terv.nyelvek,
    blokkok: alapBlokkok.map((b) => ({ id: b.id, type: b.type })),
    diff: {
      dropped: [...forrasIdk].filter((id) => !ujIdk.has(id)),
      added: [...ujIdk].filter((id) => !forrasIdk.has(id)),
    },
    uzenet: v.uzenet ?? '',
    ...(v.verzio === undefined ? {} : { verzio: v.verzio }),
    ...(hasFields ? { writtenFields: written.sort(), refusedFields: [...refused.values()] } : {}),
  };
}
