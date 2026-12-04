/**
 * The answer of the sign-in link request (`POST /api/studio/belepes/`).
 *
 * The answer never depends on whether the address belongs to an editor, nor on the throttle: any difference would
 * tell an outsider which addresses are editors. Only the request's own shape decides it.
 *
 * - A JSON request (a script, a test) gets `204`, as before.
 * - The page's HTML form gets `303` to the sign-in page with `?kuldve=1`, so the person sees the "link sent" message
 *   (`studio.signIn.linkSent`). A bare `204` left the browser on the form with no message, and people pressed the
 *   button again (measured on a test machine, 2026-12-03: four mails in one minute). The redirect is the same for
 *   every address.
 *
 * `vissza` must already be whitelisted (`biztonsagosVisszaut`); it is carried on so a second request from the page
 * still returns to the same place.
 */
export function linkRequestResponse(
  isJson: boolean,
  vissza: string | null,
  headers: Record<string, string>,
): Response {
  if (isJson) return new Response(null, { status: 204, headers });
  const query = new URLSearchParams({ kuldve: '1' });
  if (vissza !== null) query.set('vissza', vissza);
  return new Response(null, { status: 303, headers: { ...headers, location: `/studio/belepes/?${query.toString()}` } });
}
