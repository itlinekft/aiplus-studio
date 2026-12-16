'use client';

/**
 * THE „SZERKESZTŐK” SECTION — `invite-colleague` D6. Shown to a signed-in human admin only, in the agent overview (the
 * Cowork side pane) and on the „Indulás” tab. Lists who can edit the site, makes an invitation link, re-issues it
 * („Új link”: the old link stops working) and revokes an editor. The link is the action's answer, shown once here with a
 * copy button; it is never sent anywhere, and it is gone when the pane reloads (only its hash is stored).
 *
 * Security review: the person's Claude reads this pane as text and may drive it (Cowork), so the form offers no admin
 * role and „Új link” is not offered on an admin's invitation (H-1, the core refuses both too), and the link's token is
 * never rendered: the box shows a masked form, the copy button copies the full link from state and then forgets it (M-1).
 * Every link, new or re-issued, asks for the admin's own password in its confirm step (`invitation-step-up` D4). The
 * field is UNCONTROLLED: React writes a controlled input's value into its `value` attribute, so a page read would see
 * the typed password (security review). It is read from a ref only in the confirm click, then emptied; it is emptied on
 * cancel too, and `autocomplete="new-password"` keeps the driven browser's password manager from filling it. The
 * request (name, e-mail, role) is frozen when the confirm opens, and the form is locked while it is open.
 */
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import { inviteColleagueAction, reissueInvitationAction, revokeColleagueAction, setAutoConnectAction } from '@/app/[locale]/(studio)/studio/actions';
import type { AutoConnectView } from '@/lib/studio/auto-connect';
import type { EditorSummary } from '@/lib/studio/editors/colleague-invite';

/** The roles the pane hands out, the core's `PANE_ROLES` in display order; an admin is added by the Studio's provider. */
const ROLE_ORDER = ['szerkeszto', 'publikalo', 'olvaso'] as const;
type Role = (typeof ROLE_ORDER)[number];

