/**
 * The MCP side of the site's images — `media-list` 2.2 / 3.1. Its own module, like `page-history-mcp.ts`: the route is
 * Next-bound, here the schemas and the answer shapes are testable.
 *
 * ⚠ The imports are RELATIVE (the studio modules are loaded by Node tests).
 */
import { z } from 'zod';

import { mcpNext, mcpParam } from './mcp-copy.ts';
import type { listSiteImages, setImageAlt } from './media-list.ts';

export const ListImagesSchema = {
  path: z.string().min(1).optional().describe(mcpParam('studio_list_images', 'path')),
  locale: z.string().optional().describe(mcpParam('studio_list_images', 'locale')),
};

export const SetImageAltSchema = {
  image: z.string().min(1).max(400).describe(mcpParam('studio_set_image_alt', 'image')),
  alt: z.string().min(1).max(300).describe(mcpParam('studio_set_image_alt', 'alt')),
};

type Awaited2<T> = T extends Promise<infer U> ? U : T;

/** The `studio_list_images` answer, with its `nextStep`. */
export function listImagesAnswer(r: Awaited2<ReturnType<typeof listSiteImages>>): Record<string, unknown> {
  if (!r.ok) return { ...r, nextStep: mcpNext('media.fixRequest') };
  return { ...r, nextStep: mcpNext(r.images.length === 0 ? 'media.none' : 'media.list') };
}

/** The `studio_set_image_alt` answer, with its `nextStep`. */
export function setImageAltAnswer(r: Awaited2<ReturnType<typeof setImageAlt>>): Record<string, unknown> {
  if (!r.ok) return { ...r, nextStep: r.nextStep ?? mcpNext(r.error === 'not_found' ? 'media.noSuchImage' : 'media.fixRequest') };
  return { ...r, savedTo: 'image', pagesChanged: false, nextStep: mcpNext(r.differingUses.length > 0 ? 'media.differingUses' : 'media.saved') };
}
