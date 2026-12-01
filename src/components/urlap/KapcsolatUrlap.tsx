'use client';

/**
 * THE CORE CONTACT FORM — `first-tenant-fixes` 2.1, design D1/D5, spec `site-contact`.
 *
 * It owns the behaviour: the fields the block declares, the submit to `/api/urlap/`, the honeypot and the
 * honest result (success only when the site reported the enquiry delivered; on anything else the visitor's
 * input stays and a sentence names the phone). A theme supplies the look only — class names (`osztaly`) and,
 * where markup must differ, render slots (`slotok`). A theme's `ContactForm.tsx` is a thin client wrapper around
 * this; gate T8 refuses a theme whose form posts anywhere else.
 */
import { Fragment, useState, type FormEvent, type ReactNode } from 'react';

import { bekuld, URLAP_VEGPONT, type Eredmeny, type UrlapAdat } from './bekuldes';

export type { UrlapAdat } from './bekuldes';

export type UrlapOsztalyok = {
  urlap: string;
  mezoKeret: string;
  cimke: string;
  mezo: string;
  szoveg: string;
  valaszto: string;
  gomb: string;
  gombSor: string;
  adatkezeles: string;
  siker: string;
  hiba: string;
  /** The result line's container (a grid theme spans it across the columns). */
  eredmeny: string;
};

type Mezo = UrlapAdat['mezok'][number];

/** What a theme slot gets for one field: the label and a ready control it may wrap or restyle. */
export type MezoSlot = { mezo: Mezo; id: string; cimke: ReactNode; vezerlo: ReactNode };

export type UrlapSlotok = {
  mezo: (p: MezoSlot) => ReactNode;
  gomb: (p: { felirat: string; folyamatban: boolean }) => ReactNode;
  uzenet: (p: Eredmeny) => ReactNode;
};

const ALAP: UrlapOsztalyok = {
  urlap: 'space-y-5',
  mezoKeret: '',
  cimke: 'block text-sm mb-1.5',
  mezo: 'w-full border-b-2 border-border bg-transparent px-0 py-3 focus:outline-none focus:border-accent',
  szoveg: 'resize-y',
  valaszto: '',
  gomb: 'w-full px-6 py-3 bg-accent text-bg-primary font-semibold',
  gombSor: 'space-y-3',
  adatkezeles: 'text-sm',
  siker: 'text-sm',
  hiba: 'text-sm',
  eredmeny: '',
};

// visually hidden, out of the tab order and the accessibility tree: a person never fills it (D5)
const CSAPDA_STILUS = { position: 'absolute', left: '-10000px', width: '1px', height: '1px', overflow: 'hidden' } as const;

