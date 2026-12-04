/**
 * THE PLATFORM TABLE of a social post draft — `social-drafts` D2. Ported from the partner Studio's
 * `social-poszt-platformok.ts` (its values and their sources), trimmed to what this Studio uses.
 *
 * ⚠ CLIENT-SAFE on purpose: no imports. The Studio „Közösségi" tab (a client component) reads the labels and limits
 * from here; `social-poszt.ts` needs `node:crypto` and must stay out of the browser bundle.
 *
 * X is left out: the Studio has no X preview and no client asked for an X approval loop yet (`social-drafts` D2).
 * YouTube is the fourth platform since `youtube-platform`: a video's title, description and
 * settings as a draft. The video file itself is uploaded by the person in YouTube Studio; the Studio stores none.
 */

export type SocialPosztPlatform = 'facebook' | 'instagram' | 'linkedin' | 'youtube';
export const SOCIAL_POSZT_PLATFORM_IDK = ['facebook', 'instagram', 'linkedin', 'youtube'] as const satisfies readonly SocialPosztPlatform[];

/** A rule value and where it comes from — a number without a source is a guess. */
export type ForrasosErtek = { readonly ertek: number; readonly forras: string };

export type SocialPosztPlatformSzabaly = {
  readonly label: string;
  /**
   * `link`: a link post — the URL goes into the text (Facebook, LinkedIn). `kep`: an image post — the caption carries
   * no clickable link, the image is the post and the link goes to the profile's bio (Instagram). `video`
   * (`youtube-platform` D1): the assembled text is a video's description with the link in it; the video is uploaded by
   * the person, and the image is an optional thumbnail.
   */
  readonly tipus: 'link' | 'kep' | 'video';
  /** The ASSEMBLED text (text + link + hashtags): the hard limit; above it the post cannot be approved. */
  readonly szovegMax: ForrasosErtek;
  /** What `szovegMax` counts: characters (code points), or UTF-8 bytes (YouTube's description, `youtube-platform` D2). */
  readonly szovegEgyseg: 'karakter' | 'bajt';
  /** Hashtags in the assembled text, inline `#…` counted too; above it the post cannot be approved. */
  readonly hashtagMax: ForrasosErtek;
  /** Where the feed cuts with „…továbbiak": characters OR lines, whichever comes first. Approximate. */
  readonly vagas: { readonly karakter: number; readonly sor: number; readonly megjegyzes: string };
  /** The most images one post may carry (`kozossegi-poszt-2` D2): one image is a single-image post, more a carousel. */
  readonly kepMax: ForrasosErtek;
  /**
   * The file the Studio draws for this platform (`kozossegi-poszt-2` D1): `jpeg` always (Instagram's API takes JPEG
   * only), or `kisebb`: PNG unless the JPEG of the same slides is smaller.
   */
  readonly kepKimenet: { readonly ertek: 'jpeg' | 'kisebb'; readonly forras: string };
  /**
   * The platform's own scheduling window for an API post, or `null` when it has none (the relay will hold the post
   * until its time). A planned time outside it is a warning, never a block (`kozossegi-poszt-2` D3).
   */
  readonly utemezes: { readonly minPerc: number; readonly maxNap: number; readonly forras: string } | null;
  /**
   * The sizes the Studio draws for this platform, the first one the default (`youtube-platform` D4): the feed's 4:5 and
   * 1:1, or YouTube's 16:9 thumbnail and 9:16 Shorts cover.
   */
  readonly kepFormatumok: readonly SocialKepFormatum[];
  /**
   * The file types the platform's API takes for an uploaded image (`kozossegi-anyagok` D2), by the asset name's
   * extension. Another type is a warning (`kep-formatum`): posted by hand, the apps convert most images.
   */
  readonly kepTipusok: { readonly ertek: readonly FeltoltottKepTipus[]; readonly forras: string };
  /**
   * The width:height range a feed image may have (`kozossegi-anyagok` D2), or `null` when the platform states none.
   * Outside it is a warning (`kep-arany`): the app asks for a crop. YouTube's thumbnail ratio follows the video's kind.
   */
  readonly kepArany: { readonly min: number; readonly max: number; readonly cimke: string; readonly forras: string } | null;
};

