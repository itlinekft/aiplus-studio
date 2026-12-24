'use client';

/**
 * „+ ÚJ LAP” IN THE AGENT VIEW'S TARTALMAK TAB — `studio-ui-gaps` D9, D10.
 *
 * Closed it is one button. Open it is one column: title, address, menu place, the start (a layout or empty) and the
 * create button. The page is made HIDDEN through the same doors the MCP tools use (`create_page` /
 * `create_page_template`); the texts are left to Claude. A refused field is named; a refused creation shows the door's
 * sentence and keeps the values.
 *
 * „Nyelvi változat…” is the same two-phase door as `create_language_variant`: the first call shows the server's plan
 * UNCHANGED and writes nothing; „Létrehozom” sends the plan's id.
 *
 * ⚠ The request building is `new-page-form.ts` (pure, tested without React). This file calls no server module besides
 * the actions: `copy-resolver.test.ts` keeps the server-only copy resolver out of every `'use client'` file. The
 * component is shown only with `content.publish`; the server checks again.
 */
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';

import {
  lapLetrehozAjtonAction,
  lapSzerkezetAjtonAction,
  nyelviValtozatAjtonAction,
  sablonLetrehozAjtonAction,
} from '@/app/[locale]/(studio)/studio/actions';
import {
  afterCreateUrl,
  keepFormOnRefusal,
  newPageRequest,
  noPageToStartFrom,
  normalisePath,
  offersSecondLanguageHint,
  pagesMissingLocale,
  createBlockedReason,
  pathFromTitle,
  prepareNewPage,
  refusalText,
  studioPathFor,
  type NewPageForm,
  type NewPageMenuPlace,
  type NewPageStart,
  type PageLocales,
} from '@/lib/studio/new-page-form';
import { PlusIcon } from './muvelet-ikonok';

export type NewPageFormProps = {
  /** The site's page paths (sorted). */
  pages: readonly string[];
  /** Each page and the locales it lacks. */
  pageLocales: readonly PageLocales[];
  /** The locales a variant can be made in (every locale but the base one). */
  variantLocales: readonly string[];
  /** The base locale: its Studio path has no prefix. */
  baseLocale: string;
  /** The hu menu's top-level entries that have an address. */
  menuParents: readonly { href: string; label: string }[];
  /** The Studio's locale prefix: `''` or `/en`. */
  localePrefix: string;
};

