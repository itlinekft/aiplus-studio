/**
 * THE ROUTING ROWS OF THE CONFIG — `tenant-extension-gaps` D1–D3.
 *
 * One pure module builds every redirect and rewrite row that depends on site data, and validates the tenant's own lists
 * from `src/tenant/extensions.ts`. Two readers use it: the core's `next.config.ts` (the build stops on the first
 * problem) and `check:extensions` (BV10 reports every problem). One validator, so the two cannot drift.
 *
 * ⚠ Plain TypeScript, loadable from Node (`--experimental-strip-types`): relative imports with extension, types only.
 */
import type { SiteNode } from './site-map.ts';
import type { TenantExtensions, TenantRedirect, TenantRewrite } from './tenant-szerzodes.ts';

/** A redirect row in Next's shape (the host condition is added by the config). */
export type RedirectRow = { source: string; destination: string; permanent: boolean };
/** A rewrite row in Next's shape. */
export type RewriteRow = { source: string; destination: string };
export type RewritePhase = NonNullable<TenantRewrite['phase']>;
export const REWRITE_PHASES: readonly RewritePhase[] = ['beforeFiles', 'afterFiles', 'fallback'];

/**
 * First path segments the core serves itself. A tenant redirect or rewrite there would hide the Studio, a core page or
 * a core endpoint, and order does not protect them: Next runs redirects before the file system. `api` is reserved
 * except `api/tenant` (the tenant's own endpoint home). An empty segment is the home page.
 */
export const RESERVED_FIRST_SEGMENTS: readonly string[] = [
  '',
  '_next',
  '_vercel',
  'api',
  'studio',
  'mcp',
  'kereses',
  'articles',
  '.well-known',
  'sitemap.xml',
  'sitemap-index.xml',
  'sitemap-0.xml',
  'robots.txt',
  'llms.txt',
];

/**
 * The site-map redirect rows: for every node with `redirectTo`, its slashed path and its `/en` form, 308 permanent.
 * With `redirectHuOnly`, the `/en` form goes to the Hungarian target (that target has no `/en` page). A redirect to
 * the home page never becomes `//`, which Next rejects. Throws on a `redirectHuOnly` node without `redirectTo`.
 */
export function movedRouteRows(nodes: readonly SiteNode[]): RedirectRow[] {
  const rows: RedirectRow[] = [];
  for (const node of nodes) {
    if (node.redirectHuOnly && typeof node.redirectTo !== 'string') {
      throw new Error(`src/tenant/site-map.ts: ${node.path} has redirectHuOnly but no redirectTo`);
    }
    if (typeof node.redirectTo !== 'string') continue;
    const target = node.redirectTo === '/' ? '' : node.redirectTo;
    for (const prefix of ['', '/en']) {
      rows.push({
        source: `${prefix}${node.path}/`,
        destination: `${node.redirectHuOnly ? '' : prefix}${target}/`,
        permanent: true,
      });
    }
  }
  return rows;
}

const text = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '';

/** The first segment of a source after an optional locale prefix (`/en/studio/:p*` → `studio`), lower-cased. */
export function firstSegment(source: string, locales: readonly string[]): { first: string; second: string } {
  const parts = source.split(/[/?]/).slice(1).map((x) => x.toLowerCase());
  const rest = parts.length > 1 && locales.includes(parts[0]) ? parts.slice(1) : parts;
  return { first: rest[0] ?? '', second: rest[1] ?? '' };
}

/**
 * A page address written without its trailing slash. The site runs `trailingSlash` with the slash added by the proxy
 * AFTER the redirects (`next.config.ts`, `skipTrailingSlashRedirect`): a page source without the slash fires for the
 * bare form only, and a page destination without it costs the visitor a second hop. A file (a dot in the last
 * segment), a pattern (`:p`, `(…)`, `*`) and an `/api/` address are not pages.
 */