/** The extensions an uploaded Studio image can have (`assets.ts` `EXT_MIME`). */
export type FeltoltottKepTipus = 'jpg' | 'png' | 'gif' | 'webp' | 'avif';

const PARTNER = 'ported from the partner Studio platform table (2026-10-11/12 measurements)';

export const SOCIAL_POSZT_PLATFORMOK: Readonly<Record<SocialPosztPlatform, SocialPosztPlatformSzabaly>> = {
  facebook: {
    label: 'Facebook',
    tipus: 'link',
    szovegMax: { ertek: 63206, forras: `${PARTNER}; Postiz facebook.provider.ts` },
    szovegEgyseg: 'karakter',
    hashtagMax: { ertek: 5, forras: 'editorial limit (at most 5, relevant, never invented), not a platform one' },
    vagas: { karakter: 477, sor: 5, megjegyzes: 'studio.socialPlatforms.facebookVagasMegjegyzes' },
    kepMax: { ertek: 10, forras: `${PARTNER}; no Pages API page states a multi-photo ceiling (read 2026-11-06)` },
    kepKimenet: { ertek: 'kisebb', forras: 'Page photos take PNG and JPEG: the smaller file of the same slides' },
    utemezes: {
      minPerc: 10,
      maxNap: 30,
      forras: 'https://developers.facebook.com/docs/pages-api/posts: "between 10 minutes and 30 days from the time of the API request"',
    },
    kepFormatumok: ['4x5', '1x1'],
    kepTipusok: { ertek: ['jpg', 'png'], forras: 'Page photos take PNG and JPEG (the kepKimenet source); WebP and AVIF are not listed' },
    kepArany: null,
  },
  instagram: {
    label: 'Instagram',
    tipus: 'kep',
    szovegMax: { ertek: 2200, forras: `${PARTNER}; Postiz instagram.provider.ts` },
    szovegEgyseg: 'karakter',
    hashtagMax: { ertek: 5, forras: "Instagram's own 5-hashtag guidance + the editorial limit" },
    vagas: { karakter: 125, sor: 2, megjegyzes: 'studio.socialPlatforms.instagramVagasMegjegyzes' },
    kepMax: {
      ertek: 20,
      forras: 'https://developers.facebook.com/docs/instagram-platform/content-publishing: "Carousels are limited to 20 images, videos, or a mix of the two."',
    },
    kepKimenet: {
      ertek: 'jpeg',
      forras: 'https://developers.facebook.com/docs/instagram-platform/content-publishing: "JPEG is the only image format supported."',
    },
    // No native scheduling in the content-publishing API: the relay holds the post (social-test-setup plan, T-IG-04).
    utemezes: null,
    kepFormatumok: ['4x5', '1x1'],
    kepTipusok: { ertek: ['jpg'], forras: 'https://developers.facebook.com/docs/instagram-platform/content-publishing: "JPEG is the only image format supported."' },
    kepArany: {
      min: 4 / 5,
      max: 1.91,
      cimke: 'studio.socialPlatforms.instagramKepArany',
      forras: 'docs/plans/2026-11-06-social-test-setup.md §2 (Instagram content publishing: "aspect 4:5 to 1.91:1")',
    },
  },
  linkedin: {
    label: 'LinkedIn',
    tipus: 'link',
    szovegMax: { ertek: 3000, forras: `${PARTNER}; Posts API FIELD_LENGTH_TOO_LONG` },
    szovegEgyseg: 'karakter',
    hashtagMax: { ertek: 5, forras: 'editorial limit (at most 5, relevant, never invented), not a platform one' },
    vagas: { karakter: 210, sor: 3, megjegyzes: 'studio.socialPlatforms.linkedinVagasMegjegyzes' },
    kepMax: {
      ertek: 20,
      forras:
        'https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/multiimage-post-api: "minimum of 2 images and maximum of 20 images"',
    },
    kepKimenet: { ertek: 'kisebb', forras: 'MultiImage API: "JPG, GIF, and PNG formats": the smaller file of the same slides' },
    // The Posts API publishes at once (`PUBLISHED` only): the relay holds the post.
    utemezes: null,
    kepFormatumok: ['4x5', '1x1'],
    kepTipusok: { ertek: ['jpg', 'png', 'gif'], forras: 'MultiImage API: "JPG, GIF, and PNG formats"' },
    kepArany: null,
  },
  // `youtube-platform` D2. Read 2026-11-06 from https://developers.google.com/youtube/v3/docs/videos and the help pages.
  youtube: {
    label: 'YouTube',
    tipus: 'video',
    szovegMax: {
      ertek: 5000,
      forras: 'https://developers.google.com/youtube/v3/docs/videos: snippet.description "has a maximum length of 5000 bytes"',
    },
    szovegEgyseg: 'bajt',
    hashtagMax: {
      ertek: 3,
      forras:
        "https://support.google.com/youtube/answer/6390658: up to three show by the title, more than 60 and YouTube ignores them all; the family's own channel pipeline uses 3 for YouTube too (its publish.py HASHTAG_MAX)",
    },
    vagas: {
      karakter: 160,
      sor: 3,
      megjegyzes: 'studio.socialPlatforms.youtubeVagasMegjegyzes',
    },
    kepMax: { ertek: 1, forras: 'one custom thumbnail per video: https://developers.google.com/youtube/v3/docs/thumbnails/set' },
    kepKimenet: { ertek: 'kisebb', forras: 'https://developers.google.com/youtube/v3/docs/thumbnails/set: "image/jpeg, image/png": the smaller file' },
    // `status.publishAt` states no window: it needs a `private`, never-published video (`youtube-platform` D3).
    utemezes: null,
    kepFormatumok: ['16x9', '9x16'],
    kepTipusok: {
      ertek: ['jpg', 'png'],
      forras: 'https://developers.google.com/youtube/v3/docs/thumbnails/set (read 2026-11-06): "image/jpeg, image/png", at most 50 MB',
    },
    // the thumbnail's ratio follows the video's kind (`YOUTUBE_BELYEGKEP`), checked in the YouTube findings
    kepArany: null,
  },
};

