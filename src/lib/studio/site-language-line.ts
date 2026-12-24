/**
 * THE SECOND LANGUAGE'S STATE IN THE PERSON'S WORDS — `site-second-language-guided` D8. The overview's line and the
 * next step's note say the same sentence, from here.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import type { SiteLanguageState } from '../site-language/readiness.ts';

export type SiteLanguageLine = {
  readonly locale: string;
  readonly state: SiteLanguageState['notice'];
  /** The colour role of the card's badge. */
  readonly kind: 'ok' | 'figyelem';
  /** The language by its name. */
  readonly badge: string;
  /** The sentence, with the hosting line's next step when the language is prepared. */
  readonly text: string;
};

export function siteLanguageSentence({ locale, notice }: SiteLanguageState, ownLine: boolean, lang: CopyLang): string {
  const say = (key: string): string => resolveCopy(`studio.siteLanguage.${key}`, { language: locale }, lang);
  return notice === 'prepared' ? `${say('prepared')} ${say(ownLine ? 'nextOwn' : 'nextOperator')}` : say(notice);
}

export function siteLanguageLine(state: SiteLanguageState, ownLine: boolean, lang: CopyLang): SiteLanguageLine {
  return {
    locale: state.locale,
    state: state.notice,
    kind: state.notice === 'prepared' ? 'ok' : 'figyelem',
    badge: resolveCopy(state.locale === 'en' ? 'setup.siteLanguageNameEn' : 'setup.siteLanguageNameHu', {}, lang),
    text: siteLanguageSentence(state, ownLine, lang),
  };
}
