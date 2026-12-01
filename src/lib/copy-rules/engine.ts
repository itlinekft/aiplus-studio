/**
 * A SZÖVEGSZABÁLYOK JS-MOTORJA — a bérlő `szovegSzabalyok` adatának (`BerloAdat`) értelmezője.
 *
 * A szabályok a bérlőé (a mi bérlőnknél: `src/tenant/copy-rules.json`, a marketing-tár
 * `copy-rules.json`-jának szállított másolata, LinkedIn + videó + weboldal egy forrásból).
 * A Python-motor (a marketing-tár `li-check.py`-ja) ugyanezt a fájlt olvassa, és mindkettő ugyanazokon
 * a teszteseteken megy át (a JSON `tests` listája; itt: `selftest()`).
 *
 * ⚠ Itt NEM vehetsz fel szabályt: a szabály a JSON-ban él, tesztesettel (a marketing-tár szabály-leírása szerint).
 * ⚠ A `⟨B⟩` jelölő Unicode-szóhatár: a JS `\b`-je csak ASCII-t ismer, és az „Ön" előtt nem látna határt.
 *
 * Két fogyasztó: `scripts/check-copy.mjs` (npm run check) és a Studio közzététele
 * (`studio/lap-mentes.ts`, `ujSzovegHibak`): ÚJ hibával nincs közzététel.
 */
import type { BerloAdat } from '../tenant-szerzodes.ts';
import { berlo } from '../../tenant/index.ts';

type Rule = {
  id: string;
  what: string;
  profiles: string[];
  kind: 'regex' | 'regexes' | 'words' | 'substrings' | 'code' | 'document';
  pattern?: string;
  flags?: string;
  patterns?: [string, string][];
  list?: string;
};
type TestCase = { profile: string; mode?: Mode; text?: string; document?: string[]; expect: string[] };
export type Spec = {
  version: number;
  lists: Record<string, string[] | string>;
  rules: Rule[];
  tests: TestCase[];
  exceptions?: { rule: string; profile: string; page: string; block: string; contains?: string }[];
};
export type Mode = 'tagline' | 'about' | 'post';
export type Profile = 'linkedin' | 'video' | 'web' | 'social';
export type CopyHiba = { id: string; msg: string };

const URES: Spec = { version: 0, lists: {}, rules: [], tests: [] };
// ⚠ A szerződés típusán át olvasva: a `berlo` a `satisfies` miatt a SZŰKÍTETT literál-típusát
// hordozza, és egy szabály nélküli bérlőnél (studio-core alap-bérlő) a mező nincs rajta — mérve
// 2026-10-04, tsc: „Property 'szovegSzabalyok' does not exist".
export const SPEC: Spec = ((berlo as BerloAdat).szovegSzabalyok as Spec | undefined) ?? URES;
const list = (k: string): string[] => SPEC.lists[k] as string[];
const W = '[\\p{L}\\p{N}_]';
const B = `(?:(?<!${W})(?=${W})|(?<=${W})(?!${W}))`;
const COMPANY = new RegExp(`${B}(cégek${W}*|vállalat${W}*|vállalkozás${W}*|vállalkozók${W}*|szervezet${W}*)`, 'iu');
const THING = new RegExp(`(eszköz${W}*|szoftver${W}*|rendszer${W}*|megoldás${W}*)`, 'iu');
const AKIK = new RegExp(`(cégek${W}*|vállalat${W}*),? akik`, 'iu');
const MI_WE = /^(Mi|We)\b/;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rx = (pattern: string, flags = '') => new RegExp(pattern.replaceAll('⟨B⟩', B), (flags.includes('i') ? 'i' : '') + 'u');

const COMPILED: [Rule, RegExp[]][] = SPEC.rules.map((r) => {
  if (r.kind === 'regex') return [r, [rx(r.pattern!, r.flags ?? '')]];
  if (r.kind === 'regexes') return [r, r.patterns!.map(([p, f]) => rx(p, f))];
  if (r.kind === 'words') return [r, list(r.list!).map((w) => rx(`⟨B⟩${esc(w)}⟨B⟩`, 'i'))];
  return [r, []];
});

const sentences = (t: string) => t.split(/(?<=[.!?])\s+/u).filter(Boolean);

