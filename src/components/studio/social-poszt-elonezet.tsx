/**
 * THE PLATFORM PREVIEWS of a social post draft — `social-drafts` D7. Ported from the partner Studio's
 * `facebook-poszt-elonezet.tsx`, `instagram-poszt-elonezet.tsx` and the LinkedIn card in `social-poszt-panel.tsx`.
 *
 * Presentational: the panel owns the expand state. The text is the SAME string the tools answer with and the copy
 * button copies (`elonezet.kommentar`, `posztKommentar`). The account line is the site's own name and icon.
 *
 * Adapted to this Studio: no icon library (the action rows are plain labels, `aria-hidden` — they are a picture, not
 * controls), no link card (P1 does not fetch the target's served card; the link shows in the text). The image is the
 * first of the post's images (`kozossegi-kep`): a Studio-drawn one at its own 4:5 or 1:1 ratio, an uploaded original at
 * the platform's ratio with `object-cover`; a carousel shows its count on the first image, and the side panel lists
 * every image.
 *
 * `youtube-platform` D7: the YouTube card is a watch page — the thumbnail (16:9, or a phone-high 9:16 for Shorts), up to
 * three hashtags over the title as YouTube shows them, the title, the channel row, and the description box with its
 * visibility badge and its first lines. No video plays: the Studio stores none.
 */
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import type { SocialPosztNezet } from '@/lib/studio/social-poszt';

import './social-poszt.css';

export type ElonezetProps = {
  n: SocialPosztNezet;
  cegNev: string;
  logoUrl: string;
  nyitva: boolean;
  valtNyitva: () => void;
  szovegId: string;
};

function Szoveg({ n, nyitva, valtNyitva, szovegId, tovabb, gombOsztaly, elotag }: ElonezetProps & { tovabb: [string, string]; gombOsztaly: string; elotag?: ReactNode }) {
  const { elonezet, poszt } = n;
  return (
    <>
      <p id={szovegId} lang={poszt.nyelv} className="inline break-words whitespace-pre-line">
        {elotag}
        {nyitva || !elonezet.vagott.vagott ? elonezet.kommentar : `${elonezet.vagott.lathato}…`}
      </p>
      {elonezet.vagott.vagott ? (
        <>
          {' '}
          <button type="button" aria-expanded={nyitva} aria-controls={szovegId} onClick={valtNyitva} className={gombOsztaly}>
            {nyitva ? tovabb[1] : tovabb[0]}
          </button>
        </>
      ) : null}
    </>
  );
}

/** The post's first image with the carousel count on it. `arany` is the CSS aspect class when the feed crops. */
function PosztKep({ n, arany, alt }: { n: SocialPosztNezet; arany: string | null; alt: string }) {
  const { kepUrl, kepUrlek, grafika } = n.elonezet;
  if (!kepUrl) return null;
  // A Studio-drawn image already has its ratio; an uploaded one is shown as the feed would crop it.
  const osztaly = grafika ? (grafika.formatum === '1x1' ? 'aspect-square' : 'aspect-[4/5]') : (arany ?? '');
  return (
    <div className="relative">
      {/* eslint-disable-next-line @next/next/no-img-element -- the post's own image, as the person will post it */}
      <img src={kepUrl} alt={alt} className={`w-full object-cover ${osztaly}`} />
      {kepUrlek.length > 1 ? (
        <span className="absolute top-2 right-2 rounded-full bg-black/70 px-2 py-0.5 text-[12px] font-semibold text-white" data-social-kep-szam>
          1/{kepUrlek.length}
        </span>
      ) : null}
    </div>
  );
}

function Akciosor({ feliratok, osztaly }: { feliratok: string[]; osztaly: string }) {
  return (
    <div aria-hidden="true" className={osztaly}>
      {feliratok.map((f) => (
        <span key={f} className="flex h-8 items-center justify-center font-semibold">
          {f}
        </span>
      ))}
    </div>
  );
}