export function missingSlash(path: string): boolean {
  const bare = path.split(/[?#]/)[0];
  if (bare.endsWith('/') || /^\/api\//i.test(bare)) return false;
  const last = bare.slice(bare.lastIndexOf('/') + 1);
  return !/[.:(*]/.test(last);
}

/**
 * The first segments `src/proxy.ts` keeps away from its locale step (`INTL_UT`'s negative look-ahead; it has no segment
 * boundary, so a first segment that STARTS with one is skipped). The same list as `PROXY_SKIPPED_PREFIXES` of the
 * Studio's redirect surface; `tenant-routing.test.ts` pins both against `proxy.ts`.
 */
export const PROXY_SKIPPED: readonly string[] = ['api', '_next', '_vercel', 'articles', 'newsletter', 'presentations', 'thumbnails', 'article-images', 'newsletter-images'];

/** A concrete address a pattern source or destination stands for: each parameter or group becomes one sample segment. */
function sampleOf(path: string): string {
  return path.replace(/\([^)]*\)/g, 'x').replace(/:[A-Za-z_][A-Za-z0-9_]*/g, 'x').replace(/[*+?{}]/g, '');
}

/**
 * Whether the site's proxy sends the address through its locale step (`/x/` → `/hu/x/`) before any config rewrite runs.
 * Such an address never matches a rewrite source, and as a rewrite destination it resolves to no route (a rewrite
 * skips the proxy). Not localised: a first segment the proxy skips, an address with a dot (a file), and a
 * locale-independent tree of the main host (`foHosztNyersElotagok`, `src/tenant/hosztok.ts`). Measured 2026-12-05 with
 * `next build` and `next start` (plan review round 3, the Sonnet confirmation).
 */
export function proxyLocalises(path: string, rawPrefixes: readonly string[] = []): boolean {
  const p = sampleOf(path.split(/[?#]/)[0]);
  const rest = p.slice(1);
  if (PROXY_SKIPPED.some((s) => rest.startsWith(s)) || rest.includes('.')) return false;
  return !rawPrefixes.some((e) => p === e || p.startsWith(`${e}/`));
}

/**
 * The page paths the tenant's redirects take, in the Studio frame's form (`/regi-oldal`: no trailing slash, no locale
 * prefix, lower-cased). A config redirect runs before the frame's catch-all, so the frame's redirect check counts these
 * as the site's own paths: a frame row with one of them would never fire. A pattern source is left out (the frame takes
 * plain paths only); a locale-prefixed source counts for every locale, the safe side.
 */
export function tenantRedirectPaths(ext: Pick<TenantExtensions, 'redirects'>, locales: readonly string[]): string[] {
  const out = new Set<string>();
  for (const r of ext.redirects ?? []) {
    if (!text(r?.source) || /[():*{}?+\\]/.test(r.source)) continue;
    let p = r.source.toLowerCase().replace(/\/+$/, '');
    const first = p.split('/')[1] ?? '';
    if (locales.includes(first)) p = p.slice(first.length + 1);
    if (p !== '') out.add(p);
  }
  return [...out];
}

/** For `/<locale>/<a locale-independent tree>/…`, the address without the locale; otherwise null. */
function rawUnderLocale(dest: string, locales: readonly string[], rawPrefixes: readonly string[]): string | null {
  const l = locales.find((x) => dest.startsWith(`/${x}/`));
  if (l === undefined) return null;
  const rest = dest.slice(l.length + 1);
  const p = sampleOf(rest.split(/[?#]/)[0]);
  return rawPrefixes.some((e) => p === e || p.startsWith(`${e}/`)) ? rest : null;
}

/** The address with its trailing slash, placed before a query or a fragment (`/a#x` → `/a/#x`). */
export function withSlash(path: string): string {
  const i = path.search(/[?#]/);
  return i < 0 ? `${path}/` : `${path.slice(0, i)}/${path.slice(i)}`;
}

function sourceProblem(source: unknown, locales: readonly string[]): string | null {
  if (!text(source)) return 'empty `source`';
  if (!source.startsWith('/') || source.startsWith('//')) return `source ${source} does not start with a single /`;
  const { first, second } = firstSegment(source, locales);
  // A pattern anywhere in the first segment (`:p`, `(…)`, `/api(.*)`, `/st(u)dio`) could match a reserved one too.
  if (/[():*{}?+\\]/.test(first)) return `source ${source} has a pattern in its first segment: it could match a core route`;
  if (!(first === 'api' && second === 'tenant') && RESERVED_FIRST_SEGMENTS.includes(first)) {
    return `source ${source} is under a path the core serves (${first === '' ? 'the home page' : `/${first}`})`;
  }
  if (missingSlash(source)) return `source ${source} is a page address: write it with its trailing slash (${withSlash(source)})`;
  return null;
}

/**
 * Every problem of the tenant's redirect and rewrite lists, empty when both are valid (design D2).
 * `locales` are the site's locales (`src/tenant/nyelvek.ts`), so a locale-prefixed source is checked too.
 * `coreSources` are the sources of the core's own and the site map's redirect rows: a tenant row with one of them never
 * fires, because the core's rows come first.
 */
export function tenantRoutingProblems(
  ext: Pick<TenantExtensions, 'redirects' | 'rewrites'>,
  locales: readonly string[],
  coreSources: readonly string[] = [],
  livePages: readonly string[] = [],
  rawPrefixes: readonly string[] = [],
): string[] {
  const problems: string[] = [];
  const seen = { redirect: new Set<string>(), rewrite: new Set<string>() };
  // Next matches paths case-insensitively, so every comparison of two addresses folds case.
  const fold = (p: string) => p.toLowerCase();
  const taken = new Set(coreSources.map(fold));
  const live = new Set(livePages.map(fold));
  const redirectSources = new Set((ext.redirects ?? []).map((r) => r?.source).filter(text).map(fold));
  const check = (kind: 'redirect' | 'rewrite', i: number, row: TenantRedirect | TenantRewrite) => {
    const at = `${kind}s[${i}]`;
    const p = sourceProblem(row?.source, locales);
    if (p) problems.push(`${at}: ${p}`);
    if (text(row?.source)) {
      const key = fold(row.source);
      if (seen[kind].has(key)) problems.push(`${at}: source ${row.source} is declared twice`);
      seen[kind].add(key);
      if (taken.has(key)) problems.push(`${at}: source ${row.source} is already redirected by the core or the site map, so this row never fires`);
      if (live.has(key)) {
        problems.push(`${at}: source ${row.source} is a live page of this site; the row would hide it — move the page first (a site-map node gets redirectTo)`);
      }
      if (kind === 'rewrite' && proxyLocalises(row.source, rawPrefixes)) {
        problems.push(`${at}: source ${row.source} is a page address the proxy localises before any rewrite runs, so this rewrite never fires — rewrite a file, an /api/tenant/ address or a locale-independent tree, or use a redirect`);
      }
      if (kind === 'rewrite' && redirectSources.has(key)) {
        problems.push(`${at}: source ${row.source} is also a redirect's source; redirects run first, so this rewrite never fires`);
      }
    }
    if (!text(row?.why)) problems.push(`${at}: empty \`why\` — say why the ${kind} exists`);
    const dest = row?.destination;
    if (!text(dest)) {
      problems.push(`${at}: empty \`destination\``);
      return;
    }
    // `//host` and a backslash are read as another host by browsers: never a path of this site.
    const path = dest.startsWith('/') && !dest.startsWith('//') && !dest.includes('\\');
    if (kind === 'redirect' && !path && !(dest.startsWith('https://') && !dest.includes('\\'))) {
      problems.push(`${at}: destination ${dest} is neither a path on this site (/…) nor an https:// address`);
    } else if (kind === 'rewrite' && !path) {
      problems.push(`${at}: destination ${dest} is not a path on this site — a rewrite never fetches another host`);
    } else if (kind === 'rewrite' && rawUnderLocale(dest, locales, rawPrefixes) !== null) {
      problems.push(`${at}: destination ${dest} puts a locale on a locale-independent tree, which lives outside the locale routes — write it without the locale (${rawUnderLocale(dest, locales, rawPrefixes)})`);
    } else if (kind === 'rewrite' && proxyLocalises(dest, rawPrefixes) && !locales.some((l) => dest === `/${l}` || dest.startsWith(`/${l}/`))) {
      problems.push(`${at}: destination ${dest} is reached only through the proxy's locale step, which a rewrite skips — write it with its locale (/${locales[0] ?? 'hu'}${dest})`);
    } else if (path && missingSlash(dest)) {
      problems.push(`${at}: destination ${dest} is a page address: write it with its trailing slash (${withSlash(dest)})`);
    }
    if (text(row?.source) && fold(dest) === fold(row.source)) problems.push(`${at}: source and destination are the same address`);
    const destKey = fold(dest.split(/[?#]/)[0]);
    if (kind === 'redirect' && path && redirectSources.has(destKey)) {
      problems.push(`${at}: destination ${dest} is another redirect's source — point it at the final address (no chain)`);
    } else if (kind === 'redirect' && path && taken.has(destKey)) {
      problems.push(`${at}: destination ${dest} is redirected again by the core or the site map — point it at the final address (a chain, and a loop when it leads back)`);
    }
  };
  (ext.redirects ?? []).forEach((r, i) => {
    check('redirect', i, r);
    if (typeof r?.permanent !== 'boolean') problems.push(`redirects[${i}]: \`permanent\` is true or false`);
  });
  (ext.rewrites ?? []).forEach((r, i) => {
    check('rewrite', i, r);
    if (r?.phase !== undefined && !REWRITE_PHASES.includes(r.phase)) {
      problems.push(`rewrites[${i}]: phase ${String(r.phase)} is not one of ${REWRITE_PHASES.join(', ')}`);
    }
  });
  return problems;
}

/** Throws on the first problem, naming the manifest: the build stops with the reason. */
export function assertTenantRouting(
  ext: Pick<TenantExtensions, 'redirects' | 'rewrites'>,
  locales: readonly string[],
  coreSources: readonly string[] = [],
  livePages: readonly string[] = [],
  rawPrefixes: readonly string[] = [],
): void {
  const [first] = tenantRoutingProblems(ext, locales, coreSources, livePages, rawPrefixes);
  if (first) throw new Error(`src/tenant/extensions.ts: ${first} (npm run check:extensions lists every problem)`);
}

/** The sources of the core's own fixed redirect rows (`next.config.ts`), for the never-fires check. */
export const CORE_REDIRECT_SOURCES: readonly string[] = ['/sitemap-index.xml', '/sitemap-0.xml'];

/**
 * The code-known live page addresses, both locale forms, slashed: every site-map node without `redirectTo` and every
 * static tenant page (`pages` of the manifest without a dynamic segment). A store page is not known at build; the
 * guide says to check its address before a row.
 */
export function livePageSources(nodes: readonly SiteNode[], tenantPages: readonly { path: string }[] = []): string[] {
  const paths = [
    ...nodes.filter((n) => typeof n.redirectTo !== 'string' && !n.path.includes('[')).map((n) => n.path),
    ...tenantPages.map((p) => p.path).filter((p) => !p.includes('[')),
  ];
  return [...new Set(paths)].flatMap((p) => {
    const slashed = p === '/' ? '/' : `${p}/`;
    return [slashed, `/en${slashed}`];
  });
}

/** Every source a tenant row may not reuse: the core's fixed rows and the site map's rows. */
export const coreRedirectSources = (nodes: readonly SiteNode[]): string[] => [
  ...CORE_REDIRECT_SOURCES,
  ...movedRouteRows(nodes).map((r) => r.source),
];

/** The tenant's redirect rows, in Next's shape. */
export function tenantRedirectRows(ext: Pick<TenantExtensions, 'redirects'>): RedirectRow[] {
  return (ext.redirects ?? []).map(({ source, destination, permanent }) => ({ source, destination, permanent }));
}

/** The tenant's rewrite rows, by phase (`afterFiles` when none is given). */
export function tenantRewriteRows(ext: Pick<TenantExtensions, 'rewrites'>): Record<RewritePhase, RewriteRow[]> {
  const out: Record<RewritePhase, RewriteRow[]> = { beforeFiles: [], afterFiles: [], fallback: [] };
  for (const { source, destination, phase } of ext.rewrites ?? []) out[phase ?? 'afterFiles'].push({ source, destination });
  return out;
}
