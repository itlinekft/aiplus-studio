/**
 * A bérlő betűi (renderelve: `tenant:init`, a téma írta át). A `next/font` hívás modul-szintű, literál opciókkal.
 * A változó-nevek a mag `globals.css`-ének betű-tokenjeit táplálják (`brand.css`).
 *
 * A téma három betűje a terv szerint: Newsreader (címsor), Hanken Grotesk (törzs), JetBrains Mono
 * (címke, képhelyőrző). A címsor-betű saját változót kap (`--font-display`).
 */
import { Hanken_Grotesk, JetBrains_Mono, Newsreader } from 'next/font/google';

const display = Newsreader({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500"],
  variable: "--font-newsreader",
  display: "swap",
});

const sans = Hanken_Grotesk({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  variable: "--font-hanken-grotesk",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin", "latin-ext"],
  weight: ["400"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

/** A `<html>` elem osztálya: a betű-változók. */
export const htmlClassName = `${display.variable} ${sans.variable} ${mono.variable}`;
