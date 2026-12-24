/**
 * SETTING THE COMPANY DETAILS — `first-run-in-desktop` 3.2, design D4. The SHARED CORE: the MCP tool
 * `set_company_details` calls it, and so will the Studio's „Cégadatok" panel.
 *
 * - While the site is `epul` (or `oldal.json` is missing: the protected reading), it WRITES `ceg.json` directly.
 *   Nothing is public yet, and the first conversation should not stop for a click.
 * - After `elo` it does not write `ceg.json`. It stores the validated change as a PROPOSAL (`ceg-javaslat.json`,
 *   `ceg-javaslat` D1–D3: one per tenant, the newer replaces the older) and returns the plan and the Studio link
 *   (`szemely_teszi_elesre`, the menu's precedent), because the footer and the contact page change live. The
 *   Cégadatok tab opens with the proposal pre-filled.
 * - A refused value names the field and the fix, never the value.
 * - The Studio's „Cégadatok" panel passes `szemelyMenti: true`: there the save IS the person's click, so it writes
 *   on a live site too — with `content.publish`, because the footer and the contact page change live. Only the
 *   server action sets it; the MCP route never does. ⚠ The core honours it only for a HUMAN-origin subject
 *   (`ceg-javaslat` D5): a machine-origin call that sets it takes the machine path. With `javaslatId` the save
 *   deletes that proposal in the same commit (D4).
 *
 * ⚠ Imports are RELATIVE (Node tests load the studio modules).
 */
import { createHash } from 'node:crypto';

import { ContentStoreConflictError, type ContentStore, type ContentVersion } from '../content-store/contract.ts';
import { CEG_KULCS, CEG_MEZOK, cegHibai, cegJson, cegValtozas, type CegAdat, type CegHiba, type CegMezo } from '../oldal/ceg.ts';
import { readCeg, readOldal } from '../oldal/read.ts';

import { requireCapability } from './authz.ts';
import { CEG_JAVASLAT_KULCS, cegJavaslatBajtok, cegJavaslatKeszit, cegJavaslatTorlesIras, readCegJavaslat } from './ceg-javaslat.ts';
import { assertContentWriteScope } from './content-scope.ts';
import { SZEMELY_TESZI_ELESRE_KOD } from './szemely-eles.ts';
import { TAB_KULCS } from './studio-tab.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import type { Subject } from './types.ts';

export type CegFuggosegek = { readonly store: ContentStore; readonly subject: Subject; readonly lang?: CopyLang };

/** A field set to `null` is removed; an absent field stays as it is. */
export type CegKeres = Partial<Record<CegMezo, unknown>>;

export type CegEredmeny =
  | {
      readonly ok: true;
      readonly irva: boolean;
      readonly mezok: readonly CegMezo[];
      readonly ceg: CegAdat;
      /** `cegVersion` of what is stored now; only on the person's save, so their form can save again. */
      readonly version?: string;
      /** The person's save removed the proposal it showed (`ceg-javaslat` D4). */
      readonly javaslatTorolve?: boolean;
    }
  | { readonly ok: false; readonly hiba: 'rossz_argumentum'; readonly uzenet: string; readonly hibak: readonly CegHiba[] }
  | {
      readonly ok: false;
      readonly hiba: typeof SZEMELY_TESZI_ELESRE_KOD;
      readonly uzenet: string;
      readonly studioUrl: string;
      readonly terv: CegAdat;
      readonly mezok: readonly CegMezo[];
      /** The stored proposal (`ceg-javaslat` D1): the Cégadatok tab opens with it pre-filled. */
      readonly javaslat: { readonly id: string; readonly letrehozva: string };
      /** The proposal this one replaced (D3), or `null`. */
      readonly felulirt: { readonly letrehozva: string; readonly mezok: readonly CegMezo[] } | null;
    }
  | { readonly ok: false; readonly hiba: 'konfliktus'; readonly uzenet: string };

/** The Studio's company-details panel, from the request's origin (the Studio host the agent reached). */
export function studioCegUrl(eredet: string): string {
  return `${eredet.replace(/\/+$/, '')}/studio?${TAB_KULCS}=ceg&mod=agent`;
}

export type CegBeallitOpciok = {
  /** The person's own save on the Cégadatok tab. Honoured only for a human-origin subject (`ceg-javaslat` D5). */
  readonly szemelyMenti?: boolean;
  /** The proposal the form showed: the save deletes it in the same commit when it is still the stored one (D4). */
  readonly javaslatId?: string;
  /** `cegVersion` of the document the person's form was opened with: a save over a newer one is refused. */
  readonly openedVersion?: string;
  /** The clock, for tests. */
  readonly most?: Date;
};

/**
 * The version of the company details a form was opened with: the fingerprint of `ceg.json`'s content, not the store
 * head, so a colleague's unrelated page save does not refuse this form.
 */
export const cegVersion = (c: CegAdat | null): string => createHash('sha256').update(c === null ? '' : cegJson(c)).digest('hex');

