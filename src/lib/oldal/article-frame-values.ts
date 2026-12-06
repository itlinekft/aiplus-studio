/**
 * THE ARTICLE FRAME'S RENDERED VALUES — studio-self-host-setup D5. The tenant's `cikkKeret` (`src/tenant/cikk-keret.ts`)
 * is passed in; this returns every text and address the article shell renders from it, by the field that sets it. The
 * go-live check (`minta_cikk_keretben`) looks for a sample („MINTA:" / „SAMPLE:") among them.
 *
 * Pure, and it never imports the tenant layer: the caller passes the frame (the Studio from `@/tenant/cikk-keret`, the
 * operator's publish script by dynamic `import()` from the tenant tree, the tests a fixture).
 *
 * ⚠ Imports are RELATIVE with extensions: plain Node (`--experimental-strip-types`) loads it.
 */
import type { BerloCikkKeret } from '../tenant-szerzodes.ts';

/** One rendered value: `field` is the `cikk-keret.ts` path that sets it (never the value), `value` the text. */
export type RenderedFrameValue = { readonly field: string; readonly value: string };

/** Every value the article shell renders from the frame. An empty or untouched-sample box or company line renders
 * nothing, so yields none. */
export function articleFrameValues(cikkKeret: BerloCikkKeret): RenderedFrameValue[] {
  const out: RenderedFrameValue[] = [];
  // The same reading as `articleFrameParts()` (`article-frame-parts.ts`), inlined: the operator's publish script loads
  // this file alone from a tenant tree, so it imports nothing at run time. `article-frame-parts.test.ts` holds both equal.
  const sample = /^\s*(?:MINTA|SAMPLE)\s*:/i;
  const { cim, linkek } = cikkKeret.kapcsolodo;
  const showRelated = linkek.length > 0 && !(sample.test(cim) && linkek.every((l) => sample.test(l.cimke)));
  const showCompanyLine = cikkKeret.kolofon.cegLeiras.trim() !== '' && !sample.test(cikkKeret.kolofon.cegLeiras);
  const add = (field: string, value: string) => out.push({ field, value });
  cikkKeret.felsoLinkek.forEach((l, i) => {
    add(`felsoLinkek.${i}.cimke`, l.cimke);
    add(`felsoLinkek.${i}.href`, l.href);
  });
  add('fejlecMarka.nev', cikkKeret.fejlecMarka.nev);
  add('fejlecMarka.url', cikkKeret.fejlecMarka.url);
  if (showRelated) {
    add('kapcsolodo.cim', cikkKeret.kapcsolodo.cim);
    cikkKeret.kapcsolodo.linkek.forEach((l, i) => {
      add(`kapcsolodo.linkek.${i}.cimke`, l.cimke);
      add(`kapcsolodo.linkek.${i}.href`, l.href);
    });
  }
  const k = cikkKeret.kolofon;
  add('kolofon.szerzo.nev', k.szerzo.nev);
  add('kolofon.szerzo.url', k.szerzo.url);
  add('kolofon.ceg.nev', k.ceg.nev);
  add('kolofon.ceg.url', k.ceg.url);
  if (showCompanyLine) add('kolofon.cegLeiras', k.cegLeiras);
  add('kolofon.visszajelzes', k.visszajelzes);
  return out;
}
