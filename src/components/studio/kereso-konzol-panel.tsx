/**
 * THE „GOOGLE SEARCH CONSOLE" SECTION on the „Indulás" tab — `kereso-konzol` D8. A server component: it asks the same
 * functions as the MCP tools `get_search_console_status` and `get_search_performance` (`kereso-konzol/szerver.ts`), so
 * the person and their Claude see one state. Read-only. The page streams it under `<Suspense>`: it waits on the central
 * reader and Google, and the rest of the Studio must not.
 */
import { searchConsoleAllapot, searchConsoleTeljesitmeny } from '@/lib/kereso-konzol/szerver';
import type { KeresoAllapotKod, TeljesitmenySor } from '@/lib/kereso-konzol/kliens';
import { resolveCopy, type CopyLang } from '@/lib/copy-resolver';
import { sajatVonalon } from '@/lib/studio/sajat-vonal';
import { studioUiLang } from '@/lib/studio/ui-lang-server';

import MasolGomb from './masol-gomb';

/** The catalogue key of what the person reads per state; the agent's next step is in `KOVETKEZO_LEPES`. */
const ALLAPOT_KULCS: Readonly<Record<KeresoAllapotKod, string>> = {
  'nincs-bekapcsolva': 'studio.searchConsole.state.off',
  'nem-erheto-el': 'studio.searchConsole.state.unavailable',
  'kotes-nem-igazolt': 'studio.searchConsole.state.bindingUnverified',
  'nincs-ellenorzo-kod': 'studio.searchConsole.state.noVerificationCode',
  'nincs-hozzaferes': 'studio.searchConsole.state.noAccess',
  kapcsolodva: 'studio.searchConsole.state.connected',
};

/** studio-self-host-mode D8: the reader is operator-only, so on the own line the off state says so in the own-line sentence. */
function allapotSzoveg(kod: KeresoAllapotKod, lang: CopyLang): string {
  if (kod === 'nincs-bekapcsolva' && sajatVonalon()) return resolveCopy('sajatVonal.gscOffOwn', {}, lang);
  return resolveCopy(ALLAPOT_KULCS[kod], {}, lang);
}

const numberLocale = (lang: CopyLang) => (lang === 'hu' ? 'hu-HU' : 'en-GB');

function Tabla({ cim, sorok, fejlec, lang }: { cim: string; sorok: readonly TeljesitmenySor[]; fejlec: string; lang: CopyLang }) {
  const szam = (n: number) => n.toLocaleString(numberLocale(lang));
  if (sorok.length === 0) return <p className="mt-2 text-xs text-neutral-500">{resolveCopy('studio.searchConsole.noData', { title: cim }, lang)}</p>;
  return (
    <div className="mt-3">
      <p className="text-xs text-neutral-300">{cim}</p>
      <table className="mt-1 w-full text-left text-[11px] text-neutral-300">
        <thead className="text-neutral-500">
          <tr>
            <th className="font-normal">{fejlec}</th>
            <th className="w-16 text-right font-normal">{resolveCopy('studio.searchConsole.clicks', {}, lang)}</th>
            <th className="w-20 text-right font-normal">{resolveCopy('studio.searchConsole.impressions', {}, lang)}</th>
          </tr>
        </thead>
        <tbody>
          {sorok.map((s) => (
            <tr key={s.kulcs} className="border-t border-neutral-900">
              <td className="max-w-0 truncate py-0.5 pr-2" title={s.kulcs}>
                {s.kulcs}
              </td>
              <td className="text-right">{szam(s.kattintas)}</td>
              <td className="text-right">{szam(s.megjelenes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function KeresoKonzolPanel() {
  const lang = await studioUiLang();
  const tr = (code: string, vars: Record<string, string | number> = {}) => resolveCopy(`studio.searchConsole.${code}`, vars, lang);
  const szam = (n: number) => n.toLocaleString(numberLocale(lang));
  const szazalek = (n: number) => `${(n * 100).toLocaleString(numberLocale(lang), { maximumFractionDigits: 1 })}%`;
  let a;
  try {
    a = await searchConsoleAllapot();
  } catch (err) {
    // Diagnostics never break the Studio (principle 8).
    console.warn(`[kereso-konzol-panel] WARNING the state cannot be read (${err instanceof Error ? err.name : 'error'})`);
    a = null;
  }
  if (a === null) {
    return (
      <div className="mt-4 border border-neutral-800 bg-neutral-950 p-3 text-xs text-neutral-400" data-kereso-konzol data-allapot="hiba">
        {allapotSzoveg('nem-erheto-el', lang)}
      </div>
    );
  }
  const t = a.allapot === 'kapcsolodva' ? await searchConsoleTeljesitmeny(28).catch(() => null) : null;
  return (
    <div className="mt-4 border border-neutral-800 bg-neutral-950 p-3" data-kereso-konzol data-allapot={a.allapot}>
      <p className="text-sm text-neutral-100">{tr('title')}</p>
      <p className="mt-1 text-xs text-neutral-400">{allapotSzoveg(a.allapot, lang)}</p>
      {a.szolgaltatasFiok && a.allapot !== 'kapcsolodva' && a.allapot !== 'nincs-bekapcsolva' ? (
        <p className="mt-2 text-xs text-neutral-200" data-kereso-konzol-fiok>
          <span className="select-all font-mono">{a.szolgaltatasFiok}</span>
          <MasolGomb szoveg={a.szolgaltatasFiok} />
        </p>
      ) : null}
      {a.allapot !== 'nincs-bekapcsolva' ? (
        <p className="mt-2 text-[11px] text-neutral-500" data-kereso-konzol-tulajdonsag>
          {tr('property')} <span className="select-all font-mono">{a.tulajdonsag ?? a.tulajdonsagUrl.urlElotag}</span>
          {a.tulajdonsag === null ? <> <span className="font-mono">{tr('orWholeDomain', { domain: a.tulajdonsagUrl.domain })}</span></> : null}
        </p>
      ) : null}
      {t?.ok ? (
        <div data-kereso-konzol-szamok>
          <p className="mt-3 text-xs text-neutral-200">
            {tr(t.osszesen.atlagHelyezes !== null ? 'periodSummaryWithPosition' : 'periodSummary', {
              days: t.idoszak.napok,
              start: t.idoszak.kezdet,
              end: t.idoszak.veg,
              clicks: szam(t.osszesen.kattintas),
              impressions: szam(t.osszesen.megjelenes),
              ctr: szazalek(t.osszesen.ctr),
              position: t.osszesen.atlagHelyezes === null ? '' : t.osszesen.atlagHelyezes.toLocaleString(numberLocale(lang)),
            })}
          </p>
          <Tabla cim={tr('topQueries')} fejlec={tr('query')} sorok={t.lekerdezesek} lang={lang} />
          <Tabla cim={tr('topPages')} fejlec={tr('page')} sorok={t.oldalak} lang={lang} />
          <p className="mt-3 text-[11px] text-neutral-500">
            {tr('delayNote')}
          </p>
        </div>
      ) : a.allapot === 'kapcsolodva' ? (
        <p className="mt-2 text-xs text-neutral-500">{tr('numbersUnavailable')}</p>
      ) : null}
    </div>
  );
}
