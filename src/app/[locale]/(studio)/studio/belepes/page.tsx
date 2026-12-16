import { redirect } from 'next/navigation';

import SignInSentTo from '@/components/studio/sign-in-sent-to';
import SignInContinue from '@/components/studio/sign-in-continue';
import SignInSubmit from '@/components/studio/sign-in-submit';
import StudioHatter from '@/components/studio/studio-hatter';
import { belepesHibaKod } from '@/lib/studio/belepes-hiba';
import { MAGIC_LINK_TTL_SECONDS } from '@/lib/studio/login';
import { parseMailMode } from '@/lib/studio/mail';
import { lifetimeMinutes, signedInLanding, signInNotice } from '@/lib/studio/sign-in-feedback';
import { currentSubject } from '@/lib/studio/server';
import { biztonsagosVisszaut } from '@/lib/studio/visszaut';
import { resolveCopy } from '@/lib/copy-resolver';

import { jelszavasBelepesAction, kodosBelepesAction } from './actions';
import { vonalSzoveg } from '@/lib/studio/sajat-vonal';
import { studioUiLang } from '@/lib/studio/ui-lang-server';
import { azonossag } from '@/tenant/identity';

/**
 * BELÉPÉS — `studio-ui` 1.1; `studio-editor-identity` 4.2; `studio-mcp-surface` 1.5.
 *
 * ## Két dolgot csinál, és a második nem látszik
 *
 * 1. Belépett szerkesztőt továbbenged.
 * 2. ⚠ Ha `?token=` érkezik, TOVÁBBIRÁNYÍT a beváltó route-ra. A `login.ts` a magic linket
 *    erre a LAPRA építi, a munkamenet-sütit viszont csak Route Handler tudja beállítani —
 *    egy szerver-komponens renderelés közben nem. A hop ára kisebb, mint az archivált
 *    URL-alak megváltoztatása.
 *
 * ## ⚠ A hibaüzenet egyetlen kód, szándékosan
 *
 * Lejárt, elgépelt, visszavont és azóta léptetett `tokenVersion` mind ugyanazt adja. A
 * megkülönböztetés a naplóba való: a szerkesztőnek úgyis ugyanaz a teendője, a támadónak
 * viszont információ. A jelszavas ágon ugyanígy: a `nincs-belepes` NÉGY okot fed.
 *
 * ## Két belépési út, két űrlap — `studio-password-login` 3.2
 *
 * A jelszavas űrlap a magic link MELLÉ került, nem helyette: a magic link sorsa külön
 * tulajdonosi döntés. A két űrlap szándékosan KÜLÖN `<form>`: más a céljuk (server action
 * kontra API route), és egy közös űrlapban az egyik gomb a másik mezőit is elküldené.
 * ⚠ Egyik sem kíván kliens-JavaScriptet: a gomb visszajelzése (`SignInSubmit`) csak ráépül.
 *
 * ## The code form and the landing hop — `studio-sign-in-code` D2, D3
 *
 * A third form signs in with the address and the code from the sign-in mail, for a link that opened in another browser.
 * The link route and the code action land here with `hiba=session-not-kept&vissza=…`: a browser that kept the session
 * goes straight on to the whitelisted `vissza`, one that did not sees the message, never a silent loop.
 *
 * ## Feedback on every path (`sign-in-feedback.ts`)
 *
 * Each button shows a pending state the moment it is pressed (`SignInSubmit`): signing in, sending the link, checking
 * the code. One notice sits above the forms: an error with its way out, "link sent" (the address typed in this tab,
 * the spam folder, how long the link and the code are valid), or "sign in again" when a Studio page or the connector
 * sent the person here with a return path, which is also what an expired session looks like.
 */

