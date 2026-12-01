/**
 * VISITOR NUMBERS ON THE SERVER — `visitor-numbers` D6. The Next-side wiring of `client.ts`: the environment, the
 * canonical site URL and the line (hosted or self-host).
 */
import { SITE_URL } from '@/lib/seo';
import { sajatVonalon } from '@/lib/studio/sajat-vonal';

import { readVisitorNumbers, visitorSettingsEnv, type Days, type VisitorResult } from './client';

export async function siteVisitorNumbers(days: Days): Promise<VisitorResult> {
  return readVisitorNumbers(visitorSettingsEnv(process.env, SITE_URL, sajatVonalon()), days);
}
