import type { Metadata } from 'next';

import StudioHatter from '@/components/studio/studio-hatter';
import { MEGHIVO_HIBAK, meghivotKeres } from '@/lib/studio/meghivo';
import { PASSWORD_LIMITS } from '@/lib/studio/password';
import { studioEditorStore } from '@/lib/studio/server';
import { resolveCopy } from '@/lib/copy-resolver';
import { studioUiLang } from '@/lib/studio/ui-lang-server';

import MeghivoUrlap from './meghivo-urlap';

/**
 * MEGHÍVÓ — `hosted-tenants` D20, 6.4b.
 *
 * Az első admin a levélben kapott `/studio/meghivo/?token=…` linken állít jelszót. Session
 * NEM kell hozzá (épp ez az első belépés), de a proxy Studio-kapuja ugyanúgy áll előtte, mint
 * a belépő lap előtt: kikapcsolt Studión 404.
 *
 * ## ⚠ Egy válasz minden meghívó-kudarcra
 *
 * Hiányzó, formailag hibás, ismeretlen, lejárt, már felhasznált vagy nem `invited` állapotú
 * meghívó: ugyanaz a mondat, ugyanaz a státusz. A megkülönböztetés a szerver-naplóba való.
 *
 * ## ⚠ Fejlécek
 *
 * `Referrer-Policy: no-referrer` és `Cache-Control: no-store` a proxyból (`MEGHIVO_FEJLECEK`);
 * a `referrer` metaadat a dokumentum szintjén is kimondja.
 *
 * ## ⚠ Nincs elmozduló sor
 *
 * A hibaüzenet a fenntartott sávban LEBEG (projekt-szabály, `meghivo-urlap.tsx`): a
 * megjelenése nem tolja el a mezőket és a gombot. A POST hibája action-állapot, nem
 * átirányítás — a token sosem kerül vissza URL-be.
 */

export const metadata: Metadata = {
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

export default async function StudioMeghivo({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  const v = meghivotKeres(await studioEditorStore().list(), token, new Date());
  // `studio-i18n-en` D1: the invite page is a Studio surface; its text speaks the UI language.
  const lang = await studioUiLang();

  if (!v.ok) {
    // ⚠ Csak a TOKENNEL érkező kérés kudarca naplózódik — a token és a hash NEM.
    if (token !== undefined) console.warn(`[studio.meghivo] a lap elutasította — ${v.naplo}`);
    return (
      <StudioHatter><main className="mx-auto max-w-md">
        <h1 className="text-2xl font-semibold">{resolveCopy('studio.invite.title', {}, lang)}</h1>
        <p role="alert" className="mt-4 rounded border border-amber-400 px-3 py-2 text-sm text-amber-300">
          {resolveCopy(MEGHIVO_HIBAK.ervenytelen, {}, lang)}
        </p>
      </main></StudioHatter>
    );
  }

  return (
    <StudioHatter><main className="relative mx-auto max-w-md pt-14">
      <h1 className="text-2xl font-semibold">{resolveCopy('studio.invite.passwordTitle', {}, lang)}</h1>
      <p className="mt-2 text-sm text-neutral-400">{resolveCopy('studio.invite.intro', {}, lang)}</p>

      {/* ⚠ A token a levélben kapott GET-linkből jön, és a POST-ban a rejtett mező viszi
          vissza; a hiba action-állapot, tehát a token a POST után sem kerül URL-be. */}
      <MeghivoUrlap token={token as string} email={v.editor.email} minHossz={PASSWORD_LIMITS.MIN_HOSSZ} />

      <ul className="mt-6 list-disc space-y-1 pl-5 text-sm text-neutral-500">
        <li>{resolveCopy('studio.invite.ruleMinLength', { minHossz: PASSWORD_LIMITS.MIN_HOSSZ }, lang)}</li>
        <li>{resolveCopy('studio.invite.ruleSpaces', {}, lang)}</li>
        <li>{resolveCopy('studio.invite.rulePersonal', {}, lang)}</li>
      </ul>
      <p className="mt-4 text-sm text-neutral-500">{resolveCopy('studio.invite.singleUse', {}, lang)}</p>
    </main></StudioHatter>
  );
}