/** Egy szöveg hibái. mode: tagline | about | post (csak a LinkedIn-profil szabályai nézik). */
export function check(t: string, mode: Mode = 'about', profile: Profile = 'web'): CopyHiba[] {
  const errs: CopyHiba[] = [];
  const n = [...t].length;
  const low = t.toLowerCase();
  for (const [r, pats] of COMPILED) {
    if (!r.profiles.includes(profile)) continue;
    const id = r.id;
    if (r.kind === 'regex' || r.kind === 'regexes' || r.kind === 'words') {
      for (const p of pats) {
        const m = t.match(p);
        if (m) {
          errs.push({ id, msg: `${id} ${r.what}: ${m[0]}` });
          break;
        }
      }
    } else if (r.kind === 'substrings') {
      const w = list(r.list!).find((x) => low.includes(x));
      if (w) errs.push({ id, msg: `${id} ${r.what}: ${w}` });
    } else if (r.kind === 'code' && id === 'H8') {
      for (const s of sentences(t)) {
        if (s.includes(', amelyek') && COMPANY.test(s) && THING.test(s.split(', amelyek')[0]))
          errs.push({ id, msg: `H8 ambiguous 'amelyek' (company or tool?): ${s.slice(0, 60)}` });
        if (AKIK.test(s)) errs.push({ id, msg: `H8 'akik' for a company: ${s.slice(0, 60)}` });
      }
    } else if (r.kind === 'code' && id === 'H1') {
      if (mode === 'post' && !(n >= 1300 && n <= 2000)) errs.push({ id, msg: `H1 post length ${n} outside 1,300-2,000` });
      else if (mode !== 'post' && n > (mode === 'tagline' ? 120 : 2000))
        errs.push({ id, msg: `H1 length ${n} > ${mode === 'tagline' ? 120 : 2000}` });
    } else if (r.kind === 'code' && id === 'H9') {
      const ss = sentences(t);
      if (mode === 'tagline' && ss.length === 2 && ss.every((s) => s.length < 45) && MI_WE.test(ss[1]))
        errs.push({ id, msg: 'H9 symmetric two-clause rhythm pair (X. Mi Y.)' });
    } else if (r.kind === 'code' && id === 'H10') {
      if (mode === 'tagline' && !list('SEARCH_WORDS').some((w) => low.slice(0, 70).includes(w)))
        errs.push({ id, msg: 'H10 no search word in the first 70 characters' });
      if (mode === 'about' && !list('SEARCH_WORDS').some((w) => low.slice(0, 220).includes(w)))
        errs.push({ id, msg: "H10 no search word before the 'see more' cut (~220 chars)" });
    } else if (r.kind === 'code' && id === 'H12') {
      if (mode === 'tagline' && t.includes(':')) errs.push({ id, msg: 'H12 colon-then-reveal in tagline' });
    }
  }
  return errs;
}

/**
 * A SOCIAL POST's copy check (`social-drafts` D5). Two choices, both stated:
 * - The profile is `social` when the tenant's rules name it; a tenant whose rules predate the profile is checked
 *   against its `web` rules instead. An undeclared profile resolves to the protected reading (principle 2): the
 *   banned-claims list of an older tenant still applies to its posts.
 * - Only the claim rules run (`regex`, `regexes`, `words`, `substrings`). The `code` rules are format rules of a
 *   LinkedIn profile or a web page (H1 length, H9 rhythm, H10 search words, H12 colon) — a post's length is the
 *   platform table's job, not theirs.
 */
const CLAIM_KINDS: ReadonlySet<Rule['kind']> = new Set(['regex', 'regexes', 'words', 'substrings']);

export function socialProfil(spec: Spec = SPEC): Profile {
  return spec.rules.some((r) => r.profiles.includes('social')) ? 'social' : 'web';
}

export function checkSocial(t: string): CopyHiba[] {
  const profile = socialProfil();
  const kind = new Map(SPEC.rules.map((r) => [r.id, r.kind]));
  return check(t, 'post', profile).filter((e) => CLAIM_KINDS.has(kind.get(e.id) ?? 'code'));
}

/** Dokumentum-szintű szabályok (W5): egy lap szövegei olvasási sorrendben. */
export function checkDocument(texts: readonly string[], profile: Profile = 'web'): CopyHiba[] {
  const errs: CopyHiba[] = [];
  const joined = texts.join('\n');
  for (const [r] of COMPILED) {
    if (!r.profiles.includes(profile) || r.kind !== 'document') continue;
    for (const a of list(r.list!)) {
      const m = rx(`⟨B⟩${esc(a)}⟨B⟩`).exec(joined);
      if (!m) continue;
      const after = joined.slice(m.index + m[0].length, m.index + m[0].length + 2);
      const inside = joined.lastIndexOf('(', m.index) > joined.lastIndexOf(')', m.index);
      if (!(after.startsWith(' (') || inside))
        errs.push({ id: r.id, msg: `${r.id} ${a}: ${r.what}` });
    }
  }
  return errs;
}

/**
 * Igaz, ha ez a hiba a JSON `exceptions` listája szerint EZEN a helyen megengedett. A `contains` egy szöveg-
 * darabra szűkít (pl. egy szó szerint idézett hibaüzenetre): így a kivétel nem takar el egy későbbi, új hibát
 * ugyanabban a blokkban.
 */
export function excepted(id: string, profile: Profile, page: string, block: string, text = ''): boolean {
  return (SPEC.exceptions ?? []).some(
    (x) => x.rule === id && x.profile === profile && x.page === page && x.block === block && (!x.contains || text.includes(x.contains)),
  );
}

// ── Lap-dokumentum → szövegegységek ─────────────────────────────────────────────────────────────