export function FacebookElonezet(p: ElonezetProps) {
  const t = useTranslations();
  const { n, cegNev, logoUrl } = p;
  return (
    <div className="fb-poszt rounded-lg bg-[var(--fb-wash)] p-3" data-social-elonezet="facebook">
      <div className="fb-kartya mx-auto max-w-[680px] overflow-hidden rounded-xl bg-[var(--fb-card)]">
        <div className="flex items-start gap-2 px-3 pt-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- the site's own icon, a small preview */}
          <img src={logoUrl} alt="" width={40} height={40} className="size-10 shrink-0 rounded-full border border-[var(--fb-divider)] object-contain" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{cegNev}</p>
            <p className="text-[13px] leading-4 text-[var(--fb-muted)]">{t('studio.socialPreview.nowPublic')}</p>
          </div>
        </div>
        <div className="px-3 pt-2 pb-3">
          <Szoveg {...p} tovabb={[t('studio.socialPreview.seeMore'), t('studio.socialPreview.seeLess')]} gombOsztaly="inline font-semibold hover:underline" />
        </div>
        <PosztKep n={n} arany={null} alt={t('studio.socialPreview.postImageAlt')} />
        <Akciosor feliratok={[t('studio.socialPreview.like'), t('studio.socialPreview.comment'), t('studio.socialPreview.share')]} osztaly="mx-3 grid grid-cols-3 border-t border-[var(--fb-divider)] py-1 text-[var(--fb-muted)]" />
      </div>
      <p className="mt-2 text-[12px] leading-4 text-[var(--fb-muted)]">{t('studio.socialPreview.facebookNote', { note: n.elonezet.vagott.megjegyzes })}</p>
    </div>
  );
}

export function InstagramElonezet(p: ElonezetProps) {
  const t = useTranslations();
  const { n, cegNev, logoUrl } = p;
  const kep = n.elonezet.kepUrl;
  return (
    <div className="ig-poszt rounded-lg bg-[var(--ig-wash)] p-3" data-social-elonezet="instagram">
      <div className="mx-auto max-w-[470px] overflow-hidden rounded-lg border border-[var(--ig-separator)] bg-[var(--ig-bg)]">
        <div className="flex items-center gap-3 px-3.5 py-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- the site's own icon, a small preview */}
          <img src={logoUrl} alt="" width={32} height={32} className="size-8 shrink-0 rounded-full border border-[var(--ig-separator)] object-contain" />
          <p className="min-w-0 flex-1 truncate">
            <span className="font-semibold">{cegNev}</span>
            <span className="text-[var(--ig-muted)]"> · {t('studio.socialPreview.now')}</span>
          </p>
        </div>
        {kep ? (
          <PosztKep n={n} arany="aspect-[4/5]" alt={t('studio.socialPreview.postImageAltFeed')} />
        ) : (
          <div className="flex aspect-[4/5] w-full items-center justify-center bg-[var(--ig-wash)] text-[var(--ig-muted)]" data-social-kep-hianyzik>
            {t('studio.socialPreview.noImageInstagram')}
          </div>
        )}
        <Akciosor feliratok={[t('studio.socialPreview.like'), t('studio.socialPreview.comment'), t('studio.socialPreview.send'), t('studio.socialPreview.save')]} osztaly="grid grid-cols-4 px-3 pt-1 text-[12px]" />
        <div className="px-3.5 pt-1 pb-3">
          <Szoveg
            {...p}
            tovabb={[t('studio.socialPreview.seeMoreLower'), t('studio.socialPreview.seeLessLower')]}
            gombOsztaly="inline text-[var(--ig-muted)] hover:text-[var(--ig-text)]"
            elotag={
              <>
                <span className="font-semibold">{cegNev}</span>{' '}
              </>
            }
          />
        </div>
      </div>
      <p className="mt-2 text-[12px] leading-4 text-[var(--ig-muted)]">
        {t('studio.socialPreview.instagramNote', { note: n.elonezet.vagott.megjegyzes })}
      </p>
    </div>
  );
}

/** The visibility badge's mark: a picture beside the word, so it is hidden from the reader. */
const LATHATOSAG_JEL: Readonly<Record<string, string>> = { private: '🔒', unlisted: '🔗', public: '🌐' };

