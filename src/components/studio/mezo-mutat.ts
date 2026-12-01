/**
 * A MEZŐ MEGMUTATÁSA — `batch-lifecycle-mezomutat` D6 (ajtó 1.13.0, `mezoMutat`).
 *
 * ⚠ MÉRT, NEM ÍGÉRT eredmény: a görgetés után újra mérünk, és azt adjuk vissza, hogy a mező a
 * látható sávban VAN-e. Nem létező horgonyra `false`, és NEM esünk vissza a blokkra — egy
 * „megmutattam" a blokk tetejéről hazudna a mezőről. Soha nem ír: sem a tárba, sem mentetlen-jelet.
 *
 * A geometria tiszta függvény (a selftest DOM nélkül hívja); a DOM-rész vékony.
 */

/** A kiemelés ideje — utána a keret magától eltűnik. */
export const KIEMELES_MS = 4000;
/** A keret az előnézet-iframe-en — a lap-szerkesztő ezzel találja meg (a cím szöveg, nem horgony). */
export const ELONEZET_KERET_ATTR = 'data-studio-elonezet';
const KIEMELES_STILUS = '2px solid #3b82f6';

/** Attribútum-érték idézőjelek közé — a blokk-id és az út szabad szöveg (a `CSS.escape` nem minden futtatóban van). */
const idez = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** A kép-slot SAJÁT horgony-párt visel (`TartalomKepAbra`) — a szöveg-horgonyra a szerkesztő-réteg csatlakozna. */
export const elonezetHorgony = (blokkId: string, ut: string) =>
  ut.split('/').at(-1) === 'kep'
    ? `[data-kep-blokk=${idez(blokkId)}][data-kep-ut=${idez(ut)}]`
    : `[data-blokk-id=${idez(blokkId)}][data-mezo-ut=${idez(ut)}]`;
export const szerkesztoHorgony = (blokkId: string, ut: string) =>
  `[data-szerkeszto-blokk=${idez(blokkId)}] [data-szerkeszto-mezo=${idez(ut)}]`;

/**
 * Az új `scrollTop`, ami a (skálázott, szülő-koordinátás) mezőt a sáv KÖZEPÉRE hozza.
 * `teteje` a mező teteje a szülő viewportjában, `savTeteje` a görgető sáv teteje ugyanott.
 */
export function kozepreGorget(g: { scrollTop: number; teteje: number; magassag: number; savTeteje: number; savMagassag: number }): number {
  return Math.max(0, Math.round(g.scrollTop + (g.teteje - g.savTeteje) - (g.savMagassag - g.magassag) / 2));
}

/** A mező TETEJE a látható sávban van-e — a mérés, amit a válasz visz. */
export const savban = (teteje: number, savTeteje: number, savAlja: number) => teteje >= savTeteje && teteje < savAlja;

/** A skálázott keretben lévő elem teteje a SZÜLŐ viewportjában. */
export const szuloTeteje = (keretTeteje: number, elemTeteje: number, skala: number) => keretTeteje + elemTeteje * skala;

function kiemel(el: HTMLElement): void {
  const elotte = el.style.outline;
  el.style.outline = KIEMELES_STILUS;
  el.setAttribute('data-studio-mutatva', '');
  setTimeout(() => {
    el.style.outline = elotte;
    el.removeAttribute('data-studio-mutatva');
  }, KIEMELES_MS);
}

function gorgetoOs(el: Element): HTMLElement | null {
  for (let p = el.parentElement; p !== null; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/** A görgető sáv a viewportban: egy görgethető ős, különben maga az ablak. */
function sav(os: HTMLElement | null): { teteje: number; magassag: number } {
  if (os === null) return { teteje: 0, magassag: window.innerHeight };
  const r = os.getBoundingClientRect();
  return { teteje: Math.max(0, r.top), magassag: Math.min(r.bottom, window.innerHeight) - Math.max(0, r.top) };
}

/** A keret nem rejtett-e, és van-e kiterjedése (a `hidden` ős 0×0-t ad). */
const megjelenik = (el: Element) => el.closest('[hidden]') === null && el.getClientRects().length > 0;

/** A keret teljes magasságú és skálázott — tehát a SZÜLŐ görget, a skálával számolva (D6). */
export function elonezetMutat(keret: HTMLIFrameElement | null, blokkId: string, ut: string): boolean {
  const doc = keret?.contentDocument ?? null;
  if (keret === null || doc === null || !megjelenik(keret)) return false;
  const el = doc.querySelector<HTMLElement>(elonezetHorgony(blokkId, ut));
  if (el === null) return false;
  const skala = keret.offsetHeight > 0 ? keret.getBoundingClientRect().height / keret.offsetHeight : 1;
  const os = gorgetoOs(keret);
  const s = sav(os);
  const r = el.getBoundingClientRect();
  const g = {
    teteje: szuloTeteje(keret.getBoundingClientRect().top, r.top, skala),
    magassag: r.height * skala,
    savTeteje: s.teteje,
    savMagassag: s.magassag,
  };
  if (os === null) window.scrollTo({ top: kozepreGorget({ ...g, scrollTop: window.scrollY }), behavior: 'instant' });
  else os.scrollTop = kozepreGorget({ ...g, scrollTop: os.scrollTop });
  kiemel(el);
  // ⚠ ÚJRAMÉRÉS a görgetés UTÁN — ez a válasz, nem a szándék.
  const ujSav = sav(os);
  const teteje = szuloTeteje(keret.getBoundingClientRect().top, el.getBoundingClientRect().top, skala);
  return savban(teteje, ujSav.teteje, ujSav.teteje + ujSav.magassag);
}

/** A mező-fa sora. `[hidden]` alatt `false` — a rejtett fát nem „mutatjuk meg". */
export function szerkesztoMutat(doc: Document, blokkId: string, ut: string): boolean {
  const el = doc.querySelector<HTMLElement>(szerkesztoHorgony(blokkId, ut));
  if (el === null || !megjelenik(el)) return false;
  el.scrollIntoView({ block: 'center', behavior: 'instant' });
  kiemel(el);
  const r = el.getBoundingClientRect();
  return savban(r.top, 0, window.innerHeight);
}

/** Vár, amíg a feltétel teljesül (egy fül-váltás renderje), legfeljebb `keretek` animációs kereten át. */
export async function kivar(feltetel: () => boolean, keretek = 30): Promise<void> {
  for (let i = 0; i < keretek && !feltetel(); i++) await new Promise((r) => requestAnimationFrame(() => r(null)));
}
