/**
 * `request_go_live` — `first-run-in-desktop` 4.2, design D3. READ-ONLY: it reports the go-live checks and the link to
 * the Studio's „Indulás" tab. Going live is the person's click there (the person's click rule); this tool never writes.
 */
import type { CopyVars } from '@/lib/copy-resolver';
import { noRightFinding } from '@/lib/studio/next-step/texts';
import type { ContentStore } from '@/lib/content-store/contract';
import { cegAlap } from '@/lib/ceg-adatok';
import { demoCegAktiv } from '@/lib/demo-ceg';
import type { CegAdat } from '@/lib/oldal/ceg';
import { cegNezet, cegNezetErtekek } from '@/lib/oldal/ceg-nezet';
import { elesitesEllenorzes, type ElesitesBemenet } from '@/lib/oldal/elesites';
import { goLiveToolFindings } from '@/lib/oldal/golive-copy';
import { elesitesBemenet, type LinkKor } from '@/lib/oldal/elesites-gyujto';
import { CIKK_NYELV } from '@/lib/cms/cikk-nyelv';
import { sajatHostok } from '@/lib/link-audit/sajat-hostok';
import { readOldal } from '@/lib/oldal/read';
import { articleFrameValues } from '@/lib/oldal/article-frame-values';
import { SITE_URL } from '@/lib/seo';
import { publicFormMail } from '@/lib/urlap/mail-status';
import { cikkKeret } from '@/tenant/cikk-keret';
import { routing } from '@/i18n/routing';
import * as tenantLanding from '@/tenant/layout/LandingPage';

import { resultLang } from './ai-surface-language';
import { mcpNext } from './mcp-copy';
import { sajatVonalon } from './sajat-vonal';
import { studioTabUrl } from './studio-url';
import { uiLabelVars } from './tool-katalogus';

/**
 * What the live site renders (design D4a): the store's `ceg.json` laid over the descriptor and the catalogue's `llms`
 * lines, the same `cegNezet()` the pages run. A sample („MINTA:") among them blocks the go-live, named by the
 * `ceg.json` field that replaces it.
 */
export async function rendereltCegertekek(): Promise<(ceg: CegAdat | null) => ElesitesBemenet['renderelt']> {
  const alap = await cegAlap();
  return (ceg) => cegNezetErtekek(cegNezet(alap, ceg), demoCegAktiv());
}

/** The link audit's inputs for the go-live check (golive-dead-links D1): the same as the `audit_links` tool's. */
export function elesitesLinkKor(): LinkKor {
  // A namespace read, so an older tenant header without the marker still builds; it then counts as legacy.
  const headerResolvesContact = (tenantLanding as Record<string, unknown>).RESOLVES_CONTACT_TARGET === true;
  return { sajatHostok: sajatHostok(), cikkNyelv: CIKK_NYELV, headerResolvesContact };
}

/**
 * The article frame's go-live inputs (studio-self-host-setup D5): the rendered frame values and the own-line flag, the
 * same for the MCP tool, the Studio tab and the go-live action. With them, the question to the public site whether it
 * can mail a contact form.
 */
export function elesitesKeret(): { renderedFrame: ElesitesBemenet['renderedFrame']; ownLine: boolean; formMail: () => Promise<boolean | null> } {
  return { renderedFrame: articleFrameValues(cikkKeret), ownLine: sajatVonalon(), formMail: () => publicFormMail(SITE_URL) };
}

/**
 * The go-live check's collection options, ONE assembly for the MCP tool, the next step's reader, the „Indulás” tab and
 * its button (`studio-computed-next-step` D1), so none of them can disagree.
 */
export async function goLiveOptions(): Promise<Parameters<typeof elesitesBemenet>[1]> {
  return { renderelt: await rendereltCegertekek(), nyelvek: routing.locales, alapNyelv: routing.defaultLocale, link: elesitesLinkKor(), ...elesitesKeret() };
}

export async function goLiveInput(store: ContentStore): Promise<ElesitesBemenet> {
  return elesitesBemenet(store, await goLiveOptions());
}

export function studioIndulasUrl(eredet: string): string {
  return studioTabUrl(eredet, 'indulas');
}

/**
 * `aiLang`: the AI-surface language the findings are resolved in (`studio-i18n-en` D3); the route passes the site's
 * `aiSurfaceLanguage` once it exists (task 3.1), Hungarian until then.
 */
export async function requestGoLive(
  store: ContentStore,
  eredet: string,
  aiLang: 'hu' | 'en' | 'both' = 'hu',
  /** `content.publish` of the caller; unknown is no right. */
  canPublish = false,
): Promise<Record<string, unknown>> {
  const oldal = await readOldal(store);
  const kodok = elesitesEllenorzes(await goLiveInput(store));
  const said = goLiveToolFindings(kodok, aiLang);
  const theirs = <T extends { kod: string; vars?: CopyVars; uzenet: string }>(f: T): T => ({ ...f, uzenet: noRightFinding(f.kod, f.vars, resultLang(aiLang)) ?? f.uzenet });
  const e = canPublish ? said : { ...said, blokkolo: said.blokkolo.map(theirs), tanacs: said.tanacs.map(theirs) };
  const studioUrl = studioIndulasUrl(eredet);
  console.info(`[oldal] request_go_live: ${oldal.allapot}, ${e.blokkolo.length} blokkoló, ${e.tanacs.length} tanács`);
  return {
    allapot: oldal.allapot,
    ...e,
    studioUrl,
    nextStep:
      oldal.allapot === 'elo'
        ? mcpNext('goLive.alreadyLive', null, aiLang)
        : e.mehet
          ? mcpNext(canPublish ? 'goLive.ready' : 'goLive.readyNoRight', { studioUrl }, aiLang)
          : mcpNext('goLive.fixFirst', uiLabelVars(resultLang(aiLang)), aiLang),
  };
}
