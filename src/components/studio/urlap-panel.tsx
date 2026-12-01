'use client';

/**
 * THE CONTACT FORM PANEL — `studio-form-panel` D5, beside a contact block in the page editor.
 *
 * The client sets the block's form here: its fields from the closed list, the button text and the privacy link,
 * without seeing the `urlap` JSON. It keeps a local copy for typing and writes the WHOLE form through the store
 * (`tar.urlapBeallit`) on blur and on every discrete action; the store validates against the closed schema, gives
 * the keys and applies the translated-page lock. A refused write leaves the draft as it was and shows the store's
 * sentence. The page's Save carries it into the draft, as every other edit.
 */
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import type { SzerkesztoTar } from '@/lib/studio/ajto-allapot';
import { ALAP_MEZOK, CIMKE_MAX, GOMB_MAX, MEZO_FAJTAK, OPCIOS_FAJTAK, PLACEHOLDER_MAX, SZOVEGES_FAJTAK, type MezoFajta, type Urlap, type UrlapMezo } from '@/lib/urlap/mezok';

/** `form-field-types` D2b: the kinds with an option list, and the text-like kinds with a placeholder. */
const opcios = (f: MezoFajta) => OPCIOS_FAJTAK.includes(f);
const szoveges = (f: MezoFajta) => SZOVEGES_FAJTAK.includes(f);

/** The catalogue keys of the kind names as the editor reads them (the visitor sees each field's own label). */
const FAJTA_KULCS = {
  nev: 'studio.form.kind.name',
  ceg: 'studio.form.kind.company',
  telefon: 'studio.form.kind.phone',
  email: 'studio.form.kind.email',
  valasztas: 'studio.form.kind.choice',
  uzenet: 'studio.form.kind.message',
  szoveg: 'studio.form.kind.text',
  radio: 'studio.form.kind.radio',
  jelolo: 'studio.form.kind.checkbox',
  datum: 'studio.form.kind.date',
} as const satisfies Readonly<Record<MezoFajta, string>>;

const mezoCls = 'w-full rounded border border-neutral-800 bg-transparent px-2 py-1 text-xs text-neutral-200';
const gombCls = 'rounded border border-neutral-700 px-2 py-0.5 text-xs text-neutral-300 hover:border-neutral-500 disabled:opacity-40';

