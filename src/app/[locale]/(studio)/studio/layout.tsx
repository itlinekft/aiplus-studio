import type { ReactNode } from 'react';

import { azonossag } from '@/tenant/identity';

/**
 * A STUDIO KERETE — `studio-ui` 1.1.
 *
 * ## ⚠ MIÉRT `force-dynamic`
 *
 * A szülő `[locale]/layout.tsx` a fát STATIKUSAN rendereli (`generateStaticParams` +
 * `dynamicParams = false`). A Studio viszont a session COOKIE-t olvassa kérésenként,
 * tehát statikusan nem rendelhető ki — egy előre legenerált Studio-lap minden
 * látogatónak UGYANAZT mutatná, és az első renderelés állapota ragadna be.
 *
 * ⚠ A `cookies()` használata önmagában is dinamikussá tenné, de ezt KIMONDJUK: egy
 * jövőbeli refaktor, ami a cookie-olvasást feljebb viszi, némán visszaejtené statikusra.
 *
 * ## ⚠ A FELÜLET NEM INDEXELHETŐ
 *
 * A kapu (`gate.ts`) kikapcsolt flag mellett 404-et ad, de bekapcsolva a fa létezik. A
 * `noindex` nem a kapu helyett áll, hanem mellette: a kettő más kockázatot fed.
 *
 * ## The Studio's text: the editor's language, from the `studio` namespace
 *
 * `studio-i18n-en` D1, D2 supersede the old "Hungarian, no catalogue" rule. The Studio's strings live in the `studio`
 * namespace of the merged catalogue, in the editor's UI language (the `studio_ui_lang` cookie), not the route's. The
 * risk that rule guarded against, a Studio namespace leaking into every public page's payload, is now held by two
 * tests: `src/i18n/namespaces.test.ts` (the global client list is `nav` and `error` only) and
 * `tests/e2e/payload.spec.ts` (`/` and `/en` carry none of the `studio` and `mcp` keys). The namespace reaches the
 * client only through `StudioHatter`'s nested provider, on the Studio's own pages; this layout stays a passthrough,
 * because the preview pages under it must render under the site's provider and locale.
 */

export const dynamic = 'force-dynamic';

export const metadata = {
  title: `Studio — ${azonossag.displayName}`,
  robots: { index: false, follow: false },
};

/**
 * ⚠ A sötét hasáb NEM itt van, hanem a `StudioHatter`-ben, a Studio lapjain: a draft-előnézet
 * (`studio/elonezet/…`) a lapot a látogató kerete szerint mutatja (`page-draft-layer` 4.1).
 */
export default function StudioLayout({ children }: { children: ReactNode }) {
  return children;
}
