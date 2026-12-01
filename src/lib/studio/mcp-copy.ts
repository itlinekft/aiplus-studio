/**
 * THE STUDIO MCP'S SMALL TEXTS FROM THE CATALOGUE — `studio-i18n-en` D6.
 *
 * - `mcpParam(tool, param)`: a parameter description, `mcp.params.<tool>.<param>`, in the AI-surface language
 *   (`both`: Hungarian first, then English, like the descriptions).
 * - `mcpNext(code, vars)`: a `nextStep` sentence, `mcp.next.<code>`, in the result language (`both` → Hungarian).
 *
 * ⚠ The zod schemas that carry the parameter descriptions are built when their module loads, so the default language
 * is the tenant's setting, read once. A test that asserts a text passes its language itself.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import { resolveCopy, type CopyLang, type CopyVars } from '../copy-resolver.ts';
import { aiSurfaceLanguage, descriptionLangs, resultLang, type AiSurfaceLanguage } from './ai-surface-language.ts';
import { uiLabelVars } from './tool-katalogus.ts';

/**
 * A parameter description of a Studio tool. `vars` carries the values computed in code (a limit, a list of fields);
 * a function of the language when a value is itself a catalogue text.
 */
export function mcpParam(
  tool: string,
  param: string,
  lang: AiSurfaceLanguage = aiSurfaceLanguage(),
  vars?: CopyVars | ((lang: CopyLang) => CopyVars),
): string {
  return descriptionLangs(lang)
    .map((x) => resolveCopy(`mcp.params.${tool}.${param}`, typeof vars === 'function' ? vars(x) : (vars ?? null), x))
    .join('\n');
}

/**
 * A `nextStep` sentence of a Studio tool result. The Studio's UI labels (`UI_LABEL_KEYS`: `{socialTab}`,
 * `{goLiveButton}`, …) are always available as arguments, in the same language (design D6: a button or tab named in AI
 * text comes from its `studio.*` key).
 */
export function mcpNext(code: string, vars?: CopyVars | null, lang: AiSurfaceLanguage = aiSurfaceLanguage()): string {
  const l = resultLang(lang);
  return resolveCopy(`mcp.next.${code}`, { ...uiLabelVars(l), ...(vars ?? {}) }, l);
}
