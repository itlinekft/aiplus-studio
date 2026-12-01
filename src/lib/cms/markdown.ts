import { deriveBlocks } from './blocks.ts';

/**
 * MARKDOWN → CSOMÓPONT-FA — `studio-native-articles` 2.5.
 *
 * ## ⚠⚠ MIÉRT SAJÁT RENDERELŐ, ÉS MI BIZONYÍTJA, HOGY JÓ
 *
 * A követelmény szerint a cikk törzse React-csomópontokká alakul, és a
 * `dangerouslySetInnerHTML` kikerül a törzs útjáról. Egy markdown-könyvtár (a
 * `react-markdown` + `remark-gfm` a unified-ökoszisztéma több tucat tranzitív csomagjával)
 * ezt megoldaná — de a FIDELITÁST az sem bizonyítaná: a kérdés nem az, hogy „renderel-e
 * markdownt", hanem hogy a HAT MEGLÉVŐ CIKK ugyanazt mutatja-e utána.
 *
 * ⚠ És erre van ORÁKULUMUNK: a `content/articles/<slug>.body.html` a ma kiszolgált pandoc
 * kimenet. A `markdown.test.ts` EHHEZ méri ezt a renderelőt, mind a hat cikken —
 * címsor-szöveg és -azonosító, link-cél, táblázat-cella, kódblokk, listaelem, idézet. Ez
 * erősebb bizonyíték, mint egy könyvtár jó híre, és olcsóbb, mint a függőség.
 *
 * ⚠⚠ A `body.html` ITT ORÁKULUM, NEM FORRÁS. A forrás a markdown (0.2); ez a fájl azt
 * mondja meg, mit LÁTOTT a látogató a migráció előtt. Aki forrásként olvassa, a
 * visszafejtés rossz ágára jut.
 *
 * ## ⚠⚠ MIÉRT NEM JSX EZ A FÁJL — MÉRT KORLÁT
 *
 * A Node type-strippingje a TÍPUSOKAT vágja ki, a JSX-et NEM alakítja át. Egy `.tsx`
 * renderelőt tehát `node --test` alatt IMPORTÁLNI SEM lehetne — vagyis a `check:articles`
 * nem futtatná a fidelitás-mérést, és a hat cikkre vonatkozó legfontosabb állításunk
 * gépiesítetlen maradna.
 *
 * Ezért ez a modul SEMLEGES FÁT ad (`MdNode`), és a React-leképezés egy vékony rétegben
 * ül (`src/tenant/layout/components/article/ArticleBody.tsx`). A haszon nem csak a tesztelhetőség: a
 * `html` mezős csomópont az EGYETLEN hely, ahol nyers HTML utazik, tehát géppel
 * ellenőrizhető, hogy máshol nincs.
 *
 * ## ⚠ A MÉRT NYELVTAN — ennyi van a hat cikkben, és ennél több nem épül be
 *
 * Mérve 2026-09-25 a hat törzsön: **56 h2**, **63 h3**, **190 táblázat-sor** (jobbra
 * igazított oszlopokkal), **68 felsorolás-** és **55 számozott** elem, **14 kerítés-jel**,
 * **37 idézet-sor**, **40 vízszintes elválasztó**, **135 link**, **266 félkövér**, **23
 * dőlt**, **291 sorközi kód**. ÉS: **0 beágyazott lista**, **0 áthúzás**, **0
 * markdown-kép**.
 *
 * ⚠ A LAZA LISTA VISZONT LÉTEZIK (üres sorral elválasztott elemek): mérve **22 átmenet**
 * négy cikkben. A blokk-bontó ilyenkor elemenként KÜLÖN blokkot ad — egy naiv
 * „blokkonként egy lista" leképezés négy cikkben szakítaná szét a felsorolásokat.
 *
 * ## ⚠⚠ AZ OKOS TIPOGRÁFIA NEM DÍSZ, HANEM A MAI KÉP
 *
 * Mérve: a markdown forrás EGYETLEN göndör idézőjelet sem tartalmaz, a kiszolgált HTML
 * viszont igen (`’`/`“`/`”`). A pandoc alakítja őket. Egy renderelő, ami a nyers
 * aposztrófot adja vissza, MINDEN cikk tipográfiáját visszalépteti — láthatóan, minden
 * bekezdésben. ⚠ És a csere nem futhat kódon: a pandoc sem alakít kód-részt.
 */

