/**
 * THE OWN LINE — studio-self-host-mode D8.
 *
 * A site whose content store resolves to the personal-access-token branch runs on the person's own GitHub and
 * Vercel, with no operator behind it: no worker takes a go-live job, no design service, no Search Console reader,
 * and nobody "who invited you". Answers that point at an operator say there instead, from the core catalogue
 * (`messages/mag/<lang>.json` → `sajatVonal`), that the feature is not set up on this site and what it needs.
 * On the operator line nothing changes.
 */
import hu from '../../../messages/mag/hu.json' with { type: 'json' };

import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { gitAuthKind, type ResolveEnv } from '../content-store/backend-resolve.ts';

export type SajatVonalKulcs = keyof typeof hu.sajatVonal;

/** Whether this deployment is on the own line: the git store on the personal-access-token branch. */
export function sajatVonalon(env: ResolveEnv = process.env as ResolveEnv): boolean {
  return gitAuthKind(env) === 'pat';
}

/**
 * The own-line sentence for `kulcs` in `lang` (`studio-i18n-en` D2): the Studio's UI language where the caller knows
 * it, Hungarian otherwise. Through the merged catalogue, so a tenant's override reads the same here.
 */
export function sajatVonalSzoveg(kulcs: SajatVonalKulcs, lang: CopyLang = 'hu'): string {
  return resolveCopy(`sajatVonal.${kulcs}`, {}, lang);
}

/** `uzemelteto` on the operator line, the catalogue's own-line sentence on the own line. */
export function vonalSzoveg(uzemelteto: string, kulcs: SajatVonalKulcs, env?: ResolveEnv, lang: CopyLang = 'hu'): string {
  return sajatVonalon(env) ? sajatVonalSzoveg(kulcs, lang) : uzemelteto;
}
