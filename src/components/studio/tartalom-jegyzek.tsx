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

const LINK = 'text-neutral-300 underline-offset-2 hover:text-neutral-100 hover:underline';

/** A jegyzék saját szövege a UI-nyelven — a szerver oldali feloldás (`resolveCopy`). */
type JegyzekFordito = (kod: string, vars?: CopyVars | null) => string;

function Tipus({ sor, t }: { sor: JegyzekSor; t: JegyzekFordito }) {
  return (
    <span className="rounded border border-neutral-700 px-1.5 font-mono text-[10px] uppercase tracking-wide text-neutral-400">
      {sor.tipus === 'lap' ? t('studio.contents.typePage') : t('studio.contents.typeArticle')}
    </span>
  );
}

function Allapot({ sor, t }: { sor: JegyzekSor; t: JegyzekFordito }) {
  const [szoveg, jel] =
    sor.tipus === 'lap'
      ? sor.allapot === 'el'
        ? [t('studio.contents.statusLive'), 'text-emerald-300 border-emerald-500/50']
        : sor.allapot === 'utemezett'
          ? [t('studio.contents.statusScheduled'), 'text-sky-300 border-sky-500/50']
          : sor.allapot === 'nincs-publikalt'
            ? [t('studio.contents.statusNeverPublished'), 'text-neutral-400 border-neutral-600']
            : [t('studio.contents.statusNotLive'), 'text-amber-300 border-amber-500/60']
      : sor.allapot === 'kozzeteve'
        ? /* ⚠ UGYANAZ a szókészlet, mint a lapoké (2026-09-27): élő · ütemezett — nem „közzétéve”. */
          [t('studio.contents.statusLive'), 'text-emerald-300 border-emerald-500/50']
        : sor.allapot === 'utemezve'
          ? [t('studio.contents.statusScheduled'), 'text-sky-300 border-sky-500/50']
          : [t('studio.contents.statusDraft'), 'text-neutral-400 border-neutral-600'];
  return (
    <span className="flex gap-1">
      <span className={`rounded border px-1.5 text-[11px] ${jel}`}>{szoveg}</span>
      {/* ⚠ A MÁSIK TENGELY, külön jelzőként (`page-draft-layer` 3.2): az élő lap nem „draft". */}
      {sor.draftVan ? (
        <span
          className="rounded border border-violet-400/60 px-1.5 text-[11px] text-violet-200"
          data-jegyzek-draft={sor.tipus === 'lap' ? sor.kulcs : `articles/${sor.slug}`}
        >
          {t('studio.contents.unpublishedChange')}
        </span>
      ) : null}
      {/* the named state of a draft today's design cannot show; the page's editor carries the way out */}
      {sor.tipus === 'lap' && sor.draftUnreadable ? (
        <span className="rounded border border-amber-500/60 px-1.5 text-[11px] text-amber-200" data-jegyzek-draft-unreadable={sor.kulcs}>
          {t('studio.contents.draftUnreadable')}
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
  return (
    <span className="flex gap-3 text-xs">
      {sor.tipus === 'cikk' ? (
        <a className={LINK} href={cikkHref(sor.slug)} data-jegyzek-cikk-szerkesztes={sor.slug}>
          {t('studio.contents.edit')}
        </a>
      ) : null}
      {sor.tipus === 'lap' && sor.vanNyelven ? (
        <a className={LINK} href={szerkesztesHref(sor.kulcs)} data-jegyzek-szerkesztes={sor.kulcs}>
          {t('studio.contents.edit')}
        </a>
      ) : null}
      {(sor.tipus === 'lap' ? sor.allapot === 'el' : sor.allapot === 'kozzeteve') ? (
        <BongeszoLink className={LINK} href={sor.url}>
          {t('studio.contents.open')}
        </BongeszoLink>
      ) : null}
    </span>
  );
}

function Reszlet({ sor, t, nemAlapnyelv }: { sor: JegyzekSor; t: JegyzekFordito; nemAlapnyelv: string | null }) {
  if (sor.tipus === 'cikk') {
    return (
      <span className="font-mono text-[11px] text-neutral-500">
        {sor.slug}
        {sor.frissitve === null ? '' : ` · ${sor.frissitve.slice(0, 10)}`}
      </span>
    );
  }
  return (
    <span className="font-mono text-[11px] text-neutral-500">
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
    <section aria-label={t('studio.contents.label')} className="text-sm">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs text-neutral-500">{t('studio.contents.counts', { lapDb, cikkDb })}</p>
        <JegyzekNezetValto most={nezet} hrefek={nezetHref} />
      </div>

      {nezet === 'kartyak' ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-jegyzek-nezet="kartyak">
          {sorok.map((s) => (
            <li key={kulcs(s)} data-jegyzek-sor={s.tipus} className="flex flex-col gap-2 rounded border border-neutral-800 p-3">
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
          className={nezet === 'tablazat' ? 'divide-y divide-neutral-900 text-xs' : 'divide-y divide-neutral-800'}
        >
          {sorok.map((s) => (
            <li
              key={kulcs(s)}
              data-jegyzek-sor={s.tipus}
              className={
                nezet === 'tablazat'
                  ? 'grid grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,1fr)_5.5rem_auto] items-center gap-3 py-1'
                  : 'flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5'
              }
            >
              <Tipus sor={s} t={t} />
              <strong className="font-medium text-neutral-100" data-user-content>{s.cim}</strong>
              <Reszlet sor={s} t={t} nemAlapnyelv={nemAlapnyelv} />
              <Allapot sor={s} t={t} />
              <span className={nezet === 'tablazat' ? '' : 'ml-auto'}>
                <Muveletek sor={s} t={t} szerkesztesHref={szerkesztesHref} cikkHref={cikkHref} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