/**
 * An uploaded YouTube thumbnail (`kozossegi-anyagok` D2), read 2026-11-06 from https://support.google.com/youtube/answer/72431:
 * "a minimum width of 640 pixels for videos and a minimum height of 640 pixels for Shorts"; 16:9 for videos, 9:16 for Shorts.
 */
export const YOUTUBE_BELYEGKEP_MIN_OLDAL = 640;

/** The platform of a stored or requested value — every tool input checks it. */
export function ervenyesPlatform(p: string): p is SocialPosztPlatform {
  return (SOCIAL_POSZT_PLATFORM_IDK as readonly string[]).includes(p);
}

/**
 * The states, with their Hungarian labels for the Studio tab. `kikuldve` (`meta-kapu` D5): the client's own gateway
 * reported the post sent; the Studio itself still posts nothing. A sent post is closed like a discarded one.
 */
export type SocialPosztAllapot = 'draft' | 'jovahagyva' | 'kikuldve' | 'elvetett';
export const SOCIAL_POSZT_ALLAPOTOK = ['draft', 'jovahagyva', 'kikuldve', 'elvetett'] as const satisfies readonly SocialPosztAllapot[];
export const ALLAPOT_CIMKE: Readonly<Record<SocialPosztAllapot, string>> = {
  draft: 'Piszkozat',
  jovahagyva: 'studio.socialPost.stateApproved',
  kikuldve: 'studio.socialPost.stateSent',
  elvetett: 'Elvetve',
};