export function UrlapPanel({ blokkId, urlap, tar, zar }: { blokkId: string; urlap: Urlap | undefined; tar: SzerkesztoTar; zar?: string }) {
  const t = useTranslations();
  const fajtaNev = (f: MezoFajta) => t(FAJTA_KULCS[f]);
  const alapOpciok = () => [t('studio.form.defaultOption1'), t('studio.form.defaultOption2')];
  const [helyi, setHelyi] = useState<Urlap | undefined>(urlap);
  const [uzenet, setUzenet] = useState<string | null>(null);
  const [ujFajta, setUjFajta] = useState<MezoFajta>('telefon');
  // the store is the truth: an outside change (undo, reload, a save) replaces the local copy
  const kulso = JSON.stringify(urlap ?? null);
  useEffect(() => setHelyi(urlap), [kulso]); // eslint-disable-line react-hooks/exhaustive-deps

  function ir(uj: Urlap | null) {
    // an empty privacy address means "not set yet": the form is written without it, the typed label stays local
    const irando = uj === null ? null : uresLinkNelkul(uj);
    if (JSON.stringify(irando) === JSON.stringify(urlap ?? null)) {
      setUzenet(null);
      return;
    }
    const v = tar.urlapBeallit(blokkId, irando);
    // a refusal leaves the draft as it was and keeps what the editor typed, with the reason under the form
    setUzenet(v.ok ? null : v.uzenet);
  }
  const mezok = helyi?.mezok ?? ALAP_MEZOK;
  const valt = (i: number, m: Partial<UrlapMezo>): Urlap => ({ ...helyi, mezok: mezok.map((x, n) => (n === i ? { ...x, ...m } : x)) });

  if (!urlap) {
    return (
      <div data-urlap-panel={blokkId} className="rounded border border-neutral-800 p-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400">
          <span className="uppercase tracking-wide">{t('studio.form.title')}</span>
          <span className="text-neutral-600">{t('studio.form.noForm')}</span>
          <button type="button" data-urlap-hozzaad="" className={gombCls} disabled={zar !== undefined} title={zar} onClick={() => ir({ mezok: ALAP_MEZOK })}>
            {t('studio.form.addForm')}
          </button>
        </div>
        {uzenet ? <p className="mt-1 text-xs text-amber-300">{uzenet}</p> : null}
      </div>
    );
  }

  const adatkezeles = helyi?.adatkezeles;
  return (
    <div data-urlap-panel={blokkId} className="space-y-2 rounded border border-neutral-800 p-2">
      <div className="flex items-center justify-between gap-2 text-xs text-neutral-400">
        <span className="uppercase tracking-wide">{t('studio.form.title')}</span>
        <button type="button" data-urlap-eltavolit="" className={gombCls} disabled={zar !== undefined} title={zar} onClick={() => ir(null)}>
          {t('studio.form.removeForm')}
        </button>
      </div>

      <ol className="space-y-2">
        {mezok.map((m, i) => (
          <li key={m.key ?? `${m.fajta}-${i}`} data-urlap-mezo={i} className="space-y-1 rounded border border-neutral-900 p-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label={t('studio.form.fieldKindLabel', { n: i + 1 })}
                data-urlap-fajta=""
                className="rounded border border-neutral-800 bg-neutral-950 px-1 py-0.5 text-xs text-neutral-200"
                value={m.fajta}
                disabled={zar !== undefined}
                onChange={(e) => {
                  const fajta = e.target.value as MezoFajta;
                  ir(valt(i, { fajta, opciok: opcios(fajta) ? m.opciok ?? alapOpciok() : undefined, placeholder: szoveges(fajta) ? m.placeholder : undefined }));
                }}
              >
                {MEZO_FAJTAK.map((f) => (
                  <option key={f} value={f}>
                    {fajtaNev(f)}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1 text-xs text-neutral-400">
                <input type="checkbox" data-urlap-kotelezo="" checked={m.kotelezo === true} onChange={(e) => ir(valt(i, { kotelezo: e.target.checked }))} />
                {t('studio.form.required')}
              </label>
              <span className="ml-auto flex gap-1">
                <button type="button" aria-label={t('studio.form.moveUp')} className={gombCls} disabled={i === 0 || zar !== undefined} onClick={() => ir({ ...helyi, mezok: csere(mezok, i, i - 1) })}>
                  ↑
                </button>
                <button type="button" aria-label={t('studio.form.moveDown')} className={gombCls} disabled={i === mezok.length - 1 || zar !== undefined} onClick={() => ir({ ...helyi, mezok: csere(mezok, i, i + 1) })}>
                  ↓
                </button>
                <button
                  type="button"
                  aria-label={t('studio.form.deleteField')}
                  data-urlap-mezo-torol=""
                  className={gombCls}
                  disabled={mezok.length === 1 || zar !== undefined}
                  title={mezok.length === 1 ? t('studio.form.lastFieldHint') : zar}
                  onClick={() => ir({ ...helyi, mezok: mezok.filter((_, n) => n !== i) })}
                >
                  ×
                </button>
              </span>
            </div>
            <input
              aria-label={t('studio.form.fieldLabelLabel', { n: i + 1 })}
              data-urlap-cimke=""
              className={mezoCls}
              maxLength={CIMKE_MAX}
              placeholder={fajtaNev(m.fajta)}
              value={m.cimke ?? ''}
              onChange={(e) => setHelyi(valt(i, { cimke: e.target.value || undefined }))}
              onBlur={() => helyi && ir(helyi)}
            />
            {szoveges(m.fajta) ? (
              <input
                aria-label={t('studio.form.fieldPlaceholderLabel', { n: i + 1 })}
                data-urlap-placeholder=""
                className={mezoCls}
                maxLength={PLACEHOLDER_MAX}
                placeholder={t('studio.form.fieldPlaceholderHint')}
                value={m.placeholder ?? ''}
                onChange={(e) => setHelyi(valt(i, { placeholder: e.target.value || undefined }))}
                onBlur={() => helyi && ir(helyi)}
              />
            ) : null}
            {opcios(m.fajta) ? (
              <textarea
                aria-label={t('studio.form.fieldOptionsLabel', { n: i + 1 })}
                data-urlap-opciok=""
                className={`${mezoCls} resize-y`}
                rows={Math.min(6, Math.max(2, (m.opciok ?? []).length))}
                value={(m.opciok ?? []).join('\n')}
                onChange={(e) => setHelyi(valt(i, { opciok: e.target.value.split('\n') }))}
                onBlur={() => helyi && ir(valt(i, { opciok: (m.opciok ?? []).map((o) => o.trim()).filter(Boolean) }))}
              />
            ) : null}
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t('studio.form.newFieldKind')}
          data-urlap-uj-fajta=""
          className="rounded border border-neutral-800 bg-neutral-950 px-1 py-0.5 text-xs text-neutral-200"
          value={ujFajta}
          onChange={(e) => setUjFajta(e.target.value as MezoFajta)}
        >
          {MEZO_FAJTAK.map((f) => (
            <option key={f} value={f}>
              {fajtaNev(f)}
            </option>
          ))}
        </select>
        <button
          type="button"
          data-urlap-mezo-hozzaad=""
          className={gombCls}
          disabled={zar !== undefined}
          title={zar}
          onClick={() => ir({ ...helyi, mezok: [...mezok, { fajta: ujFajta, cimke: fajtaNev(ujFajta), ...(opcios(ujFajta) ? { opciok: alapOpciok() } : {}) }] })}
        >
          {t('studio.form.addField')}
        </button>
      </div>

      <label className="block text-xs text-neutral-400">
        {t('studio.form.buttonText')}
        <input
          data-urlap-gomb=""
          className={`${mezoCls} mt-0.5`}
          maxLength={GOMB_MAX}
          placeholder={t('studio.form.buttonPlaceholder')}
          value={helyi?.gomb ?? ''}
          onChange={(e) => setHelyi({ ...helyi, gomb: e.target.value || undefined })}
          onBlur={() => helyi && ir(helyi)}
        />
      </label>

      <fieldset className="space-y-1">
        <legend className="text-xs text-neutral-400">{t('studio.form.privacyTitle')}</legend>
        <input
          aria-label={t('studio.form.privacyHrefLabel')}
          data-urlap-adatkezeles-href=""
          className={mezoCls}
          placeholder={t('studio.form.privacyHrefPlaceholder')}
          value={adatkezeles?.href ?? ''}
          onChange={(e) => setHelyi({ ...helyi, adatkezeles: { href: e.target.value, cimke: adatkezeles?.cimke ?? t('studio.form.privacyTitle') } })}
          onBlur={() => helyi && ir(helyi)}
        />
        <input
          aria-label={t('studio.form.privacyLinkLabel')}
          data-urlap-adatkezeles-cimke=""
          className={mezoCls}
          maxLength={CIMKE_MAX}
          placeholder={t('studio.form.privacyTitle')}
          value={adatkezeles?.cimke ?? ''}
          onChange={(e) => setHelyi({ ...helyi, adatkezeles: { href: adatkezeles?.href ?? '', cimke: e.target.value } })}
          onBlur={() => helyi && ir(helyi)}
        />
        {!urlap.adatkezeles ? (
          <p data-urlap-adatkezeles-hianyzik="" className="text-xs text-amber-300">
            {t('studio.publishGate.privacyMissing')}
          </p>
        ) : null}
      </fieldset>

      {uzenet ? (
        <p data-urlap-hiba="" role="alert" className="text-xs text-amber-300">
          {uzenet}
        </p>
      ) : null}
    </div>
  );
}

function csere<T>(t: readonly T[], a: number, b: number): T[] {
  const uj = [...t];
  [uj[a], uj[b]] = [uj[b]!, uj[a]!];
  return uj;
}

/** An empty address means "no privacy link yet", not an invalid one. */
function uresLinkNelkul(u: Urlap): Urlap {
  if (u.adatkezeles && u.adatkezeles.href.trim() === '') {
    const { adatkezeles: _nincs, ...tobbi } = u;
    return tobbi;
  }
  return u;
}