export default async function StudioLogin({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; hiba?: string; kuldve?: string; vissza?: string }>;
}) {
  const { token, hiba, kuldve, vissza } = await searchParams;
  const subject = await currentSubject();
  // ⚠ A signed-in browser goes on to the WHITELISTED return path (`studio-sign-in-code` D2), else to `/studio/`.
  if (subject !== null) {
    const target = biztonsagosVisszaut(vissza) ?? '/studio/';
    if (signedInLanding(hiba) === 'redirect') redirect(target);
    // The link route's landing hop: say so at once; the Studio behind it can take seconds to render.
    const uiLang = await studioUiLang();
    return (
      <StudioHatter>
        <main id={`studio-signin-${azonossag.id}`} className="mx-auto max-w-md">
          <h1 className="text-2xl font-semibold text-neutral-100">{resolveCopy('studio.signIn.title', {}, uiLang)}</h1>
          <SignInContinue
            href={target}
            text={resolveCopy('studio.signIn.continuing.text', {}, uiLang)}
            linkText={resolveCopy('studio.signIn.continuing.link', {}, uiLang)}
          />
        </main>
      </StudioHatter>
    );
  }

  if (typeof token === 'string' && token !== '') {
    redirect(`/api/studio/belepes/valto/?token=${encodeURIComponent(token)}`);
  }

  // ⚠ CSAK a zárt halmaz SAJÁT kulcsa — a lap sosem ír ki a query stringből kapott szöveget.
  // `studio-i18n-en` 2.2: a saját kód a `studio.signIn.error.*` kulcsra tér át, amit a lap a
  // UI-nyelven mond ki; minden más (mcp.instructions, __proto__, toString) `undefined`.
  const lang = await studioUiLang();
  const hibaSzoveg = belepesHibaKod(hiba);
  const visszaut = biztonsagosVisszaut(vissza);
  const notice = signInNotice({ hasError: hibaSzoveg !== undefined, linkSent: kuldve !== undefined, returnPath: visszaut });
  const minutes = lifetimeMinutes(MAGIC_LINK_TTL_SECONDS);
  const mailEnabled = parseMailMode(process.env.STUDIO_MAIL) !== 'off';

  return (
    // `id` names this tenant's sign-in page (from the code-fixed tenant id, never an env value), so an
    // owner-approved test sign-in (devauth) can tell it from another tenant's page before it sets anything.
    <StudioHatter><main id={`studio-signin-${azonossag.id}`} className="mx-auto max-w-md">
      <h1 className="text-2xl font-semibold text-neutral-100">{resolveCopy('studio.signIn.title', {}, lang)}</h1>

      {notice === 'error' && hibaSzoveg !== undefined && (
        // ⚠ A hibajel NEM piros: a piros a márkaszín. A figyelmeztetés `#FBBF24`.
        <p role="alert" className="mt-4 rounded border border-amber-400 px-3 py-2 text-sm text-amber-300">
          {resolveCopy(hibaSzoveg, {}, lang)}
        </p>
      )}

      {notice === 'link-sent' && (
        <p role="status" className="mt-4 rounded border border-neutral-700 px-3 py-2 text-sm text-neutral-300">
          {resolveCopy('studio.signIn.linkSent', { minutes }, lang)}
          <SignInSentTo label={resolveCopy('studio.signIn.sentToLabel', {}, lang)} />
        </p>
      )}

      {notice === 'sign-in-again' && (
        <p role="status" className="mt-4 rounded border border-neutral-700 px-3 py-2 text-sm text-neutral-300">
          {resolveCopy('studio.signIn.signInAgain', {}, lang)}
        </p>
      )}

      <form action={jelszavasBelepesAction} className="mt-6 space-y-3">
        {visszaut !== null && <input type="hidden" name="vissza" value={visszaut} />}
        <label htmlFor="jelszavas-email" className="block text-sm text-neutral-300">
          {resolveCopy('studio.signIn.emailLabel', {}, lang)}
        </label>
        <input
          id="jelszavas-email"
          name="email"
          type="email"
          required
          autoComplete="username"
          className="w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm"
        />
        <label htmlFor="jelszo" className="block text-sm text-neutral-300">
          {resolveCopy('studio.signIn.passwordLabel', {}, lang)}
        </label>
        <input
          id="jelszo"
          name="jelszo"
          type="password"
          required
          autoComplete="current-password"
          className="w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm"
        />
        <SignInSubmit
          label={resolveCopy('studio.signIn.signIn', {}, lang)}
          pendingLabel={resolveCopy('studio.signIn.pending.password', {}, lang)}
          slowLabel={resolveCopy('studio.signIn.pending.slow', {}, lang)}
        />
      </form>

      {mailEnabled && (
        <>
          <p className="mt-8 text-sm text-neutral-500">{resolveCopy('studio.signIn.magicLinkIntro', {}, lang)}</p>

          <form action="/api/studio/belepes/" method="post" className="mt-3 space-y-3">
            {/* ⚠ A visszaút MÁR ITT átmegy a fehérlistán, és a POST route MÉG EGYSZER ellenőrzi.
                Enélkül az OAuth-folyamat elveszne a belépés közben, és a konnektor ok nélkül
                állna meg. A szabad `vissza` paraméter maga volna nyitott átirányítás. */}
            {visszaut !== null && <input type="hidden" name="vissza" value={visszaut} />}
            <label htmlFor="email" className="block text-sm text-neutral-300">
              {resolveCopy('studio.signIn.emailLabel', {}, lang)}
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              className="w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm"
            />
            <SignInSubmit
              label={resolveCopy('studio.signIn.requestLink', {}, lang)}
              pendingLabel={resolveCopy('studio.signIn.pending.link', {}, lang)}
              nativePost
              rememberAddress
            />
          </form>

          <p className="mt-8 text-sm text-neutral-500">{resolveCopy('studio.signIn.codeIntro', {}, lang)}</p>

          <form action={kodosBelepesAction} className="mt-3 space-y-3">
            {visszaut !== null && <input type="hidden" name="vissza" value={visszaut} />}
            <label htmlFor="kod-email" className="block text-sm text-neutral-300">
              {resolveCopy('studio.signIn.emailLabel', {}, lang)}
            </label>
            <input
              id="kod-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              className="w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm"
            />
            <label htmlFor="kod" className="block text-sm text-neutral-300">
              {resolveCopy('studio.signIn.codeLabel', {}, lang)}
            </label>
            <input
              id="kod"
              name="kod"
              type="text"
              required
              inputMode="text"
              autoComplete="one-time-code"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={12}
              placeholder="XXXX-XXXX"
              className="w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 font-mono text-sm tracking-widest"
            />
            <SignInSubmit
              label={resolveCopy('studio.signIn.signInWithCode', {}, lang)}
              pendingLabel={resolveCopy('studio.signIn.pending.code', {}, lang)}
              slowLabel={resolveCopy('studio.signIn.pending.slow', {}, lang)}
            />
          </form>
        </>
      )}

      <p className="mt-6 text-sm text-neutral-500">
        {vonalSzoveg(resolveCopy('studio.signIn.passwordOperatorLine', {}, lang), 'loginOwn', undefined, lang)}
        {mailEnabled ? ` ${resolveCopy('studio.signIn.magicLinkNote', {}, lang)}` : ''}
      </p>
    </main></StudioHatter>
  );
}
