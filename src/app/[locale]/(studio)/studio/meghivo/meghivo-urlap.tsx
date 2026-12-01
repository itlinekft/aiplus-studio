'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';

import { MEGHIVO_HIBAK, MEGHIVO_KEZDO_ALLAPOT } from '@/lib/studio/meghivo-hiba';

import { meghivoBevaltasAction } from './actions';

/**
 * A MEGHÍVÓ ŰRLAPJA — `hosted-tenants` D20, 6.4b.
 *
 * ⚠⚠ A hiba ACTION-ÁLLAPOT, nem átirányítás: a token így a POST után sem kerül URL-be, és a
 * rejtett mezőben marad, hogy a meghívott újra próbálhassa. A `useActionState` JS nélkül is
 * működik (progresszív javítás).
 *
 * ⚠ A hibaüzenet a lap fenntartott sávjában LEBEG (`absolute`, a `main` `pt-14`-je fölött):
 * a megjelenése nem mozdítja a mezőket és a gombot.
 */
export default function MeghivoUrlap({
  token,
  email,
  minHossz,
}: {
  token: string;
  email: string;
  minHossz: number;
}) {
  const [allapot, action, folyamatban] = useActionState(meghivoBevaltasAction, MEGHIVO_KEZDO_ALLAPOT);
  const t = useTranslations();

  // ⚠ Meghívó-kudarc (pl. közben felhasználták): az általános válasz, űrlap nélkül.
  if (allapot.hiba === 'ervenytelen') {
    return (
      <p role="alert" className="rounded border border-amber-400 px-3 py-2 text-sm text-amber-300">
        {t(MEGHIVO_HIBAK.ervenytelen)}
      </p>
    );
  }

  return (
    <>
      {allapot.hiba !== null && (
        // ⚠ A hibajel NEM piros: a piros a márkaszín. A figyelmeztetés `#FBBF24`.
        <p role="alert" className="absolute inset-x-0 top-0 rounded border border-amber-400 px-3 py-2 text-sm text-amber-300">
          {t(MEGHIVO_HIBAK[allapot.hiba])}
        </p>
      )}
      <form action={action} className="mt-6 space-y-3">
        <input type="hidden" name="token" value={token} />
        <label htmlFor="meghivo-email" className="block text-sm text-neutral-300">
          {t('studio.invite.emailLabel')}
        </label>
        <input
          id="meghivo-email"
          type="email"
          value={email}
          readOnly
          autoComplete="username"
          className="w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-400"
        />
        <label htmlFor="jelszo" className="block text-sm text-neutral-300">
          {t('studio.invite.newPasswordLabel')}
        </label>
        <input
          id="jelszo"
          name="jelszo"
          type="password"
          required
          minLength={minHossz}
          autoComplete="new-password"
          className="w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm"
        />
        <label htmlFor="jelszo-ujra" className="block text-sm text-neutral-300">
          {t('studio.invite.newPasswordAgainLabel')}
        </label>
        <input
          id="jelszo-ujra"
          name="jelszoUjra"
          type="password"
          required
          minLength={minHossz}
          autoComplete="new-password"
          className="w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={folyamatban}
          className="rounded bg-neutral-100 px-4 py-2 text-sm font-medium text-neutral-900"
        >
          {t('studio.invite.submit')}
        </button>
      </form>
    </>
  );
}
