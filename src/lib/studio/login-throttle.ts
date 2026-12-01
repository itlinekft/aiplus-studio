/**
 * RÁTA-FÉK — `studio-editor-identity` 4.4, és `studio-mcp-surface` 6.4.
 *
 * ## ⚠⚠ EGY MODUL, KÉT HASZNÁLAT — és ez MÉRÉS eredménye, nem kényelem
 *
 * A 0.4 mérése kimondta: a nyilvános MCP-végpont féke ezt a modult TERJESSZE KI, ne
 * hozzon újat. Egy második, külön alakú fék pont azt a „két helyen két külön küszöb, és a
 * szigorúbb véletlenszerűen nyer" állapotot állítaná elő, amit ez a modul kimondottan
 * elkerül. Ezért a változó NEVE paraméter, és a leírás CÍMKÉJE is az.
 *
 * ## ⚠⚠ DE A `memory` A NYILVÁNOS VÉGPONTON GYENGÉBB, MINT A BELÉPÉSNÉL
 *
 * Ezt ki kell mondani, mert ugyanaz a mód KÉT KÜLÖNBÖZŐ dolgot jelent:
 *
 *   • a belépési féknél a jelszó / a magic link egy MÁSODIK akadály — a fék gyengesége
 *     kényelmetlenség;
 *   • a nyilvános MCP-n **nincs második akadály** — ott a fék a védelem EGÉSZE.
 *
 * A per-példány számláló (hideg indítás nullázza, serverlessen N példány N számláló) tehát
 * ott nem „gyengébb védelem", hanem gyakorlatilag a védelem hiánya. A `describeThrottle`
 * ezért a nyilvános címkénél ERŐSEBBEN fogalmaz, és a route induláskor KIÍRJA.
 *
 * ## A modul eredeti szerződése (változatlan)
 *
 * ## ⚠⚠ A MÓD KIMONDOTT, mert egy néma fék rosszabb, mint semmi
 *
 * `STUDIO_LOGIN_THROTTLE` ∈ {`memory`, `platform`, `off`}. Elgépelt érték DOB — nem esik
 * vissza alapértelmezésre. Ugyanaz az elv, mint a tár backend-feloldásánál: a csendes
 * degradálás itt azt jelentené, hogy a fék bekapcsoltnak LÁTSZIK, és nem fékez.
 *
 * ### `memory` — ⚠ PER-PÉLDÁNY, tehát serverlessen GYENGE
 *
 * A számláló a folyamat memóriájában él. A Vercel-függvények vízszintesen skálázódnak,
 * tehát N példány N külön számlálót jelent, és a hideg indítás nullázza. Ez FEJLESZTŐI
 * és egy-példányos üzemre való.
 *
 * Ezt a modul ki is MONDJA (`describeThrottle`), hogy ne kerülhessen úgy produkcióba,
 * hogy közben védettnek hisszük.
 *
 * ### `platform` — a fék a platformon (WAF / rate limit szabály) él
 *
 * A modul ilyenkor NO-OP, és ezt vállaltan teszi: a duplikált fék két helyen két külön
 * küszöböt jelentene, és a szigorúbb véletlenszerűen nyerne.
 *
 * ### `off` — nincs fék, és ez KIMONDOTT választás
 *
 * Nem alapértelmezés, és nem a hiányzó konfiguráció következménye: külön be kell írni.
 */

export type ThrottleMode = 'memory' | 'platform' | 'off';

const MODES: readonly ThrottleMode[] = ['memory', 'platform', 'off'];

export type ThrottleConfig = {
  readonly mode: ThrottleMode;
  /** Engedélyezett kísérletek az ablakban. */
  readonly limit: number;
  /** Az ablak hossza másodpercben. */
  readonly windowSeconds: number;
};

export const DEFAULT_THROTTLE: ThrottleConfig = { mode: 'memory', limit: 5, windowSeconds: 300 };

/**
 * `STUDIO_LOGIN_THROTTLE` értelmezése. Alak: `mode` vagy `mode:limit:windowSeconds`.
 *
 * ⚠ A hiányzó érték az alapértelmezés (`memory`), a HIBÁS viszont DOB.
 */
