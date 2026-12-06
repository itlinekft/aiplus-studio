/**
 * The shared plugin's install steps in Claude Desktop: ONE source for every reader.
 *
 * The steps live in one catalogue key (`studio.installGuide.desktop`, hu and en). They reach:
 * - a client moving to the shared plugin, through `plugin_verzio`'s move walk (`studio.pluginVersion.sharedDesktopMode`
 *   takes them as `{steps}`);
 * - an open-source user, through the README section between the markers below, which `install-guide.test.ts` holds
 *   equal to `readmeInstallBlock()`; the setup walk's `setup.pluginListed` points there instead of repeating them.
 *
 * The update of an installed plugin is its sibling key (`studio.installGuide.desktopUpdate`): `plugin_verzio`'s shared
 * answer carries it as `updateSteps`, and the README block ends with it.
 *
 * The marketplace address is a variable, never a literal here: a client gets it in the install mail, an open-source
 * user derives it from the account they cloned from.
 *
 * The screens were checked against a person's install of the shared plugin on Windows (2026-12-06) and Anthropic's
 * help centre the same day ("Use plugins in Claude", "Getting started with custom connectors"). Where the two differ,
 * the steps follow the screen. Re-check both when Claude Desktop renames a menu.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';

export const INSTALL_GUIDE_KEY = 'studio.installGuide.desktop';

/** The numbered steps, with the marketplace address the reader should type. */
export function installGuideSteps(lang: CopyLang, marketplace: string): string {
  return resolveCopy(INSTALL_GUIDE_KEY, { marketplace }, lang);
}

/** The steps for a client of a hosted Studio: the marketplace address comes with the install mail. */
export function hostedInstallGuideSteps(lang: CopyLang): string {
  return installGuideSteps(lang, resolveCopy('studio.installGuide.marketplaceFromMail', null, lang));
}

export const UPDATE_GUIDE_KEY = 'studio.installGuide.desktopUpdate';
/** The heading the README block puts over the update steps. */
export const UPDATE_HEADING_KEY = 'studio.installGuide.updateHeading';

/**
 * The update of an installed shared plugin in Claude Desktop, measured on a person's Desktop on 2026-12-06: the Update
 * button on the plugin's page (two routes: the Windows Store build's Customize › Plugins › Yours, the other builds'
 * Settings › Plugins › Your plugins), a grey button woken by Check for updates, a full quit, the Contents tab's
 * `plugin.json` after it, and `plugin_verzio` in a new conversation as the real check.
 */
export function desktopUpdateSteps(lang: CopyLang): string {
  return resolveCopy(UPDATE_GUIDE_KEY, null, lang);
}

export const README_INSTALL_START = '<!-- install-guide:start (generated from studio.installGuide.desktop; edit the catalogue) -->';
export const README_INSTALL_END = '<!-- install-guide:end -->';

/** The README's install section, Hungarian like the README, for a user who cloned the open repository. */
export function readmeInstallBlock(): string {
  const steps = installGuideSteps('hu', resolveCopy('studio.installGuide.marketplaceFromClone', null, 'hu'));
  return [README_INSTALL_START, '## A Studio Claude Desktopban', '', steps, '', `### ${resolveCopy(UPDATE_HEADING_KEY, null, 'hu')}`, '', desktopUpdateSteps('hu'), README_INSTALL_END].join('\n');
}
