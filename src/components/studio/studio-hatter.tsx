import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';

import { pickNamespaces, GLOBAL_CLIENT_NAMESPACES } from '@/i18n/namespaces';
import { intlLocale, resolveCopy, studioProviderMessages, type CopyLang } from '@/lib/copy-resolver';
import type { StudioTema } from '@/lib/studio/tema';
import { studioUiLang } from '@/lib/studio/ui-lang-server';
import './agent-tema.css';
import './heading-colour.css';
import './studio-scroll.css';
import './ui-language-switch.css';
import TemaValto from './tema-valto';
import { NavigaciosToltes } from './toltes-jelzo';
import UiLanguageSwitch from './ui-language-switch';

/** The switch's status texts in one language: it shows them in the chosen one before the refresh brings its messages. */
const uiLangCopy = (l: CopyLang) => ({
  switching: resolveCopy('studio.uiLanguage.switchingToThis', {}, l),
  switched: resolveCopy('studio.uiLanguage.switchedToThis', {}, l),
  notSaved: resolveCopy('studio.uiLanguage.notSaved', {}, l),
  didNotComplete: resolveCopy('studio.uiLanguage.didNotComplete', {}, l),
  tryAgain: resolveCopy('studio.uiLanguage.tryAgain', {}, l),
});

/**
 * A STUDIO FELÜLETÉNEK HÁTTERE ÉS HASÁBJA — `studio-ui` 1.1.
 *
 * ⚠ Korábban a `studio/layout.tsx` adta. Onnan azért került ki (`page-draft-layer` 4.1), mert a
 * `studio/elonezet/…` draft-előnézet is a `studio/` alatt él, és a lapot ÚGY kell mutatnia, ahogy
 * a látogató látja — a Studio sötét hasábja nélkül. Egy layoutból a gyerek-route nem lép ki,
 * ezért a keret a Studio LAPJAINAK része lett.
 *
 * `studio-i18n-en` D1, D2: the chrome speaks the editor's UI language (the `studio_ui_lang` cookie), not the site's.
 * It wraps its children in a nested provider whose `locale` is the UI language and whose messages are the site's
 * `nav` and `error` (in the site's locale) plus the `studio` namespace in the UI language. Only here: the preview pages
 * do not render `StudioHatter`, so they stay under the site's provider and locale, and no public page gets `studio`.
 * The wrapper carries `lang` for screen readers and the browser's translate prompt; `<html lang>` stays the site's.
 */
export default async function StudioHatter({
  children,
  tema = null,
  look = null,
}: {
  children: ReactNode;
  tema?: StudioTema | null;
  look?: 'full' | null;
}) {
  const lang = await studioUiLang();
  const site = pickNamespaces((await getMessages()) as Record<string, unknown>, GLOBAL_CLIENT_NAMESPACES);
  /*
   * `studio-agent-view-light` D2, D3: in the agent view the frame carries the theme attribute (the variable layer in
   * `agent-tema.css` keys on it) and the switch sits in the flow above the content, never over a header.
   * `studio-i18n-en` D1: the row is always there, because the language switch is; the theme switch joins it in the
   * agent view.
   * `studio-calm-ui` D1: the full editor view passes `look="full"` instead. It reaches the same layer, always on the
   * dark tokens: no theme attribute and no switch, whatever the cookie says. The sign-in and invitation pages pass
   * neither and keep the plain dark frame: the frame root keeps its own dark utilities for that reason.
   * Below 640 px the language/theme row (`data-studio-ui-sor`) grows to fit the 40 px controls: the rule is in
   * `agent-tema.css`, so it reaches both themed views and leaves the plain frame as it was.
   */
  return (
    <NextIntlClientProvider locale={intlLocale(lang)} messages={studioProviderMessages(site, lang) as Record<string, never>}>
      <div
        className="min-h-screen bg-neutral-950 text-neutral-100"
        data-studio-tema={tema ?? undefined}
        data-studio-look={look ?? undefined}
        data-studio-ui-lang={lang}
        lang={lang}
      >
        <NavigaciosToltes />
        <div className="mx-auto max-w-6xl px-4 pb-6 pt-2">
          <div className="mb-2 flex min-h-7 items-center justify-end gap-2" data-studio-ui-sor="" data-tema-sor={tema === null ? undefined : ''}>
            <UiLanguageSwitch current={lang} copy={{ hu: uiLangCopy('hu'), en: uiLangCopy('en') }} />
            {tema === null ? null : <TemaValto kezdo={tema} />}
          </div>
          {children}
        </div>
      </div>
    </NextIntlClientProvider>
  );
}
