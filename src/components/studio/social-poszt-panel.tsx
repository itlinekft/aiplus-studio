'use client';

/**
 * THE „KÖZÖSSÉGI" TAB — `social-drafts` D7. Ported from the partner Studio's `social-poszt-panel.tsx` and adapted to
 * this Studio's dark panels (the `ceg-panel.tsx` look). The stored drafts by state, each with its platform preview,
 * what blocks its approval, and the person's actions:
 * - „Jóváhagyom" is TWO-PHASE: the first click fetches the fresh plan from the server (what goes out, what blocks it);
 *   „Megerősítem" sends that plan's id back, and the server re-checks it against the stored post;
 * - „Elvetem" asks once more inline;
 * - an approved post gets „Szöveg másolása" (text + link + hashtags, the same string the preview shows) and a
 *   download link on each of its images;
 * - `kozossegi-kep`: every image of the post is listed (a carousel in order), with what drew it, and a draft can have
 *   its image drawn by the Studio („Kép rajzolása", `POST /api/studio/social-kep`, the person's session).
 * - `kozossegi-anyagok`: an uploaded carousel shows each image's measured size; a drawn slide names its background
 *   photo; an approved post with more than one image offers them all in one ZIP („Összes kép letöltése”).
 * - `youtube-platform` D7: a YouTube draft shows its video settings (kind, visibility, category, which video, the tags),
 *   draws a 16:9 thumbnail or a 9:16 Shorts cover, and after approval copies the title, the description and the tags
 *   one by one, the way YouTube Studio's fields take them. The person uploads the video there by hand.
 * Nothing here posts. The approved post is pasted by the person, for example into Meta Business Suite's planner.
 */
import { copyText } from './copy-text';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState, useTransition } from 'react';

import {
  atirasKerSocialPosztAction,
  elvetSocialPosztAction,
  jovahagySocialPosztAction,
  kitettemSocialPosztAction,
  masolSocialPosztAction,
  socialTervAction,
  visszaPiszkozatbaSocialPosztAction,
  kikuldesVisszavonSocialPosztAction,
} from '@/app/[locale]/(studio)/studio/actions';
import { FacebookElonezet, InstagramElonezet, LinkedinElonezet, YoutubeElonezet } from '@/components/studio/social-poszt-elonezet';
import type { SocialPosztNezet } from '@/lib/studio/social-poszt';
import { socialKepCsomagUrl } from '@/lib/studio/social-kep-csomag-url';
import { uiDateTime } from '@/lib/studio/ui-format';
import {
  SOCIAL_KEP_FORMATUMOK,
  SOCIAL_POSZT_ALLAPOTOK,
  SOCIAL_POSZT_PLATFORMOK,
  type SocialKepFormatum,
  type SocialPosztAllapot,
  ujraRajzolasDiak,
  VISSZAJELZES_MAX,
} from '@/lib/studio/social-poszt-platformok';

/** The post states as catalogue keys (`ALLAPOT_CIMKE` stays the Hungarian label of the library and the tool answers). */
const ALLAPOT_KULCS = {
  draft: 'studio.socialPost.stateDraft',
  jovahagyva: 'studio.socialPost.stateApproved',
  kikuldve: 'studio.socialPost.stateSent',
  elvetett: 'studio.socialPost.stateDiscarded',
} as const satisfies Record<SocialPosztAllapot, string>;

const GOMB = 'border border-neutral-600 px-3 py-1.5 text-xs font-semibold text-neutral-100 hover:bg-neutral-800 disabled:opacity-40';
const FO_GOMB = 'border border-neutral-600 bg-neutral-100 px-3 py-1.5 text-xs font-semibold text-neutral-950 disabled:opacity-40';

type Uzenet = { szoveg: string; hiba: boolean } | null;

// Stored times are UTC ISO strings. Shown in Budapest time, named explicitly so the server render and the browser agree
// (measured on a Windows test machine 2026-11-06: a post saved at 13:03 local showed „12:03"), in the Studio UI language (6.7).
const ido = (iso: string, lang: string) =>
  uiDateTime(iso, lang, { timeZone: 'Europe/Budapest', dateStyle: 'medium', timeStyle: 'short' });

function Megallapitasok({ n }: { n: SocialPosztNezet }) {
  if (n.findings.length === 0) return null;
  return (
    <ul className="space-y-1 text-xs" data-social-findings>
      {n.findings.map((f, i) => (
        <li key={`${f.code}-${i}`} className={f.severity === 'error' ? 'text-red-300' : 'text-neutral-300'} data-social-finding={f.code}>
          {f.message}
        </li>
      ))}
    </ul>
  );
}

/** `kozossegi-poszt-2` D1: the drawn files' format, from the asset names (content-hash + extension). */
const kepFormatum = (urlek: readonly string[], mixed: string) => (urlek.every((u) => u.endsWith('.jpg')) ? 'JPEG' : urlek.every((u) => u.endsWith('.png')) ? 'PNG' : mixed);

