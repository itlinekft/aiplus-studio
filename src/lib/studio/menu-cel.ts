/**
 * A MENÜ PANEL CÉLZOTT LAPJA — `publish-menu-placement` D5, 4.1.
 *
 * Az Élesítés `menu_hely_kell` válasza után a Studio `?tab=menu&elhelyez=<lap>`-ra vált; ez a modul
 * mondja meg a panelnek, mire célozzon: a lap `href`-je, felirat-javaslat nyelvenként, és hogy a lap
 * MÁR elhelyezett-e (akkor a panel csak kimondja, hol áll). Ismeretlen lapra `null` — a paraméter hatástalan.
 */
import type { ContentStore } from '../content-store/contract.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { documentKey, draftDocumentKey, publicPathOf } from '../blocks/document-key.ts';
import { routing } from '../../i18n/routing.ts';
import { elhelyezett, menuHelye } from './elerhetoseg.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';

export type MenuCelLap = {
  /** A lap útja (`megoldasok/x`). */
  readonly lap: string;
  /** A kanonikus `href` (`/megoldasok/x`). */
  readonly href: string;
  /** Felirat-javaslat nyelvenként (a lap címéből). */
  readonly javaslat: { readonly hu: string; readonly en: string };
  /** Ha a lap már elhelyezett: a menüpontjai (üres, ha a lap-tábla vagy kivétel helyezi el). */
  readonly menupontok: readonly string[];
  readonly elhelyezett: boolean;
};

const dec = new TextDecoder();

/**
 * A felirat-javaslat: a `seo.title` a márka-utótag (` | …`) nélkül, különben a fejléc címe, különben az út.
 * ⚠ Csak JAVASLAT — a szerkesztő az űrlapon átírja; a menü felirata az övé.
 */
export function feliratJavaslat(doc: PageDocument | null, lap: string, nyelv: string): string {
  // ⚠ A típus `Localized`, a tárban viszont nyelvenkénti dokumentum, sima stringgel (`seoRendereleshez`).
  const nyers: unknown = doc?.seo?.title;
  const cim = typeof nyers === 'string' ? nyers : (nyers as Record<string, string> | undefined)?.[nyelv];
  const seo = cim?.replace(/\s*\|[^|]*$/, '').trim();
  if (seo) return seo;
  const fej = (doc?.header as { title?: unknown } | undefined)?.title;
  if (typeof fej === 'string' && fej.trim() !== '') return fej.trim();
  return lap;
}

async function olvas(store: ContentStore, lap: string, l: string): Promise<PageDocument | null> {
  const raw = (await store.read(draftDocumentKey(lap, l))) ?? (await store.read(documentKey(lap, l)));
  return raw === null ? null : (parsePageDocument(raw.bytes));
}

export async function menuCelLap(store: ContentStore, lapParam: string): Promise<MenuCelLap | null> {
  const lap = lapParam.replace(/^\/+|\/+$/g, '');
  if (lap === '') return null;
  const hu = await olvas(store, lap, routing.defaultLocale);
  const en = await olvas(store, lap, 'en');
  if (hu === null && en === null) return null;
  const hely = await menuHelye(store, lap);
  return {
    lap,
    href: publicPathOf(lap),
    javaslat: { hu: feliratJavaslat(hu, lap, routing.defaultLocale), en: feliratJavaslat(en ?? hu, lap, 'en') },
    menupontok: hely.menupontok,
    elhelyezett: elhelyezett(lap, hely),
  };
}
