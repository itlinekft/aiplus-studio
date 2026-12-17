/**
 * A TARTALOM-JEGYZÉK — `studio-menu-structure` D3, a referencia (a referencia-implementáció
 * `tartalom-jegyzek.tsx`) portja. A lapok és a cikkek EGY listában; minden sor kimondja a
 * típusát. ⚠ A cikk-sor is kap „Szerkesztés"-t (`article-lifecycle` 4.3): a cikk-nézetbe
 * (`?cikk=<szlug>`) visz, ahol a draft-előnézet és a cikk életciklusa áll.
 *
 * ⚠ A „Szerkesztés" LINK, nem gomb: a lap adatai a `?lap=`-ból szerver-oldalon állnak elő; egy
 * kliens-oldali váltás az előző lap adatait mutatná az új lap címkéjével (referencia D2).
 */
import { resolveCopy, type CopyVars } from '@/lib/copy-resolver';
import { studioUiLang } from '@/lib/studio/ui-lang-server';
import type { JegyzekNezet, JegyzekSor } from '@/lib/studio/jegyzek';
import BongeszoLink from './bongeszo-link';
import JegyzekNezetValto from './jegyzek-nezet-valto';

// The row actions are small bordered buttons (`agent-tema.css`), so a row of them keeps its size beside the badges.
const LINK = 'studio-button';

/** A jegyzék saját szövege a UI-nyelven — a szerver oldali feloldás (`resolveCopy`). */
type JegyzekFordito = (kod: string, vars?: CopyVars | null) => string;

function Tipus({ sor, t }: { sor: JegyzekSor; t: JegyzekFordito }) {
  return (
    <span className="studio-jelveny">
      {sor.tipus === 'lap' ? t('studio.contents.typePage') : t('studio.contents.typeArticle')}
    </span>
  );
}

function Allapot({ sor, t }: { sor: JegyzekSor; t: JegyzekFordito }) {
  // the badge variant: ok = live, draft = scheduled, figyelem = not live, none = never published or still a draft
  const [szoveg, jel]: [string, 'ok' | 'draft' | 'figyelem' | undefined] =
    sor.tipus === 'lap'
      ? sor.allapot === 'el'
        ? [t('studio.contents.statusLive'), 'ok']
        : sor.allapot === 'utemezett'
          ? [t('studio.contents.statusScheduled'), 'draft']
          : sor.allapot === 'nincs-publikalt'
            ? [t('studio.contents.statusNeverPublishedShort'), undefined]
            : [t('studio.contents.statusNotLive'), 'figyelem']
      : sor.allapot === 'kozzeteve'
        ? /* ⚠ UGYANAZ a szókészlet, mint a lapoké (2026-09-27): élő · ütemezett — nem „közzétéve”. */
          [t('studio.contents.statusLive'), 'ok']
        : sor.allapot === 'utemezve'
          ? [t('studio.contents.statusScheduled'), 'draft']
          : [t('studio.contents.statusDraft'), undefined];
  // a pill holds at most 12 letters at a constant width; the one shortened label keeps its full text as a tooltip
  const hosszu = sor.tipus === 'lap' && sor.allapot === 'nincs-publikalt' ? t('studio.contents.statusNeverPublished') : undefined;
  return (
    <span className="flex min-w-0 flex-wrap gap-1" data-jegyzek-allapot="">
      <span className="studio-jelveny" data-jelveny={jel} title={hosszu}>{szoveg}</span>
      {/* ⚠ A MÁSIK TENGELY, külön jelzőként (`page-draft-layer` 3.2): az élő lap nem „draft". */}
      {sor.draftVan ? (
        <span
          className="studio-jelveny"
          data-jelveny="draft"
          data-jegyzek-draft={sor.tipus === 'lap' ? sor.kulcs : `articles/${sor.slug}`}
          title={t('studio.contents.unpublishedChange')}
        >
          {t('studio.contents.unpublishedChangeShort')}
        </span>
      ) : null}
      {/* the named state of a draft today's design cannot show; the page's editor carries the way out */}
      {sor.tipus === 'lap' && sor.draftUnreadable ? (
        <span
          className="studio-jelveny"
          data-jelveny="figyelem"
          data-jegyzek-draft-unreadable={sor.kulcs}
          title={t('studio.contents.draftUnreadable')}
        >
          {t('studio.contents.draftUnreadableShort')}
        </span>
      ) : null}
    </span>
  );
}