export function parseThrottleConfig(
  raw: string | undefined,
  /**
   * A KÖRNYEZETI VÁLTOZÓ neve a hibaüzenethez.
   *
   * ⚠ Nem kozmetika: egy `PUBLIC_MCP_THROTTLE=memry` elgépelésre a `STUDIO_LOGIN_THROTTLE`-t
   * emlegető hiba a rossz helyre küldené az üzemeltetőt, és az elgépelés pont akkor derül
   * ki, amikor a legkevesebb ideje van keresgélni.
   */
  valtozoNev = 'STUDIO_LOGIN_THROTTLE',
): ThrottleConfig {
  const value = raw?.trim();
  if (value === undefined || value === '') return DEFAULT_THROTTLE;

  const [mode, limitRaw, windowRaw] = value.split(':');
  if (!MODES.includes(mode as ThrottleMode)) {
    throw new Error(
      `[studio] the ${valtozoNev} mode must be one of ${MODES.join(' | ')}, got: ${JSON.stringify(mode)}. ` +
        'A typo must NOT fall back to the default: the throttle would look on while not throttling.',
    );
  }

  const limit = limitRaw === undefined ? DEFAULT_THROTTLE.limit : Number(limitRaw);
  const windowSeconds = windowRaw === undefined ? DEFAULT_THROTTLE.windowSeconds : Number(windowRaw);
  if (!Number.isInteger(limit) || limit <= 0) throw new Error(`[studio] the throttle limit must be a positive integer, got: ${limitRaw}`);
  if (!Number.isInteger(windowSeconds) || windowSeconds <= 0) {
    throw new Error(`[studio] the throttle window must be a positive integer of seconds, got: ${windowRaw}`);
  }

  return { mode: mode as ThrottleMode, limit, windowSeconds };
}

/** Ember-olvasható állapot — az induláskori naplóba, hogy a mód LÁTSZÓDJON. */
/**
 * Hol fékez ez a példány. ⚠ A `nyilvanos` címke ERŐSEBBEN fogalmaz — l. a fejlécet:
 * ott nincs második akadály, tehát a per-példány számláló nem „gyengébb", hanem alig véd.
 */
export type ThrottleCimke = 'belepes' | 'nyilvanos';

export function describeThrottle(config: ThrottleConfig, cimke: ThrottleCimke = 'belepes'): string {
  const nev = cimke === 'nyilvanos' ? 'public MCP rate limit' : 'login throttle';
  switch (config.mode) {
    case 'memory':
      return cimke === 'nyilvanos'
        ? `⚠⚠ ${nev}: memory (${config.limit}/${config.windowSeconds}s) — PER-INSTANCE, so ` +
            'on serverless N instances mean N counters, and a cold start resets them. ⚠ The public ' +
            'endpoint has NO second barrier (no password, no sign-in), so this throttle is the ' +
            'ENTIRE protection — outside single-instance operation this is effectively no protection. ' +
            'Production needs `platform` (a WAF rule).'
        : `${nev}: memory (${config.limit}/${config.windowSeconds}s) — ` +
            '⚠ PER-INSTANCE: on serverless N instances mean N counters, and a cold start resets them. ' +
            'Meant for single-instance and development operation.';
    case 'platform':
      return `${nev}: platform — this module is a NO-OP, throttling lives on the platform (WAF).`;
    case 'off':
      return `⚠ ${nev}: OFF — explicitly turned off, not missing configuration.`;
  }
}

export type Throttle = {
  /** `true`, ha a kísérlet MEHET. A hívást is beleszámolja. */
  tryConsume(key: string, now?: Date): boolean;
};

export function createThrottle(config: ThrottleConfig): Throttle {
  if (config.mode !== 'memory') {
    return { tryConsume: () => true };
  }

  const hits = new Map<string, number[]>();

  return {
    tryConsume(key, now = new Date()) {
      const cutoff = now.getTime() - config.windowSeconds * 1000;
      const kept = (hits.get(key) ?? []).filter((t) => t > cutoff);

      if (kept.length >= config.limit) {
        // ⚠ A BLOKKOLT kísérletet NEM számoljuk bele. Különben egy folyamatos támadás
        // örökre nyitva tartaná az ablakot, és a jogos felhasználó sosem jutna vissza.
        hits.set(key, kept);
        return false;
      }

      kept.push(now.getTime());
      hits.set(key, kept);
      return true;
    },
  };
}
