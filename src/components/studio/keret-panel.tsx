'use client';

/**
 * THE „KERET" TAB — `design-import-complete` 2.3, design D3. The site frame: the announcement bar, the footer's text
 * and links, and the contact section's paragraph. A save writes the DRAFT (one field per call, `keret-mentes.ts`);
 * the live site changes only when the person publishes here. Company facts are not here: they are the „Cégadatok"
 * tab (`ceg.json`).
 */
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { keretKozzetetelAction, keretMentesAction } from '@/app/[locale]/(studio)/studio/actions';
import type { ContentVersion } from '@/lib/content-store/contract';
import { KERET_KORLAT, linkKulcs, type KeretUt, type LablecLink, type OldalKeret } from '@/lib/oldal-keret/keret';
import { keretHibakSzoveg } from '@/lib/studio/keret-hiba-cimke';

const MEZO = 'mt-1 w-full border border-neutral-700 bg-neutral-900 px-2 py-1 text-sm text-neutral-100';
const GOMB = 'border border-neutral-600 px-3 py-1.5 text-sm disabled:opacity-40';

export type KeretNyelv = {
  /** The base the editor shows: the draft if there is one, else the published frame. */
  readonly szerkesztoi: OldalKeret | null;
  readonly vanDraft: boolean;
  readonly vanPublikalt: boolean;
  /** The `from` of each redirect row a published page shadows now (`page-redirects` D3): marked, never fired. */
  readonly redirectsShadowed?: readonly string[];
};

type LinkSor = { key: string; cimke: string; href: string };

/** An editable list of frame links (the footer's and the 404 page's): label and target per row, keys kept. */
function LinkLista({ elotag, linkek, set, max }: { elotag: string; linkek: LinkSor[]; set: (l: LinkSor[]) => void; max: number }) {
  const t = useTranslations();
  const setLinkek = set;
  return (
    <>
        <p className="text-xs text-neutral-400">{t('studio.frame.links', { max: max })}</p>
        {linkek.map((l, i) => (
          <div key={l.key || `uj-${i}`} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2" data-keret-link={`${elotag}.${i}`}>
            <Mezo cim={t('studio.frame.label')} nev={`${elotag}.${i}.cimke`} ertek={l.cimke} set={(v) => setLinkek(linkek.map((x, j) => (j === i ? { ...x, cimke: v } : x)))} max={KERET_KORLAT.cimke} />
            <Mezo cim={t('studio.frame.target')} nev={`${elotag}.${i}.href`} ertek={l.href} set={(v) => setLinkek(linkek.map((x, j) => (j === i ? { ...x, href: v } : x)))} max={KERET_KORLAT.href} />
            <button type="button" className={GOMB} onClick={() => setLinkek(linkek.filter((_, j) => j !== i))} aria-label={t('studio.frame.deleteLinkLabel', { n: i + 1 })}>
              {t('studio.frame.delete')}
            </button>
          </div>
        ))}
        <button
          type="button"
          className={GOMB}
          disabled={linkek.length >= max}
          onClick={() => setLinkek([...linkek, { key: '', cimke: '', href: '' }])}
          data-keret-uj-link={elotag}
        >
          {t('studio.frame.newLink')}
        </button>
    </>
  );
}

function Mezo({ cim, ertek, set, max, sorok, nev }: { cim: string; ertek: string; set: (v: string) => void; max: number; sorok?: number; nev: string }) {
  const t = useTranslations();
  return (
    <label className="block text-xs text-neutral-300">
      {cim} <span className="text-neutral-500">{t('studio.frame.maxChars', { max })}</span>
      {sorok ? (
        <textarea className={MEZO} rows={sorok} value={ertek} maxLength={max} onChange={(e) => set(e.target.value)} data-keret-mezo={nev} />
      ) : (
        <input className={MEZO} value={ertek} maxLength={max} onChange={(e) => set(e.target.value)} data-keret-mezo={nev} />
      )}
    </label>
  );
}

