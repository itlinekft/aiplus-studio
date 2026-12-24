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
import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { holds, offeredOptions, shownKeys, type Answers } from '../../lib/urlap/conditions.ts';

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
  /** The progress line and the back button of a form asked in steps. */
  haladas: string;
  vissza: string;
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
  haladas: 'text-sm',
  vissza: 'text-sm underline',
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
  // D3: until mounted every question shows and no conditional one is required, so the form works without JavaScript
  const [mounted, setMounted] = useState(false);
  const [answers, setAnswers] = useState<Answers>({});
  const [stepAt, setStepAt] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const stepped = adat.mezok.some((m) => (m.step ?? 1) > 1);
  const flow = stepped || adat.mezok.some((m) => m.showWhen || m.optionsWhen);
  // a stepped form that was sent shows its thank-you instead of the questions (a one-page form keeps its place)
  const done = stepped && eredmeny?.fajta === 'siker';
  useEffect(() => {
    // the form shrinks to one sentence, which can leave it above the screen of a visitor who sent from the last step
    if (done) resultRef.current?.scrollIntoView({ block: 'center' });
  }, [done]);

  const read = (form: HTMLFormElement): Record<string, string | string[]> => {
    const fd = new FormData(form);
    const out: Record<string, string | string[]> = {};
    for (const m of adat.mezok) {
      if (m.fajta === 'multiselect') {
        const list = fd.getAll(m.kulcs).filter((v): v is string => typeof v === 'string');
        if (list.length) out[m.kulcs] = list;
      } else {
        const v = fd.get(m.kulcs);
        if (typeof v === 'string' && v.trim() !== '') out[m.kulcs] = v;
      }
    }
    return out;
  };
  useEffect(() => {
    // what the browser restored or the visitor typed before the script arrived counts too
    if (formRef.current) setAnswers(read(formRef.current));
    setMounted(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // an answer the script ticked (`optionsWhen`) fires no change event: read it back, so what depends on it opens
    if (!mounted || !flow || !formRef.current) return;
    const next = read(formRef.current);
    if (JSON.stringify(next) !== JSON.stringify(answers)) setAnswers(next);
  }, [answers, mounted]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = mounted
    ? shownKeys(adat.mezok.map((m) => ({ key: m.kulcs, ...(m.showWhen ? { showWhen: m.showWhen } : {}) })), answers)
    : new Set(adat.mezok.map((m) => m.kulcs));
  // a hidden question's leftover answer narrows nothing, as on the server
  const live: Answers = Object.fromEntries(Object.entries(answers).filter(([k]) => shown.has(k)));
  // a step whose every question is hidden is skipped and not counted
  const steps = [...new Set(adat.mezok.filter((m) => shown.has(m.kulcs)).map((m) => m.step ?? 1))];
  const at = Math.min(stepAt, Math.max(0, steps.length - 1));
  const paged = mounted && stepped;
  const lastStep = !paged || at === steps.length - 1;
  // the count holds every step not yet ruled out, so it does not jump once the first answer opens the later ones
  const open = new Map<string, Mezo>();
  for (const m of adat.mezok) {
    const c = m.showWhen;
    if (!c || (open.has(c.field) && (answers[c.field] === undefined || shown.has(m.kulcs)))) open.set(m.kulcs, m);
  }
  const counted = [...new Set([...open.values()].map((m) => m.step ?? 1))];
  const position = counted.indexOf(steps[at] ?? 1) + 1;
  const inStep = (m: Mezo) => shown.has(m.kulcs) && (!paged || (m.step ?? 1) === steps[at]);

  /** The first missing or ill-formed answer of the open step; the browser says which. */
  const stepComplete = (form: HTMLFormElement): boolean => {
    const given = read(form);
    for (const m of adat.mezok.filter(inStep)) {
      if (m.fajta === 'multiselect') {
        if (m.kotelezo && !given[m.kulcs]) {
          setEredmeny({ fajta: 'hiba', szoveg: adat.szovegek.hibasMezo.replace('{mezo}', m.cimke) });
          return false;
        }
        continue;
      }
      for (const el of form.elements) {
        if ((el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) && el.name === m.kulcs && !el.reportValidity()) return false;
      }
    }
    return true;
  };
  const goTo = (n: number) => {
    setEredmeny(null);
    setStepAt(n);
  };

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (folyamatban) return;
    const form = e.currentTarget;
    if (flow && !stepComplete(form)) return;
    // Enter on an earlier step asks the next one; nothing is sent yet
    if (!lastStep) return goTo(at + 1);
    const given = read(form);
    const ertekek = Object.fromEntries(Object.entries(given).filter(([k]) => shown.has(k)));
    // a required list of boxes has no native `required`
    const missing = adat.mezok.find((m) => m.fajta === 'multiselect' && m.kotelezo && shown.has(m.kulcs) && !ertekek[m.kulcs]);
    if (missing) return setEredmeny({ fajta: 'hiba', szoveg: adat.szovegek.hibasMezo.replace('{mezo}', missing.cimke) });
    const fd = new FormData(form);
    const csapda = fd.get('_csapda');
    setFolyamatban(true);
    setEredmeny(null);
    const r = await bekuld(adat, ertekek, typeof csapda === 'string' ? csapda : '');
    setFolyamatban(false);
    setEredmeny(r);
    // the input is cleared ONLY on success; on any failure the visitor keeps what they typed
    if (r.fajta === 'siker') {
      form.reset();
      setAnswers({});
      setStepAt(0);
    }
  };

  const vezerlo = (m: Mezo, id: string): ReactNode => {
    // a conditional question is required only once the script decides whether it is shown
    const required = m.kotelezo && (!m.showWhen || (mounted && shown.has(m.kulcs)));
    const kozos = { id, name: m.kulcs, required, 'aria-required': required || undefined };
    const hely = m.placeholder ? { placeholder: m.placeholder } : {};
    // until mounted every option shows (no script, no narrowing: the server still refuses one not offered)
    const options = mounted ? offeredOptions(m.opciok ?? [], m.optionsWhen, live) : (m.opciok ?? []);
    // where a rule named the offer, its first option is ticked for the visitor; the key remounts it so the tick applies
    const tick = mounted && m.optionsWhen?.some((r) => holds(r.showWhen, live)) ? options[0] : undefined;
    if (m.fajta === 'uzenet') return <textarea {...kozos} {...hely} rows={5} className={`${o.mezo} ${o.szoveg}`.trim()} />;
    // `form-field-types` D1: a radio group, a checkbox sending „igen”, a date. The group itself carries `id`, so the outer
    // label names it and a click on the question selects nothing (proof 5.1, 2026-11-28: it used to pick the first option).
    if (m.fajta === 'radio') {
      return (
        <span role="radiogroup" id={id} aria-label={m.cimke} className="flex flex-wrap gap-x-4 gap-y-1">
          {options.map((op, n) => (
            <span key={op === tick ? `${op}-tick` : op} className="inline-flex items-center gap-1.5">
              <input type="radio" id={`${id}-${n}`} name={m.kulcs} value={op} required={required} defaultChecked={op === tick || undefined} />
              <label htmlFor={`${id}-${n}`}>{op}</label>
            </span>
          ))}
        </span>
      );
    }
    if (m.fajta === 'multiselect') {
      return (
        <span role="group" id={id} aria-label={m.cimke} className="flex flex-col gap-y-1">
          {options.map((op, n) => (
            <span key={op} className="inline-flex items-center gap-1.5">
              <input type="checkbox" id={`${id}-${n}`} name={m.kulcs} value={op} />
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
          {options.map((op) => (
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
    <form
      ref={formRef}
      action={URLAP_VEGPONT}
      method="post"
      onSubmit={onSubmit}
      onChange={flow ? (e) => setAnswers(read(e.currentTarget)) : undefined}
      // a hidden field must not block the send with a message nobody sees: `stepComplete` checks the shown ones
      noValidate={(mounted && flow) || undefined}
      className={o.urlap}
      data-urlap={adat.blokk}
      data-urlap-kesz={done || undefined}
    >
      {/* which form this is, for a post without a script (D6) */}
      <input type="hidden" name="_page" value={adat.oldal} />
      <input type="hidden" name="_locale" value={adat.nyelv} />
      <input type="hidden" name="_block" value={adat.blokk} />
      {stepped ? (
        // in the server's markup, hidden until paged: a theme that reveals the form's children on scroll must see it
        <p className={o.haladas} style={!done && paged && counted.length > 1 ? undefined : { display: 'none' }} data-urlap-lepes={position} aria-live="polite">
          <progress value={position} max={counted.length} className="mr-2 align-middle" />
          {adat.szovegek.progress?.replace('{step}', String(position)).replace('{total}', String(counted.length))}
        </p>
      ) : null}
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
        const field = slotok?.mezo ? (
          // no wrapper of ours: the slot's own element is the grid or flex item
          slotok.mezo({ mezo: m, id, cimke, vezerlo: v })
        ) : (
          <div className={o.mezoKeret || undefined}>
            <label htmlFor={id} className={o.cimke}>
              {cimke}
            </label>
            {v}
          </div>
        );
        // hidden, not removed: going back keeps what was answered
        return flow ? (
          <div key={m.kulcs} data-urlap-mezo={m.kulcs} style={{ display: !done && inStep(m) ? 'contents' : 'none' }}>
            {field}
          </div>
        ) : (
          <Fragment key={m.kulcs}>{field}</Fragment>
        );
      })}
      <div aria-hidden="true" style={CSAPDA_STILUS}>
        <label htmlFor={`${elotag}-csapda`}>Web</label>
        <input id={`${elotag}-csapda`} name="_csapda" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
      <div className={o.gombSor} style={done ? { display: 'none' } : undefined}>
        {adat.notice && lastStep ? <p className={o.adatkezeles}>{adat.notice}</p> : null}
        {paged && at > 0 ? (
          <button type="button" className={o.vissza} onClick={() => goTo(at - 1)}>
            {adat.szovegek.back}
          </button>
        ) : null}
        {!lastStep ? (
          // a submit button: Enter and the click take the same way through `onSubmit`
          <button key="next" type="submit" className={o.gomb}>
            {adat.szovegek.next}
          </button>
        ) : slotok?.gomb ? (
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
      <div ref={resultRef} aria-live="polite" data-urlap-eredmeny={eredmeny?.fajta ?? ''} className={o.eredmeny || undefined}>
        {eredmeny ? (
          slotok?.uzenet ? (
            slotok.uzenet(eredmeny)
          ) : (
            <p
              role={eredmeny.fajta === 'hiba' ? 'alert' : undefined}
              className={`whitespace-pre-line ${eredmeny.fajta === 'siker' ? o.siker : o.hiba}`}
            >
              {eredmeny.szoveg}
            </p>
          )
        ) : null}
      </div>
    </form>
  );
}