/** `youtube-platform` D7: a YouTube draft's video settings, the tags, and that the video itself is uploaded by hand. */
function YoutubeBeallitasok({ n }: { n: SocialPosztNezet }) {
  const t = useTranslations();
  const yt = n.elonezet.youtube;
  if (!yt) return null;
  return (
    <div className="space-y-1" data-social-youtube>
      <p className="text-neutral-200">
        {t('studio.socialPost.youtubeVisibility', { kind: yt.fajtaCimke, visibility: yt.lathatosagCimke })}
        {yt.kategoriaCimke ? t('studio.socialPost.youtubeCategory', { category: yt.kategoriaCimke }) : ''}
      </p>
      <p data-social-youtube-video>{yt.video ? t('studio.socialPost.youtubeVideo', { video: yt.video }) : t('studio.socialPost.youtubeVideoMissing')}</p>
      <p>{yt.cimkek ? t('studio.socialPost.tagsLine', { tags: yt.cimkek }) : t('studio.socialPost.noTags')}</p>
      <p>{t('studio.socialPost.youtubeUploadNote')}</p>
    </div>
  );
}

/** The refusals the person cannot fix in the Studio: the slide text is the Claude's to change. */
const CLAUDE_JAVITJA = new Set(['szoveg_nem_fer', 'hianyzo_betu', 'cim_kell', 'szovegszabaly', 'ures_cim', 'tul_sok_dia']);