type Refused = { field: string; reason: string };

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export default function NewPageFormPanel({ pages, pageLocales, variantLocales, baseLocale, menuParents, localePrefix }: NewPageFormProps) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [path, setPath] = useState('');
  const [pathEdited, setPathEdited] = useState(false);
  const [start, setStart] = useState<NewPageStart>('layout');
  const [sourcePath, setSourcePath] = useState(pages[0] ?? '');
  const [place, setPlace] = useState('none');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** After a creation that refused a field: the page exists, the person goes on with the link. */
  const [created, setCreated] = useState<{ path: string; refused: Refused[]; next: string } | null>(null);

  const noSource = noPageToStartFrom(pages);
  const menu: NewPageMenuPlace =
    place === 'none' ? { kind: 'none' } : place === 'top' ? { kind: 'top' } : { kind: 'under', parentHref: place.slice('under:'.length) };
  const form: NewPageForm = { title, path, start, sourcePath, pages, menu };
  const canCreate = !busy && createBlockedReason(form) === null;
  /** The path is empty (or normalises to nothing): the sentence under the field says why „Létrehozás” is held. */
  const pathEmpty = normalisePath(path) === '';

  const onTitle = (v: string) => {
    setTitle(v);
    if (!pathEdited) setPath(pathFromTitle(v));
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      // the typed path is normalised LOCALLY: a `setPath` here would not be readable in the same tick
      const prepared = prepareNewPage(form);
      if (!prepared.ok) {
        if (prepared.reason === 'pathEmpty') setError(t('studio.newPage.pathEmpty'));
        return;
      }
      const sendForm = prepared.form;
      let request = newPageRequest(sendForm);
      if (request === null) return;
      let refused: Refused[] = [];
      if (request.start === 'layout') {
        const r = await lapLetrehozAjtonAction(request.source, request.path, request.options);
        if (!r.ok) return setError(keepFormOnRefusal(r)?.error ?? refusalText(r));
        refused = r.elutasitottMezok.map((m) => ({ field: m.mezo, reason: m.ok }));
      } else {
        const structure = await lapSzerkezetAjtonAction(request.source);
        if (!structure.ok) return setError(keepFormOnRefusal(structure)?.error ?? refusalText(structure));
        request = newPageRequest(sendForm, structure.blokkok.map((b) => b.id));
        if (request === null || request.start !== 'empty') return;
        const r = await sablonLetrehozAjtonAction(request.source, request.path, request.template, request.options);
        if (!r.ok) return setError(keepFormOnRefusal(r)?.error ?? refusalText(r));
        refused = r.refusedFields ?? [];
      }
      const next = afterCreateUrl(localePrefix, sendForm);
      if (refused.length > 0) setCreated({ path: request.path, refused, next });
      else window.location.assign(next);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  const variantPages = useMemo(() => pagesMissingLocale(pageLocales, variantLocales), [pageLocales, variantLocales]);
  const [variantOpen, setVariantOpen] = useState(false);
  const [variantPage, setVariantPage] = useState('');
  const [variantLocale, setVariantLocale] = useState('');
  const [plan, setPlan] = useState<{ text: string; id: string } | null>(null);
  const [variantError, setVariantError] = useState<string | null>(null);

  const chosenPage = variantPages.find((p) => p.path === variantPage) ?? variantPages[0];
  const chosenLocale = chosenPage?.missing.includes(variantLocale) ? variantLocale : (chosenPage?.missing[0] ?? '');

  const variantCall = async (planId?: string) => {
    if (chosenPage === undefined || chosenLocale === '') return;
    setBusy(true);
    setVariantError(null);
    try {
      const r = await nyelviValtozatAjtonAction([chosenPage.path], [chosenLocale], planId);
      if (!r.ok) {
        // a stale plan comes back with a fresh one: it replaces the stored id, so the next press cannot send the old one
        if ('kod' in r) {
          setVariantError(r.hiba);
          if (r.terv !== undefined && r.tervAzonosito !== undefined) setPlan({ text: r.terv.figyelmeztetes, id: r.tervAzonosito });
          else setPlan(null);
        } else {
          setVariantError(refusalText(r));
        }
        return;
      }
      if (r.fazis === 'terv') {
        setPlan({ text: r.terv.figyelmeztetes, id: r.tervAzonosito });
        return;
      }
      const prefix = chosenLocale === baseLocale ? '' : `/${chosenLocale}`;
      window.location.assign(studioPathFor(prefix, chosenPage.path));
    } catch (err) {
      setVariantError(message(err));
    } finally {
      setBusy(false);
    }
  };

  const radio = (value: NewPageStart, label: string) => (
    <label className="flex items-center gap-2 text-neutral-200">
      <input type="radio" name="new-page-start" checked={start === value} disabled={noSource || busy} onChange={() => setStart(value)} data-new-page-start={value} />
      {label}
    </label>
  );

  return (
    <div className="mb-4" data-new-page="">
      {!open ? (
        <button type="button" className="studio-button" data-variant="primary" data-new-page-open="" onClick={() => setOpen(true)}>
          <span className="inline-flex items-center gap-1.5">
            <PlusIcon />
            {t('studio.newPage.button')}
          </span>
        </button>
      ) : (
        <div className="studio-box flex flex-col gap-3" data-new-page-form="">
          <div className="flex flex-col gap-1">
            <label className="studio-label" htmlFor="new-page-title">
              {t('studio.newPage.title')}
            </label>
            <input id="new-page-title" className="studio-field w-full" type="text" value={title} disabled={busy} onChange={(e) => onTitle(e.target.value)} />
          </div>

          <div className="flex flex-col gap-1">
            <label className="studio-label" htmlFor="new-page-path">
              {t('studio.newPage.path')}
            </label>
            <input
              id="new-page-path"
              className="studio-field w-full font-mono"
              type="text"
              value={path}
              disabled={busy}
              aria-describedby={pathEmpty ? 'new-page-path-hint new-page-path-why' : 'new-page-path-hint'}
              onChange={(e) => (setPath(e.target.value), setPathEdited(true))}
              onBlur={() => setPath(normalisePath(path))}
            />
            <p id="new-page-path-hint" className="studio-label">
              {t('studio.newPage.pathHint')}
            </p>
            {pathEmpty ? (
              <p id="new-page-path-why" role="status" className="border-l-2 border-amber-500 pl-2 text-amber-200" data-new-page-path-why="">
                {t('studio.newPage.pathEmpty')}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1">
            <label className="studio-label" htmlFor="new-page-menu">
              {t('studio.newPage.menuPlace')}
            </label>
            <select id="new-page-menu" className="studio-field w-full" value={place} disabled={busy} onChange={(e) => setPlace(e.target.value)}>
              <option value="none">{t('studio.newPage.menuNone')}</option>
              <option value="top">{t('studio.newPage.menuTop')}</option>
              {menuParents.map((p) => (
                <option key={p.href} value={`under:${p.href}`}>
                  {t('studio.newPage.menuUnder', { label: p.label })}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="flex flex-col gap-2" disabled={noSource}>
            <legend className="studio-label">{t('studio.newPage.start')}</legend>
            {radio('layout', t('studio.newPage.startLayout'))}
            {start === 'layout' && !noSource ? (
              <select
                className="studio-field w-full font-mono"
                aria-label={t('studio.newPage.layoutPage')}
                value={sourcePath}
                disabled={busy}
                onChange={(e) => setSourcePath(e.target.value)}
              >
                {pages.map((p) => (
                  <option key={p} value={p}>
                    /{p}
                  </option>
                ))}
              </select>
            ) : null}
            {radio('empty', t('studio.newPage.startEmpty'))}
          </fieldset>
          {noSource ? (
            <p className="border-l-2 border-amber-500 pl-2 text-amber-200" data-new-page-nosource="">
              {t('studio.newPage.noSource')}
            </p>
          ) : null}

          <p className="studio-label">{t('studio.newPage.askClaude')}</p>

          {error !== null ? (
            <p role="alert" className="border-l-2 border-amber-500 pl-2 text-amber-200" data-new-page-error="">
              {error}
            </p>
          ) : null}

          {created !== null ? (
            <div role="status" className="flex flex-col gap-1 text-neutral-200" data-new-page-created="">
              <p>{t('studio.newPage.created', { path: created.path })}</p>
              {created.refused.map((r) => (
                <p key={`${r.field}\n${r.reason}`} className="border-l-2 border-amber-500 pl-2 text-amber-200" data-new-page-refused={r.field}>
                  {t('studio.newPage.refusedField', { field: r.field, reason: r.reason })}
                </p>
              ))}
              <a className="studio-button self-start" data-variant="primary" href={created.next}>
                {t('studio.newPage.continue')}
              </a>
            </div>
          ) : (
            <div className="flex gap-2">
              <button type="button" className="studio-button" data-variant="primary" disabled={!canCreate} data-new-page-create="" onClick={create}>
                {busy ? t('studio.newPage.working') : t('studio.newPage.create')}
              </button>
              <button type="button" className="studio-button" data-variant="quiet" disabled={busy} onClick={() => (setOpen(false), setError(null))}>
                {t('studio.newPage.cancel')}
              </button>
            </div>
          )}
        </div>
      )}

      {variantPages.length > 0 ? (
        <div className="mt-2" data-new-page-variant="">
          {!variantOpen ? (
            <button type="button" className="studio-button" data-variant="quiet" onClick={() => setVariantOpen(true)}>
              {t('studio.newPage.languageVariant')}
            </button>
          ) : (
            <div className="studio-box flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label className="studio-label" htmlFor="new-page-variant-page">
                  {t('studio.newPage.variantPage')}
                </label>
                <select
                  id="new-page-variant-page"
                  className="studio-field w-full font-mono"
                  value={chosenPage?.path ?? ''}
                  disabled={busy}
                  onChange={(e) => (setVariantPage(e.target.value), setPlan(null), setVariantError(null))}
                >
                  {variantPages.map((p) => (
                    <option key={p.path} value={p.path}>
                      /{p.path}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="studio-label" htmlFor="new-page-variant-locale">
                  {t('studio.newPage.variantLocale')}
                </label>
                <select
                  id="new-page-variant-locale"
                  className="studio-field w-full"
                  value={chosenLocale}
                  disabled={busy}
                  onChange={(e) => (setVariantLocale(e.target.value), setPlan(null), setVariantError(null))}
                >
                  {(chosenPage?.missing ?? []).map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              {plan !== null ? (
                <p className="border-l-2 border-amber-500 pl-2 text-neutral-100" data-new-page-variant-plan="">
                  {plan.text}
                </p>
              ) : null}
              {variantError !== null ? (
                <p role="alert" className="border-l-2 border-amber-500 pl-2 text-amber-200" data-new-page-variant-error="">
                  {variantError}
                </p>
              ) : null}
              <div className="flex gap-2">
                {plan === null ? (
                  <button type="button" className="studio-button" disabled={busy || chosenLocale === ''} onClick={() => variantCall()}>
                    {busy ? t('studio.newPage.working') : t('studio.newPage.variantPlan')}
                  </button>
                ) : (
                  <button type="button" className="studio-button" data-variant="primary" disabled={busy} data-new-page-variant-create="" onClick={() => variantCall(plan.id)}>
                    {busy ? t('studio.newPage.working') : t('studio.newPage.variantCreate')}
                  </button>
                )}
                <button type="button" className="studio-button" data-variant="quiet" disabled={busy} onClick={() => (setVariantOpen(false), setPlan(null), setVariantError(null))}>
                  {t('studio.newPage.cancel')}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {offersSecondLanguageHint(variantLocales) ? (
        <p className="studio-label mt-2" data-new-page-language-hint="">
          {t('studio.siteLanguage.newPageHint')}
        </p>
      ) : null}
    </div>
  );
}
