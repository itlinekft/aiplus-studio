/**
 * GOING LIVE — `first-run-in-desktop` 4.3, design D3. The person's act: the Studio's „Indulás" tab
 * calls this on the click „Élesítem az oldalt". Nothing else switches a site to `elo`: the MCP tool only reports
 * (`request_go_live`), and going back to `epul` is a staff step (`provision oldal-allapot <id> epul`).
 *
 * - `content.publish` is required (the roles that may publish).
 * - The checks run AGAIN on the server: a stale tab cannot go live past a blocking finding.
 * - One commit on the read head writes `allapot: "elo"` and `elesitve`; the first-connection time is kept.
 * - Audited (`oldal.elesites`).
 *
 * ⚠ Imports are RELATIVE (Node tests load the studio modules).
 */
import { ContentStoreConflictError, type ContentStore } from '../content-store/contract.ts';
import { OLDAL_KULCS, oldalJson } from '../oldal/allapot.ts';
import type { CopyLang } from '../copy-resolver.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { elesitesEllenorzes, type ElesitesBemenet, type ElesitesEredmeny } from '../oldal/elesites.ts';
import { GOLIVE_RESULT_KEYS, resolveGoLive } from '../oldal/golive-copy.ts';
import { blockersLeft } from '../oldal/waiting-drafts.ts';
import { elesitesBemenet, type LinkKor, type Renderelt } from '../oldal/elesites-gyujto.ts';
import { readOldal } from '../oldal/read.ts';

import { withAudit, type AuditContext } from './audit/index.ts';
import { requireCapability } from './authz.ts';
import { assertContentWriteScope } from './content-scope.ts';
import type { Subject } from './types.ts';

/**
 * `lang`: the language of the result's sentences (`studio-i18n-en` D3): the action passes the editor's UI language;
 * absent, Hungarian (the operator CLI, the tests).
 */
export type ElesitesFuggosegek = {
  readonly store: ContentStore;
  readonly subject: Subject;
  readonly audit: AuditContext;
  readonly most?: () => Date;
  readonly lang?: CopyLang;
};

export type ElesitesValasz =
  | { readonly ok: true; readonly elesitve: string; readonly mar: boolean }
  | { readonly ok: false; readonly hiba: 'blokkolva'; readonly uzenet: string; readonly ellenorzes: ElesitesEredmeny }
  | { readonly ok: false; readonly hiba: 'konfliktus'; readonly uzenet: string };

export async function elesit(
  f: ElesitesFuggosegek,
  bemenet: {
    readonly renderelt: Renderelt;
    readonly nyelvek: readonly string[];
    readonly alapNyelv: string;
    readonly link: LinkKor;
    /** The article frame's rendered values (studio-self-host-setup D5); required, so no go-live path skips the check. */
    readonly renderedFrame: ElesitesBemenet['renderedFrame'];
    readonly ownLine: boolean;
    /** The public site's form-mail answer; the operator script has none. */
    readonly formMail?: () => Promise<boolean | null>;
    /** The waiting drafts the person said the site goes live without: the places the finding showed them. */
    readonly withoutDrafts?: readonly string[];
  },
): Promise<ElesitesValasz> {
  requireCapability(f.subject, 'content.publish');
  return withAudit(f.subject, { action: 'oldal.elesites', resource: 'oldal' }, f.audit, async () => {
    const verzio = await f.store.head();
    const oldal = await readOldal(f.store);
    if (oldal.allapot === 'elo' && oldal.hiba === null) {
      return { ok: true as const, elesitve: oldal.elesitve ?? '', mar: true };
    }
    const lang = f.lang ?? 'hu';
    const ellenorzes = resolveGoLive(elesitesEllenorzes(await elesitesBemenet(f.store, bemenet)), lang);
    const left = blockersLeft(ellenorzes.blokkolo, bemenet.withoutDrafts ?? []);
    if (left.length > 0) {
      console.info(`[oldal] élesítés elutasítva: ${left.map((b) => b.kod).join(', ')}`);
      return { ok: false as const, hiba: 'blokkolva' as const, uzenet: resolveCopy(GOLIVE_RESULT_KEYS.blokkolva, {}, lang), ellenorzes };
    }
    const elesitve = (f.most ?? (() => new Date()))().toISOString();
    const uj = { v: 1 as const, allapot: 'elo' as const, elesitve, ...(oldal.elsoKapcsolat ? { elsoKapcsolat: oldal.elsoKapcsolat } : {}) };
    assertContentWriteScope([OLDAL_KULCS]);
    try {
      await f.store.commit([{ op: 'put', path: OLDAL_KULCS, bytes: new TextEncoder().encode(oldalJson(uj)) }], {
        message: 'oldal: élesítve (Studio, Indulás)',
        expectedVersion: verzio,
      });
    } catch (err) {
      if (err instanceof ContentStoreConflictError) {
        return { ok: false as const, hiba: 'konfliktus' as const, uzenet: resolveCopy(GOLIVE_RESULT_KEYS.konfliktus, {}, lang) };
      }
      throw err;
    }
    console.info(`[oldal] élesítve: ${elesitve} (${oldal.allapot} → elo)`);
    return { ok: true as const, elesitve, mar: false };
  });
}