export function YoutubeElonezet(p: ElonezetProps) {
  const t = useTranslations();
  const { n, cegNev, logoUrl } = p;
  const yt = n.elonezet.youtube;
  if (!yt) return null;
  const short = yt.fajta === 'short';
  const kep = n.elonezet.kepUrl;
  // A Studio-drawn image has its own ratio; an uploaded one is shown as YouTube would crop it.
  const arany = n.elonezet.grafika?.formatum === '9x16' || (!n.elonezet.grafika && short) ? 'aspect-[9/16]' : 'aspect-video';
  return (
    <div className="yt-poszt rounded-lg bg-[var(--yt-bg)] p-3" data-social-elonezet="youtube" data-yt-fajta={yt.fajta}>
      <div className={`mx-auto ${short ? 'max-w-[300px]' : 'max-w-[640px]'}`}>
        <div className={`relative overflow-hidden rounded-xl bg-[var(--yt-wash)] ${arany}`}>
          {kep ? (
            // eslint-disable-next-line @next/next/no-img-element -- the post's own thumbnail, as the person will upload it
            <img src={kep} alt={t('studio.socialPreview.videoThumbnailAlt')} className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center p-4 text-center text-[var(--yt-muted)]" data-social-kep-hianyzik>
              {t('studio.socialPreview.noThumbnail')}
            </div>
          )}
          {short ? (
            <span className="absolute top-2 left-2 rounded bg-black/70 px-1.5 py-0.5 text-[12px] font-semibold text-white" data-yt-short>
              {t('studio.socialPreview.shorts')}
            </span>
          ) : null}
        </div>
        {yt.cimMelletti.length > 0 ? (
          <p className="mt-3 text-[12px] leading-[18px] text-[var(--yt-link)]" data-yt-cim-hashtagek>
            {yt.cimMelletti.join(' ')}
          </p>
        ) : null}
        <h3 lang={n.poszt.nyelv} className={`${yt.cimMelletti.length > 0 ? 'mt-0.5' : 'mt-3'} text-[20px] leading-[28px] font-semibold break-words`} data-yt-cim>
          {yt.cim}
        </h3>
        <div className="mt-3 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- the site's own icon, a small preview */}
          <img src={logoUrl} alt="" width={40} height={40} className="size-10 shrink-0 rounded-full border border-[var(--yt-wash)] object-contain" />
          <p className="min-w-0 flex-1 truncate text-[16px] leading-[22px] font-semibold">{cegNev}</p>
          <span aria-hidden="true" className="rounded-full bg-[var(--yt-text)] px-4 py-2 text-[14px] font-semibold text-[var(--yt-bg)]">
            {t('studio.socialPreview.subscribe')}
          </span>
        </div>
        <div className="mt-3 rounded-xl bg-[var(--yt-wash)] p-3 text-[14px] leading-[20px]">
          <p className="font-semibold" data-yt-lathatosag={yt.lathatosag}>
            <span aria-hidden="true">{LATHATOSAG_JEL[yt.lathatosag]} </span>
            {yt.lathatosagCimke}
            {n.elonezet.tervezettIdo ? ` · ${n.elonezet.tervezettIdo.helyi}` : ''}
            {yt.kategoriaCimke ? ` · ${yt.kategoriaCimke}` : ''}
          </p>
          <div className="mt-1">
            <Szoveg {...p} tovabb={[t('studio.socialPreview.seeMoreLower'), t('studio.socialPreview.seeLess')]} gombOsztaly="inline font-semibold hover:underline" />
          </div>
        </div>
      </div>
      <p className="mt-2 text-[12px] leading-4 text-[var(--yt-muted)]">
        {t('studio.socialPreview.youtubeNote', { note: n.elonezet.vagott.megjegyzes })}
      </p>
    </div>
  );
}

export function LinkedinElonezet(p: ElonezetProps) {
  const t = useTranslations();
  const { n, cegNev, logoUrl } = p;
  return (
    <div className="li-poszt rounded-lg bg-[var(--li-feed)] p-3" data-social-elonezet="linkedin">
      <div className="mx-auto max-w-[552px] overflow-hidden rounded-lg border border-[var(--li-border)] bg-[var(--li-card)]">
        <div className="flex items-start gap-2 px-4 pt-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- the site's own icon, a small preview */}
          <img src={logoUrl} alt="" width={48} height={48} className="size-12 shrink-0 border border-[var(--li-border)] object-contain" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] leading-5 font-semibold">{cegNev}</p>
            <p className="text-[12px] leading-4 text-[var(--li-muted)]">{t('studio.socialPreview.companyPage')}</p>
          </div>
        </div>
        <div className="px-4 pt-2 pb-2">
          <Szoveg {...p} tovabb={[t('studio.socialPreview.seeMoreEllipsis'), t('studio.socialPreview.seeLess')]} gombOsztaly="inline text-[var(--li-muted)] hover:text-[var(--li-blue)] hover:underline" />
        </div>
        <PosztKep n={n} arany={null} alt={t('studio.socialPreview.postImageAlt')} />
        <Akciosor
          feliratok={[t('studio.socialPreview.like'), t('studio.socialPreview.comment'), t('studio.socialPreview.repost'), t('studio.socialPreview.send')]}
          osztaly="mx-4 mt-1 grid grid-cols-4 border-t border-[var(--li-border)] py-1 text-[12px] text-[var(--li-action)]"
        />
      </div>
      <p className="mt-2 text-[12px] leading-4 text-[var(--li-muted)]">{t('studio.socialPreview.linkedinNote', { note: n.elonezet.vagott.megjegyzes })}</p>
    </div>
  );
}