function Muveletek({
  sor,
  t,
  szerkesztesHref,
  cikkHref,
}: {
  sor: JegyzekSor;
  t: JegyzekFordito;
  szerkesztesHref: (kulcs: string) => string;
  cikkHref: (slug: string) => string;
}) {
  // two fixed slots (Edit, Open): a missing action leaves its slot empty, so Edit never moves into Open's place
  return (
    <span className="grid grid-cols-[6.5rem_6.5rem] gap-1" data-jegyzek-muveletek="">
      {sor.tipus === 'cikk' ? (
        <a className={LINK} href={cikkHref(sor.slug)} data-jegyzek-cikk-szerkesztes={sor.slug}>
          {t('studio.contents.edit')}
        </a>
      ) : null}
      {sor.tipus === 'lap' && sor.vanNyelven ? (
        <a className={LINK} href={szerkesztesHref(sor.kulcs)} data-jegyzek-szerkesztes={sor.kulcs}>
          {t('studio.contents.edit')}
        </a>
      ) : sor.tipus === 'lap' ? (
        <span aria-hidden="true" />
      ) : null}
      {(sor.tipus === 'lap' ? sor.allapot === 'el' : sor.allapot === 'kozzeteve') ? (
        <BongeszoLink className={LINK} href={sor.url}>
          {t('studio.contents.open')}
        </BongeszoLink>
      ) : (
        <span aria-hidden="true" />
      )}
    </span>
  );
}

function Reszlet({ sor, t, nemAlapnyelv }: { sor: JegyzekSor; t: JegyzekFordito; nemAlapnyelv: string | null }) {
  if (sor.tipus === 'cikk') {
    return (
      <span className="font-mono text-xs text-neutral-500">
        {sor.slug}
        {sor.frissitve === null ? '' : ` · ${sor.frissitve.slice(0, 10)}`}
      </span>
    );
  }
  return (
    <span className="font-mono text-xs text-neutral-500">
      {t('studio.contents.pageDetails', { kulcs: sor.kulcs, blokkDb: sor.blokkDb })}
      {nemAlapnyelv !== null && !sor.vanNyelven ? (
        <span className="ml-2 text-amber-300">{t('studio.contents.missingLocale', { nyelv: nemAlapnyelv })}</span>
      ) : null}
    </span>
  );
}

export default async function TartalomJegyzek({
  sorok,
  nezet,
  nemAlapnyelv,
  szerkesztesHref,
  cikkHref,
  nezetHref,
}: {
  sorok: readonly JegyzekSor[];
  nezet: JegyzekNezet;
  /** A jegyzék nyelve, ha NEM az alapnyelv — ott a hiányzó változat kiírandó. */
  nemAlapnyelv: string | null;
  szerkesztesHref: (kulcs: string) => string;
  cikkHref: (slug: string) => string;
  nezetHref: Record<JegyzekNezet, string>;
}) {
  const lang = await studioUiLang();
  const t: JegyzekFordito = (kod, vars) => resolveCopy(kod, vars, lang);
  const lapDb = sorok.filter((s) => s.tipus === 'lap').length;
  const cikkDb = sorok.length - lapDb;
  const kulcs = (s: JegyzekSor) => (s.tipus === 'lap' ? `lap:${s.kulcs}` : `cikk:${s.slug}`);

  return (
    <section aria-label={t('studio.contents.label')} className="@container text-sm">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs text-neutral-500">{t('studio.contents.counts', { lapDb, cikkDb })}</p>
        <JegyzekNezetValto most={nezet} hrefek={nezetHref} />
      </div>

      {nezet === 'kartyak' ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-jegyzek-nezet="kartyak">
          {sorok.map((s) => (
            <li key={kulcs(s)} data-jegyzek-sor={s.tipus} className="studio-box flex flex-col gap-2">
              <span className="flex items-center gap-2">
                <Tipus sor={s} t={t} />
                <Allapot sor={s} t={t} />
              </span>
              <strong className="font-medium text-neutral-100" data-user-content>{s.cim}</strong>
              <Reszlet sor={s} t={t} nemAlapnyelv={nemAlapnyelv} />
              <span className="mt-auto">
                <Muveletek sor={s} t={t} szerkesztesHref={szerkesztesHref} cikkHref={cikkHref} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <ul
          data-jegyzek-nezet={nezet}
          className={nezet === 'tablazat' ? 'text-xs' : undefined}
        >
          {sorok.map((s) => (
            <li
              key={kulcs(s)}
              data-jegyzek-sor={s.tipus}
              className={
                // the five columns need room: in a narrow pane (or at 390 px) the table row wraps like the list row
                nezet === 'tablazat'
                  ? 'studio-row flex flex-wrap items-center gap-x-3 gap-y-1 @2xl:grid @2xl:grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,1fr)_13.5rem_13rem] @2xl:gap-3'
                  : 'studio-row flex flex-wrap items-center gap-x-3 gap-y-1'
              }
            >
              <Tipus sor={s} t={t} />
              <strong className="font-medium text-neutral-100" data-user-content>{s.cim}</strong>
              <Reszlet sor={s} t={t} nemAlapnyelv={nemAlapnyelv} />
              <Allapot sor={s} t={t} />
              <span className={nezet === 'tablazat' ? 'whitespace-nowrap' : 'ml-auto'}>
                <Muveletek sor={s} t={t} szerkesztesHref={szerkesztesHref} cikkHref={cikkHref} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
