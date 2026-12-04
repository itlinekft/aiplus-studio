/**
 * A KÉP-ÚT MCP-OLDALA — `studio-images` D4, D7. Külön modul a `route.ts`-től (a `lap-mcp.ts`
 * precedense): a route Next-függő, itt a válasz-alakok tesztelhetők.
 *
 * A nevek és a válasz-mezők a referencia `create_image_upload` / `set_block_image` szerződéséé.
 */
import { z } from 'zod';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { mcpNext, mcpParam } from './mcp-copy.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';

import { ELFOGADOTT_TIPUSOK, MAX_ASSET_BYTES, MAX_ASSET_MB } from './assets.ts';
import type { UploadTicket } from './upload-ticket.ts';
import type { KepElhelyezesEredmeny } from './kep-elhelyezes.ts';
import { vonalSzoveg } from './sajat-vonal.ts';

/** A `create_image_upload` válasza. `null` jegy = nincs aláíró titok ezen a telepítésen. */
export function createImageUploadValasz(jegy: UploadTicket | null, lang?: CopyLang): Record<string, unknown> {
  if (jegy === null) {
    return {
      ok: false,
      error: 'not_configured',
      message: resolveCopy('mcp.imageUpload.notConfigured', {}, lang),
      nextStep: vonalSzoveg(resolveCopy('mcp.imageUpload.notConfiguredNext', {}, lang), 'settingOwn', undefined, lang ?? resultLang(aiSurfaceLanguage())),
    };
  }
  return {
    ok: true,
    uploadUrl: jegy.uploadUrl,
    ticket: jegy.ticket,
    expiresAt: jegy.expiresAt,
    maxBytes: MAX_ASSET_BYTES,
    accepts: ELFOGADOTT_TIPUSOK,
    // No shell command in the answer: the upload procedure is fixed in the `kep` skill, which pins the origin. The
    // answer carries data only, as `create_brand_upload` and `create_design_upload` do.
    next: resolveCopy('mcp.imageUpload.ticket', { max: MAX_ASSET_MB }, lang),
  };
}

export const SetBlockImageSchema = {
  path: z.string().min(1).describe(mcpParam('set_block_image', 'path')),
  field: z.string().min(1).describe(mcpParam('set_block_image', 'field')),
  imageUrl: z.string().min(1).optional().describe(mcpParam('set_block_image', 'imageUrl')),
  imageBase64: z.string().min(1).optional().describe(mcpParam('set_block_image', 'imageBase64')),
  alt: z.string().min(1).max(300).optional().describe(mcpParam('set_block_image', 'alt')),
  locale: z.string().optional().describe(mcpParam('set_block_image', 'locale')),
  source: z.string().max(200).optional().describe(mcpParam('set_block_image', 'source')),
  temporary: z.boolean().optional().describe(mcpParam('set_block_image', 'temporary')),
};

/** A `set_block_image` válasza — a referencia alakja (`savedTo`, `pendingPublish`, `live`, `assetUrl`). */
export function setBlockImageValasz(e: KepElhelyezesEredmeny): Record<string, unknown> {
  if (!e.ok) {
    return {
      ...e,
      nextStep:
        // `shared-studio-plugin` D4: the article gate's refusal brings its own way out.
        e.nextStep ??
        (e.error === 'no_such_slot'
          ? mcpNext('image.noSlot')
          : e.error === 'draft_conflict' || e.error === 'meret_ismeretlen'
            ? mcpNext('image.assetRetry')
            : mcpNext('image.fixRequest')),
    };
  }
  return {
    ...e,
    savedTo: 'draft',
    pendingPublish: true,
    live: false,
    nextStep: mcpNext('image.saved'),
  };
}
