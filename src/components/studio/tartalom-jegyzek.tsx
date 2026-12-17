/**
 * A TARTALOM-JEGYZÉK — `studio-menu-structure` D3, a referencia (a referencia-implementáció
 * `tartalom-jegyzek.tsx`) portja. A lapok és a cikkek; minden sor (vagy a csoportja) kimondja a
 * típusát. ⚠ A cikk-sor is kap „Szerkesztés"-t (`article-lifecycle` 4.3): a cikk-nézetbe
 * (`?cikk=<szlug>`) visz, ahol a draft-előnézet és a cikk életciklusa áll.
 *
 * ⚠ A „Szerkesztés" LINK, nem gomb: a lap adatai a `?lap=`-ból szerver-oldalon állnak elő; egy
 * kliens-oldali váltás az előző lap adatait mutatná az új lap címkéjével (referencia D2).
 *
 * The family screen rules (the business block's `views-design.md`, accepted on the Claude Design canvas 2026-12-17,
 * `studio-calm-ui` group 10): a repeated row action is an icon-only button named after its object (pencil = edit), and
 * every value stands in its own column. The list view therefore groups the pages and the articles, each group with its
 * own column heads; the card and table views keep their layout and share the icon actions.
 */
import { resolveCopy, type CopyVars } from '@/lib/copy-resolver';
import { studioUiLang } from '@/lib/studio/ui-lang-server';
import type { JegyzekNezet, JegyzekSor } from '@/lib/studio/jegyzek';
import BongeszoLink from './bongeszo-link';
import JegyzekNezetValto from './jegyzek-nezet-valto';
import { MegnyitasIkon, SzerkesztesIkon } from './muvelet-ikonok';

// An icon-only row action: a 40 px square bordered button (`agent-tema.css`), its name in aria-label and title.
const IKON_GOMB = 'studio-button studio-icon-button';

/** A jegyzék saját szövege a UI-nyelven — a szerver oldali feloldás (`resolveCopy`). */
type JegyzekFordito = (kod: string, vars?: CopyVars | null) => string;

function Tipus({ sor, t }: { sor: JegyzekSor; t: JegyzekFordito }) {
  return (
    <span className="studio-jelveny">
      {sor.tipus === 'lap' ? t('studio.contents.typePage') : t('studio.contents.typeArticle')}
    </span>
  );
}

/** The publish state: one pill. */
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
    <span className="flex min-w-0" data-jegyzek-allapot="">
      <span className="studio-jelveny" data-jelveny={jel} title={hosszu}>{szoveg}</span>
    </span>
  );
}

