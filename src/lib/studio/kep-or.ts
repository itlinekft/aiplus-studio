/**
 * A MENTÉS KÉP-ŐRE — `studio-images` D9. Minden lap-író a `mentLapot`-on megy át (ajtó, MCP), tehát
 * a „kitalált kép-út nem jut a draftba" szabály EGY helyen áll, akármelyik felületről jön a kép.
 *
 * ⚠ FAIL-CLOSED: ha a dokumentum képet visz, de a hívó nem adott bináris tárat, a mentés bukik —
 * egy ellenőrizetlen kép a „nincs kép-tár" ágon csúszna át.
 */
import type { AssetStore } from '../content-store/contract.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { assetNevUrlbol } from '../content-store/asset-nev.ts';
import { isTartalomKep } from '../blocks/kep.ts';
import { kepMezok } from './lap-kep.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';

/** `null`, ha minden kép rendben; különben a mondat, ami a mező útját megnevezi. */
export async function kepekOre(lap: PageDocument, assets: AssetStore | undefined, lang?: CopyLang): Promise<string | null> {
  const mezok = kepMezok(lap);
  if (mezok.length === 0) return null;
  for (const { ut, ertek } of mezok) {
    if (!isTartalomKep(ertek)) {
      return resolveCopy('mcp.imageGuard.invalidField', { ut }, lang);
    }
  }
  if (assets === undefined) return resolveCopy('mcp.imageGuard.noStore', {}, lang);
  for (const { ut, ertek } of mezok) {
    const nev = assetNevUrlbol((ertek as { url: string }).url)!;
    if (!(await assets.exists(nev))) return resolveCopy('mcp.imageGuard.notInStore', { ut, nev }, lang);
  }
  return null;
}
