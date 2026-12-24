/**
 * A STUDIO NÉZET-MÓDJA — `studio-ui` 3.1, 3.3, 3.4 · D4.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * A PANEL-NÉZET A KERETET REJTI, NEM A SZERKESZTŐT
 * ══════════════════════════════════════════════════════════════════════════
 * `?mod=agent` esetén a felület kerete (fejléc, navigáció, oldalsáv-díszek) eltűnik,
 * hogy a Studio elférjen a böngésző-sáv keskeny hasábjában. Amit NEM tesz: a
 * szerkesztő-komponenst unmountolni.
 *
 * ⚠ MÉRT CSAPDA: az ajtó (`window.itStudio`) a mező-fa panelből regisztrál. Ha a nem
 * látszó panelek unmountolódnának, MINDEN ajtó-hívás `nincs_szerkeszto`-t adna — és ez
 * a felületen NEM látszana, csak az agentnél. A „rejtés" ezért CSS, nem feltételes
 * renderelés.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ AZ ISMERETLEN ÉRTÉK NEM ESIK VISSZA NÉMÁN
 * ══════════════════════════════════════════════════════════════════════════
 * A referencián egy ÜTKÖZŐ paraméter-név okozta, hogy a nézet-mód
 * megkülönböztethetetlenül a klasszikus felületre esett vissza — mintha a panel-nézet
 * meg sem épült volna. A hívó nem tudta eldönteni, hogy rosszul írta-e a paramétert,
 * vagy a funkció hiányzik.
 *
 * Ezért a feloldás VISSZAADJA az ismeretlen értéket, és a felület kimondja. A mód maga
 * az alapértelmezésre áll — a felületnek renderelnie kell valamit —, de a hívó megtudja,
 * hogy amit kért, az nem létezik.
 *
 * ⚠ A `mod` kulcs ebben a telepítésben SZABAD. Mérve 2026-09-24: ma csak a `motion` paraméter
 * létezik (`src/tenant/layout/components/motion/MotionMode.tsx:61`) — ami egyébként épp a NÉMA
 * visszaesés mintája (`: 'enter'`), és pont ezért nem másoljuk.
 */

/** A `?mod=` kulcs. Egy helyen, hogy a felület és a linkek ne csússzanak szét. */
export const MOD_KULCS = 'mod';

export const STUDIO_MODOK = ['teljes', 'agent'] as const;
export type StudioMod = (typeof STUDIO_MODOK)[number];

export const ALAP_MOD: StudioMod = 'teljes';

/**
 * A MÓD-EMLÉK SÜTIJE (`studio-cowork-view` D4, a referencia `e846d0ea` portja).
 *
 * ⚠ Miért süti, amikor a `sessionStorage` már emlékszik: azt a SZERVER nem látja. Mérve
 * 2026-09-25: a panelről `?mod=agent`-tel nyitott Studio egy mód NÉLKÜLI linken (a Studio vissza-linkje a
 * teljes nézetből, belépés utáni gyökér, az agent saját URL-je) a teljes nézetre esett vissza.
 * ⚠ Nem titok és nem jog: a mód ELRENDEZÉS. Ezért nem `httpOnly` és nem `__Host-`.
 */
export const STUDIO_MOD_COOKIE = 'studio_mod';

/**
 * A szerver döntése: mód NÉLKÜLI kérésnél, `agent` sütivel, a `mod=agent` visszakerül az
 * URL-be (az URL marad az igazság). `null` = nincs teendő.
 *
 * ⚠ A KIÍRT mód — akár ismeretlen is — mindig nyer: aki `?mod=teljes`-t ír, ki akar lépni.
 */
export function modEmlekbol(nyersMod: string | null | undefined, suti: string | null | undefined): StudioMod | null {
  const kiirt = nyersMod !== null && nyersMod !== undefined && nyersMod.trim() !== '';
  if (kiirt) return null;
  return suti === 'agent' ? 'agent' : null;
}

/**
 * A kliens sütije a feloldott módból: `agent` → beír, minden más → töröl. A törlés a
 * `?mod=teljes` kilépés útja; egy mód nélküli, süti nélküli nyitásnál ártalmatlan.
 */
export function modSutiSor(mod: StudioMod): string {
  return mod === 'agent'
    ? `${STUDIO_MOD_COOKIE}=agent; Path=/; SameSite=Lax`
    : `${STUDIO_MOD_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0`;
}

/** A `sessionStorage` kulcsa. Munkamenetre szól, nem gépre — l. `olvasModot`. */
export const MOD_SESSION_KULCS = 'itstudio.mod';

/**
 * Egy feloldás eredménye.
 *
 * ⚠ Az `ismeretlen` nem hibajelzés, hanem KÖZLENDŐ: a `mod` ilyenkor is használható
 * érték (az alapértelmezés), a felület viszont KÖTELES kimondani, hogy amit kértek,
 * az nem létezik. A két mező együtt azt jelenti: „ezt rendereljük, de nem ezt kérted".
 */
export type ModFeloldas = {
  readonly mod: StudioMod;
  readonly ismeretlen: string | null;
};

function ismertMod(ertek: string): ertek is StudioMod {
  return (STUDIO_MODOK as readonly string[]).includes(ertek);
}

/**
 * A nyers paraméter-érték feloldása.
 *
 * A hiányzó érték NEM ismeretlen: aki nem ad `mod`-ot, az az alapértelmezést kéri.
 * Az ismeretlen a KIÍRT, de nem létező érték — azt mondjuk ki.
 */
