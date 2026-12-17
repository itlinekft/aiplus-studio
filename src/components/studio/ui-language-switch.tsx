'use client';

/**
 * The Studio's language switch (Magyar / English) — `studio-i18n-en` D1.
 *
 * It writes the per-browser cookie and calls `router.refresh()`: the server-rendered strings change, while the client
 * tree, the editor's unsaved state and the registered door (`window.itStudio`) stay. No reload, no navigation.
 * `StudioHatter` mounts it in its own row on every Studio page, with or without a theme, so it shows in the agent view
 * the Cowork pane shows, in the full view and on the sign-in and invite pages.
 */
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';

import { storeOwnUiLangAction } from '@/app/[locale]/(studio)/studio/ui-lang-actions';
import { STUDIO_UI_LANGS, uiLangCookieLine, type StudioUiLang } from '@/lib/studio/ui-lang';

export default function UiLanguageSwitch({ current }: { current: StudioUiLang }) {
  const t = useTranslations('studio.uiLanguage');
  const router = useRouter();
  const [lang, setLang] = useState<StudioUiLang>(current);
  const [notSaved, setNotSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  // Only the latest click's answer may set the note: an earlier action can answer after a later click.
  const latest = useRef(0);

  const choose = (next: StudioUiLang) => {
    if (next === lang) return;
    document.cookie = uiLangCookieLine(next);
    setLang(next);
    setNotSaved(false);
    startTransition(() => router.refresh());
    // Fail-open: the cookie already changed the language; the account side only adds a note when it was not stored.
    const call = (latest.current += 1);
    void storeOwnUiLangAction(next)
      .then((r) => { if (call === latest.current) setNotSaved(!r.ok); })
      .catch(() => { if (call === latest.current) setNotSaved(true); });
  };

  return (
    <>
    <div role="group" aria-label={t('label')} data-ui-lang-switch={lang} data-pending={pending ? '' : undefined} className="inline-flex h-7 overflow-hidden rounded-md border border-neutral-800 text-xs">
      {STUDIO_UI_LANGS.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          data-ui-lang={l}
          aria-pressed={l === lang}
          onClick={() => choose(l)}
          className={
            l === lang
              ? 'bg-neutral-800 px-2 font-semibold text-neutral-100'
              : 'px-2 text-neutral-400 hover:text-neutral-100'
          }
        >
          {t(l)}
        </button>
      ))}
    </div>
    {notSaved ? <span role="status" className="ml-2 text-xs text-neutral-400">{t('notSaved')}</span> : null}
    </>
  );
}
