/**
 * A TARTALOM-TOKEN A TOKEN-SZOLGÁLTATÁSTÓL — `content-token-service` D2, D4 (chain review W1).
 *
 * A bérlő env-jében nincs App-kulcs: a telepítés aláírt kéréssel kér egy, a SAJÁT tár-repójára szűkített, legfeljebb
 * egyórás tokent az üzemeltető által futtatott szolgáltatástól. A kérés `{ repo, scope, ts, nonce }`, HMAC-SHA256 a
 * kanonikus JSON-ra; a szolgáltatás a saját másolatával ugyanezt számolja (`services/token-service/src/alairas.ts`),
 * és mindkettő ugyanazokat a vektorokat futtatja: a mag a saját másolatát
 * (`token-szolgaltatas.vektorok.json`, mert a kiadott mag nem tartalmazza a `services/`-t), a szolgáltatás a
 * `services/token-service/vektorok.json`-t, és a szolgáltatás tesztje bájtra egyezteti a kettőt.
 *
 * - **A scope a Studio-kapcsoló:** ahol a Studio be van kapcsolva (`STUDIO_ENABLED=true`), `write`; máshol `read`
 *   (ugyanaz a döntési pont, mint a `public-read-cache` D1-é). A szolgáltatás az eltérést elutasítja.
 * - **Gyorsítótár:** a token a lejárata előtt 5 percig él itt; utána új kérés megy.
 * - **Ha a szolgáltatás nem érhető el**, és a meglévő token még ÉL, azzal megyünk tovább a lejáratáig (a nyilvános
 *   oldal így egy kiesést átvészel). Ha nincs élő token, a hiba EGY rögzített mondat, ami megnevezi a teendőt —
 *   mentésnél ez megy ki a szerkesztőnek (`mentes_sikertelen`), és semmi nem íródik félig.
 * - ⚠ A titok, a token és az aláírás soha nem kerül naplóba vagy hibaüzenetbe.
 */
import { createHmac, randomBytes } from 'node:crypto';

export type TokenScope = 'read' | 'write';

export type TokenSzolgaltatasConfig = {
  /** A szolgáltatás alap-URL-je (`STUDIO_CONTENT_TOKEN_SERVICE_URL`), `https://…`. */
  readonly url: string;
  /** A telepítés kérés-titka (`STUDIO_CONTENT_TOKEN_SECRET`) — Productionben a read, a Studión a write. */
  readonly secret: string;
  /** A tár-repó `tulajdonos/repo` alakban: erre szól a token. */
  readonly repo: string;
  readonly scope: TokenScope;
};

/** A szerkesztőnek kimenő mondat (kulcs: `TARTALOM_TOKEN_NEM_ELERHETO`). */
export const TARTALOM_TOKEN_NEM_ELERHETO =
  'A mentés nem történt meg, mert a tartalom-szolgáltatás most nem érhető el. Próbáld újra néhány perc múlva; ' +
  'ha akkor sem megy, szólj annak, aki meghívott a Studióba.';

/** A szolgáltatás nem adott tokent (nem érhető el, elutasította, vagy hibás választ adott). */
export class TokenSzolgaltatasHiba extends Error {
  /** Az üzemeltetőnek: miért (kód, érték nélkül). */
  readonly ok: 'nem_erheto_el' | 'elutasitva' | 'hibas_valasz';
  constructor(ok: TokenSzolgaltatasHiba['ok']) {
    super(TARTALOM_TOKEN_NEM_ELERHETO);
    this.name = 'TokenSzolgaltatasHiba';
    this.ok = ok;
  }
}

/** Ennyivel a lejárat előtt már új token kell (ugyanaz, mint az App-útnál). */
export const TOKEN_FRISSITES_ELOTT_MS = 5 * 60 * 1000;

/** A kanonikus bájtok: rögzített kulcssorrend, hogy a két oldal ugyanazt a szöveget írja alá. */
export function kanonikus(k: { repo: string; scope: TokenScope; ts: number; nonce: string }): string {
  return JSON.stringify({ repo: k.repo, scope: k.scope, ts: k.ts, nonce: k.nonce });
}

export function alair(titok: string, k: { repo: string; scope: TokenScope; ts: number; nonce: string }): string {
  return createHmac('sha256', titok).update(kanonikus(k)).digest('hex');
}

export type TokenForras = { get(): Promise<string>; invalidate(): void };

export function createTokenSzolgaltatasForras(
  c: TokenSzolgaltatasConfig,
  fetchFn: typeof fetch,
  now: () => number,
): TokenForras {
  const url = c.url.trim().replace(/\/+$/, '');
  const secret = c.secret.trim();
  // parsed, not pattern-matched (review fix: `http://127.0.0.1:80@evil.example/` matched a loopback regex)
  let u: URL | null = null;
  try {
    u = new URL(url);
  } catch {
    u = null;
  }
  const helyi = u !== null && u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) && !u.username && !u.password;
  if (u === null || (u.protocol !== 'https:' && !helyi) || u.username || u.password) {
    throw new Error('[content-store] a STUDIO_CONTENT_TOKEN_SERVICE_URL csak https:// lehet (helyi próbán http://127.0.0.1).');
  }
  if (secret.length < 32) throw new Error('[content-store] a STUDIO_CONTENT_TOKEN_SECRET túl rövid (legalább 32 karakter).');

  let gyorsitott: { token: string; lejar: number } | null = null;
  let folyamatban: Promise<string> | null = null;

  const ker = async (): Promise<string> => {
    const k = { repo: c.repo, scope: c.scope, ts: Math.floor(now() / 1000), nonce: randomBytes(16).toString('hex') };
    let v: Response;
    try {
      v = await fetchFn(`${url}/v1/content-token`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-aiplus-signature': alair(secret, k) },
        body: kanonikus(k),
      });
    } catch {
      throw new TokenSzolgaltatasHiba('nem_erheto_el');
    }
    if (v.status === 401) throw new TokenSzolgaltatasHiba('elutasitva');
    if (!v.ok) throw new TokenSzolgaltatasHiba('nem_erheto_el');
    const t = (await v.json().catch(() => ({}))) as { token?: unknown; expires_at?: unknown };
    const lejar = typeof t.expires_at === 'string' ? Date.parse(t.expires_at) : NaN;
    if (typeof t.token !== 'string' || Number.isNaN(lejar)) throw new TokenSzolgaltatasHiba('hibas_valasz');
    gyorsitott = { token: t.token, lejar };
    console.info(`[content-store/token-szolgaltatas] token kapva scope=${c.scope} lejar=${t.expires_at}`);
    return t.token;
  };

  return {
    async get() {
      if (gyorsitott && gyorsitott.lejar - now() > TOKEN_FRISSITES_ELOTT_MS) return gyorsitott.token;
      folyamatban ??= ker()
        .catch((e: unknown) => {
          // A még élő token kitart a lejáratáig: a frissítés hibája ne vigye el az olvasást.
          if (e instanceof TokenSzolgaltatasHiba && gyorsitott && gyorsitott.lejar > now()) {
            console.warn(`[content-store/token-szolgaltatas] frissites-hiba ok=${e.ok} — a meglevo token marad a lejaratig`);
            return gyorsitott.token;
          }
          if (e instanceof TokenSzolgaltatasHiba) console.warn(`[content-store/token-szolgaltatas] nincs-token ok=${e.ok}`);
          throw e;
        })
        .finally(() => {
          folyamatban = null;
        });
      return folyamatban;
    },
    invalidate() {
      gyorsitott = null;
    },
  };
}
