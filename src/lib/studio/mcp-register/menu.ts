/**
 * Studio MCP tools of the `menu` feature, moved verbatim out of the transport route
 * (`mcp-per-feature-registration`). The route only calls `registerStudioTools` (`index.ts`).
 *
 * ⚠ A tool's name, title, description and annotations still come from the tool catalogue through `leirat`/`cim`, and
 * `check:mcp-leltar` measures every registration here against `tool-katalogus.ts`.
 */
import { z } from 'zod';
import { mcpParam } from '@/lib/studio/mcp-copy';
import { kontextus } from '@/lib/studio/mcp-kontextus';
import { resultLang } from '@/lib/studio/ai-surface-language';
import { toolFutas } from '@/lib/studio/tool-naplo';
import { menuSzerkeszt, type MenuMuvelet } from '@/lib/studio/menu-muvelet';
import { MenuMuveletSchema, menuKovetkezoLepes } from '@/lib/studio/menu-mcp';
import { menuTervUrl } from '@/lib/studio/studio-tab';
import { feltoltesEredet } from '@/lib/studio/upload-ticket';
import { SITE_URL } from '@/lib/seo';
import { AI_NYELV, cikkFuggosegek, cim, iroValasz, leirat, type McpToolServer } from '@/lib/studio/mcp-register/shared';

export function registerMenuTools(server: McpToolServer): void {
  server.registerTool(
    'edit_menu',
    {
      title: cim('edit_menu'),
      description: leirat('edit_menu').description,
      inputSchema: z.object({
        muveletek: z.array(MenuMuveletSchema).min(1).describe(mcpParam('edit_menu', 'muveletek')),
        tervAzonosito: z
          .string()
          .min(1)
          .optional()
          .describe(mcpParam('edit_menu', 'tervAzonosito')),
      }),
      annotations: leirat('edit_menu').annotations,
    },
    async ({ muveletek, tervAzonosito }, extra) =>
      toolFutas('edit_menu', kontextus().subject, { resource: 'nav' }, kontextus().audit, async () => {
        // `publish-via-studio-link`:MCP-n a hívó gép-alany, és a menünek nincs draftja — az
        // alkalmazó fázis az élő menüt írná. A terv megy; a mentés a szerkesztő gombja a Studióban.
        // The agent applies the plan after the editor's explicit yes in the chat (owner decision).
        const fej = extra.http?.req?.headers;
        const eredet = feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
        const e = await menuSzerkeszt(cikkFuggosegek(), {
          muveletek: muveletek as MenuMuvelet[],
          ...(tervAzonosito ? { tervAzonosito: tervAzonosito as string } : {}),
        });
        return iroValasz({ menu: { ...e, kovetkezoLepes: menuKovetkezoLepes(e, menuTervUrl(eredet, muveletek as unknown[]), resultLang(AI_NYELV), muveletek as unknown[]) } });
      }),
  );
}
