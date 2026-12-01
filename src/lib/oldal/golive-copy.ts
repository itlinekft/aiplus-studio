/**
 * THE GO-LIVE FINDINGS' TEXT — `studio-i18n-en` D3. The check (`elesites.ts`) returns codes; this resolves them at the
 * edge, `studio.golive.findings.<kod>`, in the caller's language:
 * - the Studio page and the go-live action: the editor's UI language;
 * - MCP (`request_go_live`): the AI-surface language (`both` → Hungarian, the first language).
 *
 * ⚠ Server-only (it imports `copy-resolver.ts`). Imports are RELATIVE with extensions: Node tests load it.
 */
import { resolveCopy, type CopyLang, type ResolveOptions } from '../copy-resolver.ts';
import type { Ellenorzes, EllenorzesKod, ElesitesEredmeny, ElesitesKodok } from './elesites.ts';

export function goLiveFindingKey(kod: string): string {
  return `studio.golive.findings.${kod}`;
}

export function resolveFinding(f: EllenorzesKod, lang: CopyLang, opts?: ResolveOptions): Ellenorzes {
  return { ...f, uzenet: resolveCopy(goLiveFindingKey(f.kod), f.vars, lang, opts) };
}

export function resolveGoLive(e: ElesitesKodok, lang: CopyLang, opts?: ResolveOptions): ElesitesEredmeny {
  return {
    mehet: e.mehet,
    blokkolo: e.blokkolo.map((f) => resolveFinding(f, lang, opts)),
    tanacs: e.tanacs.map((f) => resolveFinding(f, lang, opts)),
  };
}

/** The go-live action's own results (`elesites-mentes.ts`). */
export const GOLIVE_RESULT_KEYS = {
  blokkolva: 'studio.golive.result.blocked',
  konfliktus: 'studio.golive.result.conflict',
} as const;

/**
 * The findings part of the `request_go_live` tool result, in the AI-surface language. `nextStep` is the caller's
 * (its sentences are `mcp.next.*`, task 3.3).
 */
export function goLiveToolFindings(e: ElesitesKodok, aiLang: 'hu' | 'en' | 'both', opts?: ResolveOptions): ElesitesEredmeny {
  // `both`: tool results use Hungarian, the first language (design D6).
  return resolveGoLive(e, aiLang === 'en' ? 'en' : 'hu', opts);
}