/** The link as shown: the host and path, the token reduced to its last four characters (M-1). */
const masked = (url: string): string => url.replace(/([?&]token=)[^&#]*?([^&#]{4})(?=$|[&#])/, '$1••••••••$2');

type InviteResult = Awaited<ReturnType<typeof inviteColleagueAction>>;
type RevokeResult = Awaited<ReturnType<typeof revokeColleagueAction>>;

const KNOWN_ERRORS = new Set([
  'not_allowed',
  'invalid_name',
  'invalid_email',
  'invalid_role',
  'editor_exists',
  'not_invited',
  'unknown_editor',
  'last_active_admin',
  'too_many_invitations',
  'admin_not_from_pane',
  'wrong_password',
  'password_required',
]);


/** How long the clipboard API may take before the copy counts as failed (it can hang in an embedded browser). */
const COPY_TIMEOUT_MS = 2000;

export default function EditorsPanel({ editors, selfId, autoConnect }: { editors: readonly EditorSummary[]; selfId: string; autoConnect?: AutoConnectView | null }) {
  const t = useTranslations('studio.editors');
  const lang = useLocale();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('szerkeszto');
  // `url` is null once copied: the full link then lives only on the clipboard (M-1).
  const [link, setLink] = useState<{ url: string | null; shown: string; expiresAt: string; who: string } | null>(null);
  // The request frozen when the confirm opened: the label and the action use it, never the live form (security review).
  const [confirmMake, setConfirmMake] = useState<{ displayName: string; email: string; role: Role } | null>(null);
  const [confirmReissue, setConfirmReissue] = useState<string | null>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [hasPassword, setHasPassword] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);
  // The records this pane changed, from the action's own answer: the page's props can lag behind the store (proof 5.2:
  // a revoked row read „aktív” until a reload), and the action's answer is the newer state.
  const [changed, setChanged] = useState<Readonly<Record<string, EditorSummary>>>({});
  const rows = editors.map((e) => changed[e.id] ?? e);

  // The Studio's own UI language, never the runtime's: the server render and the hydration must print the same text.
  const date = (iso: string) => new Intl.DateTimeFormat(lang === 'hu' ? 'hu-HU' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Budapest' }).format(new Date(iso));

  const refusal = (v: InviteResult | RevokeResult): string => {
    const code = 'error' in v ? v.error : null;
    if (code && KNOWN_ERRORS.has(code)) return t(`error.${code}`);
    if ('uzenet' in v && typeof v.uzenet === 'string') return v.uzenet;
    return t('error.failed');
  };

  const run = async (go: () => Promise<InviteResult>) => {
    setBusy(true);
    setMessage(null);
    setCopied(false);
    try {
      const v = await go();
      if (v.ok && 'link' in v) {
        setLink({ url: v.link, shown: masked(v.link), expiresAt: v.expiresAt, who: v.editor.displayName });
        setName('');
        setEmail('');
      } else setMessage(refusal(v));
    } catch {
      setMessage(t('error.failed'));
    } finally {
      // The password never outlives the try, whatever its outcome (D4).
      clearPassword();
      setBusy(false);
    }
  };

  function clearPassword() {
    if (passwordRef.current) passwordRef.current.value = '';
    setHasPassword(false);
  }

  /** The typed password, taken once from the field and emptied there at the same moment. */
  const takePassword = (): string => {
    const typed = passwordRef.current?.value ?? '';
    clearPassword();
    return typed;
  };

  const cancelConfirm = () => {
    setConfirmMake(null);
    setConfirmReissue(null);
    clearPassword();
  };

  const passwordField = (
    <label className="block text-xs text-neutral-300">
      {t('password')}
      <input
        type="password"
        autoComplete="new-password"
        name="invite-step-up"
        ref={passwordRef}
        className="mt-1 block w-full border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-100"
        onInput={(e) => setHasPassword(e.currentTarget.value !== '')}
        data-invite-password
      />
      <span className="mt-1 block text-[11px] text-neutral-500">{t('passwordHelp')}</span>
    </label>
  );

  const revoke = async (editorId: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const v = await revokeColleagueAction(editorId);
      setConfirmRevoke(null);
      // A link shown for the colleague just revoked must not stay on screen as if it still worked.
      if (v.ok) setLink(null);
      if (v.ok && 'editor' in v) setChanged((c) => ({ ...c, [v.editor.id]: v.editor }));
      setMessage(v.ok && 'editor' in v ? t('revoked', { name: v.editor.displayName }) : refusal(v));
    } catch {
      setMessage(t('error.failed'));
    } finally {
      setBusy(false);
    }
  };

  /**
   * The older copy path, for a browser that refuses the clipboard API (Claude Desktop's built-in browser answers
   * `clipboard-write: denied`, proof 5.2). The full link sits in a detached-from-view field only inside this click.
   */
  const copyByCommand = (text: string): boolean => {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    try {
      field.select();
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      field.value = '';
      field.remove();
    }
  };

  const copy = async () => {
    if (link === null || link.url === null) return;
    setMessage(null);
    // The older command first, synchronously inside the click: Claude Desktop's built-in browser refuses the clipboard
    // API, and a v0.13.12 Cowork run saw neither „Kimásolva” nor the failure message, which fits a clipboard promise
    // that never settles. So the API comes second and is given a time limit; a hang ends in the failure message.
    const url = link.url;
    let ok = copyByCommand(url);
    if (!ok) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          navigator.clipboard.writeText(url),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('clipboard timeout')), COPY_TIMEOUT_MS);
          }),
        ]);
        ok = true;
      } catch {
        ok = false;
      } finally {
        clearTimeout(timer);
      }
    }
    setCopied(ok);
    // Functional: during the wait the person may have closed the box, revoked the colleague or made a new link; only the
    // link this click copied loses its full form, and a closed or replaced box is never brought back.
    if (ok) setLink((cur) => (cur !== null && cur.url === url ? { ...cur, url: null } : cur));
    // Never silent: the person learns the copy failed and how to get a link out (proof 5.2, finding 1).
    else setMessage(t('copyFailed'));
  };

  return (
    <div className="mt-4 border border-neutral-800 bg-neutral-950 p-3" data-editors-panel>
      <p className="text-sm text-neutral-100">{t('title')}</p>
      <p className="mt-1 text-xs text-neutral-400">{t('intro')}</p>
      <ul className="mt-2 space-y-1 text-xs text-neutral-200" data-editors-list>
        {rows.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-2" data-editor-row={e.status}>
            <span>{e.displayName}</span>
            <span className="text-neutral-500">{e.email}</span>
            <span className="text-neutral-400">{t(`role.${e.role}`)}</span>
            <span className="text-neutral-400">
              {e.status === 'invited' && e.invitationExpiresAt
                ? e.invitationExpired
                  ? t('status.expired')
                  : t('status.invitedUntil', { date: date(e.invitationExpiresAt) })
                : t(`status.${e.status}`)}
            </span>
            {/* „Új link” only on a role the pane hands out; the core refuses the rest (H-1), this only hides the button. */}
            {e.status === 'invited' && (ROLE_ORDER as readonly string[]).includes(e.role) ? (
              confirmReissue === e.id ? (
                <span className="block w-full space-y-1" data-editor-reissue-confirm-box>
                  {passwordField}
                  <span className="flex gap-1">
                    <button
                      type="button"
                      disabled={busy || !hasPassword}
                      onClick={() => {
                        const typed = takePassword();
                        setConfirmReissue(null);
                        void run(() => reissueInvitationAction(e.id, typed));
                      }}
                      className="border border-neutral-300 px-2 text-neutral-100"
                      data-editor-reissue-confirm
                    >
                      {t('reissueConfirm')}
                    </button>
                    <button type="button" disabled={busy} onClick={cancelConfirm} className="border border-neutral-700 px-2 text-neutral-400">
                      {t('cancel')}
                    </button>
                  </span>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    cancelConfirm();
                    setConfirmReissue(e.id);
                  }}
                  className="border border-neutral-700 px-2 text-neutral-200"
                  data-editor-reissue
                >
                  {t('reissue')}
                </button>
              )
            ) : null}
            {e.status !== 'revoked' && e.id !== selfId ? (
              confirmRevoke === e.id ? (
                <span className="flex gap-1">
                  <button type="button" disabled={busy} onClick={() => revoke(e.id)} className="border border-red-500 px-2 text-red-300" data-editor-revoke-confirm>
                    {t('revokeConfirm', { name: e.displayName })}
                  </button>
                  <button type="button" disabled={busy} onClick={() => setConfirmRevoke(null)} className="border border-neutral-700 px-2 text-neutral-400">
                    {t('cancel')}
                  </button>
                </span>
              ) : (
                <button type="button" disabled={busy} onClick={() => setConfirmRevoke(e.id)} className="border border-neutral-700 px-2 text-neutral-400" data-editor-revoke>
                  {t('revoke')}
                </button>
              )
            ) : null}
          </li>
        ))}
      </ul>

      <div className="mt-3 space-y-2" data-editors-invite>
        <p className="text-xs text-neutral-300">{t('inviteTitle')}</p>
        <label className="block text-xs text-neutral-300">
          {t('name')}
          <input className="mt-1 block w-full border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-100" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} data-invite-name disabled={confirmMake !== null} />
        </label>
        <label className="block text-xs text-neutral-300">
          {t('email')}
          <input type="email" className="mt-1 block w-full border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-100" value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} data-invite-email disabled={confirmMake !== null} />
        </label>
        <label className="block text-xs text-neutral-300">
          {t('roleLabel')}
          <select className="mt-1 block w-full border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-100" value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={confirmMake !== null} data-invite-role>
            {ROLE_ORDER.map((r) => (
              <option key={r} value={r}>
                {t(`role.${r}`)} — {t(`roleHelp.${r}`)}
              </option>
            ))}
          </select>
        </label>
        <p className="text-[11px] text-neutral-500">{t('adminNote')}</p>
        {confirmMake ? (
          <span className="block space-y-1">
            {passwordField}
            <span className="flex flex-wrap gap-1">
              <button
                type="button"
                disabled={busy || !hasPassword}
                onClick={() => {
                  const request = confirmMake;
                  const typed = takePassword();
                  setConfirmMake(null);
                  void run(() => inviteColleagueAction({ ...request, password: typed }));
                }}
                className="border border-neutral-300 px-3 py-1 text-xs text-neutral-100"
                data-invite-confirm
              >
                {t('makeConfirm', { email: confirmMake.email, role: t(`role.${confirmMake.role}`) })}
              </button>
              <button type="button" disabled={busy} onClick={cancelConfirm} className="border border-neutral-700 px-3 py-1 text-xs text-neutral-400">
                {t('cancel')}
              </button>
            </span>
          </span>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              const trimmedName = name.trim();
              const trimmedEmail = email.trim();
              if (!trimmedName) {
                setMessage(t('error.invalid_name'));
                return;
              }
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
                setMessage(t('error.invalid_email'));
                return;
              }
              setMessage(null);
              cancelConfirm();
              setConfirmMake({ displayName: trimmedName, email: trimmedEmail, role });
            }}
            className="border border-neutral-600 px-3 py-1 text-xs text-neutral-100 hover:border-neutral-300"
            data-invite-make
          >
            {t('makeLink')}
          </button>
        )}
      </div>

      {link ? (
        <div className="mt-3 border border-neutral-700 p-2 text-xs text-neutral-200" data-invitation-shown>
          <p>{t('linkFor', { name: link.who })}</p>
          <p className="mt-1 break-all border border-neutral-700 bg-neutral-900 px-2 py-1 font-mono text-[11px] text-neutral-100" data-invitation-link>
            {link.shown}
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={copy} disabled={link.url === null} className="border border-neutral-300 px-3 py-1 text-neutral-100 disabled:opacity-60" data-invitation-copy>
              {copied ? t('copied') : t('copy')}
            </button>
            <button type="button" onClick={() => setLink(null)} className="border border-neutral-700 px-3 py-1 text-neutral-400">
              {t('close')}
            </button>
          </div>
          <p className="mt-2 text-neutral-400">{t(link.url === null ? 'linkCopiedNote' : 'linkNote', { date: date(link.expiresAt) })}</p>
        </div>
      ) : null}
      {message ? <p role="status" className="mt-2 text-xs text-neutral-300" data-editors-message>{message}</p> : null}
      {autoConnect ? <AutoConnectRow initial={autoConnect} /> : null}
    </div>
  );
}

