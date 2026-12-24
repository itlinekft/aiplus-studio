'use client';

/**
 * THE „CÉGADATOK" TAB — `first-run-in-desktop` 3.3, design D4. The person's own save of the company details
 * (`ceg.json`). While the site is being built the person's Claude usually writes them (`set_company_details`); after
 * go-live that tool stores a PROPOSAL (`ceg-javaslat`), and the save happens here. The rules are the shared core's
 * (`ceg-beallitas.ts`): a refused field is named, its value never echoed.
 *
 * `ceg-javaslat` D6: a fresh proposal opens pre-filled (laid over the live values, the changed fields marked); a stale
 * one (a touched field changed since) leaves the live values in the form and is loaded only on the person's click.
 * The save sends the proposal's id, and the core removes it in the same commit; „Javaslat elvetése" removes it alone.
 */
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { cegJavaslatElvetAction, cegMentesAction } from '@/app/[locale]/(studio)/studio/actions';
import { answered } from '@/components/studio/answered';
import { routing } from '@/i18n/routing';
import { descriptionFromForm } from '@/lib/oldal/ceg-description';
import { NAPOK, type CegAdat, type CegMezo, type Nap, type Nyitvatartas } from '@/lib/oldal/ceg';
import { servicesFromText, servicesKeepingEnglish, servicesToText } from '@/lib/oldal/ceg-services';
import type { CegJavaslatNezet } from '@/lib/studio/ceg-javaslat';
import { CEG_MEZO_KULCS as MEZO_KULCS, CEG_NAP_KULCS as NAP_KULCS, cegHibakSzoveg } from '@/lib/studio/ceg-hiba-cimke';

/** A site with an English version needs the English texts too: a sample left there blocks the go-live. */
const HAS_ENGLISH = (routing.locales as readonly string[]).includes('en');

const MEZO = 'studio-field mt-1 w-full';
/* a suggested field: the role class owns the border, so the amber mark is a ring beside it */
const MEZO_JELOLT = 'studio-field mt-1 w-full ring-1 ring-amber-400';

type NapIdo = { nyit: string; zar: string };

/**
 * `kereshetoseg-mag` D2: the panel edits one interval per day. A stored day with two intervals (a lunch break) cannot
 * be shown that way, so the grid is then read-only and the hours are left as they are unless the person clears them.
 */
function naponkent(ny: readonly Nyitvatartas[] | undefined): { napok: Record<Nap, NapIdo>; tobbes: boolean } {
  const napok = Object.fromEntries(NAPOK.map((n) => [n, { nyit: '', zar: '' }])) as Record<Nap, NapIdo>;
  let tobbes = false;
  for (const e of ny ?? []) {
    for (const n of e.napok) {
      if (napok[n].nyit !== '') tobbes = true;
      else napok[n] = { nyit: e.nyit, zar: e.zar };
    }
  }
  return { napok, tobbes };
}

/** The grid back to entries: days with the same hours share one entry, in week order; an empty day is closed. */
function bejegyzesek(napok: Record<Nap, NapIdo>): Nyitvatartas[] {
  const ki: { napok: Nap[]; nyit: string; zar: string }[] = [];
  for (const n of NAPOK) {
    const { nyit, zar } = napok[n];
    if (nyit.trim() === '' && zar.trim() === '') continue;
    const meglevo = ki.find((e) => e.nyit === nyit.trim() && e.zar === zar.trim());
    if (meglevo) meglevo.napok.push(n);
    else ki.push({ napok: [n], nyit: nyit.trim(), zar: zar.trim() });
  }
  return ki;
}

/** The form's state, from a document (the live one, or the proposal laid over it). */
type Urlap = {
  forras: CegAdat;
  telefon: string;
  email: string;
  adoszam: string;
  /** The „no tax number” box: stored as `adoszam: ""`. */
  noTaxNumber: boolean;
  registrationNumber: string;
  irsz: string;
  telepules: string;
  utca: string;
  terulet: string;
  leirasHu: string;
  leirasEn: string;
  szolgHu: string;
  szolgEn: string;
  profilok: string;
  napok: Record<Nap, NapIdo>;
  tobbes: boolean;
};

