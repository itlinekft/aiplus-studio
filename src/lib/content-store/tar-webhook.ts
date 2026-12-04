/**
 * TÁR-WEBHOOK — a KÜLSŐ változás invalidálása, fail-closed (D7).
 *
 * Tézis: `openspec/changes/content-store-interface/` 4.4–4.6.
 *
 * ## Mit fed le, és mit nem
 *
 * A SAJÁT `commit()` maga invalidál (l. `l2-cache.ts`). Ez a modul a KÍVÜLRŐL érkező
 * változásra való: kézi commit a tár-repóban, script, másik deploy. Ezek nélkül a cache
 * a fej TTL-jéig régi tartalmat szolgálna — és a TTL a fej-kép kedvéért rövid, de nem nulla.
 *
 * ## ⚠⚠ A NYERS BÁJT az aláírt anyag, nem a parse-olt objektum
 *
 * A HMAC-SHA256 a kérés NYERS bodyján számolódik. Ha valaki `await req.json()`-t hív, majd
 * `JSON.stringify`-jal visszaalakítja, a bájtok MEGVÁLTOZNAK — kulcs-sorrend, szóközök,
 * unicode-escape —, és az ellenőrzés JOGOSAN bukik. Ez nem szigor, hanem a HMAC
 * definíciója: aki a re-szerializált alakot írja alá, az nem azt ellenőrzi, amit megkapott.
 *
 * A 4.6 selftest ezt KI IS MÉRI, mert ez az a hiba, amit „működjön már" alapon a
 * legkönnyebb elrontani.
 *
 * ## Fail-closed
 *
 * Aláírás nélkül vagy rossz aláírással: **401, és SEMMI nem invalidálódik**. Egy
 * invalidálás önmagában nem destruktív — de aláírás nélkül bárki cache-ürítéssel
 * terhelhetné a GitHub-kvótát, és épp a kvóta az, amit ez az egész réteg védi.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';


export type VerifyResult =
  | { ok: true }
  | { ok: false; status: 401; reason: 'missing-signature' | 'bad-signature' }
  | { ok: false; status: 500; reason: 'missing-secret' };

/**
 * A GitHub `x-hub-signature-256` alakja: `sha256=<hex>`.
 *
 * ⚠ `timingSafeEqual`, nem `===`: az aláírás-összehasonlítás idő-szivárgása valódi
 * támadási felület. A hossz-ellenőrzés ELŐBB kell, mert a `timingSafeEqual` eltérő
 * hosszon DOB, és egy dobás itt 500-at adna 401 helyett — vagyis a hibás aláírás
 * szerver-hibának látszana.
 */
export function verifySignature(
  rawBody: Uint8Array,
  signatureHeader: string | null | undefined,
  secret: string | undefined,
): VerifyResult {
  if (!secret || secret.trim().length === 0) {
    // Titok nélkül NEM engedünk át semmit. A „nincs titok, tehát mindenkit beengedünk"
    // pontosan a fail-open, amit a D7 tilt.
    return { ok: false, status: 500, reason: 'missing-secret' };
  }
  if (!signatureHeader) return { ok: false, status: 401, reason: 'missing-signature' };

  const expected = `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
  const a = Buffer.from(signatureHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return { ok: false, status: 401, reason: 'bad-signature' };
  if (!timingSafeEqual(a, b)) return { ok: false, status: 401, reason: 'bad-signature' };
  return { ok: true };
}

/** Segéd a teszteknek és a fejlesztői eszközöknek. Nem a route használja. */
export function signBody(rawBody: Uint8Array, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
}

/**
 * A PUSH → A FRISSÍTENDŐ UTAK — `store-page-catch-all` D5, 4.1.
 *
 * A GitHub push-payload `commits[].added|modified|removed` listájából képzi a Next-útvonalakat
 * (`revalidatePath` a BELSŐ, nyelv-előtagos utat kéri: `/hu/oktatas` — a `/oktatas`-t a proxy
 * írja át oda). Minden cikk-változás a sitemapet és az `llms.txt`-t is frissíti; a lap-változás
 * MINDENT (a menü-tagság a lap láthatóságán múlik, lent).
 *
 * ⚠ A BIZONYTALAN ESET MINDENT FRISSÍT (`{ minden: true }`): értelmezhetetlen payload, menü-
 * változás és lap-változás (a menü minden lapon ott van), ismeretlen tartalmi fájl. Drága, de helyes — a néma
 * kihagyás nem az: a közvetlen push ma SEMMIT nem frissített, és ez sehol nem látszott.
 * A tár-gyökér a push-repóban `content/`; a szerkesztő-tár és a draftok nem nyilvánosak.
 */
export type PushFrissites = { minden: true } | { minden: false; utak: string[] };

export function pushUtak(payload: unknown): PushFrissites {
  const commits = (payload as { commits?: unknown } | null)?.commits;
  if (!Array.isArray(commits)) return { minden: true };
  const fajlok = new Set<string>();
  for (const c of commits) {
    for (const mezo of ['added', 'modified', 'removed'] as const) {
      const lista = (c as Record<string, unknown> | null)?.[mezo];
      if (!Array.isArray(lista)) return { minden: true };
      for (const f of lista) if (typeof f === 'string') fajlok.add(f);
    }
  }
  const utak = new Set<string>();
  for (const f of fajlok) {
    if (!f.startsWith('content/')) continue;
    const k = f.slice('content/'.length);
    const cikk = /^articles\/([^/]+)\.json$/.exec(k);
    // ⚠ A LAP-FÁJLNAK (`pages/…`) SZÁNDÉKOSAN NINCS saját ága: a lenti `else` MINDENT frissít
    // (mérve 2026-10-04, `ai-fejlesztes`). A draft-réteg óta a `pages/` csak LÁTHATÓSÁG-változáskor
    // íródik (közzététel, visszavonás, létrehozás, archiválás), a fejléc pedig a tár-lapra mutató
    // menüpontot csak publikált lapra rendereli (`Header.tsx`). A régi, csak a lap útját frissítő
    // ág miatt a többi statikus lap menüje a régi maradt, és a publikált lap sehol nem látszott.
    if (cikk) utak.add(`/articles/${cikk[1]}.html`);
    // ⚠ A cikk draftja és archívuma a látogatót nem érinti (`article-lifecycle` D3): az archiválás
    // az `articles/<szlug>.json` törlésével jár, és AZ frissíti az utat.
    else if (
      k === 'editors.json' ||
      // `studio-auto-connect` D4: the trusted-issuer setting is the Studio's, the visitor never sees it.
      k === 'studio/auto-connect.json' ||
      k.startsWith('pages-draft/') ||
      k.startsWith('articles-draft/') ||
      k.startsWith('articles-archive/') ||
      // `social-drafts` D1: a social post draft is the Studio's, the visitor never sees it.
      k.startsWith('social-posztok/') ||
      // `ceg-javaslat` D1: Claude's company-details proposal waits for the person in the Studio; the visitor never sees it.
      k === 'ceg-javaslat.json' ||
      k.startsWith('assets/')
    )
      continue;
    else return { minden: true };
  }
  if (utak.size > 0) {
    utak.add('/sitemap.xml');
    utak.add('/llms.txt');
  }
  return { minden: false, utak: [...utak].sort() };
}