/**
 * Egy csomópont a renderelendő fában.
 *
 * ⚠ A `html` mező a KIVÉTEL, és szándékosan feltűnő: ez az egyetlen út, amin nyers HTML
 * juthat a DOM-ba, és kizárólag a repóban álló ábra-SVG használja. L. `figuraNode`.
 */
export type MdNode =
  | string
  | {
      readonly tag: string;
      readonly props?: Readonly<Record<string, string | undefined>>;
      readonly children?: readonly MdNode[];
      readonly html?: string;
    };

/** Egy ábra beágyazható alakja. */
export type Figura = {
  /** Az SVG forrása, ahogy a repóban áll. */
  readonly svg: string;
  readonly caption?: string;
};

export type MarkdownOpts = {
  /** A cikk szlugja — a `<!-- HERO -->` alt-szövegéhez. */
  readonly slug: string;
  /** A `<!-- FIGURE: N -->` jelölők feloldása, sorszám szerint. */
  readonly figures?: Readonly<Record<number, Figura>>;
  /** A hero-kép URL-je, ha a `<!-- HERO -->` jelölőt fel kell oldani. */
  readonly heroImage?: string;
};

const el = (
  tag: string,
  props: Record<string, string | undefined> | undefined,
  children: readonly MdNode[],
): MdNode => ({ tag, props, children });

// ── Okos tipográfia ─────────────────────────────────────────────────────────

/**
 * A pandoc idézőjel-alakítása, SZÖVEGRE (kódra soha).
 *
 * ⚠ A szabály szűk, és ez szándékos: az aposztróf BETŰK KÖZÖTT áll (`it's`), a nyitó
 * félidézőjel nem. Egy tágabb csere a kód-mentes szövegben is elrontaná a
 * mértékegységeket és az idézőjel-párokat.
 */
export function okosIdezojel(s: string): string {
  return (
    s
      /*
       * ⚠ A SZÁMJEGY IS SZÁMÍT, és ezt az ORÁKULUM tanította: az első változat csak
       * BETŰK KÖZÖTT cserélt, és két alak kimaradt: az `Opus 4.7's` (számjegy előtte) és
       * a `changes' scope` (BIRTOKOS TÖBBES — az aposztróf után SZÓKÖZ áll, nem betű). A
       * pandoc mindkettőt göndöríti. A szabály ezért csak azt köti ki, hogy szó-karakter
       * álljon ELŐTTE; a nyitó félidézőjelet ez nem érinti, mert az elé szóköz kerül.
       * ⚠ Három karakter három cikkben — pont ilyenekből áll az a „valahogy más lett a
       * szöveg" érzés, amire nincs hibaüzenet.
       */
      .replace(/([\p{L}\p{N}])'/gu, '$1’')
      .replace(/"([^"]*)"/g, '“$1”')
      // ⚠ A három pont is a pandoc alakítása (`code...` → `code…`).
      .replace(/\.\.\./g, '…')
  );
}

// ── Sorközi elemek ──────────────────────────────────────────────────────────

