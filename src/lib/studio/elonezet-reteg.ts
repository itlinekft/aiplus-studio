/**
 * AZ ELŐNÉZET SZERKESZTŐ-RÉTEGE — `studio-preview-editing` 2.1–2.3 · D1.
 *
 * A Studio a keret `contentDocument`-jére csatlakozik (azonos origin), és a renderelő
 * horgonyain (`data-blokk-id` + `data-mezo-ut`, `Mezo.tsx`) ír a tárba. Nincs postMessage és
 * nincs a lapba égetett szerkesztő-kód: a nyilvános lap a látogatónál semmit nem tud erről.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ A SZERKESZTÉS A NYERS ÉRTÉKEN FOLYIK, NEM A RENDERELTEN
 * ══════════════════════════════════════════════════════════════════════════
 * A referencia (a referencia-implementáció `elonezet-szerkeszto.tsx`) a renderelt `textContent`-et
 * küldi vissza — ott a `**kiemelés**` jelölése az első átírásnál némán elveszne. Itt a
 * klikk a mező NYERS értékét teszi a helyére (a `**` látszik, a törés `<br>`), és a
 * jóváhagyás ezt olvassa vissza. Ami nem változott, az nem íródik.
 *
 * ⚠ Ami a lapon látszik, az a MENTETT állapot (SSG). A tár eltérő mezőit a réteg élőben
 * rendereli rá, és `data-studio-mentetlen`-nel jelöli (2.3) — az újratöltött keret így sem
 * mutat régebbit a tárnál.
 */
import { FEJ_BLOKK, type PageDocument } from '../blocks/block-model.ts';
import { SORTORES, SORTORES_JEL, kanonikus, sorokra, toresNelkul } from '../sortores.ts';

import type { FejMezo, PropUt } from './ajto.ts';
import type { SzerkesztoTar } from './ajto-allapot';
import { olvassUt } from './mezo-fa.ts';

export const HORGONY = '[data-blokk-id][data-mezo-ut]';

/** `items/0/q` → `['items', 0, 'q']` — a számjegy-szegmens tömbindex. */
export function utBol(ut: string): PropUt {
  return ut.split('/').map((sz) => (/^\d+$/.test(sz) ? Number(sz) : sz));
}

/** A visszaolvasáshoz elég csomópont-alak — a selftest DOM nélkül is hívhatja. */
export type Csomopont = {
  nodeType: number;
  nodeName: string;
  nodeValue: string | null;
  childNodes: ArrayLike<Csomopont>;
};

const BLOKK_ELEMEK = new Set(['DIV', 'P', 'LI']);

/**
 * A szerkesztett elem szövege: `<br>` → U+2028, a böngésző által nyitott blokk-elem is törés,
 * a beillesztett sorvég is törés. A végi törés (a Chrome `<br>`-helyőrzője) és a széli
 * szóköz levágva.
 */
export function domSzoveg(gyoker: Csomopont): string {
  let ki = '';
  const jar = (n: Csomopont) => {
    for (let i = 0; i < n.childNodes.length; i++) {
      const c = n.childNodes[i];
      if (c.nodeType === 3) ki += kanonikus(c.nodeValue ?? '');
      else if (c.nodeName.toUpperCase() === 'BR') ki += SORTORES;
      else if (c.nodeType === 1) {
        if (BLOKK_ELEMEK.has(c.nodeName.toUpperCase()) && ki !== '' && !ki.endsWith(SORTORES)) ki += SORTORES;
        jar(c);
      }
    }
  };
  jar(gyoker);
  const szel = new RegExp(`^[\\s${SORTORES}]+|[\\s${SORTORES}]+$`, 'g');
  return ki.replace(szel, '');
}

const LINK = /\[([^\]]+)\]\((\/[^)\s]*|https:\/\/[^)\s]+)\)/g;

/** Egy sor a lap jelölésével: `**…**` → `<strong>`, `[…](…)` → `<a>`. */
function sorCsomopontok(doc: Document, sor: string): Node[] {
  const ki: Node[] = [];
  for (const [i, darab] of sor.split(/\*\*(.+?)\*\*/g).entries()) {
    if (i % 2 === 1) {
      const s = doc.createElement('strong');
      s.textContent = darab;
      ki.push(s);
      continue;
    }
    let utolso = 0;
    for (const m of darab.matchAll(LINK)) {
      const j = m.index ?? 0;
      if (j > utolso) ki.push(doc.createTextNode(darab.slice(utolso, j)));
      const a = doc.createElement('a');
      a.href = m[2];
      a.textContent = m[1];
      ki.push(a);
      utolso = j + m[0].length;
    }
    if (utolso < darab.length) ki.push(doc.createTextNode(darab.slice(utolso)));
  }
  return ki;
}

