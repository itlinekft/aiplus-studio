/**
 * THE TIME THE „Időzítve…” DIALOG STARTS WITH.
 *
 * When Claude has already planned a scheduled go-live, the person opens the pane to press it themselves, and the dialog
 * should hold Claude's time, not "tomorrow at the current time". Claude hands the time over as `?idopont=<ISO>` on the
 * Studio link. The value is untrusted (a link anyone can write), so it only becomes a suggestion when the same rules
 * that refuse a go-live time accept it; anything else is ignored and the dialog falls back to its own default. The
 * suggestion never schedules anything: the person still presses „Időzítés”, and the server checks the time again.
 */
import { normaliseScheduleTime } from './schedule-time.ts';

/** The stored-UTC form of a usable `idopont` query value, or `null` when it is absent or refused. */
export function scheduleSuggestion(raw: string | null | undefined, now: Date = new Date()): string | null {
  if (typeof raw !== 'string' || raw.length === 0) return null;
  // A `+` in a query string arrives as a space; an offset written as `+01:00` unencoded is the common case.
  const iso = raw.trim().replace(/ (\d{2}:\d{2})$/, '+$1');
  try {
    return normaliseScheduleTime(iso, now);
  } catch {
    return null;
  }
}
