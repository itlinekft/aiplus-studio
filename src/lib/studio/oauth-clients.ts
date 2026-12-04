/**
 * AZ OAUTH-KLIENSEK JEGYZÉKE — `studio-mcp-surface` 1.3.
 *
 * ## ⚠⚠ MIÉRT KELL, amikor a kód már alá van írva
 *
 * Az `oauth.ts` a `clientId`-t és a `redirectUri`-t ALÁÍRVA hordozza, és a beváltásnál
 * ellenőrzi, hogy egyezik-e. Ez a HELYETTESÍTÉST zárja ki a kiadás UTÁN — de semmit nem
 * mond arról, kinek adunk ki kódot ELŐSZÖR.
 *
 * Jegyzék nélkül bárki küldhet egy belépett szerkesztőt egy `authorize` linkre a SAJÁT
 * `redirect_uri`-jával, és megkapja a kódot. ⚠ A PKCE ezen NEM segít: a PKCE a kód
 * elfogása ellen véd, nem egy olyan kliens ellen, amelyik maga generálta a verifiert.
 * A szerkesztő ilyenkor egy valódi, sajátnak látszó belépési képernyőt lát a mi
 * domainünkön — és utána egy idegen alkalmazás ír a nevében.
 *
 * ## ⚠ PONTOS egyezés, nem prefix
 *
 * A `redirect_uri` összehasonlítása KARAKTERRE pontos. A prefix-egyezés klasszikus
 * nyitott-átirányítás vektor: `https://app.pelda.hu/cb` prefixe
 * `https://app.pelda.hu/cb.tamado.hu`-nak is, és az `?`/`#` utáni rész is beilleszthető.
 *
 * ## ⚠ ÜRES JEGYZÉK = minden `authorize` ELUTASÍTVA
 *
 * És ez a helyes alapértelmezés, ellentétben egy üres FIGYELŐlistával (l.
 * `nyitott-dontesek.md` §16.2): egy üres ENGEDÉLYEZŐ lista mindent megállít, tehát a
 * hiányzó konfiguráció ZÁRVA hagyja a kaput, nem nyitva.
 */

export type OAuthClient = {
  readonly clientId: string;
  /** ⚠ Több callback is lehet (pl. desktop és web); az egyezés mindegyikre PONTOS. */
  readonly redirectUris: readonly string[];
  /**
   * The name the consent page shows instead of the id. Set only for a client from the closed metadata-document list
   * (`oauth-cimd.ts`, e.g. "Claude" rather than its URL); a typed client is shown by its id.
   */
  readonly displayName?: string;
};

/**
 * `STUDIO_OAUTH_CLIENTS` alakja: `kliens1=https://a/cb|https://a/cb2,kliens2=https://b/cb`
 *
 * ⚠ Elgépelt alak DOB. Egy elnyelt sor azt jelentené, hogy egy kliens csendben kimarad, és
 * a hibát a felhasználó találja meg — „nem tudok belépni", ok nélkül.
 */
export function parseOAuthClients(raw: string | undefined): readonly OAuthClient[] {
  const value = raw?.trim();
  if (value === undefined || value === '') return [];

  return value.split(',').map((entry) => {
    const trimmed = entry.trim();
    const eq = trimmed.indexOf('=');
    if (eq <= 0) {
      throw new Error(
        `[studio/oauth] a STUDIO_OAUTH_CLIENTS entry must have the form "clientId=url", got: ${JSON.stringify(trimmed)}.`,
      );
    }
    const clientId = trimmed.slice(0, eq).trim();
    const uris = trimmed
      .slice(eq + 1)
      .split('|')
      .map((u) => u.trim())
      .filter((u) => u !== '');

    if (clientId === '' || uris.length === 0) {
      throw new Error(
        `[studio/oauth] incomplete client entry: ${JSON.stringify(trimmed)} — it needs an id and at least one redirect_uri.`,
      );
    }
    for (const u of uris) {
      let parsed: URL;
      try {
        parsed = new URL(u);
      } catch {
        throw new Error(`[studio/oauth] the redirect_uri is not a valid absolute URL: ${JSON.stringify(u)}`);
      }
      // ⚠ HTTPS kötelező, KIVÉVE a localhostot: a natív kliensek hurok-visszahívása
      // (RFC 8252) http://127.0.0.1-re érkezik, és ott a hálózat nem hallgatható le.
      const localhost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
      if (parsed.protocol !== 'https:' && !localhost) {
        throw new Error(
          `[studio/oauth] the redirect_uri must be https (localhost excepted): ${JSON.stringify(u)}. ` +
            'Over plain http the code can be read off the network.',
        );
      }
    }
    return { clientId, redirectUris: uris };
  });
}

/** Ember-olvasható állapot — az indulási naplóba. */
export function describeOAuthClients(clients: readonly OAuthClient[]): string {
  if (clients.length === 0) {
    return (
      '[studio/oauth] ⚠ NO registered client — every `authorize` request is refused. ' +
      'This is a CLOSED default: a missing configuration opens no gate.'
    );
  }
  return `[studio/oauth] ${clients.length} registered client(s): ${clients.map((c) => c.clientId).join(', ')}`;
}

/**
 * A kérés kliensének feloldása. `null`, ha az azonosító ismeretlen VAGY a `redirect_uri`
 * nem PONTOSAN egyezik egyikkel sem.
 *
 * ⚠ A két kudarc nem különböztethető meg kívülről — a hívó ugyanazt kapja. Melyik `clientId`
 * létezik, az felderítési információ.
 */
export function resolveOAuthClient(
  clients: readonly OAuthClient[],
  clientId: string,
  redirectUri: string,
): OAuthClient | null {
  const client = clients.find((c) => c.clientId === clientId);
  if (client === undefined) return null;
  return client.redirectUris.includes(redirectUri) ? client : null;
}
