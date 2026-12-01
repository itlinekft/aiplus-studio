import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';

import { inlineNodes, okosIdezojel, renderMarkdown, type MdNode } from './markdown.ts';
import { validateArticle, type ArticleDocument } from './article-document.ts';

/**
 * FIDELITÁS-SELFTEST — `studio-native-articles` 2.3, 2.5.
 *
 * ## ⚠⚠ A KÉRDÉS NEM AZ, HOGY „RENDEREL-E MARKDOWNT"
 *
 * Hanem hogy a HAT MEGLÉVŐ CIKK ugyanazt mutatja-e a migráció után. Erre ORÁKULUMUNK van:
 * a `tests/fixtures/article-oracle/<slug>.body.html` a pandoc-lánc FAGYASZTOTT kimenete —
 * az, amit a látogató 2026-09-25 előtt látott.
 *
 * ⚠ KÉT FORRÁS, KÉT ÁLLÍTÁS (2026-10-03 óta). A cikkek szövegét azóta szerkesztjük (szövegszabályok:
 * Oxford-vessző, gondolatjel), tehát a tár szövege már NEM lehet azonos a pandoc-kimenettel.
 *   • a SZÖVEG-egyezés a MIGRÁCIÓKORI dokumentumokon fut (`article-oracle/<slug>.source.json`, a
 *     `88a7e62` állapota): ez bizonyítja, hogy a renderelő karakterre azt adja, amit a pandoc adott;
 *   • a SZERKEZET-egyezés (címsor-azonosítók, linkek, cellák, kódblokkok, listaelemek) továbbra is a
 *     TÁRBÓL olvas: ha valaki a tárban elront egy törzset, vagy egy átírás megtöri a mélylinket, ez pirosodik.
 *
 * ⚠⚠ ÉS EZÉRT NEM KELL MARKDOWN-KÖNYVTÁR. Egy `react-markdown` + `remark-gfm` páros a
 * fidelitást nem bizonyítaná — csak ígérné. Ez a mérés bizonyítja: mind a hat cikk
 * SZÖVEGE karakterre azonos a korábbi rendereléssel.
 */

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const ARTICLES = join(ROOT, 'content', 'articles');
const ORACLE = join(ROOT, 'tests', 'fixtures', 'article-oracle');
const FIGURES = join(ROOT, 'public', 'articles', 'figures');

function dokumentumok(): ArticleDocument[] {
  return readdirSync(ARTICLES)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => validateArticle(JSON.parse(readFileSync(join(ARTICLES, f), 'utf8')) as ArticleDocument));
}

/** A hat cikk a migráció pillanatában (`88a7e62`) — a renderelő-fidelitás mérésének FAGYASZTOTT bemenete. */
function migraciokoriDokumentumok(): ArticleDocument[] {
  return readdirSync(ORACLE)
    .filter((f) => f.endsWith('.source.json'))
    .sort()
    .map((f) => validateArticle(JSON.parse(readFileSync(join(ORACLE, f), 'utf8')) as ArticleDocument));
}

/** Az ábrák a repóból — ugyanaz a forrás, amit a lap is használ (`lib/cms/figures.ts`). */
function abrak(slug: string): Record<number, { svg: string; caption?: string }> {
  const dir = join(FIGURES, slug);
  if (!existsSync(dir)) return {};
  const out: Record<number, { svg: string; caption?: string }> = {};
  for (const f of readdirSync(dir)) {
    const m = /^fig-(\d+)\.svg$/.exec(f);
    if (m === null) continue;
    const cap = join(dir, `fig-${m[1]}.caption.txt`);
    out[Number(m[1])] = {
      svg: readFileSync(join(dir, f), 'utf8'),
      caption: existsSync(cap) ? readFileSync(cap, 'utf8').trim() : undefined,
    };
  }
  return out;
}

/*
 * ⚠ A SOROSÍTÓ SZÁNDÉKOSAN BUTA. Nem normalizál és nem „javít": ha okosabb volna, épp
 * azt a különbséget simítaná el, amit mérni akarunk. A blokk-elemek köré sortörést tesz,
 * mert a pandoc-kimenetben is sortörés választja őket — enélkül a szavak összeragadnának,
 * és az egész összevetés hamis eltérést mutatna.
 */
