/**
 * THE BUILT-IN BROWSER HINT ON A TOOL RESULT (owner order 2026-12-03).
 *
 * The owner saw Claude reach for the system browser when a Studio page came up ("edit the page", "write an article",
 * "let's look at the home page"). A Studio tool result that carries an address of the Studio or of the site gets one
 * catalogue sentence, `browserHint`: open it in Claude Desktop's built-in browser when the person is to see it or press
 * a button there, the person's own Chrome only when they ask (Policy 2E). The sentence goes into the result CONTENT,
 * never into a tool description (foreign-text rule 6 is unaffected: the sentence is our own text).
 *
 * ⚠ ONE place, not one per handler: `registerStudioTools` wraps the server, so every handler's answer passes here,
 * and a new tool that returns a link gets the hint without remembering it.
 *
 * Pure: the hosts and the sentence are parameters. Imports are relative with extensions (Node strip-types).
 */

/** The result field that carries the hint. */
export const BROWSER_HINT_FIELD = 'browserHint';

const ABSOLUTE_URL = /https?:\/\/[^\s"'<>()]+/g;
/** A relative Studio link (`/studio/?tab=menu…`, `/en/studio/…`) at the start of a string or after a space. */
const RELATIVE_STUDIO = /(?:^|\s)\/(?:[a-z]{2}\/)?studio(?:\/|\?|$)/;

/** The hosts (`host`, with port) the hint is for: the Studio origin of this request and the site's own URL. */
export function linkHosts(...origins: readonly (string | undefined)[]): ReadonlySet<string> {
  const hosts = new Set<string>();
  for (const o of origins) {
    if (!o) continue;
    try {
      hosts.add(new URL(o).host.toLowerCase());
    } catch {
      /* not a URL: no host, the hint fails toward "no hint" */
    }
  }
  return hosts;
}

function stringHasLink(s: string, hosts: ReadonlySet<string>): boolean {
  if (RELATIVE_STUDIO.test(s)) return true;
  for (const m of s.matchAll(ABSOLUTE_URL)) {
    try {
      if (hosts.has(new URL(m[0]).host.toLowerCase())) return true;
    } catch {
      /* a fragment that is no URL */
    }
  }
  return false;
}

/** Whether any string inside `value` (keys excluded) names a page of the Studio or of the site. */
export function hasSiteLink(value: unknown, hosts: ReadonlySet<string>, depth = 0): boolean {
  if (depth > 12) return false;
  if (typeof value === 'string') return stringHasLink(value, hosts);
  if (Array.isArray(value)) return value.some((v) => hasSiteLink(v, hosts, depth + 1));
  if (value !== null && typeof value === 'object') return Object.values(value).some((v) => hasSiteLink(v, hosts, depth + 1));
  return false;
}

type TextPart = { readonly type: string; readonly text?: unknown };

/**
 * The result with `browserHint` added to each JSON-object text part that names a Studio or site page. Anything else
 * (no link, a text that is not a JSON object, a part already carrying the field, a result of another shape) comes back
 * unchanged, the same object: the hint never breaks an answer.
 */
export function withBrowserHint<R>(result: R, hosts: ReadonlySet<string>, hint: string): R {
  if (result === null || typeof result !== 'object' || !hint) return result;
  const content = (result as { content?: unknown }).content;
  if (!Array.isArray(content)) return result;
  let changed = false;
  const next = content.map((part: TextPart) => {
    if (part?.type !== 'text' || typeof part.text !== 'string') return part;
    let parsed: unknown;
    try {
      parsed = JSON.parse(part.text);
    } catch {
      return part;
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return part;
    if (BROWSER_HINT_FIELD in parsed || !hasSiteLink(parsed, hosts)) return part;
    changed = true;
    return { ...part, text: JSON.stringify({ ...parsed, [BROWSER_HINT_FIELD]: hint }, null, 2) };
  });
  return changed ? ({ ...result, content: next } as R) : result;
}
