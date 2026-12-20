'use client';

/**
 * A TÖRLÉS (ARCHIVÁLÁS) MEGERŐSÍTŐ PÁRBESZÉDE — `studio-destructive-ops` 6.1, D3.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ EZ A PÁRBESZÉD NEM ÍR SAJÁT FIGYELMEZTETÉST
 * ══════════════════════════════════════════════════════════════════════════
 * A sáv többi megerősítése (Elvetés, Elrejtés) a szövegét a komponensben hordozza, és ez ott
 * megengedhető: azok a műveletek egyetlen dokumentumot érintenek, és a hatókörük nem függ a tár
 * állapotától. Az ARCHIVÁLÁS más — a hatóköre MÉRT adat: hány nyelven van a lap, mely menüpontok
 * mutatnak rá, mely dokumentum-kulcsok mozdulnak. Egy itt megfogalmazott mondat ezt csak
 * TIPPELNI tudná, és a tipp az első menü-átrendezés után hazudna.
 *
 * Ezért a szöveg a SZERVERÉ: az első fázis (`archival()` terv-azonosító NÉLKÜL) tervet ad, és
 * abban jön a `figyelmeztetes` — UGYANAZ a mondat, amit az ajtón az agent is megkap (D3). Ez a
 * komponens megjeleníti, VÁLTOZATLANUL, és csak a gesztust adja hozzá.
 *
 * ⚠ AMI KÖVETKEZIK EBBŐL: a párbeszéd MEGNYITÁSA már szerver-hívás. Ez nem szépséghiba, hanem
 * a szerkezet: terv nélkül nincs mit megerősíteni, és egy előre kitalált szöveggel megnyitott
 * párbeszéd pontosan azt a megerősítést venné el, ami az egész művelet értelme. A hívás
 * NEM ír — ezt a `studio-destructive-ops` 3.3 selftestje méri (a tár feje sem mozdul).
 */
import { useTranslations } from 'next-intl';
import MegerositesKerdes from './megerosites-kerdes';
import type { AjtoTerv, DestruktivValasz } from '@/lib/studio/ajto';
import { documentNamesOf, paneWarning, partResolver, type HasTranslator } from '@/lib/studio/torles-figyelmeztetes';
import { documentLabelText } from '@/lib/studio/site-snapshot-view';
import { planFailedVars } from '@/lib/studio/plan-failed';

export type TorlesParbeszedProps = {
  lap: string;
  /** A TERV-fázis eredménye: a szerver figyelmeztetése és a hatóköre. `null`, amíg töltődik. */
  terv: AjtoTerv | null;
  /** A terv-kérés NEVESÍTETT hibája, ha volt — a párbeszéd ekkor nem ajánl megerősítést. */
  hiba: string | null;
  fut: boolean;
  /** A megerősítés: a kapott terv-azonosítóval alkalmaz. */
  megerosit: (tervAzonosito: string) => void;
  megse: () => void;
  /**
   * A TARTÓ osztálya — a sáv adja, mert a sáv tudja, hogy a párbeszédei épp LEBEGNEK-e.
   *
   * ⚠ Nem itt beégetve: a művelet-sáv 2026-09-27-én lebegő rétegre váltott (`LEBEGO`), és egy
   * saját `m-3`-mal pozicionáló párbeszéd ettől kicsúszott volna a többi alól — a megerősítést
   * pedig épp a szerkesztő szeme előtt kell megjeleníteni.
   */
  osztaly?: string;
  /**
   * A KÉRDÉS és a megerősítő gomb felirata — `studio-door-1-7`: a visszaállítás ugyanezt a
   * kétfázisú párbeszédet használja. Alapértelmezés: az archiválás szövegei.
   */
  kerdes?: string;
  igenSzoveg?: string;
  muveletNev?: string;
  /** Whether the site has more than one language: a per-language document is then named with its language. Required, so a caller cannot forget it. */
  multiLocale: boolean;
  /**
   * The tint of the frame: `danger` (default, red: an archive or a discard) or `neutral` (a step that only gives
   * something back, as the restore). A role class cannot be recoloured by a utility, so the tint is an inline style.
   */
  tone?: 'danger' | 'neutral';
};

/**
 * A HATÓKÖR sorai — a terv MÉRT adataiból, nem mondatból.
 *
 * ⚠ Az üres listát KIMONDJUK („nem mutat rá menüpont”), nem hagyjuk el: a hiányzó sor és a
 * „nincs ilyen” a szerkesztő szemével ugyanaz, és a kettő közül az egyik azt jelenti, hogy a
 * felület nem tudja.
 */
