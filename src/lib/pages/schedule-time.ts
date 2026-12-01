/**
 * THE TIME OF A SCHEDULED GO-LIVE — `scheduled-publish` D2.
 *
 * A page or an article may go live at a later time: the go-live writes that time into `publishAt`, and the render
 * compares it with the request time (`isPublished`, `isArticlePublished`), so no cron and no deploy is involved.
 *
 * The rules, in one place, so the plan phase and the apply phase cannot disagree:
 * - the input is an ISO 8601 date-time with an explicit offset or `Z` (a bare local time is refused: the zone would be
 *   guessed, and a one-hour slip on a go-live is exactly the failure to avoid);
 * - seconds and milliseconds are dropped (minute precision);
 * - the time must be at least one minute ahead (`idopont_mult` otherwise);
 * - and at most 366 days ahead (`idopont_tul_messze` otherwise);
 * - the stored value is UTC (`toISOString()`).
 */
import { PageOpError } from './lifecycle.ts';

/** The error codes of a refused time; they are door error codes too (`error-codes.ts`). */
export type ScheduleTimeCode = 'idopont_mult' | 'idopont_tul_messze' | 'rossz_argumentum';

export class ScheduleTimeError extends PageOpError {
  readonly code: ScheduleTimeCode;
  constructor(code: ScheduleTimeCode, message: string) {
    super(message);
    this.code = code;
  }
}

/** The smallest lead: a time closer than this is "now", and "now" is the plain go-live. */
export const MIN_LEAD_MS = 60_000;
/** The furthest a go-live may be scheduled. */
export const MAX_AHEAD_DAYS = 366;

const ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * The scheduled time as the stored UTC ISO string, or a `ScheduleTimeError` naming why not.
 * The messages are English and internal; the person-facing sentence comes from the catalogue by `code`.
 */
export function normaliseScheduleTime(input: string, now: Date = new Date()): string {
  if (typeof input !== 'string' || !ISO_WITH_ZONE.test(input.trim())) {
    throw new ScheduleTimeError(
      'rossz_argumentum',
      `[page] the scheduled time is not an ISO 8601 date-time with a zone (for example 2026-12-01T09:00:00+01:00): ${String(input).slice(0, 40)}`,
    );
  }
  const ms = Date.parse(input.trim());
  if (Number.isNaN(ms)) {
    throw new ScheduleTimeError('rossz_argumentum', '[page] the scheduled time is not a valid date.');
  }
  const minute = Math.floor(ms / 60_000) * 60_000;
  if (minute - now.getTime() < MIN_LEAD_MS) {
    throw new ScheduleTimeError('idopont_mult', '[page] the scheduled time is in the past or less than a minute ahead.');
  }
  if (minute - now.getTime() > MAX_AHEAD_DAYS * 86_400_000) {
    throw new ScheduleTimeError('idopont_tul_messze', `[page] the scheduled time is more than ${MAX_AHEAD_DAYS} days ahead.`);
  }
  return new Date(minute).toISOString();
}

export { budapestWallToIso, formatScheduleTime, formatScheduleTimeNeutral, isoToBudapestWall } from './schedule-time-format.ts';