/** The platforms the gateway sends to, and so the only ones a send can be recorded for (`meta-kapu` D3). */
export const KIKULDHETO_PLATFORMOK = ['facebook', 'instagram'] as const satisfies readonly SocialPosztPlatform[];

/**
 * One recorded send (`meta-kapu` D5), checked against closed shapes before it is stored: what the gateway reported, or
 * the person's word that they put the post out by hand (`kezi`; any platform, no platform id).
 */
export type SocialKikuldes = {
  readonly platform: SocialPosztPlatform;
  /** The Graph object id (`<page>_<post>` on a Page, a number on Instagram); `null` for a post put out by hand. */
  readonly postId: string | null;
  /** The person put it out by hand (the manual path); absent on a gateway send. */
  readonly kezi?: true;
  /** The post's public address on facebook.com or instagram.com, or `null` when the gateway could not read it. */
  readonly permalink: string | null;
  /** When it went out, or when it is scheduled to (UTC ISO). */
  readonly ido: string;
  /** A Page post scheduled for later rather than published at once. */
  readonly idozitve: boolean;
  /** Who reported it, and when the Studio recorded it. */
  readonly rogzitette: string;
  readonly rogzitve: string;
};

/**
 * A send record an admin took back (`meta-kapu` 4.4): kept, never deleted, with who took it back and when, so the post's
 * history still shows that a send was once recorded.
 */
export type SocialVisszavontKikuldes = SocialKikuldes & {
  readonly visszavonta: string;
  readonly visszavonva: string;
};

/** Graph object ids are digits, a Page post's two joined with `_`. */
export const KIKULDES_POST_ID_RE = /^\d{1,32}(_\d{1,32})?$/;

/** Each platform's own hosts: a permalink must be on one of them. */
export const PERMALINK_HOSTOK: Readonly<Record<SocialPosztPlatform, readonly string[]>> = {
  facebook: ['facebook.com', 'www.facebook.com', 'm.facebook.com'],
  instagram: ['instagram.com', 'www.instagram.com'],
  linkedin: ['linkedin.com', 'www.linkedin.com'],
  youtube: ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'],
};

/** A permalink is an https address on the platform's own host (principle 12: a closed set, never a free URL). */
export function ervenyesPermalink(platform: SocialPosztPlatform, url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const hostok = PERMALINK_HOSTOK[platform] ?? [];
  // a platform's own link redirector would make a „permalink" point anywhere (review of meta-kapu, finding 5)
  const atiranyito = u.pathname === '/l.php' || u.pathname.startsWith('/l/') || u.pathname === '/redirect';
  return u.protocol === 'https:' && u.username === '' && u.password === '' && u.port === '' && hostok.includes(u.hostname) && !atiranyito && url.length <= 500;
}

/**
 * The finding codes that block approval (D3). Copy-rule findings carry the `szovegszabaly` code. `kozossegi-poszt-2`:
 * more images than the platform takes (`kep-darab`), and a demo tenant's post without the label in its text
 * (`demo-jeloles`) or on its drawn image (`demo-kep`). The planned-time findings only warn: nothing is scheduled.
 */
export const JOVAHAGYAST_BLOKKOLO: ReadonlySet<string> = new Set([
  'szoveg-hossz',
  'hashtag-szam',
  'kep-hianyzik',
  'szovegszabaly',
  // `shared-studio-plugin` D4: an unapproved named client, and unreadable rules lists on a shared site.
  'named_client',
  'rule_lists_unreadable',
  'kep-darab',
  'demo-jeloles',
  'demo-kep',
  // `youtube-platform` D2: the video's title or tags break YouTube's own rules.
  'yt-cim-hianyzik',
  'yt-cim-hossz',
  'yt-tiltott-jel',
  'yt-cimke-hossz',
]);

/* ══════════════════════════════════════════════════════════════════════════
   THE STUDIO-RENDERED IMAGE — `kozossegi-kep` D1 (client-safe: the tab reads the labels)
   ══════════════════════════════════════════════════════════════════════════ */