const KOD = /`([^`]+)`/;
const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/;
const FELKOVER = /\*\*([^*]+)\*\*/;
const DOLT = /(?<![*\w])\*([^*\n]+)\*(?!\*)/;

/**
 * Egy szövegdarab sorközi feldolgozása.
 *
 * ⚠⚠ A KÓD-SPAN ÁLL ELÖL, és ez nem ízlés: egy `` `**nem félkövér**` `` kódban a
 * csillagok a KÓD részei. Aki a félkövéret futtatja előbb, a kód tartalmát írja át — és a
 * 291 sorközi kód mellett ez nem elméleti.
 */
export function inlineNodes(text: string): MdNode[] {
  const out: MdNode[] = [];
  let maradek = text;

  while (maradek.length > 0) {
    const talalatok = (
      [
        ['kod', KOD],
        ['link', LINK],
        ['felkover', FELKOVER],
        ['dolt', DOLT],
      ] as const
    )
      .map(([fajta, re]) => ({ fajta, m: re.exec(maradek) }))
      .filter((t): t is { fajta: 'kod' | 'link' | 'felkover' | 'dolt'; m: RegExpExecArray } => t.m !== null)
      .sort((a, b) => a.m.index - b.m.index);

    if (talalatok.length === 0) {
      out.push(okosIdezojel(maradek));
      break;
    }

    const { fajta, m } = talalatok[0];
    if (m.index > 0) out.push(okosIdezojel(maradek.slice(0, m.index)));

    if (fajta === 'kod') {
      // ⚠ A kód-span tartalma NYERS: se tipográfia, se további jelölő-feldolgozás.
      out.push(el('code', undefined, [m[1]]));
    } else if (fajta === 'link') {
      const href = m[2];
      // ⚠ A KÜLSŐ link új fület kap; a belső nem. A mai lapon ugyanez a viselkedés.
      const kulso = /^https?:\/\//.test(href);
      out.push(
        el(
          'a',
          kulso ? { href, target: '_blank', rel: 'noopener noreferrer' } : { href },
          inlineNodes(m[1]),
        ),
      );
    } else if (fajta === 'felkover') {
      out.push(el('strong', undefined, inlineNodes(m[1])));
    } else {
      out.push(el('em', undefined, inlineNodes(m[1])));
    }

    maradek = maradek.slice(m.index + m[0].length);
  }

  return out;
}

// ── Blokk-szintű osztályozás ────────────────────────────────────────────────

const LISTA_JEL = /^ {0,3}([-*+])[ \t]+(.*)$/;
const SZAMOZOTT = /^ {0,3}(\d+)\.[ \t]+(.*)$/;
const ELVALASZTO = /^ {0,3}(-{3,}|_{3,}|\*{3,})[ \t]*$/;
const KERITES = /^ {0,3}(```|~~~)(.*)$/;
const IDEZET = /^ {0,3}> ?(.*)$/;
const TABLA = /^ {0,3}\|/;
/**
 * A táblázat IGAZÍTÁS-sora.
 *
 * ⚠⚠ A `-` KÖTELEZŐ, és ezt MÉRÉS tanította: az első változat (`[ :|-]+`) az ÜRES
 * fejléc-sorra (`| | |`) is illeszkedett, mert az is csak `|`-ből és szóközből áll. Az
 * `orchestration-gets-a-meter` KÉT táblázata pontosan így kezdődik — ott a fejléc
 * szándékosan üres —, és emiatt a valódi igazítás-sor a TÖRZSBE került: 107 cellát
 * rendereltem 99 helyett, és a `------:` szöveg megjelent volna a lapon.
 */
const IGAZITAS = /^ {0,3}\|[ :|-]*-[ :|-]*\|?[ \t]*$/;
const NYERS_IMG = /^<img\b([^>]*)\/?>$/i;
const HERO = /^<!--\s*HERO\s*-->$/i;
const FIGURE = /^<!--\s*FIGURE:\s*(\d+)\s*-->$/i;

type Blokk =
  | { fajta: 'cimsor'; szint: number; szoveg: string }
  | { fajta: 'bekezdes'; szoveg: string }
  | { fajta: 'lista'; rendezett: boolean; elemek: string[]; laza: boolean }
  | { fajta: 'tabla'; sorok: string[] }
  | { fajta: 'kod'; nyelv: string; tartalom: string }
  | { fajta: 'idezet'; szoveg: string }
  | { fajta: 'elvalaszto' }
  | { fajta: 'kep'; attrs: string }
  | { fajta: 'hero' }
  | { fajta: 'figura'; szam: number };

