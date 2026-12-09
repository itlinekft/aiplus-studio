/**
 * THE REAL SOURCES of the next step — `studio-computed-next-step` D1. The one module of `next-step/` that imports by
 * alias (the go-live assembly reads the tenant layer), so `node --test` never loads it: the order is `steps.ts`, the
 * reading is `read.ts`, and both take everything as a parameter.
 */
import { routing } from '@/i18n/routing';
import { integrationRows } from '@/lib/integrations/rows';
import { readIntegrations } from '@/lib/integrations/document';
import { tenantDefaults } from '@/lib/integrations/server';
import { searchConsoleAllapot } from '@/lib/kereso-konzol/szerver';
import type { ContentStore } from '@/lib/content-store/contract';
import { elesitesEllenorzes } from '@/lib/oldal/elesites';
import { readOldal } from '@/lib/oldal/read';
import { goLiveInput } from '@/lib/studio/elesites-mcp';
import { sajatVonalon } from '@/lib/studio/sajat-vonal';

import { resultLang } from '@/lib/studio/ai-surface-language';
import type { ComputedStep } from '@/lib/studio/mcp-register/step-hint';
import { AI_NYELV } from '@/lib/studio/mcp-register/shared';

import { attachedStep, nextStepAnswer, type NextStepAnswer } from './answer';
import { readNextStep, type NextStepRead } from './read';
import type { StepTexts } from './steps';
import { stepTexts } from './texts';

/** `store` is the request's own, so the integrations are read from the same site. */
export function computeNextStep(store: ContentStore, texts: StepTexts): Promise<NextStepRead> {
  return readNextStep(
    {
      store,
      now: new Date(),
      defaultLocale: routing.defaultLocale,
      locales: routing.locales,
      ownLine: sajatVonalon(),
      siteState: () => readOldal(store),
      goLive: async () => elesitesEllenorzes(await goLiveInput(store)),
      measurement: async () => {
        const r = integrationRows(await readIntegrations(store), tenantDefaults, process.env);
        // Thrown, so the answer says it is partial.
        if (r.unreadable) throw new Error('integrations unreadable');
        return r.vercelWebAnalytics || r.rows.some((x) => x.module === 'ga4' && x.on) ? 'on' : 'off';
      },
      searchConsole: async () => {
        const { allapot } = await searchConsoleAllapot();
        // An outage comes back as a state, not as an error.
        if (allapot === 'nem-erheto-el') throw new Error('search console unreachable');
        return allapot;
      },
    },
    texts,
  );
}

const lang = () => resultLang(AI_NYELV);

/** The real texts: the AI surface's language and the Studio's own host, as the request saw it. */
export const nextStepTexts = (origin: string, canPublish = true): StepTexts =>
  stepTexts({ lang: lang(), defaultLocale: routing.defaultLocale, origin, canPublish });

/** The answer of `studio_get_next_step`. */
export function getNextStep(store: ContentStore, origin: string, asked: boolean, canPublish = true): Promise<NextStepAnswer> {
  return nextStepAnswer({ store, asked, read: () => computeNextStep(store, nextStepTexts(origin, canPublish)), lang: lang(), defaultLocale: routing.defaultLocale, canPublish });
}

/** The step a write's answer and a door result carry (D5); the caller limits its time. */
export async function readAttachedStep(store: ContentStore, origin: string, tool?: string, canPublish = true): Promise<ComputedStep | null> {
  return attachedStep(await computeNextStep(store, nextStepTexts(origin, canPublish)), lang(), tool);
}
