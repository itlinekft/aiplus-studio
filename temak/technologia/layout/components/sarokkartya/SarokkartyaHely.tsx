import type { Locale } from '@/i18n/routing';
import { feloldLapKartyat } from '@/lib/sarokkartya/server';
import { urlFor } from '@/lib/site-map';

import Sarokkartya from './Sarokkartya';

/**
 * A SAROKKÁRTYA HELYE — `sarokkartya` D5. A lap-route hívja, a lap dokumentumának mezőjével; a
 * feloldás (a lap választása · az oldal-alapértelmezés · semmi, és a rejtett/saját cél kizárása)
 * a szerveren fut, a kliens csak a kész szövegeket kapja — a kliens-katalógus nem nő.
 *
 * ⚠ HOL HÍVÓDIK (mérve, `openspec/changes/sarokkartya/meresek/0-meresek.md` 0.2): a `[...rest]`
 * (minden tár-lap), a `/` (landing) és az `/mcp` route. A Studio előnézete (`StorePage`-et renderel)
 * és a saját fejlécű lapok (`/bb`, `/slop`, `/kamara`) szándékosan NEM hívják.
 */
export default async function SarokkartyaHely({
  mezo,
  lapUt,
  locale,
}: {
  mezo: string | null | undefined;
  lapUt: string;
  locale: Locale;
}) {
  const f = await feloldLapKartyat(mezo, lapUt, locale);
  if (f.kartya === null) return null;
  const k = f.kartya;
  return (
    <Sarokkartya
      kulcs={k.kulcs}
      href={urlFor(k.cel, locale)}
      felirat={k.felirat}
      alcim={k.alcim}
      bezar={k.bezar}
      jel={k.jel}
    />
  );
}