export type SocialKepFormatum = '4x5' | '1x1' | '16x9' | '9x16';
export const SOCIAL_KEP_FORMATUM_IDK = ['4x5', '1x1', '16x9', '9x16'] as const satisfies readonly SocialKepFormatum[];

/**
 * The two sizes the plan names (`docs/plans/2026-11-06-state-of-the-art-adoption.md` row 4) and the partner Studio's
 * crop route uses (the family's social-posting plan of 2026-10-17, §1.1): 4:5 portrait at 1080 × 1350, the feed's
 * tallest uncropped ratio, and the 1:1 square at 1080 × 1080. Not re-measured on the platforms in this change.
 */
export const SOCIAL_KEP_FORMATUMOK: Readonly<Record<SocialKepFormatum, { readonly szelesseg: number; readonly magassag: number; readonly cimke: string }>> = {
  '4x5': { szelesseg: 1080, magassag: 1350, cimke: 'studio.socialPlatforms.format4x5' },
  '1x1': { szelesseg: 1080, magassag: 1080, cimke: 'studio.socialPlatforms.format1x1' },
  // `youtube-platform` D4: the video thumbnail (16:9, at least 640 wide) and the Shorts cover (9:16, at least 640 high),
  // https://support.google.com/youtube/answer/72431. 1280 × 720 is the API's `maxres` thumbnail size.
  '16x9': { szelesseg: 1280, magassag: 720, cimke: 'studio.socialPlatforms.format16x9' },
  '9x16': { szelesseg: 1080, magassag: 1920, cimke: 'studio.socialPlatforms.format9x16' },
};

/**
 * The most slides any platform takes (`kozossegi-poszt-2` D2): the tool schema's ceiling. The platform's own limit
 * (`SOCIAL_POSZT_PLATFORMOK[p].kepMax`: Facebook 10, Instagram 20, LinkedIn 20) is the store's check.
 */
export const SOCIAL_DIA_MAX = 20;
/** A slide's title and text, in characters: what still reads on a phone. The fit check decides the rest. */
export const SOCIAL_DIA_CIM_MAX = 140;
export const SOCIAL_DIA_SZOVEG_MAX = 320;

/**
 * One slide: a title, and an optional line or two under it. Both come from the post, written by the client's Claude.
 * `hatterKep` (`kozossegi-anyagok` D3): an uploaded photo's asset name, drawn behind the text under a scrim; absent
 * when the slide has the plain background.
 */
export type SocialDia = { readonly cim: string; readonly szoveg: string | null; readonly hatterKep?: string };

/**
 * The stored slides as a redraw request sends them again (the Studio's „Újrarajzolás"): title, text and photo kept,
 * empty fields left out (`kozossegi-anyagok` D3: a redraw keeps the photo).
 */
export function ujraRajzolasDiak(g: Pick<SocialGrafika, 'diak'>): Array<{ cim: string; szoveg?: string; hatterKep?: string }> {
  return g.diak.map((d) => ({ cim: d.cim, ...(d.szoveg ? { szoveg: d.szoveg } : {}), ...(d.hatterKep ? { hatterKep: d.hatterKep } : {}) }));
}

/** The file types a slide's background photo may have: what the renderer (Satori + resvg) draws for certain. */
export const HATTERKEP_TIPUSOK: readonly FeltoltottKepTipus[] = ['jpg', 'png'];

/** An uploaded image's measured size (`kozossegi-anyagok` D2), stored on the draft by its asset name. */
export type FeltoltottKepMeret = { readonly szelesseg: number; readonly magassag: number; readonly bajt: number };

/**
 * What the Studio drew: the size and the slides' text, stored on the post so the person sees what is on the image.
 * `demoJel` (`kozossegi-poszt-2` D4): the demo mark drawn in every slide's footer, present only when one was drawn.
 */
