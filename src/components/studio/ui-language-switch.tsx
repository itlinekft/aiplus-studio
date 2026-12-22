'use client';

/**
 * The Studio's language switch (Magyar / English) — `studio-i18n-en` D1.
 *
 * It writes the per-browser cookie and calls `router.refresh()`: the server-rendered strings change, while the client
 * tree, the editor's unsaved state and the registered door (`window.itStudio`) stay. No reload, no navigation.
 * `StudioHatter` mounts it in its own row on every Studio page, with or without a theme, so it shows in the agent view
 * the Cowork pane shows, in the full view and on the sign-in and invite pages.
 *
 * The account write is a plain same-origin request beside the refresh: it stays out of the router's queue, so the new
 * labels do not wait for it, and `keepalive` carries it over a navigation.
 *
 * The press is answered at once by one status region before the buttons (it grows leftward, so they do not move):
 * switching, then done, or did not complete, or not saved. Its texts come in the `copy` prop, in both languages,
 * because the client provider holds only the old language until the refresh lands.
 *
 * A pending press survives a page load in the same tab, and its last pick is re-sent after the old write
 * (`ui-lang-pending.ts`).
 */
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';

import { STUDIO_UI_LANGS, uiLangCookieLine, type StudioUiLang } from '@/lib/studio/ui-lang';
import {
  clearPendingSwitch,
  keepPendingSwitch,
  markWriteEnded,
  markWriteStarted,
  resendDelay,
  takePendingSwitch,
} from '@/lib/studio/ui-lang-pending';
import type { UiLangStoreReply } from '@/lib/studio/ui-lang-store';
import { createUiLangSync, type UiLangSync } from '@/lib/studio/ui-lang-sync';

import { Porgo } from './toltes-jelzo';

export type UiLangSwitchCopy = Record<
  StudioUiLang,
  {
    readonly switching: string;
    readonly switched: string;
    readonly notSaved: string;
    readonly didNotComplete: string;
    readonly tryAgain: string;
  }
>;

/** How long the done text stays. */
const DONE_MS = 3000;

const tabStore = () => window.sessionStorage;

const FAILED: UiLangStoreReply = { ok: false, stored: false };

/** The trailing slash is part of the address: without it the route answers with a redirect. Throws when no answer came. */
async function sendUiLang(lang: StudioUiLang): Promise<UiLangStoreReply> {
  const res = await fetch('/api/studio/ui-lang/', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ lang }),
    keepalive: true,
    credentials: 'same-origin',
  });
  if (!res.ok) return FAILED;
  try {
    return (await res.json()) as UiLangStoreReply;
  } catch {
    return FAILED;
  }
}

/**
 * The request, recorded while it runs: a page that replaces this one must not send another language before it ends.
 * The record goes only when an answer came. A page load cuts this document's request off (fetch throws) while the
 * keepalive write still runs on the server, so the loaded page must still find the record (measured: case (c) of
 * REQ-STUDIO-UI-LANG-008 re-sent 40-100 ms after the load when the record was dropped here). A record left by a real
 * network failure ages out: the re-send waits at most the write window, and the next write overwrites it.
 */
async function sendMarked(lang: StudioUiLang): Promise<UiLangStoreReply> {
  markWriteStarted(tabStore, lang, Date.now());
  let reply: UiLangStoreReply;
  try {
    reply = await sendUiLang(lang);
  } catch {
    return FAILED;
  }
  markWriteEnded(tabStore);
  return reply;
}