function NyelvSzerkeszto({
  locale,
  adat,
  verzio,
  setVerzio,
}: {
  locale: string;
  adat: KeretNyelv;
  verzio: ContentVersion;
  setVerzio: (v: ContentVersion) => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [fut, startTransition] = useTransition();
  const [allapot, setAllapot] = useState<string | null>(null);
  const k = adat.szerkesztoi ?? { v: 1 as const };
  const shadowed = new Set(adat.redirectsShadowed ?? []);
  const [savbar, setSavbar] = useState(k.savbar?.szoveg ?? '');
  const [savbarCimke, setSavbarCimke] = useState(k.savbar?.link?.cimke ?? '');
  const [savbarHref, setSavbarHref] = useState(k.savbar?.link?.href ?? '');
  const [lablec, setLablec] = useState(k.lablec?.szoveg ?? '');
  const [linkek, setLinkek] = useState<LinkSor[]>((k.lablec?.linkek ?? []).map((l) => ({ ...l })));
  const [bevezeto, setBevezeto] = useState(k.kapcsolat?.bevezeto ?? '');
  const [gomb, setGomb] = useState(k.fejlec?.gomb ?? '');
  const [nfCim, setNfCim] = useState(k.notFound?.title ?? '');
  const [nfSzoveg, setNfSzoveg] = useState(k.notFound?.text ?? '');
  const [nfLinkek, setNfLinkek] = useState<LinkSor[]>((k.notFound?.links ?? []).map((l) => ({ ...l })));

  const ures = (s: string) => s.trim() === '';
  /** The value each field path would get now; `null` removes it. */
  function ertekek(): [KeretUt, unknown][] {
    const kulcsolt = (sorok: LinkSor[]): LablecLink[] => {
      const foglalt = new Set(sorok.map((l) => l.key).filter(Boolean));
      return sorok
        .filter((l) => !ures(l.cimke) || !ures(l.href))
        .map((l) => {
          const key = l.key || linkKulcs(l.cimke, foglalt);
          foglalt.add(key);
          return { key, cimke: l.cimke, href: l.href };
        });
    };
    const lista = kulcsolt(linkek);
    const nfLista = kulcsolt(nfLinkek);
    return [
      ['savbar.szoveg', ures(savbar) ? null : savbar],
      ['savbar.link', ures(savbarCimke) && ures(savbarHref) ? null : { cimke: savbarCimke, href: savbarHref }],
      ['lablec.szoveg', ures(lablec) ? null : lablec],
      ['lablec.linkek', lista.length === 0 ? null : lista],
      ['kapcsolat.bevezeto', ures(bevezeto) ? null : bevezeto],
      ['fejlec.gomb', ures(gomb) ? null : gomb],
      ['notFound.title', ures(nfCim) ? null : nfCim],
      ['notFound.text', ures(nfSzoveg) ? null : nfSzoveg],
      ['notFound.links', nfLista.length === 0 ? null : nfLista],
    ];
  }
  /** What the editor started from, for the same paths, so only a changed field is sent. */
  const kiindulas: Record<KeretUt, unknown> = {
    'savbar.szoveg': k.savbar?.szoveg ?? null,
    'savbar.link': k.savbar?.link ?? null,
    'lablec.szoveg': k.lablec?.szoveg ?? null,
    'lablec.linkek': k.lablec?.linkek ?? null,
    'kapcsolat.bevezeto': k.kapcsolat?.bevezeto ?? null,
    'fejlec.gomb': k.fejlec?.gomb ?? null,
    'notFound.title': k.notFound?.title ?? null,
    'notFound.text': k.notFound?.text ?? null,
    'notFound.links': k.notFound?.links ?? null,
    // Written by the person's Claude only (`page-redirects` D5): the panel lists it, never sends it.
    'redirects.list': k.redirects?.list ?? null,
  };

  function ment() {
    setAllapot(null);
    startTransition(async () => {
      let v = verzio;
      let irt = 0;
      for (const [ut, ertek] of ertekek()) {
        if (JSON.stringify(ertek) === JSON.stringify(kiindulas[ut])) continue;
        const r = await keretMentesAction({ locale, ut, ertek, expectedVersion: v });
        if (!r.ok) {
          if (r.hiba === 'rossz_argumentum' && 'hibak' in r && r.hibak && r.hibak.length > 0) {
            setAllapot(keretHibakSzoveg(r.hibak, (k, valtozok) => t(k, valtozok)));
          } else {
            setAllapot(r.uzenet);
          }
          router.refresh();
          return;
        }
        if ('verzio' in r && r.verzio) v = { oid: r.verzio };
        if ('irva' in r && r.irva) irt++;
      }
      setVerzio(v);
      setAllapot(irt > 0 ? t('studio.frame.savedToDraft') : t('studio.frame.noChange'));
      router.refresh();
    });
  }

  return (
    <div className="space-y-3" data-keret-nyelv={locale}>
      <fieldset className="space-y-2 border border-neutral-800 p-2">
        <legend className="px-1 text-xs font-semibold text-neutral-200">{t('studio.frame.barTitle')}</legend>
        <Mezo cim={t('studio.frame.text')} nev="savbar.szoveg" ertek={savbar} set={setSavbar} max={KERET_KORLAT.savbarSzoveg} sorok={2} />
        <div className="grid grid-cols-2 gap-2">
          <Mezo cim={t('studio.frame.linkLabel')} nev="savbar.link.cimke" ertek={savbarCimke} set={setSavbarCimke} max={KERET_KORLAT.cimke} />
          <Mezo cim={t('studio.frame.linkTarget')} nev="savbar.link.href" ertek={savbarHref} set={setSavbarHref} max={KERET_KORLAT.href} />
        </div>
      </fieldset>
      <fieldset className="space-y-2 border border-neutral-800 p-2">
        <legend className="px-1 text-xs font-semibold text-neutral-200">{t('studio.frame.footerTitle')}</legend>
        <Mezo cim={t('studio.frame.text')} nev="lablec.szoveg" ertek={lablec} set={setLablec} max={KERET_KORLAT.lablecSzoveg} sorok={2} />
        <LinkLista elotag="lablec.linkek" linkek={linkek} set={setLinkek} max={KERET_KORLAT.linkek} />
      </fieldset>
      <fieldset className="space-y-2 border border-neutral-800 p-2">
        <legend className="px-1 text-xs font-semibold text-neutral-200">{t('studio.frame.contactTitle')}</legend>
        <Mezo cim={t('studio.frame.intro')} nev="kapcsolat.bevezeto" ertek={bevezeto} set={setBevezeto} max={KERET_KORLAT.bevezeto} sorok={3} />
      </fieldset>
      <fieldset className="space-y-2 border border-neutral-800 p-2">
        <legend className="px-1 text-xs font-semibold text-neutral-200">{t('studio.frame.headerTitle')}</legend>
        <Mezo cim={t('studio.frame.contactButtonLabel')} nev="fejlec.gomb" ertek={gomb} set={setGomb} max={KERET_KORLAT.gomb} />
      </fieldset>
      <fieldset className="space-y-2 border border-neutral-800 p-2">
        <legend className="px-1 text-xs font-semibold text-neutral-200">{t('studio.frame.notFoundTitle')}</legend>
        <p className="text-xs text-neutral-400">{t('studio.frame.notFoundHint')}</p>
        <Mezo cim={t('studio.frame.notFoundHeading')} nev="notFound.title" ertek={nfCim} set={setNfCim} max={KERET_KORLAT.notFoundTitle} />
        <Mezo cim={t('studio.frame.text')} nev="notFound.text" ertek={nfSzoveg} set={setNfSzoveg} max={KERET_KORLAT.notFoundText} sorok={2} />
        <LinkLista elotag="notFound.links" linkek={nfLinkek} set={setNfLinkek} max={KERET_KORLAT.notFoundLinks} />
      </fieldset>
      <fieldset className="space-y-2 border border-neutral-800 p-2" data-frame-redirects="">
        <legend className="px-1 text-xs font-semibold text-neutral-200">{t('studio.frame.redirectsTitle')}</legend>
        <p className="text-xs text-neutral-400">{t('studio.frame.redirectsHint', { max: KERET_KORLAT.redirects })}</p>
        {(k.redirects?.list ?? []).length === 0 ? (
          <p className="text-xs text-neutral-500">{t('studio.frame.redirectsNone')}</p>
        ) : (
          <ul className="space-y-1 text-xs text-neutral-300">
            {(k.redirects?.list ?? []).map((r) => (
              <li key={r.from} className="break-all font-mono" {...(shadowed.has(r.from) ? { 'data-redirect-shadowed': '' } : {})}>
                {r.from} → {r.to}
                {shadowed.has(r.from) ? <span className="ml-2 font-sans text-amber-300">{t('studio.frame.redirectShadowed')}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </fieldset>
      <button type="button" className={`${GOMB} bg-neutral-100 font-semibold text-neutral-950`} disabled={fut} onClick={ment} data-keret-mentes>
        {t('studio.frame.saveDraft')}
      </button>
      {allapot ? (
        <p role="status" className="text-xs text-neutral-200">
          {allapot}
        </p>
      ) : null}
    </div>
  );
}

export default function KeretPanel({
  nyelvek,
  adat,
  kezdetiVerzio,
  publikalhat,
}: {
  nyelvek: readonly string[];
  adat: Readonly<Record<string, KeretNyelv>>;
  kezdetiVerzio: ContentVersion;
  publikalhat: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [fut, startTransition] = useTransition();
  const [verzio, setVerzio] = useState<ContentVersion>(kezdetiVerzio);
  const [nyelv, setNyelv] = useState(nyelvek[0] ?? 'hu');
  const [allapot, setAllapot] = useState<string | null>(null);
  const vanDraft = nyelvek.some((l) => adat[l]?.vanDraft);

  function publikal() {
    setAllapot(null);
    startTransition(async () => {
      const r = await keretKozzetetelAction({ expectedVersion: verzio });
      setAllapot(r.uzenet ?? (r.ok ? t('studio.frame.published') : t('studio.frame.publishFailed')));
      router.refresh();
    });
  }

  return (
    <div className="space-y-3 border border-neutral-800 bg-neutral-950 p-3" data-keret-panel>
      <p className="text-xs text-neutral-400">
        {t('studio.frame.overview')}
      </p>
      <p className="text-xs text-neutral-300" data-keret-allapot>
        {vanDraft ? t('studio.frame.stateUnpublishedDraft') : nyelvek.some((l) => adat[l]?.vanPublikalt) ? t('studio.frame.statePublished') : t('studio.frame.stateNone')}
      </p>
      {nyelvek.length > 1 ? (
        <div className="flex gap-2" role="tablist" aria-label={t('studio.frame.languageTabs')}>
          {nyelvek.map((l) => (
            <button key={l} type="button" role="tab" aria-selected={l === nyelv} className={`${GOMB} ${l === nyelv ? 'bg-neutral-800' : ''}`} onClick={() => setNyelv(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      ) : null}
      <NyelvSzerkeszto key={nyelv} locale={nyelv} adat={adat[nyelv] ?? { szerkesztoi: null, vanDraft: false, vanPublikalt: false }} verzio={verzio} setVerzio={setVerzio} />
      {publikalhat ? (
        <button type="button" className={`${GOMB} border-emerald-600 text-emerald-200`} disabled={fut || !vanDraft} onClick={publikal} data-keret-publikalas>
          {t('studio.frame.publish')}
        </button>
      ) : (
        <p className="text-xs text-neutral-500">{t('studio.frame.publishNeedsRight')}</p>
      )}
      {allapot ? (
        <p role="status" className="text-xs text-neutral-200">
          {allapot}
        </p>
      ) : null}
    </div>
  );
}
