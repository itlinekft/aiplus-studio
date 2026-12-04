import { deriveBlocks, type ArticleBlock } from '../cms/blocks.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';

import { bannedPhraseCount, unapprovedNameCount, type GateField, type GateLists } from './article-gate.ts';
import { checkVoice, type VoiceLista } from './voice.ts';

/**
 * A CIKK-AUDIT — DETERMINISZTIKUS, MODELL NÉLKÜL — `studio-native-articles` 3.1–3.5.
 *
 * ## ⚠ A FÁJL NEVE `cikk-audit.ts`, NEM `audit.ts` — MÉRT ÜTKÖZÉS MIATT
 *
 * A tasks.md 3.1 `src/lib/studio/audit.ts`-t ír, de ezen a néven CSAPDA keletkezne:
 * `src/lib/studio/audit/` MÁR LÉTEZIK, és egészen mást jelent — az a NAPLÓ (ki mit tett,
 * biztonsági nyomvonal, `audit/index.ts` barrellel). Egy `audit.ts` fájl mellette azt
 * eredményezné, hogy a `@/lib/studio/audit` import CSENDBEN erre a fájlra oldódik fel a
 * napló-barrel helyett — a mai két importáló (`audit/resolve`) még kikerüli, a következő
 * nem biztos.
 *
 * ⚠ A két „audit" nem rokon: az egyik AZT rögzíti, hogy mi TÖRTÉNT, a másik AZT méri,
 * hogy a szöveg MILYEN. Egy névben tartani őket a legdrágább fajta félreértés.
 *
 * ## ⚠⚠ MIÉRT NINCS MODELL A HUROKBAN — ez nem takarékosság
 *
 * A hurok: írás → audit → javítás → audit. Modell nélkül ez KONVERGÁL. Egy modell-alapú
 * audit ugyanarra a szövegre kétszer más ítéletet adhat, és akkor az agent a SAJÁT ZAJÁRA
 * javít: a második futás más mondatot kifogásol, mint az első, a harmadik megint mást. A
 * hurok nem áll meg, és a szöveg nem lesz jobb, csak más.
 *
 * ⚠ A determinizmus itt SZERKEZETI: nincs `Date`, nincs véletlen, nincs halmaz-bejárási
 * sorrendtől függő kimenet, és nincs `localeCompare`. A `3.5` ezt méri.
 *
 * ## ⚠⚠ A KERÍTÉS-TUDAT NEM ÚJRAÍRVA, HANEM ÖRÖKÖLVE (3.3)
 *
 * A H1-ellenőrzés a `deriveBlocks` blokkjain dolgozik — azon a bontón, amit a 0.3 és az
 * 1.3 mért, és ami a kód-kerítést EGYBEN hagyja. Egy második, SORBAN olvasó `^# `
 * ellenőrzés itt a legkézenfekvőbb megoldás volna, és pontosan a 0.4-ben MÉRT hibát adná:
 * a `claude-4-7-vs-4-6-orchestration` forrásában egyetlen `^# ` találat van, és az egy
 * ```python kerítésen BELÜLI megjegyzés (`# subprocess_utils.py + bin/set-common.sh`).
 * Az a kapu a saját első áldozatául egy VALÓDI cikket választana, a szerkesztő pedig
 * megtanulná figyelmen kívül hagyni.
 *
 * ## ⚠ AMIT EZ AZ AUDIT NEM TUD — és ezért nem is állítja
 *
 * Determinisztikusan a SZERKEZET mérhető, a MINŐSÉG nem. Amit itt „válasz-első nyitás"
 * vagy „téma-sodródás" néven mérünk, az PROXY: jelzés, nem ítélet. Mindegyiknél ki van
 * mondva, mit NEM bizonyít. Egy audit, ami a proxyt ítéletnek adja el, ugyanolyan zajt
 * termel, mint a modell — csak olcsóbban.
 *
 * ## ⚠ A PONTSZÁM NEM BLOKKOL (4.5)
 *
 * A `pontszam` TÁJÉKOZTAT. A mentést nem akadályozza, a publikálás emberi kapu marad. A
 * pontozás SZERVER-OLDALI: a szerkesztői plugin kéri, nem maga számolja — egy vendorolt
 * pontozó minden tenant klónjában külön avulna el.
 */