function urlapBol(c: CegAdat | null): Urlap {
  const k = c ?? { v: 1 as const };
  const ny = naponkent(k.nyitvatartas);
  return {
    forras: k,
    telefon: k.telefon ?? '',
    email: k.email ?? '',
    adoszam: k.adoszam ?? '',
    noTaxNumber: k.adoszam === '',
    registrationNumber: k.registrationNumber ?? '',
    irsz: k.szekhely?.iranyitoszam ?? '',
    telepules: k.szekhely?.telepules ?? '',
    utca: k.szekhely?.utca ?? '',
    terulet: (k.terulet ?? []).join(', '),
    leirasHu: k.leiras?.hu ?? '',
    leirasEn: k.leiras?.en ?? '',
    szolgHu: servicesToText(k.szolgaltatasok).hu,
    szolgEn: servicesToText(k.szolgaltatasok).en,
    profilok: (k.profilok ?? []).join('\n'),
    napok: ny.napok,
    tobbes: ny.tobbes,
  };
}

function Jel() {
  const t = useTranslations();
  return <span className="studio-jelveny ml-2" data-jelveny="figyelem">{t('studio.company.suggestionBadge')}</span>;
}

function Mezo({ cim, nev, ertek, set, sugo, jelolt, kikapcsolva }: { cim: string; nev: string; ertek: string; set: (v: string) => void; sugo?: string; jelolt?: boolean; kikapcsolva?: boolean }) {
  return (
    <label className="studio-label block">
      {cim}
      {jelolt ? <Jel /> : null}
      <input className={jelolt ? MEZO_JELOLT : MEZO} name={nev} value={ertek} disabled={kikapcsolva} onChange={(e) => set(e.target.value)} data-ceg-mezo={nev} data-ceg-jelolt={jelolt ? '' : undefined} />
      {sugo ? <span className="mt-1 block text-xs text-neutral-500">{sugo}</span> : null}
    </label>
  );
}

