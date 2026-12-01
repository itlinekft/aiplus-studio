import type { AiSurfaceLanguage } from './ai-surface-language.ts';
import { descriptionLangs, resultLang } from './ai-surface-language.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { SUGO } from './ajto.ts';

/**
 * The door's help and its own result sentences in the AI-surface language — `studio-i18n-en` design D9. Server only:
 * the Studio page resolves them and the editor hands them to `telepitAjto`; `SUGO` stays the pinned Hungarian contract.
 */

function methodName(key: string): string {
  const p = key.indexOf('(');
  return p >= 0 ? key.slice(0, p) : key;
}

const RESULT_CODES = [
  'nincs_szerkeszto',
  'szemely_teszi_elesre',
  'nem_szerializalhato',
  'nem_szerializalhato_e',
  'nem_tamogatott',
  'konfliktus_lepes',
] as const;

export function ajtoSzoveg(lang: AiSurfaceLanguage): {
  sugo: Record<string, string>;
  eredmeny: Record<string, string>;
} {
  const sugo: Record<string, string> = {};
  for (const key of Object.keys(SUGO)) {
    // the answer keeps the contract's keys (`fejIr(mezo, ertek)`); the catalogue key is the method name
    const name = methodName(key);
    sugo[key] = descriptionLangs(lang)
      .map((l) => resolveCopy(`mcp.door.help.${name}`, {}, l))
      .join('\n');
  }

  const rl = resultLang(lang);
  const eredmeny: Record<string, string> = {};
  for (const code of RESULT_CODES) {
    eredmeny[code] = resolveCopy(`mcp.door.result.${code}`, {}, rl);
  }

  return { sugo, eredmeny };
}