/** Egy audit-megállapítás. ⚠ Nem hiba: az audit nem blokkol. */
export type AuditFinding = {
  /** Gépi kód — ezen lehet szűrni és összehasonlítani. */
  readonly code: string;
  /**
   * `hiba` = javítandó a kiadás előtt (a site's own named-client list), `figyelmeztetes` = érdemes javítani,
   * `megjegyzes` = tájékoztat.
   * ⚠ Egyik sem blokkol; a szigorúbb fokozat SEM.
   */
  readonly severity: 'hiba' | 'figyelmeztetes' | 'megjegyzes';
  readonly message: string;
  /** Hol — blokk-azonosító, és ahol értelmes, a törzsbeli sor. */
  readonly where?: { readonly blockId?: string; readonly line?: number };
};

export type AuditResult = {
  readonly findings: readonly AuditFinding[];
  /** 0–100, TÁJÉKOZTATÓ. ⚠ Nem kapu, és nem is lesz az — l. a fejlécet. */
  readonly pontszam: number;
  /** Mért alapadatok, hogy a hívó ne számolja újra. */
  readonly metrics: {
    readonly szavak: number;
    readonly szekciok: number;
    readonly cimsorok: number;
  };
};

export type AuditInput = {
  /** A cikk markdown törzse. */
  readonly body: string;
  /** A cím — a téma-sodródás ehhez mér. */
  readonly title?: string;
  /** A lead/összefoglaló — az ismétlés ehhez mér. */
  readonly summary?: string;
  /**
   * A HANGNEM-SZÓLISTÁK — 4.2.
   *
   * ⚠ PARAMÉTER, nem import: ez a modul nem tudja, hol vannak a listák, és nem is tudhatja.
   * Az olvasó a `voice-lista.ts` (munkamappa); aki így hívja, az dönti el, honnan.
   *
   * ⚠ HIÁNYZÓ LISTA ESETÉN A HANGNEM-MÉRÉS ELMARAD, és ez a hívó felelőssége: a
   * `readVoiceListak()` DOB, ha nincs mit olvasnia, tehát a „csendben nem mértünk" állapot
   * csak úgy állhat elő, ha valaki KIMONDOTTAN listák nélkül auditál (pl. egy szerkezeti
   * selftest, ami nem a hangnemet méri).
   */
  readonly hangnem?: readonly VoiceLista[];
  /**
   * The language of the findings' sentences: the AI surface's result language (`studio-i18n-en` D6). Absent, Hungarian.
   * A parameter, not a setting read here, so the audit stays a pure function of its input.
   */
  readonly lang?: CopyLang;
  /**
   * The site's own rule lists, read like the save gate reads them (`readGateLists`), plus the article's other fields.
   * Absent, the list checks do not run (a structural selftest). Present with `lists: null`, the audit says the lists
   * were unreadable instead of staying silent (principle 2). A parameter, so the audit stays pure.
   */
  readonly gate?: GateLists;
  /** The article's tags, judged with the lists like the save does. */
  readonly tags?: readonly string[];
};

/**
 * ⚠ A BEVEZETŐ-FORDULATOK LISTÁJA — és miért ITT áll, nem a munkamappában.
 *
 * A 4.2 a HANGNEM-kapu szólistáit ADATTÁ tette (`voice/*.txt`, l. `voice-lista.ts`),
 * mert azok TENANT-függők és gyakran változnak. Ez a lista más fajta: a „válasz-első"
 * szerkezeti szabály operacionalizálása, ami a szerződés része (`article-quality-gates`),
 * nem a hangnemé. Ha ez a munkamappába kerülne, a SZERZŐDÉS válna szerkeszthetővé a
 * szerződést mérő kapu alatt.
 *
 * ⚠ Az ár kimondva: egy magyar nyelvű cikk bevezető-fordulatait ez a lista nem fogja meg.
 * A hat mai cikk angol; amikor magyar cikk születik, ez BŐVÍTENDŐ — és akkor kell eldönteni,
 * hogy nyelv szerint bontjuk-e.
 */
export const BEVEZETO_FORDULATOK: readonly string[] = [
  'in this article',
  'in this post',
  'this article',
  'this post',
  'we will look',
  "we'll look",
  'we will explore',
  "we'll explore",
  'let us',
  "let's take a look",
  "let's start",
  'first, let',
  'ebben a cikkben',
  'ebben a bejegyzésben',
  'ez a cikk',
];