/** `kozossegi-kep`: every image of the post, what drew it, its download links (approved) and the draw buttons (draft). */
function Kepek({
  n,
  rajzolhat,
  fut,
  activeDrawFormat,
  rajzol,
  masol,
}: {
  n: SocialPosztNezet;
  rajzolhat: boolean;
  fut: boolean;
  activeDrawFormat: SocialKepFormatum | null;
  rajzol: (f: SocialKepFormatum) => void;
  masol: (szoveg: string, kesz: string) => void;
}) {
  const t = useTranslations();
  const [pendingDrawFormat, setPendingDrawFormat] = useState<SocialKepFormatum | null>(null);
  const { poszt, elonezet } = n;
  const draft = poszt.allapot === 'draft';
  const yt = poszt.platform === 'youtube';
  const hasUploadedPhoto = elonezet.kepUrlek.length > 0 && !poszt.grafika;
  // `kozossegi-anyagok` D2: an uploaded image's measured size, when the Studio could read it
  const meret = (nev: string | undefined) => {
    const m = nev ? poszt.kepMeretek?.[nev] : undefined;
    return m ? `${m.szelesseg} × ${m.magassag}` : null;
  };
  if (elonezet.kepUrlek.length === 0 && !(draft && rajzolhat)) return null;
  return (
    <div className="space-y-2 border border-neutral-800 p-2" data-social-kepek={elonezet.kepUrlek.length}>
      {elonezet.kepUrlek.length > 0 ? (
        <>
          <p className="text-xs text-neutral-300">
            {[
              elonezet.grafika
                ? t('studio.socialPost.imagesDrawn', {
                    label: elonezet.grafika.cimke,
                    count: elonezet.kepUrlek.length,
                    format: kepFormatum(elonezet.kepUrlek, t('studio.socialPost.formatMixed')),
                  })
                : elonezet.kepUrlek.length > 1
                  ? t('studio.socialPost.imagesUploadedMany', { count: elonezet.kepUrlek.length })
                  : t('studio.socialPost.imageUploadedOne'),
              poszt.grafika?.demoJel ? t('studio.socialPost.demoMark', { mark: poszt.grafika.demoJel }) : '',
              elonezet.kepUrlek.length > 1 ? t('studio.socialPost.carouselOrder') : '',
            ]
              .filter((x) => x !== '')
              .join(' ')}
          </p>
          <ol className="grid grid-cols-5 gap-1">
            {elonezet.kepUrlek.map((url, i) => (
              <li key={url + i} className="space-y-1">
                {/* eslint-disable-next-line @next/next/no-img-element -- the post's own image, a thumbnail */}
                <img src={url} alt={t('studio.socialPost.imageAlt', { n: i + 1 })} className="w-full border border-neutral-800" />
                {meret(poszt.kepek[i]) ? (
                  <span className="block text-center text-[11px] text-neutral-400" data-social-kep-meret>
                    {meret(poszt.kepek[i])}
                  </span>
                ) : null}
                {/* `kozossegi-kezi-ut` D5: the image's alt text, to paste where the platform asks for it */}
                {elonezet.kepAltok[i] ? (
                  <span className="block space-y-1 text-[11px] text-neutral-300" data-social-alt={i + 1}>
                    <span className="block break-words">{t('studio.socialPost.altLine', { alt: elonezet.kepAltok[i] ?? '' })}</span>
                    <button
                      type="button"
                      className="underline"
                      onClick={() => masol(elonezet.kepAltok[i] ?? '', t('studio.socialPost.altCopied', { n: i + 1 }))}
                      data-social-alt-masol={i + 1}
                    >
                      {t('studio.socialPost.copy')}
                    </button>
                  </span>
                ) : null}
                {poszt.allapot === 'jovahagyva' || poszt.allapot === 'kikuldve' ? (
                  <a className="block text-center text-[11px] text-neutral-200 underline" href={url} download={`${poszt.id}-${i + 1}${url.slice(url.lastIndexOf('.'))}`} data-social-kep-letoltes>
                    {t('studio.socialPost.download')}
                  </a>
                ) : null}
              </li>
            ))}
          </ol>
          {elonezet.grafika ? (
            <ul className="space-y-0.5 text-[11px] text-neutral-400" data-social-grafika>
              {poszt.grafika?.diak.map((d, i) => (
                <li key={i}>
                  {i + 1}. {d.cim}
                  {d.szoveg ? ` — ${d.szoveg}` : ''}
                  {d.hatterKep ? <span data-social-dia-foto> {t('studio.socialPost.slidePhoto')}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
      {draft && rajzolhat ? (
        <div className="space-y-1">
          <p className="text-xs text-neutral-400">
            {poszt.grafika
              ? t('studio.socialPost.drawHintRedraw')
              : yt
                ? t('studio.socialPost.drawHintYoutube')
                : t('studio.socialPost.drawHintPost')}
          </p>
          <div className="flex flex-wrap gap-2">
            {SOCIAL_POSZT_PLATFORMOK[poszt.platform].kepFormatumok.map((f) => {
              const drawingThis = fut && activeDrawFormat === f;
              return (
                <button
                  key={f}
                  type="button"
                  className={GOMB}
                  disabled={fut}
                  aria-busy={drawingThis}
                  onClick={() => {
                    if (hasUploadedPhoto) {
                      setPendingDrawFormat(f);
                    } else {
                      rajzol(f);
                    }
                  }}
                  data-social-rajzol={f}
                >
                  {drawingThis
                    ? t('studio.socialPost.drawing')
                    : poszt.grafika
                      ? t('studio.socialPost.redrawButton', { format: t(SOCIAL_KEP_FORMATUMOK[f].cimke as Parameters<typeof t>[0]) })
                      : t('studio.socialPost.drawButton', { format: t(SOCIAL_KEP_FORMATUMOK[f].cimke as Parameters<typeof t>[0]) })}
                </button>
              );
            })}
          </div>
          {pendingDrawFormat !== null && hasUploadedPhoto ? (
            <div className="flex flex-wrap items-center gap-2 border border-neutral-700 bg-neutral-900 p-2 text-xs text-neutral-200" data-social-rajzol-megerosit>
              <span>
                {elonezet.kepUrlek.length > 1
                  ? t('studio.socialPost.drawOverwriteConfirmMany', { count: elonezet.kepUrlek.length })
                  : t('studio.socialPost.drawOverwriteConfirmOne')}
              </span>
              <button
                type="button"
                className={FO_GOMB}
                disabled={fut}
                onClick={() => {
                  const fmt = pendingDrawFormat;
                  setPendingDrawFormat(null);
                  rajzol(fmt);
                }}
                data-social-rajzol-igen
              >
                {t('studio.socialPost.drawOverwriteYes')}
              </button>
              <button type="button" className={GOMB} disabled={fut} onClick={() => setPendingDrawFormat(null)} data-social-rajzol-megse>
                {t('studio.socialPost.cancel')}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function PosztKartya({
  n,
  cegNev,
  logoUrl,
  jovahagyhat,
  rajzolhat,
  visszavonhat,
}: {
  n: SocialPosztNezet;
  cegNev: string;
  logoUrl: string;
  jovahagyhat: boolean;
  rajzolhat: boolean;
  visszavonhat: boolean;
}) {
  const t = useTranslations();
  const lang = useLocale();
  const router = useRouter();
  const alapId = useId();
  const [nyitva, setNyitva] = useState(false);
  const [terv, setTerv] = useState<SocialPosztNezet | null>(null);
  const [elvetKerdes, setElvetKerdes] = useState(false);
  const [kitettKerdes, setKitettKerdes] = useState(false);
  const [kitettLink, setKitettLink] = useState('');
  const [uzenet, setUzenet] = useState<Uzenet>(null);
  const [kezi, setKezi] = useState<string | null>(null);
  const [atirasKerdes, setAtirasKerdes] = useState(false);
  const [atirasSzoveg, setAtirasSzoveg] = useState('');
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [fut, inditas] = useTransition();
  const { poszt, elonezet } = n;
  const szabaly = SOCIAL_POSZT_PLATFORMOK[poszt.platform];
  // `meta-kapu` D5: a sent post keeps the copy and download buttons (it may still go out by hand elsewhere)
  const kesz = poszt.allapot === 'jovahagyva' || poszt.allapot === 'kikuldve';
  const props = { n, cegNev, logoUrl, nyitva, valtNyitva: () => setNyitva((x) => !x), szovegId: `${alapId}-szoveg` };
  const activeDrawFormat: SocialKepFormatum | null = activeAction?.startsWith('draw:') ? (activeAction.slice(5) as SocialKepFormatum) : null;

  function runAction(actionKey: string, fn: () => Promise<void>) {
    setUzenet(null);
    setActiveAction(actionKey);
    inditas(async () => {
      try {
        await fn();
      } finally {
        setActiveAction((cur) => (cur === actionKey ? null : cur));
      }
    });
  }

  function tervKer() {
    runAction('plan', async () => {
      const v = await socialTervAction(poszt.id);
      if (v.ok && v.nezet) setTerv(v.nezet);
      else if (!v.ok) setUzenet({ szoveg: v.uzenet, hiba: true });
    });
  }

  function megerosit() {
    if (!terv) return;
    runAction('confirm', async () => {
      const v = await jovahagySocialPosztAction(poszt.id, terv.tervAzonosito);
      if (v.ok) {
        setTerv(null);
        setUzenet({ szoveg: t('studio.socialPost.approved'), hiba: false });
        router.refresh();
      } else {
        // a changed post: show the fresh plan instead of the stale one
        setTerv(v.terv);
        setUzenet({ szoveg: v.uzenet, hiba: true });
      }
    });
  }

  function rajzol(formatum: SocialKepFormatum) {
    runAction(`draw:${formatum}`, async () => {
      try {
        // The stored slides again when there are some; else the server takes the post's first line.
        const diak = poszt.grafika ? ujraRajzolasDiak(poszt.grafika) : undefined;
        const r = await fetch('/api/studio/social-kep', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: poszt.id, formatum, ...(diak ? { diak } : {}) }),
        });
        const v = (await r.json()) as { ok: boolean; error?: string; message?: string };
        if (v.ok) {
          setUzenet({ szoveg: t('studio.socialPost.imageDone'), hiba: false });
          router.refresh();
        } else {
          const javit = v.error && CLAUDE_JAVITJA.has(v.error) ? ` ${t('studio.socialPost.askClaudeToFix')}` : '';
          setUzenet({ szoveg: `${v.message ?? t('studio.socialPost.imageNotMade')}${javit}`, hiba: true });
        }
      } catch {
        setUzenet({ szoveg: t('studio.socialPost.drawFailed'), hiba: true });
      }
    });
  }

  // The person says they put the approved post out by hand; the link is optional
  function kitettem() {
    runAction('markPosted', async () => {
      const v = await kitettemSocialPosztAction(poszt.id, kitettLink.trim());
      if (v.ok) {
        setKitettKerdes(false);
        router.refresh();
      } else setUzenet({ szoveg: v.uzenet, hiba: true });
    });
  }

  // `meta-kapu` 4.4: an admin takes a recorded send back; the post is approved again, the record kept as taken back
  const [visszavonKerdes, setVisszavonKerdes] = useState(false);
  function kikuldesVisszavon() {
    runAction('withdraw', async () => {
      const v = await kikuldesVisszavonSocialPosztAction(poszt.id);
      if (v.ok) {
        setVisszavonKerdes(false);
        setUzenet({ szoveg: t('studio.socialPost.sendTakenBack'), hiba: false });
        router.refresh();
      } else setUzenet({ szoveg: v.uzenet, hiba: true });
    });
  }

  // `kozossegi-kezi-ut` D1: take an approval back; the content stays
  function visszaPiszkozatba() {
    runAction('backToDraft', async () => {
      const v = await visszaPiszkozatbaSocialPosztAction(poszt.id);
      if (v.ok) {
        setUzenet({ szoveg: t('studio.socialPost.backToDraftDone'), hiba: false });
        router.refresh();
      } else setUzenet({ szoveg: v.uzenet, hiba: true });
    });
  }

  // `kozossegi-kezi-ut` D2: the person's note for the agent; the post goes back to draft
  function atirasKer() {
    runAction('rewrite', async () => {
      const v = await atirasKerSocialPosztAction(poszt.id, atirasSzoveg);
      if (v.ok) {
        setAtirasKerdes(false);
        setAtirasSzoveg('');
        setUzenet({ szoveg: t('studio.socialPost.rewriteSaved'), hiba: false });
        router.refresh();
      } else setUzenet({ szoveg: v.uzenet, hiba: true });
    });
  }

  // `kozossegi-kezi-ut` D4: a new draft from this post
  function masolat() {
    runAction('copy', async () => {
      const v = await masolSocialPosztAction(poszt.id);
      if (v.ok) {
        setUzenet({ szoveg: t('studio.socialPost.copyMade'), hiba: false });
        router.refresh();
      } else setUzenet({ szoveg: v.uzenet, hiba: true });
    });
  }

  function elvet() {
    runAction('discard', async () => {
      const v = await elvetSocialPosztAction(poszt.id);
      setElvetKerdes(false);
      if (v.ok) router.refresh();
      else setUzenet({ szoveg: v.uzenet, hiba: true });
    });
  }

  async function masol(szoveg: string, kesz: string) {
    setUzenet(null);
    if (await copyText(szoveg)) {
      setKezi(null);
      setUzenet({ szoveg: kesz, hiba: false });
    } else {
      setKezi(szoveg);
      setUzenet({ szoveg: t('studio.socialPost.clipboardFailed'), hiba: true });
    }
  }

  return (
    <article id={poszt.id} className="grid scroll-mt-24 items-start gap-4 rounded-md border border-neutral-700 p-3 lg:grid-cols-[minmax(0,560px)_minmax(0,1fr)]" data-social-poszt={poszt.id} data-allapot={poszt.allapot}>
      {poszt.platform === 'instagram' ? (
        <InstagramElonezet {...props} />
      ) : poszt.platform === 'facebook' ? (
        <FacebookElonezet {...props} />
      ) : poszt.platform === 'youtube' ? (
        <YoutubeElonezet {...props} />
      ) : (
        <LinkedinElonezet {...props} />
      )}

      <div className="space-y-3 border border-neutral-800 bg-neutral-950 p-3">
        <header className="space-y-1 text-xs text-neutral-400">
          <p className="font-semibold text-neutral-100">
            {szabaly.label} · {t(ALLAPOT_KULCS[poszt.allapot])} · {poszt.nyelv.toUpperCase()}
          </p>
          {poszt.cel ? <p>{t('studio.socialPost.goal', { goal: poszt.cel })}</p> : <p>{t('studio.socialPost.noLink')}</p>}
          <YoutubeBeallitasok n={n} />
          {/* `kozossegi-poszt-2` D3: only a plan; nothing here schedules the post. */}
          {elonezet.tervezettIdo ? (
            <p className="text-neutral-200" data-social-tervezett-ido={elonezet.tervezettIdo.utc}>
              {t('studio.socialPost.plannedTime', { time: elonezet.tervezettIdo.helyi })}
            </p>
          ) : null}
          {/* `kozossegi-poszt-2` D4: an invented demo company's post goes out only labelled. */}
          {elonezet.bemutato ? (
            <p className="text-amber-200" data-social-bemutato>
              {t('studio.socialPost.demoCompany')}
            </p>
          ) : null}
          {/* `kozossegi-kezi-ut` D3: computed at read, never stored */}
          {n.lejart ? (
            <p className="font-semibold text-amber-200" data-social-lejart>
              {t('studio.socialPost.expired')}
            </p>
          ) : null}
          {/* `kozossegi-kezi-ut` D2: the open rework request, until the next approval */}
          {poszt.visszajelzes ? (
            <p className="text-amber-200" data-social-visszajelzes>
              {t('studio.socialPost.reworkAsked', { when: ido(poszt.visszajelzes.mikor, lang), text: poszt.visszajelzes.szoveg })}
            </p>
          ) : null}
          <p>{t('studio.socialPost.modified', { when: ido(poszt.modositva, lang) })}</p>
          {poszt.jovahagyva ? <p>{t('studio.socialPost.approvedAt', { when: ido(poszt.jovahagyva, lang) })}</p> : null}
          {/* `meta-kapu` D5: what the client's own gateway reported; the Studio itself posts nothing. */}
          {(poszt.kikuldesek ?? []).map((k) => (
            <p key={`${k.platform}-${k.postId ?? 'kezi'}`} className="text-neutral-200" data-social-kikuldes={k.platform}>
              {t('studio.socialPost.sentLine', { kind: k.kezi ? 'manual' : k.idozitve ? 'scheduled' : 'sent', platform: k.platform, when: ido(k.ido, lang) })}{' '}
              {k.permalink ? (
                <a className="underline" href={k.permalink} target="_blank" rel="noopener noreferrer" data-social-permalink>
                  {t('studio.socialPost.open')}
                </a>
              ) : k.kezi ? null : (
                t('studio.socialPost.noPermalink')
              )}
            </p>
          ))}
          <code className="block break-all text-neutral-500">{poszt.id}</code>
        </header>

        <Megallapitasok n={n} />

        <Kepek n={n} rajzolhat={rajzolhat} fut={fut} activeDrawFormat={activeDrawFormat} rajzol={rajzol} masol={masol} />

        {terv ? (
          <div className="space-y-2 border border-neutral-700 p-2" data-social-terv>
            <p className="text-xs font-semibold text-neutral-100">{t('studio.socialPost.planHeading')}</p>
            {terv.elonezet.youtube ? (
              <p className="text-xs text-neutral-200" data-social-terv-cim>
                {t('studio.socialPost.planTitle', { title: terv.elonezet.youtube.cim, kind: terv.elonezet.youtube.fajtaCimke, visibility: terv.elonezet.youtube.lathatosagCimke })}
                {terv.elonezet.youtube.cimkek ? <span className="block">{t('studio.socialPost.tagsLine', { tags: terv.elonezet.youtube.cimkek })}</span> : null}
              </p>
            ) : null}
            <pre className="max-h-60 overflow-auto whitespace-pre-wrap text-xs text-neutral-200">{terv.elonezet.kommentar}</pre>
            {terv.elonezet.kepAltok.some((a) => a !== '') ? (
              <ul className="space-y-1 text-xs text-neutral-300" data-social-terv-altok>
                {terv.elonezet.kepAltok.map((a, i) => (a ? <li key={i}>{t('studio.socialPost.planAlt', { n: i + 1, alt: a })}</li> : null))}
              </ul>
            ) : null}
            {terv.findings
              .filter((f) => f.code === 'atiras-kert')
              .map((f) => (
                <p key={f.code} className="text-xs text-amber-200" data-social-terv-atiras>
                  {t('studio.socialPost.planFinding', { message: f.message })}
                </p>
              ))}
            {terv.blokkolo.length > 0 ? (
              <ul className="space-y-1 text-xs text-red-300">
                {terv.blokkolo.map((b, i) => (
                  <li key={`${b.code}-${i}`}>{b.message}</li>
                ))}
              </ul>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={FO_GOMB} disabled={fut || terv.blokkolo.length > 0} aria-busy={fut && activeAction === 'confirm'} onClick={megerosit} data-social-megerosit>
                {fut && activeAction === 'confirm' ? t('studio.socialPost.saving') : t('studio.socialPost.confirm')}
              </button>
              <button type="button" className={GOMB} disabled={fut} onClick={() => setTerv(null)}>
                {t('studio.socialPost.cancel')}
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          {poszt.allapot === 'draft' && jovahagyhat && !terv ? (
            <button type="button" className={FO_GOMB} disabled={fut} aria-busy={fut && activeAction === 'plan'} onClick={tervKer} data-social-jovahagy>
              {fut && activeAction === 'plan' ? t('studio.socialPost.working') : t('studio.socialPost.approveFor', { platform: szabaly.label })}
            </button>
          ) : null}
          {poszt.allapot === 'draft' && !jovahagyhat ? <span className="text-xs text-neutral-400">{t('studio.socialPost.needsPublishRight')}</span> : null}
          {kesz && elonezet.youtube ? (
            <button type="button" className={FO_GOMB} onClick={() => masol(elonezet.youtube?.cim ?? '', t('studio.socialPost.titleCopied'))} data-social-masol-cim>
              {t('studio.socialPost.copyTitle')}
            </button>
          ) : null}
          {kesz ? (
            <>
              <button
                type="button"
                className={FO_GOMB}
                onClick={() =>
                  masol(
                    elonezet.kommentar,
                    poszt.platform === 'instagram'
                      ? t('studio.socialPost.captionCopied')
                      : elonezet.youtube
                        ? t('studio.socialPost.descriptionCopied')
                        : t('studio.socialPost.postCopied'),
                  )
                }
                data-social-masol
              >
                {elonezet.youtube ? t('studio.socialPost.copyDescription') : t('studio.socialPost.copyText')}
              </button>
              {elonezet.youtube?.cimkek ? (
                <button type="button" className={GOMB} onClick={() => masol(elonezet.youtube?.cimkek ?? '', t('studio.socialPost.tagsCopied'))} data-social-masol-cimkek>
                  {t('studio.socialPost.copyTags')}
                </button>
              ) : null}
              {elonezet.kepUrl && elonezet.kepUrlek.length === 1 ? (
                <a className={GOMB} href={elonezet.kepUrl} download={`${poszt.id}${elonezet.kepUrl.slice(elonezet.kepUrl.lastIndexOf('.'))}`} data-social-kep-letoltes>
                  {elonezet.youtube ? t('studio.socialPost.downloadThumbnail') : t('studio.socialPost.downloadImage')}
                </a>
              ) : null}
              {elonezet.kepUrlek.length > 1 ? (
                <a className={GOMB} href={socialKepCsomagUrl(poszt.id)} download={`${poszt.id}-kepek.zip`} data-social-kep-csomag>
                  {t('studio.socialPost.downloadZip')}
                </a>
              ) : null}
              {elonezet.bioLink ? (
                <button type="button" className={GOMB} onClick={() => masol(elonezet.bioLink ?? '', t('studio.socialPost.bioLinkCopied'))} data-social-biolink>
                  {t('studio.socialPost.copyBioLink')}
                </button>
              ) : null}
            </>
          ) : null}
          {poszt.allapot === 'jovahagyva' && jovahagyhat ? (
            <button type="button" className={GOMB} disabled={fut} aria-busy={fut && activeAction === 'backToDraft'} onClick={visszaPiszkozatba} data-social-vissza-piszkozatba>
              {fut && activeAction === 'backToDraft' ? t('studio.socialPost.saving') : t('studio.socialPost.backToDraft')}
            </button>
          ) : null}
          {(poszt.allapot === 'draft' || poszt.allapot === 'jovahagyva') && jovahagyhat && !atirasKerdes ? (
            <button type="button" className={GOMB} disabled={fut} onClick={() => setAtirasKerdes(true)} data-social-atiras>
              {t('studio.socialPost.requestRewrite')}
            </button>
          ) : null}
          {poszt.allapot !== 'draft' && rajzolhat ? (
            <button type="button" className={GOMB} disabled={fut} aria-busy={fut && activeAction === 'copy'} onClick={masolat} data-social-masolat>
              {fut && activeAction === 'copy' ? t('studio.socialPost.saving') : t('studio.socialPost.copyAsDraft')}
            </button>
          ) : null}
          {poszt.allapot === 'jovahagyva' && !kitettKerdes ? (
            <button type="button" className={GOMB} disabled={fut} onClick={() => setKitettKerdes(true)} data-social-kitettem>
              {t('studio.socialPost.markPosted')}
            </button>
          ) : null}
          {kitettKerdes ? (
            <span className="flex flex-wrap items-center gap-2 text-xs text-neutral-300">
              <label className="flex items-center gap-2">
                {t('studio.socialPost.postLinkLabel')}
                <input
                  type="url"
                  value={kitettLink}
                  onChange={(e) => setKitettLink(e.target.value)}
                  placeholder="https://"
                  className="w-64 border border-neutral-700 bg-neutral-900 px-2 py-1 text-neutral-100"
                  data-social-kitettem-link
                />
              </label>
              <button type="button" className={FO_GOMB} disabled={fut} aria-busy={fut && activeAction === 'markPosted'} onClick={kitettem} data-social-kitettem-igen>
                {fut && activeAction === 'markPosted' ? t('studio.socialPost.saving') : t('studio.socialPost.record')}
              </button>
              <button type="button" className={GOMB} disabled={fut} onClick={() => setKitettKerdes(false)}>
                {t('studio.socialPost.cancel')}
              </button>
            </span>
          ) : null}
          {atirasKerdes ? (
            <span className="flex w-full flex-col gap-2 text-xs text-neutral-300">
              <label className="flex flex-col gap-1">
                {t('studio.socialPost.rewritePrompt')}
                <textarea
                  value={atirasSzoveg}
                  onChange={(e) => setAtirasSzoveg(e.target.value)}
                  maxLength={VISSZAJELZES_MAX}
                  rows={3}
                  className="border border-neutral-700 bg-neutral-900 p-2 text-neutral-100"
                  data-social-atiras-szoveg
                />
              </label>
              <span className="flex items-center gap-2">
                <button type="button" className={FO_GOMB} disabled={fut || atirasSzoveg.trim() === ''} aria-busy={fut && activeAction === 'rewrite'} onClick={atirasKer} data-social-atiras-igen>
                  {fut && activeAction === 'rewrite' ? t('studio.socialPost.saving') : t('studio.socialPost.submitRewrite')}
                </button>
                <button type="button" className={GOMB} disabled={fut} onClick={() => setAtirasKerdes(false)}>
                  {t('studio.socialPost.cancel')}
                </button>
                <span className="text-neutral-500">
                  {Array.from(atirasSzoveg).length} / {VISSZAJELZES_MAX}
                </span>
              </span>
            </span>
          ) : null}
          {poszt.allapot === 'kikuldve' && visszavonhat && !visszavonKerdes ? (
            <button type="button" className={GOMB} disabled={fut} onClick={() => setVisszavonKerdes(true)} data-social-kikuldes-visszavon>
              {t('studio.socialPost.withdrawSend')}
            </button>
          ) : null}
          {visszavonKerdes ? (
            <span className="flex flex-wrap items-center gap-2 text-xs text-neutral-300">
              {t('studio.socialPost.withdrawExplain')}
              <button type="button" className={GOMB} disabled={fut} aria-busy={fut && activeAction === 'withdraw'} onClick={kikuldesVisszavon} data-social-kikuldes-visszavon-igen>
                {fut && activeAction === 'withdraw' ? t('studio.socialPost.saving') : t('studio.socialPost.withdrawYes')}
              </button>
              <button type="button" className={GOMB} disabled={fut} onClick={() => setVisszavonKerdes(false)}>
                {t('studio.socialPost.cancel')}
              </button>
            </span>
          ) : null}
          {poszt.allapot !== 'elvetett' && poszt.allapot !== 'kikuldve' && !elvetKerdes ? (
            <button type="button" className={GOMB} disabled={fut} onClick={() => setElvetKerdes(true)} data-social-elvet>
              {t('studio.socialPost.discard')}
            </button>
          ) : null}
          {elvetKerdes ? (
            <span className="flex items-center gap-2 text-xs text-neutral-300">
              {t('studio.socialPost.discardConfirm')}
              <button type="button" className={GOMB} disabled={fut} aria-busy={fut && activeAction === 'discard'} onClick={elvet} data-social-elvet-igen>
                {fut && activeAction === 'discard' ? t('studio.socialPost.saving') : t('studio.socialPost.discardYes')}
              </button>
              <button type="button" className={GOMB} disabled={fut} onClick={() => setElvetKerdes(false)}>
                {t('studio.socialPost.cancel')}
              </button>
            </span>
          ) : null}
        </div>

        {poszt.platform === 'instagram' && poszt.allapot === 'jovahagyva' && elonezet.kepUrl && !elonezet.grafika ? (
          <p className="text-xs text-neutral-400">
            {t('studio.socialPost.instagramCropNote')}
          </p>
        ) : null}

        <p role="status" aria-live="polite" className={uzenet?.hiba ? 'text-xs text-red-300' : 'text-xs text-neutral-200'}>
          {uzenet?.szoveg ?? ''}
        </p>
        {kezi !== null ? (
          <textarea readOnly value={kezi} ref={(el) => el?.select()} rows={6} className="w-full border border-neutral-700 bg-neutral-900 p-2 text-xs text-neutral-100" aria-label={t('studio.socialPost.manualCopyAria')} />
        ) : null}
      </div>
    </article>
  );
}

export default function SocialPosztPanel({
  posztok,
  cegNev,
  logoUrl,
  jovahagyhat,
  rajzolhat,
  visszavonhat = false,
}: {
  posztok: SocialPosztNezet[];
  cegNev: string;
  logoUrl: string;
  jovahagyhat: boolean;
  /** `content.write`: may have the Studio draw a draft's image. */
  rajzolhat: boolean;
  /** `meta-kapu` 4.4: the viewer may take a recorded send back (`editors.manage`, the admin). */
  visszavonhat?: boolean;
}) {
  const t = useTranslations();
  const [allapot, setAllapot] = useState<SocialPosztAllapot>('draft');

  // The Studio link points at `#<id>`, and carries `poszt=<id>` too, which survives the sign-in: open that
  // post's state and bring it into view once, after mount.
  useEffect(() => {
    const id = window.location.hash.slice(1) || (new URLSearchParams(window.location.search).get('poszt') ?? '');
    const cel = posztok.find((n) => n.poszt.id === id);
    if (!cel) return;
    setAllapot(cel.poszt.allapot);
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }));
  }, [posztok]);

  const szam = (a: SocialPosztAllapot) => posztok.filter((n) => n.poszt.allapot === a).length;
  // `kozossegi-kezi-ut` D3: approved posts past their planned time, counted beside Jóváhagyva
  const lejart = posztok.filter((n) => n.lejart).length;
  const lathato = posztok.filter((n) => n.poszt.allapot === allapot);

  return (
    <div className="space-y-4" data-social-panel>
      <p className="text-xs text-neutral-400">
        {t('studio.socialPost.panelIntro')}
      </p>
      <p className="text-xs text-neutral-400" data-social-meta-kapu>
        {t('studio.socialPost.metaGateNote')}
      </p>
      <div role="group" aria-label={t('studio.socialPost.filterLabel')} className="flex flex-wrap gap-2">
        {SOCIAL_POSZT_ALLAPOTOK.map((a) => (
          <button key={a} type="button" aria-pressed={a === allapot} onClick={() => setAllapot(a)} className={a === allapot ? FO_GOMB : GOMB} data-social-szuro={a}>
            {t(ALLAPOT_KULCS[a])} ({szam(a)}){a === 'jovahagyva' && lejart > 0 ? <span data-social-lejart-szam={lejart}>{t('studio.socialPost.expiredCount', { count: lejart })}</span> : null}
          </button>
        ))}
      </div>
      {lathato.length === 0 ? (
        <p className="text-sm text-neutral-300">
          {posztok.length === 0 ? t('studio.socialPost.emptyAll') : t('studio.socialPost.emptyState')}
        </p>
      ) : (
        lathato.map((n) => <PosztKartya key={n.poszt.id} n={n} cegNev={cegNev} logoUrl={logoUrl} jovahagyhat={jovahagyhat} rajzolhat={rajzolhat} visszavonhat={visszavonhat} />)
      )}
    </div>
  );
}
