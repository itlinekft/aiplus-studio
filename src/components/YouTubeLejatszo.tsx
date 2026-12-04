'use client';

import { useState } from 'react';

import { youtubeEmbedSrc } from '@/lib/youtube';

// THE YOUTUBE PLAYER, LOADED ON CLICK (the `video-embed` spec; ported from the reference site).
//
// Until the visitor presses play only a still is on the page: no YouTube script, no request to
// youtube.com or youtube-nocookie.com. The click creates the iframe on the privacy-enhanced host
// (youtube-nocookie.com) with autoplay — the click IS the visitor's start, so this is not an
// autoplaying video. `start` seeks (a chapter chip).
//
// ⚠ The CSP must allow the frame: `https://www.youtube-nocookie.com` in the tenant's
// `integraciok.csp.frame` (`tenant:init` writes it for every new tenant).
// ⚠ Without `poster` the still is YouTube's own thumbnail — one image request to i.ytimg.com on
// load. A tenant that wants no third-party request before the click sets its own poster.

export type YouTubeLejatszoProps = {
  id: string;
  title: string;
  /** Our poster; without it YouTube's own thumbnail is used (one image request to i.ytimg.com). */
  poster?: string;
  width?: number;
  height?: number;
  /** The play button's accessible name; the caller passes it in the page's language. */
  playLabel?: string;
  /** Controlled start: when set, the iframe is shown and starts at this second. */
  start?: number;
  /** A playlist id: the embed plays on inside the list after this video. */
  list?: string | null;
  className?: string;
};

export default function YouTubeLejatszo({
  id,
  title,
  poster,
  width = 1920,
  height = 1080,
  playLabel,
  start,
  list,
  className = '',
}: YouTubeLejatszoProps) {
  const [on, setOn] = useState(false);
  const playing = on || start !== undefined;
  const frame = `block aspect-video w-full rounded-md border border-border bg-bg-secondary ${className}`;
  if (playing) {
    return (
      <iframe
        key={start ?? 0}
        src={youtubeEmbedSrc(id, start, list)}
        title={title}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className={frame}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setOn(true)}
      aria-label={playLabel ?? title}
      data-youtube-lejatszo={id}
      className={`group relative overflow-hidden p-0 ${frame} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
    >
      <img
        src={poster ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`}
        alt=""
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
        className="block aspect-video w-full object-cover"
      />
      <span className="absolute inset-0 flex items-center justify-center" aria-hidden>
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/70 transition-colors group-hover:bg-accent">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="white" aria-hidden>
            <path d="M8 5v14l11-7z" />
          </svg>
        </span>
      </span>
      <span className="absolute bottom-2 right-2 rounded bg-black/70 px-1.5 py-0.5 text-[11px] text-white/85" aria-hidden>
        YouTube
      </span>
    </button>
  );
}