export default function KapcsolatUrlap({
  adat,
  osztaly,
  slotok,
}: {
  adat: UrlapAdat;
  osztaly?: Partial<UrlapOsztalyok>;
  slotok?: Partial<UrlapSlotok>;
}) {
  const o = { ...ALAP, ...osztaly };
  const [folyamatban, setFolyamatban] = useState(false);
  const [eredmeny, setEredmeny] = useState<Eredmeny | null>(null);
  const elotag = `urlap-${adat.blokk}`;

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (folyamatban) return;
    const form = e.currentTarget;
    const fd = new FormData(form);
    const ertekek: Record<string, string> = {};
    for (const m of adat.mezok) {
      const v = fd.get(m.kulcs);
      if (typeof v === 'string' && v.trim() !== '') ertekek[m.kulcs] = v;
    }
    const csapda = fd.get('_csapda');
    setFolyamatban(true);
    setEredmeny(null);
    const r = await bekuld(adat, ertekek, typeof csapda === 'string' ? csapda : '');
    setFolyamatban(false);
    setEredmeny(r);
    // the input is cleared ONLY on success; on any failure the visitor keeps what they typed
    if (r.fajta === 'siker') form.reset();
  };

  const vezerlo = (m: Mezo, id: string): ReactNode => {
    const kozos = { id, name: m.kulcs, required: m.kotelezo, 'aria-required': m.kotelezo || undefined };
    const hely = m.placeholder ? { placeholder: m.placeholder } : {};
    if (m.fajta === 'uzenet') return <textarea {...kozos} {...hely} rows={5} className={`${o.mezo} ${o.szoveg}`.trim()} />;
    // `form-field-types` D1: a radio group, a checkbox sending „igen”, a date. The group itself carries `id`, so the outer
    // label names it and a click on the question selects nothing (proof 5.1, 2026-11-28: it used to pick the first option).
    if (m.fajta === 'radio') {
      return (
        <span role="radiogroup" id={id} aria-label={m.cimke} className="flex flex-wrap gap-x-4 gap-y-1">
          {(m.opciok ?? []).map((op, n) => (
            <span key={op} className="inline-flex items-center gap-1.5">
              <input type="radio" id={`${id}-${n}`} name={m.kulcs} value={op} required={m.kotelezo} />
              <label htmlFor={`${id}-${n}`}>{op}</label>
            </span>
          ))}
        </span>
      );
    }
    if (m.fajta === 'jelolo') return <input {...kozos} type="checkbox" value="igen" className="h-4 w-4" />;
    if (m.fajta === 'datum') return <input {...kozos} type="date" className={o.mezo} />;
    if (m.fajta === 'valasztas') {
      return (
        <select {...kozos} defaultValue="" className={`${o.mezo} ${o.valaszto}`.trim()}>
          <option value="" disabled={m.kotelezo}>
            —
          </option>
          {(m.opciok ?? []).map((op) => (
            <option key={op} value={op}>
              {op}
            </option>
          ))}
        </select>
      );
    }
    const tipus = m.fajta === 'email' ? 'email' : m.fajta === 'telefon' ? 'tel' : 'text';
    const auto = ({ nev: 'name', ceg: 'organization', telefon: 'tel', email: 'email' } as Partial<Record<Mezo['fajta'], string>>)[m.fajta];
    return <input {...kozos} {...hely} type={tipus} autoComplete={auto} className={o.mezo} />;
  };

  return (
    <form action={URLAP_VEGPONT} method="post" onSubmit={onSubmit} className={o.urlap} data-urlap={adat.blokk}>
      {adat.mezok.map((m) => {
        const id = `${elotag}-${m.kulcs}`;
        const cimke = (
          <>
            {m.cimke}
            {m.kotelezo ? <span aria-hidden="true"> *</span> : null}
            {m.kotelezo ? <span className="sr-only"> ({adat.szovegek.kotelezo})</span> : null}
          </>
        );
        const v = vezerlo(m, id);
        return slotok?.mezo ? (
          // no wrapper of ours: the slot's own element is the grid or flex item
          <Fragment key={m.kulcs}>{slotok.mezo({ mezo: m, id, cimke, vezerlo: v })}</Fragment>
        ) : (
          <div key={m.kulcs} className={o.mezoKeret || undefined}>
            <label htmlFor={id} className={o.cimke}>
              {cimke}
            </label>
            {v}
          </div>
        );
      })}
      <div aria-hidden="true" style={CSAPDA_STILUS}>
        <label htmlFor={`${elotag}-csapda`}>Web</label>
        <input id={`${elotag}-csapda`} name="_csapda" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
      <div className={o.gombSor}>
        {slotok?.gomb ? (
          slotok.gomb({ felirat: folyamatban ? adat.szovegek.kuldesFolyamatban : adat.szovegek.kuldes, folyamatban })
        ) : (
          <button type="submit" disabled={folyamatban} className={o.gomb}>
            {folyamatban ? adat.szovegek.kuldesFolyamatban : adat.szovegek.kuldes}
          </button>
        )}
        {adat.adatkezeles ? (
          <p className={o.adatkezeles}>
            <a href={adat.adatkezeles.href} className="underline">
              {adat.adatkezeles.cimke}
            </a>
          </p>
        ) : null}
      </div>
      <div aria-live="polite" data-urlap-eredmeny={eredmeny?.fajta ?? ''} className={o.eredmeny || undefined}>
        {eredmeny ? (
          slotok?.uzenet ? (
            slotok.uzenet(eredmeny)
          ) : (
            <p
              role={eredmeny.fajta === 'hiba' ? 'alert' : undefined}
              className={eredmeny.fajta === 'siker' ? o.siker : o.hiba}
            >
              {eredmeny.szoveg}
            </p>
          )
        ) : null}
      </div>
    </form>
  );
}
