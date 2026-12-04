/**
 * THE TIMES OF A SCHEDULED GO-LIVE, AS PEOPLE READ AND TYPE THEM — `scheduled-publish` D2.
 *
 * Pure and import-free, so the Studio pane (a client component) can use it without pulling the server-side lifecycle
 * code in. The rules that refuse a time live in `schedule-time.ts`, which re-exports these.
 */

/** The time a person reads: Europe/Budapest local time with the zone named, in the given language. */
export function formatScheduleTime(iso: string, lang: 'hu' | 'en' = 'hu'): string {
  const d = new Date(iso);
  const text = new Intl.DateTimeFormat(lang === 'hu' ? 'hu-HU' : 'en-GB', {
    timeZone: 'Europe/Budapest',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
  return `${text} (${lang === 'hu' ? 'budapesti idő' : 'Budapest time'})`;
}

/**
 * The time in a sentence that is resolved later in either language (the door's warning parts): digits only, with the
 * zone named, `2026-12-02 09:30 (Europe/Budapest)`.
 */
export function formatScheduleTimeNeutral(iso: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Budapest',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute} (Europe/Budapest)`;
}

/** Budapest's offset from UTC at an instant, in minutes (+60 in winter, +120 in summer). */
function budapestOffsetMinutes(instantMs: number): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Budapest',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(instantMs))
      .map((x) => [x.type, x.value]),
  );
  const wall = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  return Math.round((wall - Math.floor(instantMs / 60_000) * 60_000) / 60_000);
}

/**
 * A Budapest wall time from a `datetime-local` field (`2026-12-02T09:30`) as an ISO time with its offset
 * (`2026-12-02T09:30:00+01:00`), whatever zone the browser runs in. `null` for a malformed value. In the autumn
 * hour that occurs twice the earlier one is taken; a spring time that does not exist moves forward an hour.
 */
export function budapestWallToIso(value: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const asUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  let off = budapestOffsetMinutes(asUtc - 60 * 60_000);
  if (budapestOffsetMinutes(asUtc - off * 60_000) !== off) off = budapestOffsetMinutes(asUtc - off * 60_000);
  const sign = off >= 0 ? '+' : '-';
  const hh = String(Math.floor(Math.abs(off) / 60)).padStart(2, '0');
  const mm = String(Math.abs(off) % 60).padStart(2, '0');
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00${sign}${hh}:${mm}`;
}

/** The `datetime-local` value of an instant in Budapest wall time (`2026-12-02T09:30`), for the field's default. */
export function isoToBudapestWall(iso: string): string {
  const n = formatScheduleTimeNeutral(iso);
  return `${n.slice(0, 10)}T${n.slice(11, 16)}`;
}

/** The dialog's starting wall time: the scheduled time, else Claude's suggestion, else tomorrow at the current time. */
export function dialogStartWall(scheduledIso: string | null, suggestionIso: string | null, now: Date = new Date()): string {
  return isoToBudapestWall(scheduledIso ?? suggestionIso ?? new Date(now.getTime() + 86_400_000).toISOString());
}
