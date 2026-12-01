/**
 * A bérlő betűi — a „technologia" téma: IBM Plex Sans (címsor és törzs) és IBM Plex Mono
 * (címke, adat). A `next/font` hívás modul-szintű, literál opciókkal. A változó-nevek a
 * `globals.css` / `brand.css` betű-tokenjeit táplálják (`--font-sans`, `--font-mono`, `--font-heading`).
 */
import { IBM_Plex_Sans, IBM_Plex_Mono } from 'next/font/google';

const sans = IBM_Plex_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-plex-sans",
  display: "swap",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

/** A `<html>` elem osztálya: a betű-változók. */
export const htmlClassName = `${sans.variable} ${mono.variable}`;
