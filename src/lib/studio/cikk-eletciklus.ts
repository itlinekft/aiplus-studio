/**
 * A CIKK ÉLETCIKLUSÁNAK AUDITÁLT VÉGREHAJTÓJA — `article-lifecycle` D1, D2.
 *
 * A lap-végrehajtók (`lathatovaTeszLapot`, `keszletVegrehajt`, …) párja a cikkre: ugyanaz a három
 * fal, ugyanabban a sorrendben — `content.publish` képesség, a gép-alany terv-azonosítója
 * (`requireConfirmedDestructive`), `withAudit` —, és csak utána a `confirm()`.
 *
 * ⚠ A TERV ITT FRISSEN ÉPÜL, nem a hívótól jön: a kétfázisú burok (`ajto-terv.ts`) a megerősített
 * hatókört a `ketFazisu` elavulás-ellenőrzésével már összevetette a mai állapottal; egy hívótól kapott
 * írás-lista ezt megkerülné.
 */
import {
  planArticleArchive,
  planArticleHide,
  planArticlePublish,
  planArticlePublishAndShow,
  planArticleRestore,
  planArticleShow,
  type ArticlePlan,
} from '../cms/article-lifecycle.ts';
import type { ContentStore } from '../content-store/contract.ts';
import { goLiveMessage, scheduledMessage } from './golive-message.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { PageOpError, confirm } from '../pages/lifecycle.ts';
import type { AjtoValasz, DestruktivFajta } from './ajto.ts';
import { withAudit } from './audit/index.ts';
import { requireCapability, requireConfirmedDestructive } from './authz.ts';
import { valaszHibabol, type MentesFuggosegek, type MentesValasz } from './lap-mentes.ts';
import type { DiffSor } from './lap-diff.ts';
import { articleDraftKey, articleKey } from '../cms/article-read.ts';
import { CIKK_NYELV } from '../cms/cikk-nyelv.ts';
import { elerhetosegUtoirat } from './elerhetoseg.ts';
import { formatScheduleTime, normaliseScheduleTime } from '../pages/schedule-time.ts';

export function cikkTervEpito(
  lang?: CopyLang,
): Record<DestruktivFajta, (store: ContentStore, slug: string, at?: string) => Promise<ArticlePlan>> {
  return {
    kozzetetel: (store, slug) => planArticlePublish(store, slug, lang),
    // `scheduled-publish` D1: `at` (already normalised) schedules the go-live; only this kind takes it.
    lathatova: (store, slug, at) => planArticleShow(store, slug, new Date(), at, lang),
    visszavonas: planArticleHide,
    archivalas: planArticleArchive,
    visszaallitas: planArticleRestore,
    'kozzetetel-elesites': (store, slug) => planArticlePublishAndShow(store, slug, new Date(), lang),
    // `publish-menu-placement`: cikknek nincs menüje — a menü-kivétel LAPRA szól. Nevesített hiba, nem dobás.
    'menu-kivetel': async (_store, slug) => {
      throw new PageOpError(resolveCopy('studio.articleLifecycle.noMenuForArticle', { slug }, lang));
    },
    'menu-kivetel-vissza': async (_store, slug) => {
      throw new PageOpError(resolveCopy('studio.articleLifecycle.noMenuForArticle', { slug }, lang));
    },
  };
}

export const CIKK_TERV_EPITO = cikkTervEpito('hu');

const SIKER_KULCS: Record<DestruktivFajta, string> = {
  kozzetetel: 'studio.articleLifecycle.published',
  lathatova: 'studio.articleLifecycle.shown',
  visszavonas: 'studio.articleLifecycle.hidden',
  archivalas: 'studio.articleLifecycle.archived',
  visszaallitas: 'studio.articleLifecycle.restored',
  'kozzetetel-elesites': 'studio.articleLifecycle.publishedAndShown',
  'menu-kivetel': '',
  'menu-kivetel-vissza': '',
};

