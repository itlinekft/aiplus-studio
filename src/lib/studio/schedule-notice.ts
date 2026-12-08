/**
 * `golive-waits-for-draft`: a schedule puts the PUBLISHED version live, which is what the person scheduled; a draft
 * written afterwards is unseen work. Every answer to a draft write says so while the schedule waits.
 */
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { formatScheduleTime } from '../pages/schedule-time-format.ts';

/** The sentence for the earliest time still ahead among the PUBLISHED documents' `publishAt` values, else `''`. */
export function scheduleNotice(publishedPublishAts: readonly unknown[], lang: CopyLang | undefined, now: Date = new Date()): string {
  const ahead = publishedPublishAts
    .filter((v): v is string => typeof v === 'string' && Date.parse(v) > now.getTime())
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0];
  if (ahead === undefined) return '';
  return resolveCopy('studio.save.scheduleKeepsPublished', { ido: formatScheduleTime(ahead, lang === 'en' ? 'en' : 'hu') }, lang);
}

/**
 * The notice of a draft that is written already. It only informs, so a published document that cannot be read costs the
 * sentence and never turns the saved draft into a reported failure.
 */
export async function noticeAfterWrite(
  readPublishAts: () => Promise<readonly unknown[]>,
  lang: CopyLang | undefined,
  now?: Date,
): Promise<string> {
  try {
    return scheduleNotice(await readPublishAts(), lang, now);
  } catch (err) {
    console.warn(`[schedule-notice] WARNING the published document could not be read: ${err instanceof Error ? err.name : 'error'}`);
    return '';
  }
}