export default function CegPanel({
  kezdeti,
  elo,
  javaslat,
  version,
  publikalhat = true,
}: {
  kezdeti: CegAdat | null;
  /** `cegVersion` of `kezdeti`. */
  version: string;
  elo: boolean;
  javaslat: CegJavaslatNezet | null;
  publikalhat?: boolean;
}) {
  const router = useRouter();
  const t = useTranslations();
  const mezoLista = (m: readonly CegMezo[]) => m.map((x) => t(MEZO_KULCS[x])).join(', ');
  const [fut, startTransition] = useTransition();
  const [allapot, setAllapot] = useState<string | null>(null);
  const friss = (j: CegJavaslatNezet | null) => j !== null && j.elavult.length === 0;
  // whether the form holds the proposal: a fresh one at once, a stale one only after „Javaslat betöltése"
  const [betoltve, setBetoltve] = useState(friss(javaslat));
  const [u, setU] = useState<Urlap>(() => urlapBol(friss(javaslat) ? javaslat!.ertekek : kezdeti));
  // the version the form's values were taken from, not the latest one: a refresh that keeps the values keeps it too
  const [openedVersion, setOpenedVersion] = useState(version);
  const [nyitvaValtozott, setNyitvaValtozott] = useState(false);
  const [servicesEdited, setServicesEdited] = useState(false);

  // A new proposal after a refresh replaces the form (fresh) or is offered (stale); a removed one leaves the saved values.
  const [latott, setLatott] = useState(javaslat?.id ?? null);
  if ((javaslat?.id ?? null) !== latott) {
    setLatott(javaslat?.id ?? null);
    setBetoltve(friss(javaslat));
    if (friss(javaslat)) {
      setU(urlapBol(javaslat!.ertekek));
      setOpenedVersion(version);
      setNyitvaValtozott(false);
      setServicesEdited(false);
    }
  }

  const aktiv = betoltve && javaslat !== null ? javaslat : null;
  const jelolt = (m: CegMezo) => aktiv !== null && aktiv.valtozott.includes(m);
  const allit = (mezo: keyof Omit<Urlap, 'forras' | 'napok' | 'tobbes' | 'noTaxNumber'>) => (v: string) => setU((r) => ({ ...r, [mezo]: v }));
  const napAllit = (n: Nap, mezo: keyof NapIdo, v: string) => {
    setU((r) => ({ ...r, napok: { ...r.napok, [n]: { ...r.napok[n], [mezo]: v } } }));
    setNyitvaValtozott(true);
  };

  const servicesChange = (field: 'szolgHu' | 'szolgEn') => (v: string) => {
    allit(field)(v);
    setServicesEdited(true);
  };

  function betolt() {
    if (javaslat === null) return;
    setU(urlapBol(javaslat.ertekek));
    setOpenedVersion(version);
    setNyitvaValtozott(false);
    setServicesEdited(false);
    setBetoltve(true);
    setAllapot(null);
  }

  function elvet() {
    if (javaslat === null) return;
    setAllapot(null);
    startTransition(async () => {
      const v = await answered(cegJavaslatElvetAction(javaslat.id));
      if (v === null) return setAllapot(t('studio.requestFailed'));
      if (v.ok) {
        setBetoltve(false);
        setU(urlapBol(kezdeti));
        setOpenedVersion(version);
        setNyitvaValtozott(false);
        setServicesEdited(false);
        setAllapot(t('studio.company.suggestionDismissed'));
        router.refresh();
      } else {
        setAllapot(v.uzenet);
      }
    });
  }

  // An emptied field is removed (null); a filled one replaces the old value.
  const ertek = (s: string) => (s.trim() === '' ? null : s);
  function ment() {
    setAllapot(null);
    const szekhelyUres = [u.irsz, u.telepules, u.utca].every((x) => x.trim() === '');
    const leirasEn = HAS_ENGLISH ? u.leirasEn.trim() : u.forras.leiras?.en;
    // the proposal's opening hours go with the save as proposed when the form cannot edit them
    const nyitvaJavaslatbol = aktiv !== null && aktiv.mezok.includes('nyitvatartas') && !nyitvaValtozott;
    const nyitvatartas = nyitvaValtozott
      ? { nyitvatartas: bejegyzesek(u.napok).length ? bejegyzesek(u.napok) : null }
      : nyitvaJavaslatbol
        ? { nyitvatartas: aktiv.ertekek.nyitvatartas ?? null }
        : {};
    // sent when the boxes were edited or the proposal carries the list
    const szolgaltatasok =
      servicesEdited || (aktiv !== null && aktiv.mezok.includes('szolgaltatasok')) ? { szolgaltatasok: HAS_ENGLISH ? servicesFromText(u.szolgHu, u.szolgEn) : servicesKeepingEnglish(u.szolgHu, u.forras.szolgaltatasok) } : {};
    startTransition(async () => {
      const v = await answered(cegMentesAction(
        {
          // a stored "" is the explicit „no public phone” and stays: null would bring a build-time sample back
          telefon: u.forras.telefon === '' && u.telefon.trim() === '' ? '' : ertek(u.telefon),
          email: ertek(u.email),
          // "" is „this site has no tax number”: null would bring a build-time sample back
          adoszam: u.noTaxNumber ? '' : ertek(u.adoszam),
          registrationNumber: ertek(u.registrationNumber),
          szekhely: szekhelyUres ? null : { iranyitoszam: u.irsz, telepules: u.telepules, utca: u.utca },
          terulet: u.terulet.trim() === '' ? null : u.terulet.split(',').map((x) => x.trim()).filter(Boolean),
          leiras: descriptionFromForm(u.leirasHu, leirasEn),
          profilok: u.profilok.trim() === '' ? null : u.profilok.split('\n').map((x) => x.trim()).filter(Boolean),
          // sent only when the grid was edited or the proposal carries it, so a stored lunch-break day is never
          // flattened by an unrelated save
          ...nyitvatartas,
          ...szolgaltatasok,
        },
        openedVersion,
        aktiv?.id,
      ));
      if (v === null) return setAllapot(t('studio.requestFailed'));
      if (v.ok) {
        // only the base moves: the boxes keep what the person has typed, also during the save
        setU((r) => ({ ...r, forras: v.ceg }));
        if (v.version !== undefined) setOpenedVersion(v.version);
        setAllapot(v.irva ? t('studio.company.saved') : v.javaslatTorolve ? t('studio.company.noChangeSuggestionRemoved') : t('studio.company.noChange'));
        setBetoltve(false);
        router.refresh();
      } else if (v.hiba === 'rossz_argumentum' && 'hibak' in v && v.hibak.length > 0) {
        const nyitvaErtek = 'nyitvatartas' in nyitvatartas ? nyitvatartas.nyitvatartas : u.forras.nyitvatartas;
        setAllapot(cegHibakSzoveg(v.hibak, nyitvaErtek, (k, valtozok) => t(k, valtozok)));
      } else {
        setAllapot(v.uzenet);
      }
    });
  }

  return (
    <div className="studio-box space-y-3" data-ceg-panel>
      <p className="text-xs text-neutral-400">
        {/* `ceg.json` drives the live footer, contact page and public MCP directly on save (`BH-8`). */}
        {elo
          ? t('studio.company.introLive')
          : t('studio.company.introBuilding')}
      </p>
      {javaslat !== null ? (
        <div
          className={`space-y-2 rounded-[10px] border p-3 text-xs ${aktiv ? 'border-amber-400 text-amber-100' : 'border-red-400 text-red-100'}`}
          data-ceg-javaslat={javaslat.id}
          data-ceg-javaslat-allapot={aktiv ? 'betoltve' : 'elavult'}
        >
          {aktiv ? (
            <p>
              {t('studio.company.suggestionLoaded', { fields: mezoLista(javaslat.mezok) })}
            </p>
          ) : (
            <p>
              {t('studio.company.suggestionStale', { fields: mezoLista(javaslat.mezok), changed: mezoLista(javaslat.elavult) })}
            </p>
          )}
          <p className="text-xs text-neutral-400">{t('studio.company.preparedAt', { time: javaslat.ido })}</p>
          <div className="flex gap-2">
            {aktiv ? null : (
              <button type="button" className="studio-button" disabled={fut} onClick={betolt} data-ceg-javaslat-betolt>
                {t('studio.company.loadSuggestion')}
              </button>
            )}
            <button type="button" className="studio-button" data-variant="quiet" disabled={fut} onClick={elvet} data-ceg-javaslat-elvet>
              {t('studio.company.dismissSuggestion')}
            </button>
          </div>
        </div>
      ) : null}
      <Mezo cim={t('studio.company.labelPhone')} nev="telefon" ertek={u.telefon} set={allit('telefon')} jelolt={jelolt('telefon')} />
      <Mezo cim={t('studio.company.labelEmail')} nev="email" ertek={u.email} set={allit('email')} jelolt={jelolt('email')} />
      <Mezo cim={t('studio.company.labelTaxNumber')} nev="adoszam" ertek={u.noTaxNumber ? '' : u.adoszam} set={allit('adoszam')} jelolt={jelolt('adoszam')} kikapcsolva={u.noTaxNumber} />
      <label className="studio-label flex items-center gap-2">
        <input type="checkbox" checked={u.noTaxNumber} onChange={(e) => setU((r) => ({ ...r, noTaxNumber: e.target.checked }))} data-ceg-no-tax-number />
        {t('studio.company.noTaxNumber')}
      </label>
      <Mezo
        cim={t('studio.company.labelRegistrationNumber')}
        nev="registrationNumber"
        ertek={u.registrationNumber}
        set={allit('registrationNumber')}
        jelolt={jelolt('registrationNumber')}
        sugo={t('studio.company.registrationNumberHint')}
      />
      <div className="grid grid-cols-3 gap-2">
        <Mezo cim={t('studio.company.labelPostcode')} nev="iranyitoszam" ertek={u.irsz} set={allit('irsz')} jelolt={jelolt('szekhely')} />
        <Mezo cim={t('studio.company.labelCity')} nev="telepules" ertek={u.telepules} set={allit('telepules')} jelolt={jelolt('szekhely')} />
        <Mezo cim={t('studio.company.labelStreet')} nev="utca" ertek={u.utca} set={allit('utca')} jelolt={jelolt('szekhely')} />
      </div>
      <Mezo
        cim={t('studio.company.labelArea')}
        nev="terulet"
        ertek={u.terulet}
        set={allit('terulet')}
        jelolt={jelolt('terulet')}
        sugo={t('studio.company.areaHint')}
      />
      <label className="studio-label block">
        {t('studio.company.labelDescription')}
        {jelolt('leiras') ? <Jel /> : null}
        <textarea className={jelolt('leiras') ? MEZO_JELOLT : MEZO} rows={3} value={u.leirasHu} onChange={(e) => allit('leirasHu')(e.target.value)} data-ceg-mezo="leiras" />
      </label>
      {HAS_ENGLISH ? (
        <label className="studio-label block">
          {t('studio.company.labelDescriptionEn')}
          {jelolt('leiras') ? <Jel /> : null}
          <textarea className={jelolt('leiras') ? MEZO_JELOLT : MEZO} rows={3} value={u.leirasEn} onChange={(e) => allit('leirasEn')(e.target.value)} data-ceg-mezo="leiras-en" />
        </label>
      ) : null}
      <label className="studio-label block">
        {t('studio.company.labelServices')}
        {jelolt('szolgaltatasok') ? <Jel /> : null}
        <textarea className={jelolt('szolgaltatasok') ? MEZO_JELOLT : MEZO} rows={4} value={u.szolgHu} onChange={(e) => servicesChange('szolgHu')(e.target.value)} data-ceg-mezo="szolgaltatasok" />
        <span className="mt-1 block text-xs text-neutral-500">{t('studio.company.servicesHint')}</span>
      </label>
      {HAS_ENGLISH ? (
        <label className="studio-label block">
          {t('studio.company.labelServicesEn')}
          <textarea className={jelolt('szolgaltatasok') ? MEZO_JELOLT : MEZO} rows={4} value={u.szolgEn} onChange={(e) => servicesChange('szolgEn')(e.target.value)} data-ceg-mezo="szolgaltatasok-en" />
        </label>
      ) : null}
      <label className="studio-label block">
        {t('studio.company.labelProfiles')}
        {jelolt('profilok') ? <Jel /> : null}
        <textarea className={jelolt('profilok') ? MEZO_JELOLT : MEZO} rows={3} value={u.profilok} onChange={(e) => allit('profilok')(e.target.value)} data-ceg-mezo="profilok" />
        <span className="mt-1 block text-xs text-neutral-500">
          {t('studio.company.profilesHint')}
        </span>
      </label>
      <fieldset className="studio-label" data-ceg-mezo="nyitvatartas">
        <legend>
          {t('studio.company.labelOpeningHours')}
          {jelolt('nyitvatartas') ? <Jel /> : null}
        </legend>
        {u.tobbes ? (
          <p className="mt-1 text-xs text-amber-200">
            {aktiv !== null && aktiv.mezok.includes('nyitvatartas')
              ? t('studio.company.twoIntervalsSuggestion')
              : t('studio.company.twoIntervalsSaved')}
          </p>
        ) : null}
        <div className="mt-1 grid grid-cols-[6rem_1fr_1fr] items-center gap-1">
          {NAPOK.map((n) => (
            <div key={n} className="contents">
              <span>{t(NAP_KULCS[n])}</span>
              <input
                className={jelolt('nyitvatartas') ? MEZO_JELOLT : MEZO}
                aria-label={t('studio.company.dayOpens', { day: t(NAP_KULCS[n]) })}
                value={u.napok[n].nyit}
                disabled={u.tobbes}
                onChange={(e) => napAllit(n, 'nyit', e.target.value)}
                placeholder="08:00"
              />
              <input
                className={jelolt('nyitvatartas') ? MEZO_JELOLT : MEZO}
                aria-label={t('studio.company.dayCloses', { day: t(NAP_KULCS[n]) })}
                value={u.napok[n].zar}
                disabled={u.tobbes}
                onChange={(e) => napAllit(n, 'zar', e.target.value)}
                placeholder="17:00"
              />
            </div>
          ))}
        </div>
        <span className="mt-1 block text-xs text-neutral-500">
          {t('studio.company.closedDayHint')}
        </span>
      </fieldset>
      <button
        type="button"
        className="studio-button studio-elsodleges" data-variant="primary"
        disabled={fut || (elo && !publikalhat)}
        onClick={ment}
        data-ceg-mentes
      >
        {t('studio.company.save')}
      </button>
      {elo && !publikalhat ? <p className="text-xs text-neutral-500" data-ceg-jog-hiany>{t('studio.company.saveNeedsRight')}</p> : null}
      {allapot ? (
        <p role="status" className="text-xs text-neutral-200">
          {allapot}
        </p>
      ) : null}
    </div>
  );
}