export default function UiLanguageSwitch({ current, copy }: { current: StudioUiLang; copy: UiLangSwitchCopy }) {
  const t = useTranslations('studio.uiLanguage');
  const router = useRouter();
  const [lang, setLang] = useState<StudioUiLang>(current);
  // A press whose end has not been said and cleared yet.
  const [pressed, setPressed] = useState(false);
  const [notSaved, setNotSaved] = useState(false);
  // A "Try again" of the account write, until its answer comes.
  const [saving, setSaving] = useState(false);
  const [pending, startTransition] = useTransition();
  const sync = useRef<UiLangSync | null>(null);
  // The retry button unmounts when pressed: focus goes to the active language button, not to the page.
  const active = useRef<HTMLButtonElement | null>(null);
  // This document made or took over the press, so it clears the marker when the press ends.
  const owned = useRef(false);
  const wasUnended = useRef(false);
  // The replaced page's last pick, until it is re-sent. A ref, so a strict-mode remount schedules it again.
  const carried = useRef<{ lang: StudioUiLang; due: number } | null>(null);
  // One per mounted switch, so one write in flight per tab; only the latest pick's answer reaches the note.
  const writes = () => (sync.current ??= createUiLangSync(sendMarked, (r) => {
      setSaving(false);
      setNotSaved(!r.ok);
    }));

  const refresh = () => startTransition(() => router.refresh());

  const keepPress = (l: StudioUiLang) => {
    owned.current = true;
    keepPendingSwitch(tabStore, l, Date.now());
  };

  const choose = (next: StudioUiLang) => {
    if (next === lang) return;
    // Fail-open: the cookie changes the language; the account side only adds a note when it was not stored.
    document.cookie = uiLangCookieLine(next);
    keepPress(next);
    // A new pick replaces the one still waiting to be re-sent.
    carried.current = null;
    setLang(next);
    setPressed(true);
    setNotSaved(false);
    refresh();
    writes().pick(next);
  };

  // The refresh landed in the old language: write the cookie again (the browser may not have kept it), then refresh.
  const switchAgain = () => {
    document.cookie = uiLangCookieLine(lang);
    keepPress(lang);
    refresh();
  };

  const saveAgain = () => {
    keepPress(lang);
    setNotSaved(false);
    setSaving(true);
    writes().pick(lang);
  };

  // `current` is the language the server rendered: it follows the pick only when the refresh has landed.
  const landed = current === lang;

  useEffect(() => {
    if (!pressed || pending || !landed) return;
    const timer = window.setTimeout(() => setPressed(false), DONE_MS);
    return () => window.clearTimeout(timer);
  }, [pressed, pending, landed]);

  // One state at a time. An early "not saved" answer waits here until the switch has ended.
  const state = pending || saving
    ? 'switching'
    : pressed && !landed
      ? 'didNotComplete'
      : notSaved
        ? 'notSaved'
        : pressed
          ? 'switched'
          : null;
  // The press has ended: its done text is over (and no "Try again" write runs), or it did not complete. Not when
  // `pending` turns false: a load inside the done text's time still has to say it.
  const unended = pressed || saving;
  useEffect(() => {
    const ended = (wasUnended.current && !unended) || state === 'didNotComplete';
    wasUnended.current = unended;
    if (!ended || !owned.current) return;
    owned.current = false;
    clearPendingSwitch(tabStore);
  }, [unended, state]);

  // A press the previous page of this tab did not end: end it here. Focus stays where the load put it.
  // The first read removes the marker, and the `carried` ref keeps the re-send across a strict-mode double mount.
  useEffect(() => {
    const now = Date.now();
    const found = takePendingSwitch(tabStore, now);
    if (found !== null) {
      carried.current = { lang: found.lang, due: now + resendDelay(found, now) };
      owned.current = true;
      setLang(found.lang);
      setPressed(true);
    }
    const resend = carried.current;
    if (resend === null) return;
    const timer = window.setTimeout(() => {
      if (carried.current !== resend) return;
      carried.current = null;
      writes().pick(resend.lang);
    }, Math.max(0, resend.due - now));
    return () => window.clearTimeout(timer);
    // Mount only: the marker is read once, and `writes` reaches the same instance on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const retry = state === 'didNotComplete' ? switchAgain : state === 'notSaved' ? saveAgain : null;
  const words = copy[lang];
  // The two end states that need reading wrap (the row grows), so nothing is cut at 390 px; the short ones stay on one line.
  // The region gives way first in a full row (`shrink-[999]`): squeezed, the theme button beside the group shrank and the
  // group moved (measured 2026-12-22 at 390 px, 40 → 26 px).
  const long = state === 'didNotComplete' || state === 'notSaved';

  return (
    <>
    <span role="status" aria-live="polite" data-ui-lang-status="" lang={lang} className="inline-flex min-w-0 shrink-[999] items-center gap-1.5 text-xs text-neutral-400">
      {state === 'switching' ? <Porgo /> : null}
      {state === null ? null : <span className={long ? 'text-right' : 'truncate'}>{words[state]}</span>}
    </span>
    {retry === null ? null : (
      <button
        type="button"
        lang={lang}
        data-ui-lang-retry=""
        onClick={() => {
          active.current?.focus();
          retry();
        }}
        className="h-7 shrink-0 whitespace-nowrap rounded-md border border-neutral-800 px-2 text-xs text-neutral-200 hover:text-neutral-100 max-sm:h-10"
      >
        {words.tryAgain}
      </button>
    )}
    <div role="group" aria-label={t('label')} aria-busy={pending ? true : undefined} data-ui-lang-switch={lang} data-pending={pending ? '' : undefined} className="inline-flex h-7 shrink-0 overflow-hidden rounded-md border border-neutral-800 text-xs">
      {STUDIO_UI_LANGS.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          data-ui-lang={l}
          aria-pressed={l === lang}
          ref={l === lang ? active : undefined}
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
    </>
  );
}
