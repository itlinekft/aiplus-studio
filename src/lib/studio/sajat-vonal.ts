/**
 * THE OWN LINE — studio-self-host-mode D8, selfhost-github-app-setup D7.
 *
 * A site whose content store resolves to the personal-access-token branch, or to the App branch marked as the own line,
 * runs on the person's own GitHub and
 * Vercel, with no operator behind it: no worker takes a go-live job, no design service, no Search Console reader,
 * and nobody "who invited you". Answers that point at an operator say there instead, from the core catalogue
 * (`messages/mag/<lang>.json` → `sajatVonal`), that the feature is not set up on this site and what it needs.
 * On the operator line nothing changes.
 */
import hu from '../../../messages/mag/hu.json' with { type: 'json' };

import { resolveCopy, type CopyLang, type CopyVars } from '../copy-resolver.ts';
import { gitAuthKind, isOwnLine, type ResolveEnv } from '../content-store/backend-resolve.ts';

export type SajatVonalKulcs = keyof typeof hu.sajatVonal;

/**
 * Whether this deployment is on the own line: the git store on the personal-access-token branch, or on the App branch
 * marked with `STUDIO_OWN_LINE=true` (selfhost-github-app-setup D7: the person's own Apps). The marker is never guessed
 * from the App: the hosted line's App deployments carry none and stay on the operator line, and the token-service
 * branch is never the own line, marker or not.
 */
export function sajatVonalon(env: ResolveEnv = process.env as ResolveEnv): boolean {
  return isOwnLine(env);
}

/**
 * The own-line sentence for `kulcs` in `lang` (`studio-i18n-en` D2): the Studio's UI language where the caller knows
 * it, Hungarian otherwise. Through the merged catalogue, so a tenant's override reads the same here. `vars` fills the
 * sentence's placeholders (`singleLocaleOwn` takes `{base}`); a sentence without one needs none.
 */
export function sajatVonalSzoveg(kulcs: SajatVonalKulcs, lang: CopyLang = 'hu', vars: CopyVars = {}): string {
  return resolveCopy(`sajatVonal.${kulcs}`, vars, lang);
}

/** `uzemelteto` on the operator line, the catalogue's own-line sentence on the own line (`vars` are that sentence's). */
export function vonalSzoveg(
  uzemelteto: string,
  kulcs: SajatVonalKulcs,
  env?: ResolveEnv,
  lang: CopyLang = 'hu',
  vars: CopyVars = {},
): string {
  return sajatVonalon(env) ? sajatVonalSzoveg(kulcs, lang, vars) : uzemelteto;
}

/**
 * The Studio card's key when the content credential is refused (selfhost-github-app-setup D7): on an own-line App site
 * the App is replaced with the setup's `app` step; a PAT site, and every hosted site, renews its token.
 */
export function contentTokenCardKey(env: ResolveEnv = process.env as ResolveEnv): 'tartalomToken.appRejected' | 'tartalomToken.lejart' {
  return isOwnLine(env) && gitAuthKind(env) === 'app' ? 'tartalomToken.appRejected' : 'tartalomToken.lejart';
}
