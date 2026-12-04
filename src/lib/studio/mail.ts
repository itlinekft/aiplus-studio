/**
 * A MAGIC LINK KIKÜLDÉSE — `studio-mcp-surface` 1.5.
 *
 * ## ⚠⚠ A MÓD KIMONDOTT, mert egy néma levélküldő rosszabb, mint semmi
 *
 * `STUDIO_MAIL` ∈ {`console`, `off`}. Elgépelt érték DOB — nem esik vissza
 * alapértelmezésre. Ugyanaz az elv, mint a `login-throttle.ts`-nél és a
 * `backend-resolve.ts`-nél: a csendesen degradált beállítás BEKAPCSOLTNAK LÁTSZIK, és
 * itt az a látszat azt jelentené, hogy a szerkesztő hiába várja a levelet.
 *
 * ## Miért nincs VALÓDI levélküldő — mérve, nem feltételezve
 *
 * ⚠ Mérve 2026-09-24: sem ebben a repóban, sem a referenciában NINCS levélküldés —
 * se `nodemailer`, se `resend`, se SMTP, semmilyen alakban. Tehát nem arról van szó, hogy
 * a meglévő küldőt nem kötöttük be: nincs mit bekötni.
 *
 * Egy valódi szolgáltató FÜGGŐSÉGET és HITELESÍTŐ ADATOT hoz, és azt melyik szolgáltató
 * legyen, tulajdonosi döntés — nem az a fajta, amit egy implementáció mellékesen eldönt.
 * Amíg nincs döntés, a `console` mód HASZNÁLHATÓ állapotot ad: a link a szerver naplójába
 * megy, és egy telepített példányon (Vercel függvény-napló) az üzemeltető kiolvassa.
 *
 * ⚠⚠ **A `console` NEM alkalmas többfelhasználós üzemre**, és ezt a `describeMail`
 * ki is mondja: aki a naplót látja, MINDEN kiküldött belépési linket lát. Egy admin ezzel
 * bármelyik szerkesztő nevében beléphet. Ez fejlesztői és egy-üzemeltetős állapot.
 *
 * ## `resend` — the real sender (studio-mailer, chain review F11)
 *
 * The provider was already chosen for the provisioner (hosted-tenants D19: Resend, EU region), so
 * the Studio uses the same one, over plain `fetch`, with no new dependency. The key and the sender
 * come from `STUDIO_RESEND_KEY` and `STUDIO_MAIL_FROM`; a missing one stops the config read, so a
 * Studio never looks like it sends while it does not. Neither the address nor the link is logged,
 * and a failed send is logged with its status only: the caller still gets the same answer
 * (enumeration), the operator sees the failure.
 */

import { resolveCopy, type CopyVars } from '../copy-resolver.ts';
import type { StudioUiLang } from './ui-lang.ts';

export type MailMode = 'console' | 'off' | 'resend';

const MODES: readonly MailMode[] = ['console', 'off', 'resend'];

/** The `resend` mode's settings. The key is a secret: it never reaches a log line or an error. */
export type ResendConfig = { readonly key: string; readonly from: string };

/** ⚠ Nincs alapértelmezés a hiányzó értékre sem: a levélküldés KIMONDOTT állapot. */
export const DEFAULT_MAIL_MODE: MailMode = 'off';

export function parseMailMode(raw: string | undefined): MailMode {
  const value = raw?.trim();
  if (value === undefined || value === '') return DEFAULT_MAIL_MODE;
  if (!MODES.includes(value as MailMode)) {
    throw new Error(
      `[studio/mail] STUDIO_MAIL must be one of ${MODES.join(' | ')}, got: ${JSON.stringify(value)}. ` +
        'A typo must NOT fall back to the default: sending would look switched on, ' +
        'and the editor would wait for the mail in vain.',
    );
  }
  return value as MailMode;
}

/**
 * The `resend` mode's key and sender. `null` for the other modes. A missing value in `resend` mode
 * throws, naming the variable to set: a Studio without them would answer every sign-in request and
 * send nothing.
 */
