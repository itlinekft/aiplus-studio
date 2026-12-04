/**
 * `GET /api/health` — `studio-vps-mode` D3: 200 when the content store resolves, 503 when it throws. A deploy polls it
 * before the new build takes traffic (`deploy/vps/deploy.sh`). The logic is in `src/lib/health.ts`.
 */
import { contentStoreSource } from '@/lib/content-store/server';
import { healthResponse } from '@/lib/health';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  return healthResponse(() => contentStoreSource());
}
