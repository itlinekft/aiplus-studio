/**
 * `studio_get_guide`'s input schema — `studio-ai-guide` D2. The registration itself stays in the Studio route, where
 * `check:mcp-leltar` expects every Studio tool.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import { z } from 'zod';

import { mcpParam } from '../mcp-copy.ts';

/** The topic is a function id from the index; without it the answer is the index. */
export const GetGuideSchema = {
  topic: z.string().max(64).optional().describe(mcpParam('studio_get_guide', 'topic')),
};
