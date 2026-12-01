import codeRoutes from '../pages/statikus-utak.generated.json' with { type: 'json' };

/**
 * The public code routes of the generated inventory (the visitor's search page): pages for the menu, though they are in
 * neither the tenant's site map nor the store. The editor and the MCP endpoint are not public pages. One set for every
 * menu check: the plan (`menu-ops.ts`), the save (`nav-mentes.ts`) and the site structure's drift (`site-structure.ts`)
 * — `site-search` proofs 4.2 and 5.4 found them out of step one by one.
 */
export const PUBLIC_CODE_ROUTES: ReadonlySet<string> = new Set(
  codeRoutes.statikus.filter((u) => u !== '/mcp' && u !== '/studio' && !u.startsWith('/studio/')),
);