const AUTO_CONNECT_ERRORS = new Set(['not_allowed', 'invalid_issuer', 'too_many_issuers', 'no_pinned_origin', 'nothing_to_change', 'conflict', 'needs_pane']);

/**
 * THE AUTO-CONNECT ROW — `studio-auto-connect` D4. The admin turns auto-connect on or off and lists the Claude issuer
 * URLs the Studio trusts, one per line. Only the admin sees this pane; other editors read the setting through
 * `studio_get_auto_connect`. The answer of the action is the newer state (the page's props can lag), and a refusal is
 * shown from the catalogue by its code, never as the server's text.
 */
function AutoConnectRow({ initial }: { initial: AutoConnectView }) {
  const t = useTranslations('studio.autoConnect');
  const [state, setState] = useState(initial);
  const [text, setText] = useState(initial.issuers.join('\n'));
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async (input: { enabled?: boolean; issuers?: string[] }) => {
    setBusy(true);
    setNote(null);
    try {
      const v = await setAutoConnectAction(input);
      if (v.ok && 'autoConnect' in v) {
        setState((s) => ({ ...s, ...v.autoConnect }));
        setText(v.autoConnect.issuers.join('\n'));
        setNote(t('saved'));
      } else if (!v.ok && 'error' in v && AUTO_CONNECT_ERRORS.has(v.error)) setNote(t(`error.${v.error}`));
      else setNote(t('error.failed'));
    } catch {
      setNote(t('error.failed'));
    } finally {
      setBusy(false);
    }
  };

  const lines = () => text.split('\n').map((l) => l.trim()).filter((l) => l !== '');

  return (
    <div className="mt-4 border-t border-neutral-800 pt-3" data-auto-connect>
      <p className="text-sm text-neutral-100">{t('title')}</p>
      <p className="mt-1 text-xs text-neutral-400">{t('intro')}</p>
      <p className="mt-2 text-xs text-neutral-200" data-auto-connect-state={state.enabled ? 'on' : 'off'}>
        {state.enabled ? t('on') : t('off')}
        {state.issuers.length === 0 ? ` ${t('noIssuers')}` : ''}
      </p>
      {state.updatedAt && state.updatedBy ? (
        <p className="mt-1 text-[11px] text-neutral-500" data-auto-connect-updated>
          {t('updated', { at: state.updatedAt, by: state.updatedBy })}
        </p>
      ) : null}
      <label className="mt-2 block text-xs text-neutral-300">
        {t('issuersLabel')}
        <textarea
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={busy}
          className="mt-1 block w-full border border-neutral-700 bg-neutral-900 px-2 py-1 font-mono text-[11px] text-neutral-100"
          data-auto-connect-issuers
        />
        <span className="mt-1 block text-[11px] text-neutral-500">{t('issuersHelp')}</span>
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void send({ issuers: lines() })} className="border border-neutral-600 px-3 py-1 text-xs text-neutral-100 hover:border-neutral-300" data-auto-connect-save>
          {t('save')}
        </button>
        <button type="button" disabled={busy} onClick={() => void send({ enabled: !state.enabled })} className="border border-neutral-700 px-3 py-1 text-xs text-neutral-200" data-auto-connect-toggle>
          {state.enabled ? t('turnOff') : t('turnOn')}
        </button>
      </div>
      {note ? <p role="status" className="mt-2 text-xs text-neutral-300" data-auto-connect-message>{note}</p> : null}
    </div>
  );
}
