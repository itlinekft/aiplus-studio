/**
 * A KÉP ELHELYEZÉSE EGY LAP DRAFTJÁBAN — a `set_block_image` magja (`studio-images` D7).
 *
 * A referencia sorrendje, mert a sorrend a helyesség része:
 *   1. pontosan EGY forrás (`imageUrl` XOR `imageBase64`), nem üres alt;
 *   2. a lap draft-first olvasása;
 *   3. ⚠ a SLOT ellenőrzése a BÁJTOK ELŐTT — rossz mezőre a tárba semmi nem kerül, árva kép nincs;
 *   4. a bájtok: a saját, LÉTEZŐ assetből, vagy a soron belüli base64 tárolásával;
 *   5. a méret MÉRÉSE (`kepMeret`) — bizonytalanra `meret_ismeretlen`, a lap nem változik;
 *   6. beírás a felismert slotba, és mentés a DRAFTBA (`mentLapot`: CAS, kép-őr, napló).
 *
 * ⚠ ELTÉRÉS a referenciától: külső URL-t NEM töltünk le (`bad_url`). A jegyes feltöltés a lánc; a
 * letöltés SSRF-felület volna, és a referencia mért hibája (`/…` ellenőrzés nélkül) is ezen az ágon ült.
 */
import { routing, type Locale } from '../../i18n/routing.ts';
import type { AssetStore, ContentStore } from '../content-store/contract.ts';
import type { TartalomKep } from '../blocks/kep.ts';
import { assetNevUrlbol, assetUrl, decodeBase64Image, saveAsset } from './assets.ts';
import { kepMeret } from './kep-meret.ts';
import type { ApiHibaKod } from './error-codes.ts';
import { berloKepMintak } from '../blocks/berlo-tipusok.ts';
import { irKepAtLapba, kepSlotok } from './lap-kep.ts';
import { mentLapot, olvasSzerkesztoi, type MentesFuggosegek } from './lap-mentes.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import type { Subject } from './types.ts';
import { readImageAlt } from './media-list.ts';
import { checkAlt, checkAltNames, noteGate, readGateLists, type AuditNotes, type GateWarning } from './article-gate.ts';
import { can } from './authz.ts';

export type KepElhelyezesKeres = {
  path: string;
  field: string;
  imageUrl?: string;
  imageBase64?: string;
  /** Optional since `media-list` 3.2 (design D4): left out, the image's own stored alt is used. */
  alt?: string;
  locale?: string;
  source?: string;
  temporary?: boolean;
};

export type KepElhelyezesEredmeny =
  | {
      ok: true;
      path: string;
      locale: Locale;
      field: string;
      assetUrl: string;
      width: number;
      height: number;
      replaced: boolean;
      /** `golive-waits-for-draft`: a schedule waits, and it shows the published version, not this draft. */
      scheduleNotice?: string;
      /** A named client in the alt on a `per-tenant` tenant: counts and the field, never the name. */
      warnings?: readonly GateWarning[];
    }
  | { ok: false; error: ApiHibaKod; message: string; slots?: string[]; assetUrl?: string; nextStep?: string };

const hiba = (error: ApiHibaKod, message: string, extra: { slots?: string[]; assetUrl?: string; nextStep?: string } = {}): KepElhelyezesEredmeny => ({
  ok: false,
  error,
  message,
  ...extra,
});

/** The alt an image placement writes, or the refusal that stops it. */
export type ResolvedAlt =
  | { ok: true; alt: string; warnings: readonly GateWarning[] }
  | { ok: false; error: ApiHibaKod; message: string; nextStep?: string };

/**
 * The alt steps every image placement shares (a page's image slot, an article's image): a given alt wins; without one,
 * an own asset's stored alt (`media-list` 3.2, D4); neither is refused by name. Then the hook's alt check
 * (`shared-studio-plugin` D4) and, for a caller who may write, the named-client check, as on an article text.
 */
export async function resolvePlacementAlt(
  f: { store: ContentStore; subject: Subject; lang?: CopyLang; notes?: AuditNotes; selfHosted?: boolean },
  k: { imageUrl?: string; alt?: string },
): Promise<ResolvedAlt> {
  const refuse = (error: ApiHibaKod, message: string, nextStep?: string): ResolvedAlt => ({
    ok: false,
    error,
    message,
    ...(nextStep === undefined ? {} : { nextStep }),
  });
  let alt: string;
  if (k.alt !== undefined) {
    alt = k.alt.trim();
    if (alt === '') return refuse('bad_request', resolveCopy('mcp.imagePlace.altRequired', {}, f.lang));
  } else {
    const nev = k.imageUrl === undefined ? null : assetNevUrlbol(k.imageUrl);
    const tarolt = nev === null ? null : await readImageAlt(f.store, nev);
    if (tarolt === null) return refuse('bad_request', resolveCopy('mcp.imagePlace.altMissing', {}, f.lang));
    alt = tarolt.trim();
  }
  const altField = k.alt !== undefined ? 'alt' : 'storedAlt';
  const altFault = checkAlt(alt, altField, f.lang);
  if (altFault) {
    noteGate(f.notes, [altFault.auditCode], true);
    return refuse(altFault.refusal.error, altFault.refusal.message, altFault.refusal.nextStep);
  }
  // the alt is public, so the named-client check runs on it as on an article text. Only for a caller who
  // may write (the save refuses the others anyway), so a refusal never tells a reader what is on the list.
  let warnings: readonly GateWarning[] = [];
  if (can(f.subject, 'content.write')) {
    const names = checkAltNames(await readGateLists(f.store, f.selfHosted), alt, altField, f.lang);
    noteGate(f.notes, names.auditCodes, names.refusal !== null);
    if (names.refusal) return refuse(names.refusal.error, names.refusal.message, names.refusal.nextStep);
    warnings = names.warnings;
  }
  return { ok: true, alt, warnings };
}