function sorokkal(doc: Document, ertek: string, sor: (s: string) => Node[]): Node[] {
  const ki: Node[] = [];
  for (const [i, s] of sorokra(ertek).entries()) {
    if (i > 0) ki.push(doc.createElement('br'));
    ki.push(...sor(s));
  }
  return ki;
}

const STILUS = `
[data-studio-horgony] { cursor: text; }
[data-studio-horgony]:hover { outline: 2px dashed #3b82f6; outline-offset: 2px; }
[data-studio-mentetlen] { outline: 2px solid #3b82f6; outline-offset: 2px; }
[data-studio-szerkeszt] { outline: 2px solid #3b82f6; outline-offset: 2px; background: rgba(59,130,246,.08); }
[data-studio-hiba] { outline: 2px solid #FBBF24 !important; }
text[data-studio-horgony]:hover, text[data-studio-mentetlen] { text-decoration: underline dashed #3b82f6; }
[data-studio-fedo] { position: absolute; z-index: 2147483647; font: inherit; padding: 2px 4px;
  border: 2px solid #3b82f6; background: #fff; color: #111; }
`;

/** A réteg felcsatolása. A visszaadott függvény MINDENT visszavon, amit a lapra tett. */
export function csatolReteg(doc: Document, tar: SzerkesztoTar, alap: PageDocument): () => void {
  const win = doc.defaultView;
  if (win === null) return () => {};

  const ertek = (lap: PageDocument, el: Element): string | undefined => {
    // A fejléc (hero) mezője dokumentum-szintű — az ál-blokk-id a `header`-re mutat.
    if (el.getAttribute('data-blokk-id') === FEJ_BLOKK) {
      const v = (lap.header as Record<string, unknown> | undefined)?.[el.getAttribute('data-mezo-ut') ?? ''];
      return typeof v === 'string' ? v : undefined;
    }
    const b = lap.blocks.find((x) => x.id === el.getAttribute('data-blokk-id'));
    const v = b === undefined ? undefined : olvassUt(b.props, utBol(el.getAttribute('data-mezo-ut') ?? ''));
    return typeof v === 'string' ? v : undefined;
  };
  const svg = (el: Element) => el instanceof win.SVGElement;

  /* A regisztrált horgonyok: a beágyazottból a KÜLSŐ, a rejtettből egy sem. */
  const horgonyok = new Set<Element>();
  for (const el of doc.querySelectorAll(HORGONY)) {
    if (el.closest('[aria-hidden="true"]')) continue;
    if (el.parentElement?.closest(HORGONY)) continue;
    if (ertek(tar.lapMost(), el) === undefined) continue;
    horgonyok.add(el);
    el.setAttribute('data-studio-horgony', '');
  }
  const horgonyAlatt = (cel: EventTarget | null): Element | null => {
    let el = cel instanceof win.Element ? cel : null;
    while (el !== null && !horgonyok.has(el)) el = el.parentElement;
    return el;
  };

  const stilus = doc.createElement('style');
  stilus.setAttribute('data-studio-reteg', '');
  stilus.textContent = STILUS;
  doc.head.append(stilus);

  /** Amit az elem MOST mutat — kezdetben a mentett érték (ezt renderelte a szerver). */
  const mutatott = new Map<Element, string>();
  for (const el of horgonyok) mutatott.set(el, ertek(alap, el) ?? '');

  let szerkesztett: Element | null = null;
  let fedo: HTMLInputElement | null = null;

  const rajzol = (el: Element, v: string) => {
    if (svg(el)) el.textContent = toresNelkul(v);
    else el.replaceChildren(...sorokkal(doc, v, (s) => sorCsomopontok(doc, s)));
    mutatott.set(el, v);
  };

  /* 2.3 — tár → előnézet. A szerkesztés alatt álló elemhez nem nyúl. */
  const szinkron = () => {
    const lap = tar.lapMost();
    for (const el of horgonyok) {
      if (el === szerkesztett) continue;
      const v = ertek(lap, el);
      if (v === undefined) continue;
      if (v !== mutatott.get(el)) rajzol(el, v);
      el.toggleAttribute('data-studio-mentetlen', v !== ertek(alap, el));
    }
  };

  const vege = (el: Element) => {
    if (szerkesztett === el) szerkesztett = null;
    el.removeAttribute('contenteditable');
    el.removeAttribute('data-studio-szerkeszt');
  };

  const ir = (el: Element, uj: string) => {
    const regi = ertek(tar.lapMost(), el);
    el.removeAttribute('data-studio-hiba');
    if (regi !== undefined && uj !== regi) {
      const b = el.getAttribute('data-blokk-id') ?? '';
      const ut = el.getAttribute('data-mezo-ut') ?? '';
      const v = b === FEJ_BLOKK ? tar.fejIr(ut as FejMezo, uj) : tar.mezoIr(b, utBol(ut), uj);
      if (!v.ok) {
        el.setAttribute('data-studio-hiba', '');
        el.setAttribute('title', `${v.hiba}: ${v.uzenet}`);
      } else el.removeAttribute('title');
    }
    mutatott.delete(el); // a következő szinkron MINDENKÉPP újrarajzolja (a nyers alakot is)
    szinkron();
  };

  const jovahagy = (el: Element) => {
    if (szerkesztett !== el) return;
    const uj = domSzoveg(el as unknown as Csomopont);
    vege(el);
    ir(el, uj);
  };

  const elvet = (el: Element) => {
    vege(el);
    mutatott.delete(el);
    szinkron();
  };

  const fedoZar = (ment: boolean) => {
    const f = fedo;
    const el = szerkesztett;
    if (f === null || el === null) return;
    fedo = null;
    f.remove();
    vege(el);
    if (ment) ir(el, f.value.split(SORTORES_JEL).join(SORTORES));
    else szinkron();
  };

  const nyit = (el: Element) => {
    const v = ertek(tar.lapMost(), el) ?? '';
    szerkesztett = el;
    el.setAttribute('data-studio-szerkeszt', '');
    if (svg(el)) {
      // ⚠ SVG `<text>`-en nincs `contentEditable` — rávetített mező, a lap koordinátáiban.
      const r = el.getBoundingClientRect();
      const f = doc.createElement('input');
      f.setAttribute('data-studio-fedo', '');
      f.value = v.split(SORTORES).join(SORTORES_JEL);
      f.style.left = `${r.left + win.scrollX - 4}px`;
      f.style.top = `${r.top + win.scrollY - 4}px`;
      f.style.width = `${Math.max(r.width + 48, 160)}px`;
      f.style.fontSize = `${Math.max(12, r.height * 0.8)}px`;
      f.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          fedoZar(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          fedoZar(false);
        }
      });
      f.addEventListener('blur', () => fedoZar(true));
      doc.body.append(f);
      fedo = f;
      f.focus();
      f.select();
      return;
    }
    // A nyers érték kerül a helyére: a `**` látszik, a törés `<br>`.
    el.replaceChildren(...sorokkal(doc, v, (s) => [doc.createTextNode(s)]));
    el.setAttribute('contenteditable', 'true');
    (el as HTMLElement).focus();
    const sel = win.getSelection();
    if (sel !== null) {
      sel.selectAllChildren(el);
      sel.collapseToEnd();
    }
  };

  /* A kattintás a horgonyon SOSEM navigál — a horgony gyakran egy linken belül áll. */
  const klikk = (e: MouseEvent) => {
    const el = horgonyAlatt(e.target);
    if (el === null) return;
    e.preventDefault();
    e.stopPropagation();
    if (el === szerkesztett) return;
    if (szerkesztett !== null) {
      if (fedo !== null) fedoZar(true);
      else jovahagy(szerkesztett);
    }
    nyit(el);
  };

  /* 2.2 — Shift+Enter: kényszerített sortörés a kurzornál. Enter: jóváhagyás. */
  const billentyu = (e: KeyboardEvent) => {
    const el = szerkesztett;
    if (el === null || fedo !== null || !el.contains(e.target as Node)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      elvet(el);
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (!e.shiftKey) {
      jovahagy(el);
      return;
    }
    // A böngésző saját sortörése teszi a kurzort helyesen a `<br>` UTÁN (mérve: a kézi
    // `insertNode` után a gépelés a `<br>` ELÉ került). A kézi ág csak tartalék.
    if (doc.execCommand('insertLineBreak')) return;
    const sel = win.getSelection();
    if (sel === null || sel.rangeCount === 0) return;
    const r = sel.getRangeAt(0);
    r.deleteContents();
    const br = doc.createElement('br');
    r.insertNode(br);
    // A sor végén a Chrome egy második `<br>` nélkül nem mutatja az új sort; a
    // visszaolvasás a végi törést levágja, tehát a helyőrző nem kerül a tárba.
    if (br.nextSibling === null) br.after(doc.createElement('br'));
    r.setStartAfter(br);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
  };

  const elhagy = (e: FocusEvent) => {
    const el = szerkesztett;
    if (el !== null && fedo === null && e.target === el) jovahagy(el);
  };

  doc.addEventListener('click', klikk, true);
  doc.addEventListener('keydown', billentyu, true);
  doc.addEventListener('focusout', elhagy, true);
  const leiratkoz = tar.feliratkoz(szinkron);
  szinkron();

  return () => {
    leiratkoz();
    doc.removeEventListener('click', klikk, true);
    doc.removeEventListener('keydown', billentyu, true);
    doc.removeEventListener('focusout', elhagy, true);
    fedo?.remove();
    stilus.remove();
    for (const el of horgonyok) {
      el.removeAttribute('data-studio-horgony');
      el.removeAttribute('data-studio-mentetlen');
      el.removeAttribute('data-studio-szerkeszt');
      el.removeAttribute('data-studio-hiba');
      el.removeAttribute('contenteditable');
    }
  };
}