export function parseResendConfig(mode: MailMode, env: Readonly<Record<string, string | undefined>>): ResendConfig | null {
  if (mode !== 'resend') return null;
  const key = env.STUDIO_RESEND_KEY?.trim();
  const from = env.STUDIO_MAIL_FROM?.trim();
  const hianyzik = [key ? null : 'STUDIO_RESEND_KEY', from ? null : 'STUDIO_MAIL_FROM'].filter(Boolean);
  if (hianyzik.length) {
    throw new Error(
      `[studio/mail] STUDIO_MAIL=resend is missing: ${hianyzik.join(', ')}. ` +
        'Set it in the Vercel env (Preview, dev branch), or switch to `off`.',
    );
  }
  return { key: key!, from: from! };
}

/** Ember-olvasható állapot — az indulási naplóba, hogy a mód LÁTSZÓDJON. */
export function describeMail(mode: MailMode): string {
  switch (mode) {
    case 'console':
      return (
        '[studio/mail] mode: console — the sign-in link goes to the SERVER LOG. ' +
        '⚠⚠ Whoever sees the log sees EVERY editor\'s sign-in link, so can sign in as ' +
        'any of them. A development and single-operator state, not a multi-user one.'
      );
    case 'off':
      return (
        '[studio/mail] mode: OFF — NO magic link goes out. The request still gives ' +
        'the same answer (against enumeration), so the editor waits in vain. ' +
        '⚠ This is an EXPLICIT choice, not missing configuration.'
      );
    case 'resend':
      return '[studio/mail] mode: resend — the sign-in link goes out by mail; neither the address nor the link is logged.';
  }
}

/** Escapes text for an HTML body or attribute. */
function htmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * The sign-in mail in `lang` (`studio-editor-ui-lang` D5). The copy is `studio.signInMail.*` in the Studio catalogue;
 * the Hungarian mail is byte for byte the one before the catalogue. Exported for the AI-tone check and the tests.
 */
export function belepesiLevel(
  url: string,
  ttlPerc: number,
  lang: StudioUiLang,
  code?: string,
): { targy: string; szoveg: string; html: string } {
  const t = (key: string, vars?: CopyVars) => resolveCopy(`studio.signInMail.${key}`, vars ?? {}, lang);
  const greeting = t('greeting');
  const line = t('line');
  const closing = `${t('validity', { minutes: ttlPerc })} ${t('ignore')}`;
  // `studio-sign-in-code` D3: the code on a line of its own, so it is easy to copy; without a code the mail is the
  // one before the code, byte for byte.
  const kodSzoveg = code === undefined ? '' : `${t('codeLine')}\n${code}\n${t('codeValidity', { minutes: ttlPerc })}\n\n`;
  const kodHtml =
    code === undefined
      ? ''
      : `<p>${htmlEscape(t('codeLine'))}<br><strong style="font-size:1.25em;letter-spacing:0.1em">${htmlEscape(code)}</strong><br>` +
        `${htmlEscape(t('codeValidity', { minutes: ttlPerc }))}</p>`;
  const szoveg = `${greeting}\n\n${line}\n${url}\n\n${kodSzoveg}${closing}\n`;
  const html =
    `<p>${htmlEscape(greeting)}</p><p>${htmlEscape(line)}<br><a href="${htmlEscape(url)}">${htmlEscape(t('linkText'))}</a></p>` +
    `${kodHtml}<p>${htmlEscape(closing)}</p>`;
  return { targy: t('subject'), szoveg, html };
}

/**
 * Sends the sign-in mail in `lang`, the editor's stored language (D5), with the sign-in code beside the link
 * (`studio-sign-in-code` D3). ⚠ The code is a credential: no branch logs it.
 */
export type MailSender = (to: string, url: string, lang: StudioUiLang, code: string) => Promise<void>;

/** One message for Resend. `reply_to` only when the caller has a checked address. */
export type ResendUzenet = {
  readonly to: readonly string[];
  readonly subject: string;
  readonly text: string;
  readonly html?: string;
  readonly replyTo?: string;
};

/** The transport's answer. Never carries the key, the recipient or the body: a caller may log it as is. */
export type ResendEredmeny =
  | { readonly ok: true; readonly id: string }
  | { readonly ok: false; readonly hiba: 'http'; readonly status: number; readonly nev?: string }
  | { readonly ok: false; readonly hiba: 'elerhetetlen'; readonly nev?: string };