/**
 * ⚠ Tartalmatlan szavak a téma-egyezés méréséhez. Szándékosan RÖVID: egy hosszú
 * stopszó-lista a mérést pontosabbnak MUTATNÁ, de nem tenné azzá — a proxy attól még proxy.
 */
const STOPSZAVAK = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'for', 'with', 'is', 'are',
  'was', 'were', 'be', 'been', 'it', 'its', 'this', 'that', 'these', 'those', 'as', 'at',
  'by', 'from', 'we', 'you', 'they', 'not', 'can', 'will', 'has', 'have', 'had', 'what',
  'why', 'how', 'when', 'which', 'more', 'than', 'their', 'our', 'your',
  'és', 'a', 'az', 'egy', 'hogy', 'nem', 'is', 'de', 'vagy', 'ez', 'azt', 'ami',
]);

// ── Rejtett karakterek (3.4) ────────────────────────────────────────────────

/**
 * ⚠⚠ EZ PROMPT-INJECTION-VÉDELEM, NEM TIPOGRÁFIA.
 *
 * Egy zero-width vagy bidi karakterekkel álcázott utasítás a cikk törzsében a KÖVETKEZŐ
 * ügynök rendszer-promptjába kerül — a cikk-törzs a migráció óta agent által ÍRHATÓ
 * felület. A szerkesztő a képernyőn nem látja; a modell viszont beolvassa.
 *
 * ⚠ A C0-ból a `\t` és a `\n` KIVÉTEL: azok legitim szövegkarakterek. Minden más
 * vezérlőkarakter gyanús egy markdown törzsben.
 */
const REJTETT: readonly { readonly re: RegExp; readonly nev: 'zeroWidth' | 'bidi' | 'control' }[] = [
  { re: /[​-‍⁠﻿]/g, nev: 'zeroWidth' },
  { re: /[‎‏‪-‮⁦-⁩]/g, nev: 'bidi' },
  // eslint-disable-next-line no-control-regex
  { re: /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, nev: 'control' },
];

const sorSzam = (body: string, index: number): number => body.slice(0, index).split('\n').length;

const kodPont = (ch: string): string => `U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;

// ── Segédek ─────────────────────────────────────────────────────────────────

/** A blokk szövege KÓD NÉLKÜL — a kerítés tartalma nem próza. */
function prozaSzoveg(b: ArticleBlock): string {
  if (/^ {0,3}(```|~~~)/.test(b.text)) return '';
  return b.text;
}

/**
 * VALÓDI BEKEZDÉS-e — nem lista, nem táblázat, nem kerítés.
 *
 * ⚠⚠ MIÉRT KELL EZ, HA A BLOKK-MODELL MÁR TÍPUST AD. Mert a blokk-modell NÉGY típust
 * ismer (`heading|paragraph|quote|image`), és abban a felsorolás, a táblázat ÉS a
 * kód-kerítés MIND `paragraph`. Ez a szerkesztés szempontjából helyes — mindhárom egy
 * címezhető szövegblokk —, az AUDIT szempontjából viszont nem: egy csak felsorolásból
 * álló szekciónak NINCS válasz-mondata, és a mérés ezt épp nem venné észre.
 *
 * ⚠ A SELFTEST FOGTA MEG: az első változat a listát bekezdésnek hitte, és a
 * „szekció válasz-mondat nélkül" ág néma maradt. Az audit tehát FINOMABB nézetet kíván a
 * törzsről, mint a szerkesztő-modell — és ez nem a modell hibája, hanem két különböző
 * kérdés.
 */