/**
 * A törzs blokkjai RENDERELÉSHEZ.
 *
 * ⚠ A bontás a `deriveBlocks`-ot használja — UGYANAZT a kerítés-tudatos vágást, amit a
 * szerkesztő-oldal lát. Egy második, saját vágás azt jelentené, hogy a renderelt és a
 * szerkeszthető alak külön úton csúszhat el, és az eltérés némán állna elő.
 */
function blokkok(body: string): Blokk[] {
  const out: Blokk[] = [];

  for (const b of deriveBlocks(body)) {
    const nyers = body.slice(b.start, b.end);
    const sorok = nyers.split('\n');
    const elso = sorok[0];
    const elsoTrim = elso.trim();

    if (b.type === 'heading') {
      out.push({ fajta: 'cimsor', szint: b.level ?? 2, szoveg: b.text });
      continue;
    }
    if (b.type === 'quote') {
      out.push({ fajta: 'idezet', szoveg: sorok.map((s) => IDEZET.exec(s)?.[1] ?? s).join('\n') });
      continue;
    }
    if (HERO.test(elsoTrim)) {
      out.push({ fajta: 'hero' });
      continue;
    }
    const fig = FIGURE.exec(elsoTrim);
    if (fig !== null) {
      out.push({ fajta: 'figura', szam: Number(fig[1]) });
      continue;
    }
    const img = NYERS_IMG.exec(elsoTrim);
    if (img !== null) {
      out.push({ fajta: 'kep', attrs: img[1] });
      continue;
    }
    const ker = KERITES.exec(elso);
    if (ker !== null) {
      const utolso = sorok[sorok.length - 1];
      const belso = sorok.length > 1 && KERITES.test(utolso) ? sorok.slice(1, -1) : sorok.slice(1);
      out.push({ fajta: 'kod', nyelv: ker[2].trim(), tartalom: belso.join('\n') });
      continue;
    }
    if (ELVALASZTO.test(elso)) {
      out.push({ fajta: 'elvalaszto' });
      continue;
    }
    if (TABLA.test(elso)) {
      out.push({ fajta: 'tabla', sorok: sorok.filter((s) => s.trim() !== '') });
      continue;
    }

    const rendezett = SZAMOZOTT.test(elso);
    if (rendezett || LISTA_JEL.test(elso)) {
      const elemek: string[] = [];
      for (const s of sorok) {
        const m = rendezett ? SZAMOZOTT.exec(s) : LISTA_JEL.exec(s);
        if (m !== null) elemek.push(m[2]);
        // ⚠ A folytató sor az ELŐZŐ elemhez tartozik (sortöréssel tördelt elem).
        else if (elemek.length > 0) elemek[elemek.length - 1] += ` ${s.trim()}`;
      }
      out.push({ fajta: 'lista', rendezett, elemek, laza: false });
      continue;
    }

    out.push({ fajta: 'bekezdes', szoveg: nyers });
  }

  /*
   * ⚠⚠ A LAZA LISTÁK ÖSSZEVONÁSA — mérve 22 átmenet négy cikkben.
   *
   * A bontó az üres sorral elválasztott listaelemeket KÜLÖN blokkba teszi (helyesen: a
   * szerkesztés szempontjából külön címezhetők). Renderelésnél viszont EGY lista, és a
   * pandoc is annak rendereli. Enélkül négy cikkben szakadnának szét a felsorolások —
   * láthatóan, de hibajelzés nélkül.
   */
  const osszevont: Blokk[] = [];
  for (const b of out) {
    const elozo = osszevont[osszevont.length - 1];
    if (b.fajta === 'lista' && elozo?.fajta === 'lista' && elozo.rendezett === b.rendezett) {
      osszevont[osszevont.length - 1] = {
        fajta: 'lista',
        rendezett: b.rendezett,
        elemek: [...elozo.elemek, ...b.elemek],
        // ⚠ A LAZASÁG az összevonásból DERÜL KI: ha két blokk lett belőle, üres sor
        // választotta el őket — a pandoc ilyenkor `<p>`-t tesz a `<li>`-be.
        laza: true,
      };
      continue;
    }
    osszevont.push(b);
  }

  return osszevont;
}