export type SocialGrafika = {
  readonly v: 1;
  readonly formatum: SocialKepFormatum;
  readonly diak: readonly SocialDia[];
  readonly demoJel?: string;
};

/* ══════════════════════════════════════════════════════════════════════════
   THE YOUTUBE VIDEO'S OWN FIELDS — `youtube-platform` D1, D2 (client-safe: the tab shows the labels)
   ══════════════════════════════════════════════════════════════════════════ */

/** `video`: an ordinary video (16:9). `short`: a Shorts video — YouTube decides by the file (square or vertical, up to 3 minutes). */
export type YoutubeFajta = 'video' | 'short';
export const YOUTUBE_FAJTA_IDK = ['video', 'short'] as const satisfies readonly YoutubeFajta[];
export const YOUTUBE_FAJTA_CIMKE: Readonly<Record<YoutubeFajta, string>> = { video: 'studio.socialPlatforms.youtubeFajtaVideo', short: 'studio.socialPlatforms.youtubeFajtaShort' };

/** `status.privacyStatus`. The Studio's default is `private` (D3): the API makes an upload public when it is left out. */
export type YoutubeLathatosag = 'private' | 'unlisted' | 'public';
export const YOUTUBE_LATHATOSAG_IDK = ['private', 'unlisted', 'public'] as const satisfies readonly YoutubeLathatosag[];
/** YouTube Studio's own Hungarian words. */
export const YOUTUBE_LATHATOSAG_CIMKE: Readonly<Record<YoutubeLathatosag, string>> = {
  private: 'studio.socialPlatforms.youtubePrivate',
  unlisted: 'studio.socialPlatforms.youtubeUnlisted',
  public: 'studio.socialPlatforms.youtubePublic',
};
export const YOUTUBE_ALAP_LATHATOSAG: YoutubeLathatosag = 'private';

/**
 * The categories a video may be put in (`snippet.categoryId`), a closed list (principle 12). The ids are YouTube's
 * long-standing assignable ones; the list is not re-read with `videoCategories.list` here (that needs an API key), so
 * the relay checks the id against the region's list at upload.
 */
export const YOUTUBE_KATEGORIAK: Readonly<Record<string, string>> = {
  '1': 'studio.socialPlatforms.youtubeCategory1',
  '2': 'studio.socialPlatforms.youtubeCategory2',
  '10': 'studio.socialPlatforms.youtubeCategory10',
  '15': 'studio.socialPlatforms.youtubeCategory15',
  '17': 'studio.socialPlatforms.youtubeCategory17',
  '19': 'studio.socialPlatforms.youtubeCategory19',
  '20': 'studio.socialPlatforms.youtubeCategory20',
  '22': 'studio.socialPlatforms.youtubeCategory22',
  '23': 'studio.socialPlatforms.youtubeCategory23',
  '24': 'studio.socialPlatforms.youtubeCategory24',
  '25': 'studio.socialPlatforms.youtubeCategory25',
  '26': 'studio.socialPlatforms.youtubeCategory26',
  '27': 'studio.socialPlatforms.youtubeCategory27',
  '28': 'studio.socialPlatforms.youtubeCategory28',
  '29': 'studio.socialPlatforms.youtubeCategory29',
};
export const YOUTUBE_KATEGORIA_IDK = Object.keys(YOUTUBE_KATEGORIAK) as readonly string[];

/** https://developers.google.com/youtube/v3/docs/videos: the title is at most 100 characters, title and description without `<` `>`. */
export const YOUTUBE_CIM_MAX = 100;
/** The tags' total: 500 characters, commas counted, and a tag with a space counted with the quotes YouTube adds. */
export const YOUTUBE_CIMKE_OSSZ_MAX = 500;
export const YOUTUBE_TILTOTT_JEL_RE = /[<>]/;
/** What the person names the video by, so the draft and the upload meet: a file name or a note. */
export const YOUTUBE_VIDEO_JEGYZET_MAX = 200;