export async function kepElhelyez(
  f: MentesFuggosegek & { assets: AssetStore; notes?: AuditNotes; selfHosted?: boolean },
  k: KepElhelyezesKeres,
): Promise<KepElhelyezesEredmeny> {
  // 1.
  if ((k.imageUrl === undefined) === (k.imageBase64 === undefined)) {
    return hiba('bad_request', resolveCopy('mcp.imagePlace.oneSourceRequired', {}, f.lang));
  }
  const resolved = await resolvePlacementAlt(f, k);
  if (!resolved.ok) return hiba(resolved.error, resolved.message, resolved.nextStep === undefined ? {} : { nextStep: resolved.nextStep });
  const alt = resolved.alt;
  const altWarnings = resolved.warnings;
  const locale = (k.locale ?? routing.defaultLocale) as Locale;
  if (!routing.locales.includes(locale)) return hiba('bad_request', resolveCopy('mcp.imagePlace.badLocale', { locale: k.locale ?? '', locales: routing.locales.join(', ') }, f.lang));
  const path = k.path.trim().replace(/^\/+|\/+$/g, '');

  // 2.
  const lap = await olvasSzerkesztoi(f.store, path, locale);
  if (lap === null) return hiba('no_such_page', resolveCopy('mcp.imagePlace.noPage', { path, locale }, f.lang));
  const expectedVersion = await f.store.head();

  // 3. — a slot a bájtok ELŐTT.
  const slotok = kepSlotok(lap, berloKepMintak());
  if (!slotok.some((s) => s.ut === k.field)) {
    return hiba('no_such_slot', resolveCopy('mcp.imagePlace.noSlot', { field: k.field }, f.lang), {
      slots: slotok.map((s) => s.ut),
    });
  }

  // 4.
  let bajtok: Uint8Array;
  let url: string;
  if (k.imageUrl !== undefined) {
    const nev = assetNevUrlbol(k.imageUrl);
    const olvasott = nev === null ? null : await f.assets.read(nev);
    if (nev === null || olvasott === null) {
      return hiba('bad_url', resolveCopy('mcp.imagePlace.badUrl', {}, f.lang));
    }
    bajtok = olvasott;
    url = assetUrl(nev);
  } else {
    const d = decodeBase64Image(k.imageBase64!);
    if (!d.ok) return hiba('bad_base64', resolveCopy('mcp.imagePlace.badBase64', {}, f.lang));
    const s = await saveAsset(f.assets, d.data);
    if (!s.ok) {
      return s.error === 'too_large'
        ? hiba('too_large', resolveCopy('mcp.imagePlace.tooLarge', {}, f.lang))
        : hiba('unsupported_type', resolveCopy('mcp.imagePlace.unsupportedType', {}, f.lang));
    }
    bajtok = d.data;
    url = s.asset.url;
  }

  // 5.
  const meret = kepMeret(bajtok);
  if (meret === null) {
    return hiba('meret_ismeretlen', resolveCopy('mcp.imagePlace.unknownSize', {}, f.lang), { assetUrl: url });
  }

  // 6.
  const kep: TartalomKep = {
    url,
    szelesseg: meret.szelesseg,
    magassag: meret.magassag,
    alt,
    forras: k.source?.trim() || 'feltoltes',
    ...(k.temporary ? { ideiglenes: true } : {}),
  };
  const irt = irKepAtLapba(lap, k.field, kep, berloKepMintak());
  if (!irt.ok) return hiba('no_such_slot', irt.hiba, { slots: irt.slotok });
  const v = await mentLapot(f, { lap: irt.lap, locale, expectedVersion });
  if (!v.ok) {
    return v.hiba === 'konfliktus'
      ? hiba('draft_conflict', `${v.uzenet} ${resolveCopy('mcp.imagePlace.draftConflict', {}, f.lang)}`, { assetUrl: url })
      : hiba(v.hiba, v.uzenet, { assetUrl: url });
  }
  return {
    ok: true,
    path,
    locale,
    field: k.field,
    assetUrl: url,
    width: meret.szelesseg,
    height: meret.magassag,
    replaced: irt.elozo !== null,
    ...(v.scheduleNotice === undefined ? {} : { scheduleNotice: v.scheduleNotice }),
    ...(altWarnings.length > 0 ? { warnings: altWarnings } : {}),
  };
}