export function feloldMod(nyers: string | null | undefined): ModFeloldas {
  if (nyers === null || nyers === undefined) return { mod: ALAP_MOD, ismeretlen: null };
  const tisztitott = nyers.trim();
  if (tisztitott === '') return { mod: ALAP_MOD, ismeretlen: null };
  if (ismertMod(tisztitott)) return { mod: tisztitott, ismeretlen: null };
  return { mod: ALAP_MOD, ismeretlen: tisztitott };
}

/** A `URLSearchParams`-ből — ugyanaz a szabály, csak kényelmesebb hívás. */
export function feloldModParamokbol(params: URLSearchParams | null | undefined): ModFeloldas {
  return feloldMod(params?.get(MOD_KULCS));
}

/**
 * A felület mondata az ismeretlen módról. Megnevezi, mit kaptunk és mi létezik.
 *
 * ⚠ Nem „érvénytelen paraméter" — az a hívónak semmit nem mond. A mondat felsorolja a
 * létező módokat, mert a hívó tipikusan elgépelt, és ebből azonnal javít.
 *
 * `studio-i18n-en` D2: this module is imported by client components, so it returns the sentence's code and variables;
 * `studio-keret.tsx` resolves them with `useTranslations` in the editor's UI language.
 */
export function ismeretlenModUzenet(ismeretlen: string): {
  readonly kod: 'studio.mode.unknown';
  readonly vars: { ismeretlen: string; alap: string; modok: string };
} {
  return { kod: 'studio.mode.unknown', vars: { ismeretlen, alap: ALAP_MOD, modok: STUDIO_MODOK.join(', ') } };
}

// ── A MÓD MEGŐRZÉSE ─────────────────────────────────────────────────────────

/**
 * Egy minimális `sessionStorage`-szerű felület. INJEKTÁLT, hogy a selftest a
 * böngésző nélkül is mérje a hibatűrést — ugyanaz az elv, mint a tár-transzportoknál.
 */
export type ModTarolo = {
  getItem: (kulcs: string) => string | null;
  setItem: (kulcs: string, ertek: string) => void;
};

/**
 * A mód kiolvasása a munkamenetből.
 *
 * ⚠ MINDEN hozzáférés `try`/`catch`. A `sessionStorage` privát ablakban DOBHAT, és
 * üresen is visszatérhet; a felületnek e nélkül is rendereltnie kell. Egy tárolási hiba
 * nem nézet-hiba: ilyenkor az alapértelmezés áll, és a felület működik tovább.
 */
export function olvasModot(tarolo: ModTarolo | null | undefined): StudioMod | null {
  if (!tarolo) return null;
  try {
    const ertek = tarolo.getItem(MOD_SESSION_KULCS);
    if (ertek === null) return null;
    return ismertMod(ertek) ? ertek : null;
  } catch {
    // ⚠ Szándékosan néma a HÍVÓ felé, de nem a naplóban: ez nem a felhasználó hibája,
    // és nincs olyan döntése, amit a hibaüzenet segítene. A mód az alapértelmezés lesz.
    return null;
  }
}

/** A mód eltétele a munkamenetbe. Ugyanaz a hibatűrés, mint az olvasásnál. */
export function irjModot(tarolo: ModTarolo | null | undefined, mod: StudioMod): void {
  if (!tarolo) return;
  try {
    tarolo.setItem(MOD_SESSION_KULCS, mod);
  } catch {
    /* privát ablak vagy tele a kvóta — a felület ettől még működik */
  }
}

/**
 * A ténylegesen érvényes mód: az URL az erősebb, a munkamenet a tartalék.
 *
 * ⚠ Az URL azért nyer, mert az MEGOSZTHATÓ: aki panel-nézetű linket kap, azt kapja,
 * amit a link mond, nem azt, amit a saját munkamenete emleget.
 */
export function ervenyesMod(
  urlbol: ModFeloldas,
  sessionbol: StudioMod | null,
): ModFeloldas {
  if (urlbol.ismeretlen !== null) return urlbol;
  if (urlbol.mod !== ALAP_MOD) return urlbol;
  // Az URL nem mondott módot — jöhet a munkamenet.
  return { mod: sessionbol ?? ALAP_MOD, ismeretlen: null };
}

/**
 * A mód ráírása egy BELSŐ linkre — a panel-nézetben a navigáció megtartja a módot.
 *
 * Amit NEM tesz, és miért:
 *   • külső URL-t nem ír át (séma vagy `//` előtag) — nincs értelme, és a mód kiszivárogna;
 *   • az alapértelmezett módot nem írja ki — a tiszta URL az alapállapot;
 *   • meglévő `mod` paramétert FELÜLÍR, nem duplikál.
 */
export function modotMegorzo(href: string, mod: StudioMod): string {
  if (href === '' || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href) || href.startsWith('//')) {
    return href;
  }
  // A horgony és a lekérdezés szétválasztása, hogy a `#` a végén maradjon.
  const horgonyNal = href.indexOf('#');
  const horgony = horgonyNal >= 0 ? href.slice(horgonyNal) : '';
  const torzs = horgonyNal >= 0 ? href.slice(0, horgonyNal) : href;

  const kerdojelNel = torzs.indexOf('?');
  const ut = kerdojelNel >= 0 ? torzs.slice(0, kerdojelNel) : torzs;
  const params = new URLSearchParams(kerdojelNel >= 0 ? torzs.slice(kerdojelNel + 1) : '');

  if (mod === ALAP_MOD) params.delete(MOD_KULCS);
  else params.set(MOD_KULCS, mod);

  const query = params.toString();
  return `${ut}${query === '' ? '' : `?${query}`}${horgony}`;
}