// ── Renderelés ──────────────────────────────────────────────────────────────

/**
 * A nyers `<img …>` attribútumai propokká. ⚠ PARSE, nem injektálás.
 *
 * ⚠ A FEHÉRLISTA a lényeg: minden más attribútum kimarad, tehát egy `onerror="…"` a
 * törzsből nem juthat a DOM-ba. A cikk-törzs a migráció után ÍRHATÓ felület (agent is ír
 * bele), és ez a szűrő az, ami miatt az írás nem nyit eseménykezelőt.
 */
export function imgProps(attrs: string): Record<string, string> {
  const ENGEDETT = new Set(['src', 'alt', 'loading', 'width', 'height']);
  const out: Record<string, string> = {};
  for (const m of attrs.matchAll(/([a-zA-Z-]+)\s*=\s*"([^"]*)"/g)) {
    const nev = m[1].toLowerCase();
    if (nev === 'class') out.className = m[2];
    else if (ENGEDETT.has(nev)) out[nev] = m[2];
  }
  return out;
}

const cellak = (sor: string): string[] =>
  sor
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());

/** A táblázat cella-igazítása az elválasztó sorból. */
function igazitasok(sor: string): (string | undefined)[] {
  return cellak(sor).map((c) => {
    const bal = c.startsWith(':');
    const jobb = c.endsWith(':');
    if (bal && jobb) return 'center';
    if (jobb) return 'right';
    if (bal) return 'left';
    return undefined;
  });
}

function tablaNode(sorok: string[]): MdNode {
  const fejlecIdx = sorok.findIndex((s) => IGAZITAS.test(s));
  const igazit = fejlecIdx > 0 ? igazitasok(sorok[fejlecIdx]) : [];
  const fej = fejlecIdx > 0 ? sorok.slice(0, fejlecIdx) : [];
  const test = fejlecIdx > 0 ? sorok.slice(fejlecIdx + 1) : sorok.filter((s) => !IGAZITAS.test(s));

  const cella = (c: string, i: number, fejlec: boolean): MdNode =>
    el(
      fejlec ? 'th' : 'td',
      { ...(fejlec ? { scope: 'col' } : {}), ...(igazit[i] ? { textAlign: igazit[i] } : {}) },
      inlineNodes(c),
    );

  /*
   * ⚠ AZ ÜRES FEJLÉC KIMARAD, és ez a pandoc viselkedése — mérve: az
   * `orchestration-gets-a-meter` két táblázata `| | |` fejléccel indul (a szerző
   * szándékosan hagyta üresen), és a kiszolgált HTML-ben NINCS `<thead>`. Egy üres
   * fejléc-sor renderelése két üres cellát tenne a lap tetejére, táblázatonként.
   */
  const uresFejlec = fej.length > 0 && fej.every((s) => cellak(s).every((c) => c === ''));

  const gyerekek: MdNode[] = [];
  if (fej.length > 0 && !uresFejlec) {
    gyerekek.push(
      el(
        'thead',
        undefined,
        fej.map((s) => el('tr', undefined, cellak(s).map((c, j) => cella(c, j, true)))),
      ),
    );
  }
  gyerekek.push(
    el(
      'tbody',
      undefined,
      test.map((s) => el('tr', undefined, cellak(s).map((c, j) => cella(c, j, false)))),
    ),
  );
  return el('table', undefined, gyerekek);
}

