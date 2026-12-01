/**
 * The Studio's UI language on the server — `studio-i18n-en` D1. Read by `StudioHatter`, the Studio page and its server
 * actions; never by a public page.
 */
import { cookies } from 'next/headers';

import { STUDIO_UI_LANG_COOKIE, resolveUiLang, type StudioUiLang } from './ui-lang';

export async function studioUiLang(): Promise<StudioUiLang> {
  return resolveUiLang((await cookies()).get(STUDIO_UI_LANG_COOKIE)?.value);
}