/** ⚠ A MÁSIK TENGELY, külön jelzőként (`page-draft-layer` 3.2): az élő lap nem „draft". Null when there is none. */
function DraftJelek({ sor, t }: { sor: JegyzekSor; t: JegyzekFordito }) {
  const unreadable = sor.tipus === 'lap' && sor.draftUnreadable;
  if (!sor.draftVan && !unreadable) return null;
  return (
    <span className="flex min-w-0 flex-col gap-1" data-jegyzek-allapot="">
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
  const nev = { cim: sor.cim };
  // two fixed slots (Edit, Open): a missing action leaves its slot empty, so Edit never moves into Open's place
  return (
    <span className="grid grid-cols-[40px_40px] gap-2" data-jegyzek-muveletek="">
      {sor.tipus === 'cikk' ? (
        <a
          className={IKON_GOMB}
          href={cikkHref(sor.slug)}
          aria-label={t('studio.contents.editNamed', nev)}
          title={t('studio.contents.editNamed', nev)}
          data-jegyzek-cikk-szerkesztes={sor.slug}
        >
          <SzerkesztesIkon />
        </a>
      ) : null}
      {sor.tipus === 'lap' && sor.vanNyelven ? (
        <a
          className={IKON_GOMB}
          href={szerkesztesHref(sor.kulcs)}
          aria-label={t('studio.contents.editNamed', nev)}
          title={t('studio.contents.editNamed', nev)}
          data-jegyzek-szerkesztes={sor.kulcs}
        >
          <SzerkesztesIkon />
        </a>
      ) : sor.tipus === 'lap' ? (
        <span aria-hidden="true" />
      ) : null}
      {(sor.tipus === 'lap' ? sor.allapot === 'el' : sor.allapot === 'kozzeteve') ? (
        <BongeszoLink className={IKON_GOMB} href={sor.url} label={t('studio.contents.openNamed', nev)}>
          <MegnyitasIkon />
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

/** One row of the grouped list: every value in its own column (title · draft marks / id · blocks or date · status / actions). */
function ListaSor({
  sor,
  t,
  nemAlapnyelv,
  szerkesztesHref,
  cikkHref,
  kozepCim,
}: {
  sor: JegyzekSor;
  t: JegyzekFordito;
  nemAlapnyelv: string | null;
  szerkesztesHref: (kulcs: string) => string;
  cikkHref: (slug: string) => string;
  /** The middle column's head: the column heads are aria-hidden, so the cell names itself to a screen reader. */
  kozepCim: string;
}) {
  const azonosito = sor.tipus === 'lap' ? sor.kulcs : sor.slug;
  const kozep =
    sor.tipus === 'lap'
      ? t('studio.contents.blockCount', { db: sor.blokkDb })
      : sor.frissitve === null
        ? '—'
        : sor.frissitve.slice(0, 10);
  const hianyzoNyelv = sor.tipus === 'lap' && nemAlapnyelv !== null && !sor.vanNyelven;
  return (
    <li data-jegyzek-sor={sor.tipus} className="studio-row studio-jegyzek-sor">
      <strong className="studio-jegyzek-cim font-medium text-neutral-100" data-user-content>
        {sor.cim}
      </strong>
      <span className="studio-jegyzek-draft">
        <DraftJelek sor={sor} t={t} />
      </span>
      <span className="studio-jegyzek-azonosito font-mono text-xs text-neutral-500">{azonosito}</span>
      <span className="studio-jegyzek-kozep text-xs text-neutral-300">
        <span className="sr-only">{kozepCim}: </span>
        {kozep}
      </span>
      <span className="studio-jegyzek-allapot">
        <Allapot sor={sor} t={t} />
      </span>
      <span className="studio-jegyzek-muveletek">
        <Muveletek sor={sor} t={t} szerkesztesHref={szerkesztesHref} cikkHref={cikkHref} />
      </span>
      {hianyzoNyelv ? (
        <span className="studio-jegyzek-megjegyzes text-xs text-amber-300">
          {t('studio.contents.missingLocale', { nyelv: nemAlapnyelv })}
        </span>
      ) : null}
    </li>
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
  // the pages first, then the articles: the order `jegyzekSorok` gives, kept inside each group
  const csoportok = [
    { tipus: 'lap' as const, cim: t('studio.contents.groupPages'), kozep: t('studio.contents.columnBlocks') },
    { tipus: 'cikk' as const, cim: t('studio.contents.groupArticles'), kozep: t('studio.contents.columnUpdated') },
  ].map((g) => ({ ...g, sorok: sorok.filter((s) => s.tipus === g.tipus) }));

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
              <span className="flex flex-wrap items-center gap-2">
                <Tipus sor={s} t={t} />
                <Allapot sor={s} t={t} />
                <DraftJelek sor={s} t={t} />
              </span>
              <strong className="font-medium text-neutral-100" data-user-content>{s.cim}</strong>
              <Reszlet sor={s} t={t} nemAlapnyelv={nemAlapnyelv} />
              <span className="mt-auto">
                <Muveletek sor={s} t={t} szerkesztesHref={szerkesztesHref} cikkHref={cikkHref} />
              </span>
            </li>
          ))}
        </ul>
      ) : nezet === 'tablazat' ? (
        <ul data-jegyzek-nezet={nezet} className="text-xs">
          {sorok.map((s) => (
            <li
              key={kulcs(s)}
              data-jegyzek-sor={s.tipus}
              // the five columns need room: in a narrow pane (or at 390 px) the table row wraps like a card
              className="studio-row flex flex-wrap items-center gap-x-3 gap-y-1 @2xl:grid @2xl:grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,1fr)_13.5rem_88px] @2xl:gap-3"
            >
              <Tipus sor={s} t={t} />
              <strong className="font-medium text-neutral-100" data-user-content>{s.cim}</strong>
              <Reszlet sor={s} t={t} nemAlapnyelv={nemAlapnyelv} />
              <span className="flex flex-wrap gap-1">
                <Allapot sor={s} t={t} />
                <DraftJelek sor={s} t={t} />
              </span>
              <Muveletek sor={s} t={t} szerkesztesHref={szerkesztesHref} cikkHref={cikkHref} />
            </li>
          ))}
        </ul>
      ) : (
        <div data-jegyzek-nezet={nezet} className="flex flex-col gap-3">
          {csoportok.map((g) =>
            g.sorok.length === 0 ? null : (
              <section key={g.tipus} aria-label={g.cim} data-jegyzek-csoport={g.tipus} className="studio-jegyzek-csoport">
                {/* column heads: the same grid as the rows below, so every value lines up under its head */}
                <div className="studio-jegyzek-fej" aria-hidden="true">
                  <span>{t('studio.contents.groupHeading', { cim: g.cim, db: g.sorok.length })}</span>
                  <span>{g.kozep}</span>
                  <span>{t('studio.contents.columnStatus')}</span>
                </div>
                <ul>
                  {g.sorok.map((s) => (
                    <ListaSor
                      key={kulcs(s)}
                      sor={s}
                      t={t}
                      nemAlapnyelv={nemAlapnyelv}
                      szerkesztesHref={szerkesztesHref}
                      cikkHref={cikkHref}
                      kozepCim={g.kozep}
                    />
                  ))}
                </ul>
              </section>
            ),
          )}
        </div>
      )}
    </section>
  );
}