/**
 * Az ábra beágyazása.
 *
 * ⚠⚠ EZ AZ EGYETLEN CSOMÓPONT, AMI NYERS HTML-T VISZ (`html` mező) — és ez MÉRT döntés,
 * nem kényelem. A négy élő ábra-SVG `currentColor`-ral rajzol (12/15/46/37 előfordulás),
 * tehát BEÁGYAZVA örökli a cikk szövegszínét. Egy `<img src="fig-1.svg">` ezt elvesztené:
 * a `currentColor` az SVG saját gyökeréhez oldódna fel, feketére — sötét felületen akár
 * olvashatatlanul, és NÉMÁN: a fájl betöltődik, a kapu zöld, csak a kép néz ki másképp.
 *
 * ⚠ A bizalmi határ közben SZŰKÜL, és pont ez a D9 érve: ma egy MÁSIK repóban generált
 * TELJES HTML-TÖRZS injektálódik (`ArticleShell.tsx` `<main>`), ezután egy repóban álló,
 * verziózott SVG-ESZKÖZ — a törzs maga csomópont-fa.
 */
function figuraNode(szam: number, f: Figura): MdNode {
  const gyerekek: MdNode[] = [{ tag: 'span', props: { className: 'figure-svg' }, html: f.svg }];
  if (f.caption !== undefined && f.caption !== '') {
    gyerekek.push(el('figcaption', undefined, [f.caption]));
  }
  return el('figure', { className: 'article-figure', id: `fig-${szam}` }, gyerekek);
}

/**
 * A CÍMSOR DOM-AZONOSÍTÓJA — a pandoc szabálya szerint.
 *
 * ## ⚠⚠ MIÉRT NEM A BLOKK-MODELL SLUGJA, ÉS MIÉRT KÉT NÉVTÉR VAN
 *
 * Az ORÁKULUM fogta meg: a `slugFrom` (a blokk-modell kulcs-alakja) az aposztrófot
 * KÖTŐJELRE cseréli és 48 karakternél VÁG, a pandoc viszont eldobja az aposztrófot és nem
 * vág. Egyetlen címsoron ez a különbség:
 *
 *     slugFrom : how-one-person-s-insight-becomes-a-million-copie   (vágott)
 *     pandoc   : how-one-persons-insight-becomes-a-million-copies
 *
 * ⚠ És ez nem kozmetika: a címsor-azonosító MÉLYLINK. Egy megosztott, könyvjelzőzött vagy
 * indexelt `#...` horgony a cikk-URL-lel EGYÜTT változna el — a 2.7 („a cikk-URL-ek
 * változatlanok") a horgonyokra is áll. A publikált alakot tehát a MÚLT dönti el, nem az
 * ízlés.
 *
 * ⚠ A két névtér ezért SZÁNDÉKOSAN külön:
 *   · `deriveBlocks` blokk-azonosítója — SZERKESZTÉSI cím, ASCII, vágott, `-2`/`-3` feloldás;
 *   · ez az azonosító — PUBLIKUS horgony, a már kiadott alakkal egyező.
 * Összevonva az egyik oldal elromlana: vagy a horgonyok törnének, vagy a szerkesztési
 * azonosítóba ékezetes karakter kerülne (a pandoc megtartja az unicode betűket).
 */