/**
 * A YouTube draft's own fields (`youtube-platform` D1), stored as `youtube` on the draft (`null` on the other
 * platforms). The description is the draft's assembled text (`posztKommentar`), so the length rule, the copy rules,
 * the preview and the copy button read it like any other post's text.
 */
export type YoutubeAdatok = {
  readonly v: 1;
  /** `snippet.title`: required, at most 100 characters, no `<` `>`. */
  readonly cim: string;
  /** `snippet.tags`: plain words or phrases (no `#`), at most 500 characters together as YouTube counts them. */
  readonly cimkek: readonly string[];
  readonly fajta: YoutubeFajta;
  /** The visibility the person intends at upload. */
  readonly lathatosag: YoutubeLathatosag;
  /** `snippet.categoryId` from `YOUTUBE_KATEGORIAK`, or `null`. */
  readonly kategoria: string | null;
  /** Which video this is: the person's file name or note. The Studio stores no video file. */
  readonly video: string | null;
};

/** The tags' length as YouTube counts it (snippet.tags: „Foo-Baz" is 7, „Foo Baz" is 9; the commas between them count). */
export function youtubeCimkeHossz(cimkek: readonly string[]): number {
  if (cimkek.length === 0) return 0;
  return cimkek.reduce((s, c) => s + [...c].length + (/\s/u.test(c) ? 2 : 0), 0) + (cimkek.length - 1);
}

/** The tags as they are pasted into YouTube Studio's tag field. */
export function youtubeCimkeSor(cimkek: readonly string[]): string {
  return cimkek.join(', ');
}

/** UTF-8 bytes of a text — what YouTube's description limit counts. */
export function utf8Bajt(s: string): number {
  return new TextEncoder().encode(s).length;
}

/* ══════════════════════════════════════════════════════════════════════════
   THE DEMO LABEL — `kozossegi-poszt-2` D4 (client-safe: the tab names it)
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * The word a demo tenant's post must carry. Family rule: an invented company appears in public only with a visible
 * demo label (`studio-demo-tenant`: the band and `noindex` on the site). A social post has no band, so the label is in
 * the text and on the drawn image.
 */
export const DEMO_SZO = 'bemutató';

/** Whether a text carries the demo label: „bemutató" anywhere („Bemutató poszt" too), or the word „demo" outside Hungarian. */
export function demoJelolt(szoveg: string, nyelv: string): boolean {
  const kis = szoveg.normalize('NFC').toLocaleLowerCase('hu');
  return kis.includes(DEMO_SZO) || (nyelv !== 'hu' && /(^|[^\p{L}])demo($|[^\p{L}])/u.test(kis));
}

/** The mark the Studio draws in a demo tenant's image footer, in the post's language. */
export function demoKepJel(nyelv: string): string {
  return nyelv === 'hu' ? 'Bemutató' : 'Demo';
}

/* ══════════════════════════════════════════════════════════════════════════
   THE PLANNED TIME — `kozossegi-poszt-2` D3 (client-safe: the tab shows it)
   ══════════════════════════════════════════════════════════════════════════ */

/** The zone the person thinks in: a planned time is shown in it, and an input without an offset is read in it. */
export const TERV_IDOZONA = 'Europe/Budapest';

/** A stored UTC time as the person reads it, in Budapest time („2026. november 10. 9:00"). */
export function budapestIdo(iso: string): string {
  return new Date(iso).toLocaleString('hu-HU', { timeZone: TERV_IDOZONA, dateStyle: 'long', timeStyle: 'short' });
}

/** `kozossegi-kezi-ut` D2: a rework note's ceiling, in characters (code points). */
export const VISSZAJELZES_MAX = 500;
/** `kozossegi-kezi-ut` D5: an alt text's ceiling, in code points — Instagram's `alt_text` limit, the strictest known. */
export const ALT_MAX = 1000;
/** `kozossegi-kezi-ut` D3: an approved post is overdue this many minutes after its planned time (exclusive). */
export const LEJART_PERC = 15;