function valodiBekezdes(b: ArticleBlock): boolean {
  if (b.type !== 'paragraph') return false;
  const elso = b.text.split('\n')[0].trim();
  if (/^(```|~~~)/.test(elso)) return false;
  if (/^[-*+]\s/.test(elso) || /^\d+\.\s/.test(elso)) return false;
  if (elso.startsWith('|')) return false;
  if (/^(-{3,}|_{3,}|\*{3,})$/.test(elso)) return false;
  return elso !== '';
}

const szavak = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

const tartalmasSzavak = (s: string): string[] => szavak(s).filter((w) => w.length > 2 && !STOPSZAVAK.has(w));

/** Az első mondat — a pont, a felkiáltó- és a kérdőjel zár. */
function elsoMondat(s: string): string {
  const m = /^[\s\S]*?[.!?](\s|$)/.exec(s.trim());
  return (m === null ? s.trim() : m[0]).trim();
}

/**
 * A cikk SZEKCIÓI: egy `##` címsor és a hozzá tartozó blokkok.
 *
 * ⚠ A `###` NEM nyit szekciót: az a szekción BELÜLI tagolás. Egy `###`-re is szekciót
 * nyitó változat minden alszakaszon külön „nincs válasz-mondat" megállapítást adna, és a
 * jelzés zajba fulladna.
 */
type Szekcio = { readonly cim: ArticleBlock; readonly blokkok: ArticleBlock[] };

function szekciok(blokkok: readonly ArticleBlock[]): Szekcio[] {
  const out: Szekcio[] = [];
  for (const b of blokkok) {
    if (b.type === 'heading' && (b.level ?? 2) === 2) {
      out.push({ cim: b, blokkok: [] });
    } else if (out.length > 0) {
      out[out.length - 1].blokkok.push(b);
    }
  }
  return out;
}

// ── Az audit ────────────────────────────────────────────────────────────────

/**
 * Egy cikk auditja.
 *
 * ⚠ TISZTA FÜGGVÉNY: ugyanaz a bemenet ugyanazt a kimenetet adja, mindig. A
 * megállapítások sorrendje a MÉRÉSEK sorrendje, nem egy halmaz bejárásáé — különben a
 * „két futás azonos eredményt ad" állítás a motor belső sorrendjén múlna.
 */
export function auditArticle(input: AuditInput): AuditResult {
  const { body, title = '', summary = '', hangnem = [], lang = 'hu', gate, tags } = input;
  /** One finding's sentence, `mcp.articleAudit.<key>`. */
  const t = (key: string, vars: Record<string, string | number> = {}) => resolveCopy(`mcp.articleAudit.${key}`, vars, lang);
  /** A quoted piece of the article: „x" in Hungarian, "x" in English. */
  const q = (x: string) => (lang === 'en' ? `"${x}"` : `„${x}"`);
  const blokkok = deriveBlocks(body);
  const findings: AuditFinding[] = [];
  const add = (
    code: string,
    severity: AuditFinding['severity'],
    message: string,
    where?: AuditFinding['where'],
  ) => findings.push({ code, severity, message, where });

  // ── 1. REJTETT KARAKTEREK (3.4) — ez megy elöl, mert ez biztonsági ─────────
  for (const { re, nev } of REJTETT) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(body)) !== null) {
      add(
        'hidden_chars',
        'figyelmeztetes',
        t('hiddenChars', { kind: t(`kind.${nev}`), codePoint: kodPont(m[0]) }),
        { line: sorSzam(body, m.index) },
      );
    }
  }

  // ── 2. H1 A TÖRZSBEN (3.3) — KERÍTÉS-TUDATOS a bontó révén ────────────────
  const cimsorok = blokkok.filter((b) => b.type === 'heading');
  for (const h of cimsorok) {
    if ((h.level ?? 2) === 1) {
      add(
        'h1_in_body',
        'figyelmeztetes',
        t('h1InBody'),
        { blockId: h.id },
      );
    }
  }

  // ── 3. CÍMSOR-HIERARCHIA ──────────────────────────────────────────────────
  let elozoSzint = 2;
  for (const h of cimsorok) {
    const szint = h.level ?? 2;
    if (szint > elozoSzint + 1) {
      add(
        'heading_skip',
        'figyelmeztetes',
        t('headingSkip', { from: elozoSzint, to: szint }),
        { blockId: h.id },
      );
    }
    elozoSzint = szint;
  }

  // ── 4. VÁLASZ-ELSŐ NYITÁS ─────────────────────────────────────────────────
  //
  // ⚠ PROXY, és ezt ki kell mondani: azt méri, hogy a nyitó bekezdés BEVEZET-e ahelyett,
  // hogy válaszolna. Azt NEM tudja megmondani, hogy a válasz JÓ-e.
  const elsoBekezdes = blokkok.find(valodiBekezdes);
  if (elsoBekezdes !== undefined) {
    const nyito = elsoBekezdes.text.toLowerCase();
    const talalt = BEVEZETO_FORDULATOK.find((f) => nyito.includes(f));
    if (talalt !== undefined) {
      add(
        'preamble_opening',
        'figyelmeztetes',
        t('preambleOpening', { phrase: q(talalt) }),
        { blockId: elsoBekezdes.id },
      );
    }
  } else {
    add('empty_body', 'figyelmeztetes', t('emptyBody'), undefined);
  }

  // ── 5. SZEKCIÓNKÉNTI VÁLASZ-MONDAT ────────────────────────────────────────
  const szek = szekciok(blokkok);
  for (const s of szek) {
    const elso = s.blokkok.find(valodiBekezdes);
    if (elso === undefined) {
      add(
        'section_without_answer',
        'figyelmeztetes',
        t('sectionWithoutAnswer', { section: q(s.cim.text) }),
        { blockId: s.cim.id },
      );
      continue;
    }
    if (elsoMondat(elso.text).endsWith('?')) {
      add(
        'section_opens_with_question',
        'megjegyzes',
        t('sectionOpensWithQuestion', { section: q(s.cim.text) }),
        { blockId: elso.id },
      );
    }
  }

  // ── 6. IDÉZHETŐ KONKRÉTUM ─────────────────────────────────────────────────
  //
  // ⚠ PROXY: a SZÁM jelenlétét méri, nem az igazságát. Egy kitalált szám ezen átmegy —
  // az ellen a forrás-fegyelem véd, nem a kapu.
  for (const s of szek) {
    const szoveg = s.blokkok.map(prozaSzoveg).join(' ');
    if (szoveg.trim() === '') continue;
    if (!/\d/.test(szoveg)) {
      add(
        'no_quotable_figure',
        'megjegyzes',
        t('noQuotableFigure', { section: q(s.cim.text) }),
        { blockId: s.cim.id },
      );
    }
  }

  // ── 7. SZÓSZÁM ────────────────────────────────────────────────────────────
  const prozaOsszes = blokkok.map(prozaSzoveg).join(' ');
  // ⚠ A CÍMSOROK BELESZÁMÍTANAK (az olvasó is elolvassa őket), a KÓDBLOKKOK nem.
  const szoszam = szavak(prozaOsszes).length;
  add(
    'word_count',
    'megjegyzes',
    t('wordCount', { words: szoszam, sections: szek.length }),
    undefined,
  );

  // ── 8. LEAD-ISMÉTLÉS ──────────────────────────────────────────────────────
  if (summary.trim() !== '' && elsoBekezdes !== undefined) {
    const leadSzavak = new Set(tartalmasSzavak(summary));
    const nyitoSzavak = tartalmasSzavak(elsoBekezdes.text);
    if (leadSzavak.size > 0 && nyitoSzavak.length > 0) {
      const kozos = nyitoSzavak.filter((w) => leadSzavak.has(w)).length;
      const arany = kozos / nyitoSzavak.length;
      if (arany >= 0.7) {
        add(
          'lead_repeated',
          'figyelmeztetes',
          t('leadRepeated', { percent: Math.round(arany * 100) }),
          { blockId: elsoBekezdes.id },
        );
      }
    }
  }

  // ── 9. TÉMA-SODRÓDÁS ──────────────────────────────────────────────────────
  //
  // ⚠ PROXY, és a leggyengébb az összes mérés közül: szó-egyezést mér, nem jelentést. Egy szekció
  // beszélhet ugyanarról MÁS szavakkal — azt ez nem látja. Ezért `megjegyzes`, nem
  // figyelmeztetés: felülvizsgálatra hív, nem ítél.
  const temaSzavak = new Set(tartalmasSzavak(`${title} ${summary}`));
  if (temaSzavak.size > 0) {
    for (const s of szek) {
      const szoveg = `${s.cim.text} ${s.blokkok.map(prozaSzoveg).join(' ')}`;
      const sz = tartalmasSzavak(szoveg);
      if (sz.length < 20) continue; // rövid szekción a mérés nem mond semmit
      if (!sz.some((w) => temaSzavak.has(w))) {
        add(
          'topic_drift',
          'megjegyzes',
          t('topicDrift', { section: q(s.cim.text) }),
          { blockId: s.cim.id },
        );
      }
    }
  }

  // ── 10. HANGNEM (4.1–4.3) ─────────────────────────────────────────────────
  //
  // ⚠ A MOTOR generikus, a LISTA adat, és EGYIK SINCS ebben a fájlban. Itt csak az
  // történik, hogy a hangnem-megállapítás ugyanabba az eredménybe kerül, mint a
  // szerkezeti — mert a hívónak EGY jelentés kell, nem kettő, és mert a pontozás
  // EGY helyen él (4.5: „a kapu nem pontoz kétszer").
  for (const v of checkVoice(body, hangnem)) {
    add(
      // ⚠ A KÓD A KATEGÓRIÁBÓL SZÁRMAZIK. Egy új `voice/<kategória>.txt` ettől kezdve
      // saját kóddal jelenik meg — kód-változás nélkül (4.3).
      `voice_${v.kategoria}`,
      'figyelmeztetes',
      t('voice', {
        category: v.kategoria,
        phrase: q(v.kifejezes) + (v.elofordulas > 1 ? ` (${v.elofordulas}×)` : ''),
      }),
      { blockId: v.where.blockId, line: v.where.line },
    );
  }

  // ── 11. THE SITE'S OWN RULE LISTS ─────────────────────────────
  //
  // The same matchers the save gate uses (`article-gate.ts`), over the same fields, so the write-audit-fix loop sees a
  // banned phrase or an unapproved client name BEFORE the save warns or refuses. Findings name the field and count; they
  // never carry the matched phrase or name (the lists and the text are the person's data).
  if (gate !== undefined) {
    const fieldName = (field: GateField) => resolveCopy(`mcp.articleGate.field.${field}`, {}, lang);
    if (gate.lists === null) {
      add('rule_lists_unreadable', 'hiba', t('rulesUnreadable'), undefined);
    } else {
      const lists = gate.lists;
      const fields: { field: GateField; text: string }[] = [
        { field: 'title', text: title },
        { field: 'summary', text: summary },
        { field: 'body', text: body },
        ...(tags !== undefined ? [{ field: 'tags' as const, text: tags.join('\n') }] : []),
      ];
      for (const { field, text } of fields) {
        const n = unapprovedNameCount(text, lists);
        if (n > 0) add('named_client', 'hiba', t('namedClient', { field: fieldName(field), count: n }), undefined);
      }
      for (const { field, text } of fields) {
        const n = bannedPhraseCount(text, lists);
        if (n > 0) add('banned_phrase', 'figyelmeztetes', t('bannedPhrase', { field: fieldName(field), count: n }), undefined);
      }
    }
  }

  // ── A PONTSZÁM — TÁJÉKOZTAT, NEM BLOKKOL ─────────────────────────────────
  const sulyok: Readonly<Record<string, number>> = {
    hidden_chars: 15,
    h1_in_body: 10,
    heading_skip: 5,
    preamble_opening: 10,
    empty_body: 30,
    section_without_answer: 5,
    section_opens_with_question: 2,
    no_quotable_figure: 3,
    lead_repeated: 8,
    topic_drift: 2,
    word_count: 0,
    rule_lists_unreadable: 15,
    named_client: 15,
    banned_phrase: 8,
  };
  /**
   * ⚠ A HANGNEM-KÓDOK SÚLYA SZABÁLYBÓL JÖN, NEM TÁBLÁZATBÓL.
   *
   * A kategóriák ADATOK (`voice/*.txt`), tehát egy táblázatos felsorolás pont azt a
   * kód-változást kívánná vissza minden új kategóriánál, amit a 4.2 megszüntetett — és a
   * hiányzó sor NÉMÁN 0 súlyt adna: a megállapítás ott lenne, a pontszámon nem látszana.
   *
   * ⚠ A 4 kicsi, és ez szándékos: a hangnem STÍLUS-jelzés. Egy elgépelt `TODO` nem rontja
   * úgy a cikket, mint egy hiányzó törzs (30) vagy egy rejtett utasítás (15).
   */
  const HANGNEM_SULY = 4;
  const levonas = findings.reduce(
    (sum, f) => sum + (f.code.startsWith('voice_') ? HANGNEM_SULY : (sulyok[f.code] ?? 0)),
    0,
  );

  return {
    findings,
    pontszam: Math.max(0, 100 - levonas),
    metrics: { szavak: szoszam, szekciok: szek.length, cimsorok: cimsorok.length },
  };
}