export function pandocId(szoveg: string): string {
  return (
    szoveg
      .toLowerCase()
      // ⚠ A jelölők nem részei az azonosítónak: a `**Mért** eredmény` → `mért-eredmény`.
      .replace(/`([^`]*)`/g, '$1')
      .replace(/\*\*([^*]*)\*\*/g, '$1')
      .replace(/\*([^*]*)\*/g, '$1')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      // A pandoc az írásjeleket ELDOBJA (nem kötőjelezi), a szóközt kötőjelezi.
      .replace(/[^\p{L}\p{N}\s_.-]/gu, '')
      .trim()
      .replace(/\s+/g, '-')
      // Az azonosító betűvel kezdődik — a pandoc a vezető nem-betűket levágja.
      .replace(/^[^\p{L}]+/u, '')
  );
}

/**
 * A cikk törzse csomópont-faként.
 *
 * ⚠ A címsorok AZONOSÍTÓT kapnak, ugyanazzal a sluggal, amit a blokk-modell ad — a
 * horgony-linkek (`#why-i-am-writing-this`) így a migráció után is működnek. A 2.7
 * („a cikk-URL-ek változatlanok") a MÉLYLINKEKRE is áll: egy megosztott horgony nem
 * törhet el.
 */
export function renderMarkdown(body: string, opts: MarkdownOpts): MdNode[] {
  const hasznalt = new Set<string>();
  const out: MdNode[] = [];

  for (const b of blokkok(body)) {
    switch (b.fajta) {
      case 'cimsor': {
        const alap = pandocId(b.szoveg) || 'section';
        /*
         * ⚠⚠ AZ ÜTKÖZÉS-FELOLDÁS A PANDOC-É: a MÁSODIK előfordulás `-1`-et kap, nem
         * `-2`-t. Az orákulum fogta meg (`orchestration-gets-a-meter`: két „Where this
         * leads" címsor). Ez a második pont, ahol a két azonosító-névtér szándékosan
         * eltér — a blokk-modell `-2`/`-3`-at ad (a spec így mondja ki), a PUBLIKÁLT
         * horgony viszont `-1`-gyel indul, és azt a múlt dönti el.
         */
        let id = alap;
        for (let n = 1; hasznalt.has(id); n += 1) id = `${alap}-${n}`;
        hasznalt.add(id);
        out.push(el(`h${Math.min(Math.max(b.szint, 1), 6)}`, { id }, inlineNodes(b.szoveg)));
        break;
      }
      case 'bekezdes':
        out.push(el('p', undefined, inlineNodes(b.szoveg)));
        break;
      case 'lista':
        out.push(
          el(
            b.rendezett ? 'ol' : 'ul',
            undefined,
            b.elemek.map((e) =>
              el('li', undefined, b.laza ? [el('p', undefined, inlineNodes(e))] : inlineNodes(e)),
            ),
          ),
        );
        break;
      case 'tabla':
        out.push(tablaNode(b.sorok));
        break;
      case 'kod':
        out.push(
          el('pre', undefined, [
            el('code', b.nyelv === '' ? undefined : { className: `language-${b.nyelv}` }, [
              b.tartalom,
            ]),
          ]),
        );
        break;
      case 'idezet':
        out.push(
          el(
            'blockquote',
            undefined,
            // ⚠ Az idézeten BELÜL is bekezdések vannak: a `>` üres sor választja őket.
            b.szoveg
              .split(/\n\s*\n/)
              .filter((s) => s.trim() !== '')
              .map((s) => el('p', undefined, inlineNodes(s))),
          ),
        );
        break;
      case 'elvalaszto':
        out.push(el('hr', undefined, []));
        break;
      case 'kep': {
        const props = imgProps(b.attrs);
        out.push(el('img', { ...props, alt: props.alt ?? '' }, []));
        break;
      }
      case 'hero':
        if (opts.heroImage !== undefined) {
          out.push(
            el(
              'img',
              { src: opts.heroImage, alt: opts.slug, className: 'hero-image', loading: 'lazy' },
              [],
            ),
          );
        }
        break;
      case 'figura': {
        const f = opts.figures?.[b.szam];
        // ⚠ A HIÁNYZÓ ábra nem NÉMÁN marad el: a helye látszik, hogy a hiány
        // felülvizsgálható legyen. A pandoc ugyanezt teszi (`placeholder-image`).
        out.push(
          f === undefined
            ? el('div', { className: 'placeholder-image' }, [`Figure ${b.szam} — not available`])
            : figuraNode(b.szam, f),
        );
        break;
      }
    }
  }

  return out;
}

/** A fa SZÖVEGE — az orákulum-összevetéshez és a szószámhoz (3.2). */
export function textOf(nodes: readonly MdNode[]): string {
  return nodes
    .map((n) => (typeof n === 'string' ? n : n.html !== undefined ? '' : textOf(n.children ?? [])))
    .join('');
}