function Hatokor({ terv, multiLocale }: { terv: AjtoTerv; multiLocale: boolean }) {
  const t = useTranslations();
  // The affected documents in words (SM-8): a store key such as `pages/rolunk__csapat.hu.json` is never shown.
  const names = documentNamesOf(terv.erintettUtak, multiLocale);
  const text = (key: string, vars?: Record<string, string>) => t(key as never, vars as never) as string;
  return (
    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-red-200/90">
      <dt className="font-semibold">{t('studio.deleteDialog.scopeLanguages')}</dt>
      <dd>{terv.nyelvek.length === 0 ? t('studio.deleteDialog.scopeNoDocsOnPath') : terv.nyelvek.join(', ')}</dd>
      <dt className="font-semibold">{t('studio.deleteDialog.scopeMenuPoints')}</dt>
      <dd>{terv.menupontok.length === 0 ? t('studio.deleteDialog.scopeNoMenuPoints') : terv.menupontok.join(', ')}</dd>
      <dt className="font-semibold">{t('studio.deleteDialog.scopeDocuments')}</dt>
      <dd>
        {names.length === 0 ? '—' : t('studio.deleteDialog.scopeDocumentCount', { count: names.length })}
        {names.length === 0 ? null : (
          <span className="block text-xs text-red-200/70">{names.map((n) => documentLabelText(n, text)).join(' · ')}</span>
        )}
      </dd>
      <dt className="font-semibold">{t('studio.deleteDialog.scopeReturn')}</dt>
      <dd>{terv.visszafordithato ? t('studio.deleteDialog.scopeRestorable') : t('studio.deleteDialog.scopeNotRestorable')}</dd>
    </dl>
  );
}

export default function TorlesParbeszed({
  lap,
  terv,
  hiba,
  fut,
  megerosit,
  megse,
  osztaly,
  kerdes,
  igenSzoveg,
  muveletNev,
  tone = 'danger',
  multiLocale,
}: TorlesParbeszedProps) {
  const t = useTranslations();
  const nev = muveletNev ?? t('studio.deleteDialog.defaultAction');
  return (
    <div
      className={`studio-box ${osztaly ?? 'm-3 text-xs text-red-100'}`}
      style={
        tone === 'danger'
          ? {
              borderColor: 'color-mix(in oklab, var(--studio-danger) 60%, transparent)',
              background: 'color-mix(in oklab, var(--studio-danger) 10%, var(--studio-kartya))',
            }
          : undefined
      }
      data-torles-megerosites
      role="group"
      aria-label={t('studio.deleteDialog.groupLabel', { page: lap, action: nev.toLowerCase() })}
    >
      <MegerositesKerdes>{kerdes ?? t('studio.deleteDialog.defaultQuestion', { page: lap })}</MegerositesKerdes>

      {hiba !== null ? (
        /* ⚠ Terv nélkül NINCS megerősítő gomb: egy „Igen”, ami nem tudja, mit erősít meg, rosszabb
           a semminél. A hiba NÉV SZERINT látszik — ugyanaz az elv, mint a változáslistánál. */
        <p className="mt-2 border-l-2 border-amber-500 pl-2 text-amber-200" data-torles-hiba>
          {t('studio.deleteDialog.planFailed', planFailedVars(hiba, nev))}
        </p>
      ) : terv === null ? (
        <p className="mt-2 text-red-200/80">{t('studio.deleteDialog.planLoading')}</p>
      ) : (
        <>
          {/*
            ⚠⚠ A SZERVER SZÖVEGE, VÁLTOZATLANUL (D3). Aki ezt itt „gördülőbbre” fogalmazza, két
            megfogalmazást csinál ugyanabból a műveletből — és az egyik előbb-utóbb elavul a
            másik mögött, némán. A `data-` horog az e2e-nek szól: azt méri, hogy a megjelenített
            szöveg a TERVBŐL jött.
          */}
          {/*
            `studio-i18n-en` D3: the same server parts, resolved in the editor's UI language. The agent shows
            `figyelmeztetes` (the AI-surface language); both come from one composition, so they cannot drift apart.
            6.6: if any part fails to resolve, the server's composed `figyelmeztetes` is shown instead, so the person
            never confirms without the full warning.
          */}
          <p className="mt-2 whitespace-pre-wrap" data-torles-figyelmeztetes>
            {paneWarning(terv, partResolver(t as unknown as HasTranslator))}
          </p>
          <Hatokor terv={terv} multiLocale={multiLocale} />
        </>
      )}

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={fut || terv === null}
          className="studio-button"
          data-variant="danger"
          data-torles-igen
          onClick={() => terv !== null && megerosit(terv.tervAzonosito)}
        >
          {igenSzoveg ?? t('studio.deleteDialog.defaultYes')}
        </button>
        <button
          type="button"
          className="studio-button"
          data-variant="quiet"
          data-torles-megse
          onClick={megse}
        >
          {t('studio.deleteDialog.cancel')}
        </button>
      </div>
    </div>
  );
}

/**
 * A TERV-VÁLASZ kicsomagolása a párbeszéd két állapotára.
 *
 * ⚠ Az `alkalmazva` fázis ITT HIBA, nem siker: azt jelentené, hogy a terv-kérés ÍRT. Kimondva
 * jelezzük, mert egy ilyen válasz elhallgatva pontosan a kétfázisúság megszűnését fedné el.
 */
export function tervValaszbol(
  v: DestruktivValasz,
  // Loose on purpose: the typed translator's key union is too complex to pass through a parameter.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: (key: any, values?: any) => string,
): { terv: AjtoTerv | null; hiba: string | null } {
  if (!v.ok) return { terv: null, hiba: t('studio.deleteDialog.planError', { error: v.hiba, message: v.uzenet }) };
  if (v.fazis === 'terv' || v.fazis === 'elavult') return { terv: v.terv, hiba: null };
  return {
    terv: null,
    hiba: t('studio.deleteDialog.planApplied', { message: v.uzenet }),
  };
}