export async function cegBeallit(f: CegFuggosegek, keres: CegKeres, eredet: string, o: CegBeallitOpciok = {}): Promise<CegEredmeny> {
  requireCapability(f.subject, 'content.write');
  // ⚠⚠ THE GATE is the request's origin, never the flag alone: a bearer (machine) never saves on a live site.
  const szemelyMenti = o.szemelyMenti === true && f.subject.origin === 'human';
  if (o.szemelyMenti === true && !szemelyMenti) console.warn('[ceg] WARNING a személyes mentés jelzője gép-eredetű hívótól jött — a gépi úton megy tovább');
  const mezok = CEG_MEZOK.filter((m) => keres[m] !== undefined);
  if (mezok.length === 0) {
    return { ok: false, hiba: 'rossz_argumentum', uzenet: resolveCopy('studio.companySettings.noFieldProvided', { fields: CEG_MEZOK.join(', ') }, f.lang), hibak: [] };
  }
  const verzio = await f.store.head();
  const regi = await readCeg(f.store);
  if (szemelyMenti && o.openedVersion !== undefined && o.openedVersion !== cegVersion(regi)) {
    console.warn(`[ceg] konfliktus: az űrlap régebbi cégadatokkal nyílt meg (mezők: ${mezok.join(', ')})`);
    return { ok: false, hiba: 'konfliktus', uzenet: resolveCopy('studio.companySettings.conflictForm', {}, f.lang) };
  }
  const uj = cegValtozas(regi, Object.fromEntries(mezok.map((m) => [m, keres[m]])));
  const hibak = cegHibai(uj);
  if (hibak.length > 0) {
    return {
      ok: false,
      hiba: 'rossz_argumentum',
      uzenet: resolveCopy('studio.companySettings.validationFailed', { errors: hibak.map((h) => `${h.mezo} — ${h.uzenet}`).join('; ') }, f.lang),
      hibak,
    };
  }
  const terv = uj as CegAdat;
  const valtozatlan = regi !== null && JSON.stringify(cegJson(regi)) === JSON.stringify(cegJson(terv));

  const oldal = await readOldal(f.store);
  if (oldal.allapot === 'elo' && szemelyMenti) requireCapability(f.subject, 'content.publish');
  if (oldal.allapot === 'elo' && !szemelyMenti) {
    if (valtozatlan) {
      console.info(`[ceg] az oldal él, de nincs változás: javaslat nélkül (mezők: ${mezok.join(', ')})`);
      return { ok: true, irva: false, mezok, ceg: terv };
    }
    return javaslatotTesz(f, { regi, terv, mezok, verzio, eredet, most: o.most ?? new Date() });
  }

  const torles = szemelyMenti ? await cegJavaslatTorlesIras(f.store, o.javaslatId) : [];
  const version = szemelyMenti ? { version: cegVersion(terv) } : {};
  if (valtozatlan && torles.length === 0) {
    console.info(`[ceg] nincs változás (mezők: ${mezok.join(', ')})`);
    return { ok: true, irva: false, mezok, ceg: terv, ...version };
  }
  const irasok = [...(valtozatlan ? [] : [{ op: 'put' as const, path: CEG_KULCS, bytes: new TextEncoder().encode(cegJson(terv)) }]), ...torles];
  assertContentWriteScope(irasok.map((i) => i.path));
  try {
    await f.store.commit(irasok, {
      message: valtozatlan ? 'studio: cégadat-javaslat lezárva, változás nélkül' : `studio: cégadatok (${mezok.join(', ')})`,
      expectedVersion: verzio,
    });
  } catch (err) {
    if (err instanceof ContentStoreConflictError) {
      console.warn(`[ceg] konfliktus: ${err.contendedPaths.join(', ')}`);
      return { ok: false, hiba: 'konfliktus', uzenet: resolveCopy(szemelyMenti ? 'studio.companySettings.conflictForm' : 'studio.companySettings.conflict', {}, f.lang) };
    }
    throw err;
  }
  if (torles.length > 0) console.info(`[ceg-javaslat] javaslat törölve: ${o.javaslatId} (mentés)`);
  console.info(`[ceg] ${valtozatlan ? 'nincs változás' : `mentve: ${mezok.join(', ')}`} (az oldal ${oldal.allapot})`);
  return { ok: true, irva: !valtozatlan, mezok, ceg: terv, ...version, ...(torles.length > 0 ? { javaslatTorolve: true } : {}) };
}

/** `ceg-javaslat` D1–D3: the live site's machine call stores the change as the one proposal, replacing an older one. */
async function javaslatotTesz(
  f: CegFuggosegek,
  a: { regi: CegAdat | null; terv: CegAdat; mezok: readonly CegMezo[]; verzio: ContentVersion; eredet: string; most: Date },
): Promise<CegEredmeny> {
  const studioUrl = studioCegUrl(a.eredet);
  const elozo = await readCegJavaslat(f.store);
  const j = cegJavaslatKeszit(a.regi, a.mezok, a.terv, a.most);
  assertContentWriteScope([CEG_JAVASLAT_KULCS]);
  try {
    await f.store.commit([{ op: 'put', path: CEG_JAVASLAT_KULCS, bytes: cegJavaslatBajtok(j) }], {
      message: `studio: cégadat-javaslat (${a.mezok.join(', ')})`,
      expectedVersion: a.verzio,
    });
  } catch (err) {
    if (err instanceof ContentStoreConflictError) {
      console.warn(`[ceg] konfliktus a javaslatnál: ${err.contendedPaths.join(', ')}`);
      return { ok: false, hiba: 'konfliktus', uzenet: resolveCopy('studio.companySettings.conflict', {}, f.lang) };
    }
    throw err;
  }
  console.info(`[ceg] az oldal él: javaslat mentve: ${j.id}, mezők: ${a.mezok.join(', ')}, felülírta: ${elozo?.id ?? 'nincs'}`);
  const felulirt = elozo ? { letrehozva: elozo.letrehozva, mezok: elozo.mezok } : null;
  return {
    ok: false,
    hiba: SZEMELY_TESZI_ELESRE_KOD,
    uzenet:
      resolveCopy('studio.companySettings.proposalCreated', { studioUrl }, f.lang) +
      (felulirt ? resolveCopy('studio.companySettings.proposalReplaced', { fields: felulirt.mezok.join(', ') }, f.lang) : ''),
    studioUrl,
    terv: a.terv,
    mezok: a.mezok,
    javaslat: { id: j.id, letrehozva: j.letrehozva },
    felulirt,
  };
}