const BLOKK = new Set([
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'table', 'thead', 'tbody',
  'tr', 'th', 'td', 'pre', 'blockquote', 'hr', 'figure', 'figcaption', 'div', 'img',
]);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function toHtml(n: MdNode): string {
  if (typeof n === 'string') return esc(n);
  const attrs = Object.entries(n.props ?? {})
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => ` ${k === 'className' ? 'class' : k}="${esc(String(v))}"`)
    .join('');
  const inner = n.html !== undefined ? n.html : (n.children ?? []).map(toHtml).join('');
  const nl = BLOKK.has(n.tag) ? '\n' : '';
  return `${nl}<${n.tag}${attrs}>${inner}</${n.tag}>${nl}`;
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

type Oldal = { mine: cheerio.CheerioAPI; oracle: cheerio.CheerioAPI };

function betolt(doc: ArticleDocument): Oldal {
  const html = renderMarkdown(doc.body, {
    slug: doc.slug,
    heroImage: doc.heroImage,
    figures: abrak(doc.slug),
  })
    .map(toHtml)
    .join('');
  const oracleHtml = readFileSync(join(ORACLE, `${doc.slug}.body.html`), 'utf8');
  return { mine: cheerio.load(html, null, false), oracle: cheerio.load(oracleHtml, null, false) };
}

// ── A nyelvtan egyes szabályai, külön ───────────────────────────────────────

test('okos tipográfia: aposztróf, birtokos többes, idézőjel, három pont', () => {
  assert.equal(okosIdezojel("it's"), 'it’s');
  // ⚠ Az ORÁKULUM tanította mindkettőt: `4.7's` (számjegy) és `changes'` (szóköz utána).
  assert.equal(okosIdezojel("Opus 4.7's"), 'Opus 4.7’s');
  assert.equal(okosIdezojel("the changes' scope"), 'the changes’ scope');
  assert.equal(okosIdezojel('say "this"'), 'say “this”');
  assert.equal(okosIdezojel('code...'), 'code…');
});

test('⚠⚠ a tipográfia NEM fut kódon — a pandoc sem alakít kód-részt', () => {
  const n = inlineNodes("a `const s = 'x'` b");
  const kod = n.find((x) => typeof x !== 'string' && x.tag === 'code');
  assert.ok(kod !== undefined && typeof kod !== 'string');
  assert.equal(kod.children?.[0], "const s = 'x'", 'a kód tartalma átalakult');
});

test('⚠ a kód-span ELŐBB illeszkedik, mint a félkövér', () => {
  // Egy `**nem félkövér**` kódban a csillagok a KÓD részei. 291 sorközi kód mellett ez
  // nem elméleti eset.
  const n = inlineNodes('`**x**`');
  assert.equal(n.length, 1);
  assert.equal(typeof n[0] === 'string' ? '' : n[0].tag, 'code');
});

test('⚠ a nyers <img> attribútumai FEHÉRLISTÁZOTTAK — eseménykezelő nem jut át', () => {
  const nodes = renderMarkdown('<img src="/x.png" alt="a" onerror="alert(1)" class="hero-image">\n', {
    slug: 'x',
  });
  const img = nodes[0];
  assert.ok(typeof img !== 'string' && img.tag === 'img');
  assert.equal(typeof img !== 'string' ? img.props?.onerror : 'x', undefined);
  assert.equal(typeof img !== 'string' ? img.props?.className : '', 'hero-image');
});

test('⚠ a laza lista EGY listává áll össze (22 átmenet négy cikkben)', () => {
  const nodes = renderMarkdown('- egy\n\n- kettő\n\n- három\n', { slug: 'x' });
  assert.equal(nodes.length, 1);
  const ul = nodes[0];
  assert.ok(typeof ul !== 'string' && ul.tag === 'ul');
  assert.equal(typeof ul !== 'string' ? ul.children?.length : 0, 3);
});

test('⚠ az ÜRES fejléc-sor nem lesz `thead` (a pandoc is elhagyja)', () => {
  const nodes = renderMarkdown('| | |\n|---|---:|\n| a | 1 |\n', { slug: 'x' });
  const t = nodes[0];
  assert.ok(typeof t !== 'string' && t.tag === 'table');
  const tagek = typeof t === 'string' ? [] : (t.children ?? []).map((c) => (typeof c === 'string' ? '' : c.tag));
  assert.deepEqual(tagek, ['tbody'], 'üres fejlécből thead lett');
});