export async function cikkMuvelet(
  f: MentesFuggosegek,
  input: { fajta: DestruktivFajta; slug: string; tervAzonosito?: string; idopont?: string },
): Promise<MentesValasz> {
  try {
    requireCapability(f.subject, 'content.publish');
    requireConfirmedDestructive(f.subject, `cikk.${input.fajta}`, input.tervAzonosito);
    // `scheduled-publish` D2: checked again at apply time — a plan confirmed after its time is refused, not applied.
    const at = input.idopont === undefined || input.fajta !== 'lathatova' ? undefined : normaliseScheduleTime(input.idopont);
    return await withAudit(
      f.subject,
      {
        action: `cikk.${input.fajta}`,
        resource: `articles/${input.slug}`,
        tervAzonosito: input.tervAzonosito,
        ...(at === undefined ? {} : { scheduledFor: at }),
      },
      f.audit,
      async () => {
        const terv = await cikkTervEpito(f.lang)[input.fajta](f.store, input.slug, at);
        const verzio = await confirm(f.store, terv);
        // `reachability-notice` 3.1: az Élesítés gombja tervet nem mutat — a figyelmeztetés itt szól.
        const utoirat =
          input.fajta === 'lathatova' ? await elerhetosegUtoirat(f.store, { tipus: 'cikk', ut: input.slug }) : '';
        const kulcs = at === undefined ? SIKER_KULCS[input.fajta] : 'studio.articleLifecycle.scheduled';
        const ido: Record<string, string> = at === undefined ? {} : { ido: formatScheduleTime(at, f.lang === 'en' ? 'en' : 'hu') };
        // A go-live of an article, immediate or scheduled, says what a visitor really gets.
        const goesLive = at === undefined && (input.fajta === 'lathatova' || input.fajta === 'kozzetetel-elesites');
        const sikerUzenet = !kulcs
          ? ''
          : at !== undefined
            ? await scheduledMessage(f.store, kulcs, ido, f.lang)
            : goesLive
              ? await goLiveMessage(f.store, kulcs, {}, f.lang)
              : resolveCopy(kulcs, ido, f.lang);
        return { ok: true as const, uzenet: sikerUzenet + utoirat, verzio: verzio.oid };
      },
    );
  } catch (err) {
    return valaszHibabol(err, f.lang);
  }
}

/**
 * A CIKK DRAFTJÁNAK ELVETÉSE — `article-lifecycle` 4.3 (Elvetés… emberi gomb). A lapé
 * (`elvetDraftot`) mintájára destruktív: a szerkesztő MENTETT munkáját viszi el, ezért a gép-alany
 * terv nélkül itt is elakad. Az élő cikk nem változik.
 */
export async function cikkDraftElvet(
  f: MentesFuggosegek,
  input: { slug: string; tervAzonosito?: string },
): Promise<MentesValasz> {
  try {
    requireCapability(f.subject, 'content.publish');
    requireConfirmedDestructive(f.subject, 'cikk.draft-elvetes', input.tervAzonosito);
    return await withAudit(
      f.subject,
      { action: 'cikk.draft-elvetes', resource: `articles/${input.slug}`, tervAzonosito: input.tervAzonosito },
      f.audit,
      async () => {
        if ((await f.store.read(articleDraftKey(input.slug))) === null) {
          return { ok: false as const, hiba: 'nincs_draft' as const, uzenet: resolveCopy('studio.articleLifecycle.noDraft', { slug: input.slug }, f.lang) };
        }
        const verzio = await confirm(f.store, {
          writes: [{ op: 'delete', path: articleDraftKey(input.slug) }],
          message: `studio: cikk draft ELVETVE — ${input.slug}`,
          expectedVersion: await f.store.head(),
          dependentPaths: [],
        });
        return { ok: true as const, uzenet: resolveCopy('studio.articleLifecycle.draftDiscarded', {}, f.lang), verzio: verzio.oid };
      },
    );
  } catch (err) {
    return valaszHibabol(err);
  }
}

/**
 * A cikk mezői, amik a változáslistán megjelennek — a láthatóság (`publishAt`) a sáv másik tengelye. `tags` is a draft
 * field the tag tool writes: without it a tag-only draft read „no difference” in the publish dialog, and the pane's
 * follower never saw it.
 */
const CIKK_DIFF_MEZOK = ['title', 'summary', 'body', 'heroImage', 'type', 'tags'] as const;

/** The article's change list, and whether a draft exists at all (a draft equal to the live article has no rows). */
export type CikkValtozasValasz = AjtoValasz<{ sorok: DiffSor[]; draftVan: boolean }>;

/**
 * A CIKK VÁLTOZÁSLISTÁJA a Publikálás… párbeszédéhez — a lap `lapValtozasai`-nak párja,
 * ugyanabban a `DiffSor` alakban, hogy a sáv ugyanúgy mutassa.
 */
export async function cikkValtozasai(f: Pick<MentesFuggosegek, 'store'>, slug: string): Promise<CikkValtozasValasz> {
  try {
    const olvas = async (k: string) => {
      const d = await f.store.read(k);
      return d === null ? null : (JSON.parse(new TextDecoder().decode(d.bytes)) as Record<string, unknown>);
    };
    const [elo, draft] = await Promise.all([olvas(articleKey(slug)), olvas(articleDraftKey(slug))]);
    if (draft === null) return { ok: true, sorok: [], draftVan: false };
    const nyelv = typeof draft.lang === 'string' ? draft.lang : CIKK_NYELV;
    const ki = { lap: `articles/${slug}`, nyelv };
    if (elo === null) return { ok: true, sorok: [{ ...ki, fajta: 'uj-lap' }], draftVan: true };
    const sorok: DiffSor[] = CIKK_DIFF_MEZOK.filter((m) => JSON.stringify(elo[m]) !== JSON.stringify(draft[m])).map(
      (m) => ({ ...ki, mezo: m, fajta: 'mezo', regi: elo[m], uj: draft[m] }),
    );
    return { ok: true, sorok, draftVan: true };
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}