/**
 * The shared Resend transport (`first-tenant-fixes` D3): the sign-in mail and the site's contact form send
 * through it — one timeout, one error mapping. The idempotency key is the caller's (a hash, never content).
 */
export async function resendKuld(
  cfg: ResendConfig,
  u: ResendUzenet,
  idempotencia: string,
  fetchFn: typeof fetch = fetch,
): Promise<ResendEredmeny> {
  try {
    const v = await fetchFn('https://api.resend.com/emails', {
      method: 'POST',
      // a hung provider must not keep the function alive indefinitely
      signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencia },
      body: JSON.stringify({
        from: cfg.from,
        to: u.to,
        subject: u.subject,
        text: u.text,
        ...(u.html ? { html: u.html } : {}),
        ...(u.replyTo ? { reply_to: u.replyTo } : {}),
      }),
    });
    if (!v.ok) {
      const t = (await v.json().catch(() => ({}))) as { name?: unknown };
      return { ok: false, hiba: 'http', status: v.status, ...(typeof t.name === 'string' ? { nev: t.name.slice(0, 60) } : {}) };
    }
    const r = (await v.json().catch(() => ({}))) as { id?: unknown };
    return { ok: true, id: typeof r.id === 'string' ? r.id.slice(0, 64) : '?' };
  } catch (e) {
    return { ok: false, hiba: 'elerhetetlen', nev: e instanceof Error ? e.name : 'hiba' };
  }
}

/**
 * A `LoginDeps.sendMagicLink` megvalósítása.
 *
 * ⚠ A `console` ág a CÍMET is kiírja, mert e nélkül a napló használhatatlan volna (nem
 * tudnád, melyik link kié). Ez tudatos ár: a napló így személyes adatot tartalmaz, és
 * ezért nem való produkciós, többfelhasználós üzembe — l. a `describeMail` figyelmeztetését.
 */
export function createMailSender(
  mode: MailMode,
  log: (line: string) => void = console.warn,
  resend: ResendConfig | null = null,
  opts: { readonly ttlPerc?: number; readonly fetchFn?: typeof fetch; readonly info?: (line: string) => void } = {},
): MailSender {
  // A sent mail is routine: it goes to `info` when the caller gives one; failures stay on `log` (warn).
  const info = opts.info ?? log;
  if (mode === 'resend') {
    if (resend === null) throw new Error('[studio/mail] resend mode has no configuration (parseResendConfig)');
    const fetchFn = opts.fetchFn ?? fetch;
    const ttlPerc = opts.ttlPerc ?? 10;
    return async (to, url, lang, code) => {
      const l = belepesiLevel(url, ttlPerc, lang, code);
      // The idempotency key is a hash of the link, never the link: a retried request sends one mail.
      const { createHash } = await import('node:crypto');
      const azonossag = `studio-belepes-${createHash('sha256').update(url).digest('hex').slice(0, 32)}`;
      const e = await resendKuld(resend, { to: [to], subject: l.targy, text: l.szoveg, html: l.html }, azonossag, fetchFn);
      if (e.ok) info(`[studio/mail] sign-in mail sent (Resend ${e.id})`);
      else if (e.hiba === 'http') log(`[studio/mail] ⚠ a belépési levél NEM ment ki — Resend HTTP ${e.status}${e.nev ? ` ${e.nev}` : ''}`);
      else log(`[studio/mail] ⚠ a belépési levél NEM ment ki — a Resend nem érhető el (${e.nev ?? 'hiba'})`);
    };
  }
  if (mode === 'off') {
    return async () => {
      // ⚠ NEM néma: a hívó nem tudja meg (enumeráció ellen azonos válasz kell), de az
      // üzemeltető igen. Egy `return` magában pont a keresett hibát rejtené el.
      log('[studio/mail] ⚠ magic link NEM ment ki — a STUDIO_MAIL módja `off`.');
    };
  }

  // ⚠ The console mode logs the link (the operator's tool) but never the code (`studio-sign-in-code` D3).
  return async (to, url, lang) => {
    log(`[studio/mail] ⚠ belépési link (console mód) — cím: ${to} · lang: ${lang} · link: ${url}`);
  };
}
