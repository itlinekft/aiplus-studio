/**
 * The site card's state badge — `studio-agent-view-light` D4, kept out of the component so it is unit-tested.
 *
 * `epul`: visitors still see the construction page; `elo`: they see the site. The words are the person's (Hungarian
 * UI copy); the badge kind picks the colour role (`ok` green, `figyelem` amber).
 */
import { resolveCopy } from '../copy-resolver.ts';

export type SiteState = 'epul' | 'elo';

export type SiteStateBadge = { text: string; kind: 'ok' | 'figyelem'; explanation: string };

export const SITE_STATE_BADGE: Readonly<Record<SiteState, SiteStateBadge>> = {
  elo: { text: resolveCopy('studio.home.siteLive', {}, 'hu'), kind: 'ok', explanation: resolveCopy('studio.home.siteLiveExplain', {}, 'hu') },
  epul: { text: resolveCopy('studio.home.siteBuilding', {}, 'hu'), kind: 'figyelem', explanation: resolveCopy('studio.home.siteBuildingExplain', {}, 'hu') },
};