/** Nem-szöveg mezők: útvonal, azonosító, típus, kép — ezekben nincs olvasható szöveg. */
const SKIP = new Set(['src', 'href', 'poster', 'youtube', 'key', 'id', 'type', 'icon', 'glyph', 'url', 'path', 'template', 'allow',
  'updatedBy', 'source', 'status', 'slug', 'publishAt', 'updatedAt', 'heroImage', 'lang', 'series', 'seriesPart', 'tags',
  'audience', 'duration', 'width', 'height']);

function* strings(o: unknown): Generator<string> {
  if (typeof o === 'string') yield o;
  else if (Array.isArray(o)) for (const v of o) yield* strings(v);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) if (!SKIP.has(k)) yield* strings(v);
}

/**
 * Markdown/HTML-ből a próza: kód, címke és link-cél ki (a cikk-törzsnél). Az IDÉZET is ki: egy szó szerinti
 * idézetet nem lehet átfogalmazni, tehát a szabály sem kérheti számon („…", "…", “…”).
 */
export const prose = (s: string) =>
  s.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\]\([^)]*\)/g, ']')
    .replace(/"[^"\n]*"|“[^”\n]*”|„[^”"\n]*[”"]/g, '"…"');

export type Egyseg = { block: string; text: string };

/** Egy lap-dokumentum (content/pages/*.json alak) szövegei, olvasási sorrendben, blokk-azonosítóval. */
export function lapEgysegei(doc: unknown): Egyseg[] {
  const d = (doc ?? {}) as { header?: unknown; seo?: unknown; blocks?: { id?: string; props?: unknown }[] };
  const out: Egyseg[] = [];
  for (const k of ['header', 'seo'] as const) if (d[k]) for (const t of strings(d[k])) out.push({ block: k, text: t });
  for (const b of d.blocks ?? []) for (const t of strings(b.props ?? {})) out.push({ block: b.id ?? '?', text: t });
  return out;
}

export function egysegek(o: unknown, block: string, map: (s: string) => string = (s) => s): Egyseg[] {
  return [...strings(o)].map((t) => ({ block, text: map(t) }));
}

export type LapTalalat = { id: string; kulcs: string; msg: string; text: string; block: string };

/** Egy dokumentum minden találata. A `kulcs` (szabály + a szöveg ujjlenyomata) a baseline és az összevetés alapja. */
export function lapTalalatai(units: readonly Egyseg[], page: string, profile: Profile = 'web'): LapTalalat[] {
  const all: LapTalalat[] = [];
  for (const { block, text } of units) {
    if (text.trim().length < 3) continue;
    for (const e of check(text, 'about', profile))
      if (!excepted(e.id, profile, page, block, text)) all.push({ id: e.id, kulcs: `${e.id}|${ujjlenyomat(text)}`, msg: e.msg, text, block });
  }
  // A SEO-cím és -leírás a találati listáé, nem a lap olvasási sorrendjéé: az első használat a törzsben számít.
  for (const e of checkDocument(units.filter((u) => u.block !== 'seo').map((u) => u.text), profile))
    all.push({ id: e.id, kulcs: `${e.id}|${e.msg.split(':')[0]}`, msg: e.msg, text: '', block: '' });
  return all;
}

/** FNV-1a 64 bit (hex) — futtatókörnyezet-független ujjlenyomat a normalizált szövegre. */
export function ujjlenyomat(s: string): string {
  let h = 0xcbf29ce484222325n;
  for (const c of new TextEncoder().encode(s.replace(/\s+/g, ' ').trim())) h = BigInt.asUintN(64, (h ^ BigInt(c)) * 0x100000001b3n);
  return h.toString(16).padStart(16, '0');
}

/**
 * A KÖZZÉTÉTEL KAPUJA (döntés, András, 2026-10-03: „Block new, list the backlog"): azok a találatok,
 * amelyek az ÚJ dokumentumban vannak, a mostani publikáltban nincsenek. A meglévő hátralék nem
 * akaszt meg publikálást — de egy draft, ami új gondolatjelet, magázást, alapítási évet hoz, igen.
 */
export function ujSzovegHibak(uj: unknown, publikalt: unknown | null, page: string): LapTalalat[] {
  const regi = new Set(publikalt === null ? [] : lapTalalatai(lapEgysegei(publikalt), page).map((t) => t.kulcs));
  return lapTalalatai(lapEgysegei(uj), page).filter((t) => !regi.has(t.kulcs));
}

/** A JSON minden tesztesete ezen a motoron — ugyanazok, amiken a Python-motor (`li-check.py --selftest`). */
export function selftest(): { ok: boolean; hibak: string[]; n: number } {
  const hibak: string[] = [];
  for (const c of SPEC.tests) {
    const got = [...new Set((c.document ? checkDocument(c.document, c.profile as Profile) : check(c.text!, c.mode ?? 'about', c.profile as Profile)).map((e) => e.id))].sort();
    const exp = [...c.expect].sort();
    if (JSON.stringify(got) !== JSON.stringify(exp))
      hibak.push(`${c.profile} expect ${JSON.stringify(exp)} got ${JSON.stringify(got)}  ${(c.text ?? c.document!.join(' / ')).slice(0, 70)}`);
  }
  return { ok: hibak.length === 0, hibak, n: SPEC.tests.length };
}
