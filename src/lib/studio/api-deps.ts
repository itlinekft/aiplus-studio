/**
 * A PRODUKCIÓS `AuthDeps` — `studio-mcp-surface` 1.2.
 *
 * ## Miért külön modul, és miért NEM a route-ban
 *
 * Az `api-auth.ts` szándékosan injektálva kapja a függőségeit, hogy a selftest hálózat és
 * titok nélkül mérhesse a döntési fát. Ez a modul a másik fele: itt, EGY helyen dől el,
 * mit jelentenek a `STUDIO_*` változók. Ha minden route maga olvasná a `process.env`-et,
 * a „melyik belépő aktív" kérdésre route-onként más válasz születhetne — és a különbség
 * csak éles üzemben derülne ki.
 *
 * ## ⚠⚠ AMI ITT DOB, AZ EGY MÉRT NÉMA HIBÁT ELŐZ MEG
 *
 * A `resolveSubject` gép-token ága így szól:
 *
 *     if (deps.machineToken !== undefined && deps.machineToken !== '' && deps.machineEditorId !== undefined)
 *
 * Tehát ha a `STUDIO_WRITE_TOKEN` be van állítva, de az alanya NINCS, az ág **némán
 * kimarad**. A token ettől nem lesz érvénytelen — továbbmegy az agent-titok ágra, ott
 * egyetlen szerkesztő titkára sem illeszkedik, és a hívó azt a hibát kapja, hogy
 * „egyetlen belépő sem ismerte fel". Az üzemeltető közben azt hiszi, a gép-token be van
 * kapcsolva.
 *
 * Ez pontosan az a fajta hiba, amit ez a projekt máshol is kiveszít a rendszerből: a
 * `login-throttle.ts` elgépelt módra DOB, a `backend-resolve.ts` ismeretlen backendre DOB.
 * Ugyanaz az elv: **a némán degradált beállítás bekapcsoltnak LÁTSZIK.**
 *
 * ## Ami NEM dob: a hiányzó OAuth-titok
 *
 * Az OAuth nélkül a Studio működik — a szerkesztő sütivel belép. Az OAuth a GÉP ajtaja, és
 * hogy nincs bekapcsolva, az legitim állapot. ⚠ De nem NÉMA állapot: a `describeStudioAuth`
 * kimondja, és az indulási naplóba való.
 */
import type { AuthDeps } from './api-auth.ts';
import type { EditorStore } from './editors/store.ts';
import { readSessionCookie } from './session.ts';
import { verifyAccessToken } from './oauth.ts';

export type StudioAuthConfig = {
  readonly sessionSecret: string;
  /** `null` ⇒ az OAuth-belépő NINCS bekapcsolva. Legitim, de kimondott. */
  readonly oauthSigningSecret: string | null;
  /** `null` ⇒ a gép-token belépő NINCS bekapcsolva. A kettő EGYÜTT mozog. */
  readonly machineToken: string | null;
  readonly machineEditorId: string | null;
};

function tisztitott(value: string | undefined): string | null {
  const v = value?.trim();
  return v === undefined || v === '' ? null : v;
}

/**
 * A `STUDIO_*` változók értelmezése.
 *
 * ⚠ A `STUDIO_SESSION_SECRET` hiánya itt is DOB, noha a `gate.ts` már 503-at ad rá. A
 * kettő nem ugyanaz: a kapu a FELÜLET-fát védi, ez a modul az API-t építi. Egy olyan
 * telepítés, ahol a kapu 503-at ad, de az API-deps csendben felépül, később pont a
 * legrosszabb helyen borulna.
 */
export type StudioEnv = Readonly<Record<string, string | undefined>>;

/**
 * ⚠ `StudioEnv`, nem `NodeJS.ProcessEnv`. A `ProcessEnv` kötelezővé teszi az `NODE_ENV`-et,
 * tehát a selftest nem adhatna át egy CSUPASZ környezetet — pont azt, amiben a hiányzó
 * változók viselkedését mérni kell. Ez a modul csak olvas, és csak `STUDIO_*`-ot.
 */
export function readStudioAuthConfig(env: StudioEnv = process.env): StudioAuthConfig {
  const sessionSecret = tisztitott(env.STUDIO_SESSION_SECRET);
  if (sessionSecret === null) {
    throw new Error(
      '[studio/api] STUDIO_SESSION_SECRET is missing — sessions cannot be verified. ' +
        'Without it every cookie would be invalid and the Studio would look signed out.',
    );
  }

  const machineToken = tisztitott(env.STUDIO_WRITE_TOKEN);
  const machineEditorId = tisztitott(env.STUDIO_WRITE_EDITOR_ID);

  // ⚠⚠ A KETTŐ EGYÜTT MOZOG. L. a fejlécet: a fél konfiguráció némán kikapcsol.
  if (machineToken !== null && machineEditorId === null) {
    throw new Error(
      '[studio/api] STUDIO_WRITE_TOKEN is set but STUDIO_WRITE_EDITOR_ID is not. ' +
        'The machine-token branch would be silently skipped, and the caller would get the ' +
        '"no sign-in path recognised it" error — while the token is correct. ' +
        "Set the subject's editor id.",
    );
  }
  if (machineEditorId !== null && machineToken === null) {
    throw new Error(
      '[studio/api] STUDIO_WRITE_EDITOR_ID is set but STUDIO_WRITE_TOKEN is not. ' +
        'This is a dead setting: a subject without a way in. Either set the token or remove this one too.',
    );
  }

  return {
    sessionSecret,
    oauthSigningSecret: tisztitott(env.STUDIO_OAUTH_SIGNING_SECRET),
    machineToken,
    machineEditorId,
  };
}

/** Ember-olvasható állapot — az indulási naplóba, hogy a belépők LÁTSZÓDJANAK. */
export function describeStudioAuth(config: StudioAuthConfig): string {
  const belepok = [
    'session (cookie)',
    config.oauthSigningSecret === null ? '⚠ OAuth: off' : 'OAuth: on',
    config.machineToken === null ? '⚠ machine token: off' : `machine token: on (subject: ${config.machineEditorId})`,
    'agent secret: on (per editor, from the store)',
  ];
  return `[studio/api] auth paths — ${belepok.join(' · ')}`;
}

/**
 * A `resolveSubject`/`requireStudioGate` produkciós függőségei.
 *
 * ⚠ A `verifyOAuth` CSAK akkor kerül bele, ha van titok. Az `api-auth.ts` az
 * `undefined`-et úgy érti, hogy „nincs OAuth-ág" — nem úgy, hogy „minden token rossz".
 * A különbség a hibaüzenetben látszik, és a hibaüzenet az, amiből az üzemeltető tájékozódik.
 */
export function studioAuthDeps(config: StudioAuthConfig, editors: EditorStore): AuthDeps {
  const oauthSecret = config.oauthSigningSecret;

  return {
    editors,
    readSession: (request) => readSessionCookie(request, config.sessionSecret),
    ...(oauthSecret === null
      ? {}
      : {
          verifyOAuth: async (token: string) => {
            const claims = await verifyAccessToken(token, oauthSecret);
            return claims === null
              ? null
              : {
                  editorId: claims.editorId,
                  tokenVersion: claims.tokenVersion,
                  expiresAt: claims.expiresAt,
                };
          },
        }),
    ...(config.machineToken === null
      ? {}
      : { machineToken: config.machineToken, machineEditorId: config.machineEditorId ?? undefined }),
  };
}
