/**
 * THE „KERESHETŐSÉG" PANEL on the „Indulás" tab — `kereshetoseg-mag` D6. A server component: it scores the store with
 * the same inputs as the MCP tool `audit_ai_readiness` (`aiKeszultsegMeres`), so the person and their Claude see the
 * same number. Read-only. The page wraps it in `<Suspense>`: the score reads every page document, and the rest of the
 * Studio must not wait for it.
 *
 * Principle 16: it also says, in one sentence, that a publish on a live site notifies IndexNow (`kereshetoseg-mag` D5).
 */
import { resolveCopy, type CopyLang } from '@/lib/copy-resolver';
import type { ContentStore } from '@/lib/content-store/contract';
import { aiKeszultsegMeres } from '@/lib/ai-keszultseg/szerver';
import { CIM, studioSorok, type StudioSorAllapot } from '@/lib/ai-keszultseg/studio-sorok';
import { sajatVonalSzoveg, sajatVonalon } from '@/lib/studio/sajat-vonal';
import { studioUiLang } from '@/lib/studio/ui-lang-server';

const CHECK_CODES = new Set(Object.keys(CIM));

const JEL: Record<StudioSorAllapot, { jel: string; szin: string; felirat: string /* catalogue key */ }> = {
  rendben: { jel: '✓', szin: 'text-emerald-400', felirat: 'studio.findability.stateOk' },
  hibas: { jel: '✗', szin: 'text-amber-400', felirat: 'studio.findability.stateFix' },
  'nem-merheto': { jel: '–', szin: 'text-neutral-500', felirat: 'studio.findability.stateNotMeasurable' },
};

/** The row's to-do in the editor's language; the module's own Hungarian sentence stays the fallback for a newer code. */
function teendoSzoveg(s: { kod: string; teendo: string }, lang: CopyLang): string {
  if (!CHECK_CODES.has(s.kod)) return s.teendo;
  if (s.kod === 'robots' && sajatVonalon()) return sajatVonalSzoveg('robotsOwn', lang);
  return resolveCopy(`studio.findability.check.${s.kod}.todo`, {}, lang);
}

export default async function KereshetosegPanel({ store }: { store: ContentStore }) {
  const uiLang = await studioUiLang();
  let eredmeny;
  try {
    eredmeny = await aiKeszultsegMeres(store);
  } catch (err) {
    // Diagnostics never break the Studio (principle 8): the panel says it could not measure, the rest renders.
    console.warn(`[kereshetoseg-panel] WARNING a mérés nem futott le (${err instanceof Error ? err.name : 'hiba'})`);
    return (
      <div className="mt-4 border border-neutral-800 bg-neutral-950 p-3 text-xs text-neutral-400" data-kereshetoseg data-kereshetoseg-hiba>
        {resolveCopy('studio.findability.measureFailed', {}, uiLang)}
      </div>
    );
  }
  const sorok = studioSorok(eredmeny);
  return (
    <div className="mt-4 border border-neutral-800 bg-neutral-950 p-3" data-kereshetoseg data-pontszam={eredmeny.score}>
      <p className="text-sm text-neutral-100">
        {resolveCopy('studio.findability.title', {}, uiLang)}{' '}<span className="font-semibold">{eredmeny.score}</span>/100
      </p>
      <p className="mt-1 text-xs text-neutral-400">
        {resolveCopy('studio.findability.scoreExplainer', {}, uiLang)}
      </p>
      <ul className="mt-3 space-y-2">
        {sorok.map((s) => (
          <li key={s.kod} className="text-xs" data-kereshetoseg-pont={s.kod} data-allapot={s.allapot}>
            <span className={`mr-1 font-mono ${JEL[s.allapot].szin}`} aria-label={resolveCopy(JEL[s.allapot].felirat, {}, uiLang)}>
              {JEL[s.allapot].jel}
            </span>
            <span className={s.allapot === 'hibas' ? 'text-neutral-100' : 'text-neutral-400'}>{CHECK_CODES.has(s.kod) ? resolveCopy(`studio.findability.check.${s.kod}.title`, {}, uiLang) : s.cim}</span>
            {s.teendo ? <span className="mt-0.5 block border-l-2 border-amber-500 pl-2 text-amber-200">{teendoSzoveg(s, uiLang)}</span> : null}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-neutral-500" data-indexnow>
        {resolveCopy('studio.findability.indexNowNote', {}, uiLang)}
      </p>
    </div>
  );
}
