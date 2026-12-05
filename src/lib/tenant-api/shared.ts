/**
 * The client-safe part of the TENANT API (`tenant-extension-points`): pure helpers and types that a
 * `'use client'` tenant component may import. This file must never pull in a server module (store, `node:fs`).
 * The version and the breaking-change rule: `./index.ts`.
 */
export { Link, getPathname, redirect, usePathname, useRouter } from '../../i18n/navigation.ts';
export type { Locale } from '../../i18n/routing.ts';
export { cn } from '../utils.ts';
export type { FaqEntry, Localized, MagSzoveg as CoreText } from '../blocks/types.ts';
export { urlFor } from '../site-map.ts';
// `tenant-extension-gaps` D4: the section planner a tenant's page renderer calls (pure, client-safe).
export { planSections, seamCount } from '../blocks/section-config.ts';
export type { SectionPlan, Surface } from '../blocks/section-config.ts';
export { BEALLITASOK_ESEMENY as CONSENT_SETTINGS_EVENT } from '../suti-hozzajarulas.ts';
export { durationLabel, youtubeEmbedSrc, youtubeId, youtubePlaylistId, youtubePlaylistUrl, youtubeWatchUrl } from '../youtube.ts';
