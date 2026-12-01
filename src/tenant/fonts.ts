/**
 * A bérlő betűi (renderelve: `berlo:init`). A `next/font` hívás modul-szintű, literál opciókkal.
 * A változó-nevek a mag `globals.css`-ének betű-tokenjeit táplálják (`brand.css`).
 */
import { Source_Sans_3, Source_Code_Pro } from 'next/font/google';

const sans = Source_Sans_3({
  subsets: ["latin", "latin-ext"],
  variable: "--font-source-sans-3",
  display: "swap",
});

const mono = Source_Code_Pro({
  subsets: ["latin", "latin-ext"],
  variable: "--font-source-code-pro",
  display: "swap",
});

/** A `<html>` elem osztálya: a betű-változók. */
export const htmlClassName = `${sans.variable} ${mono.variable}`;
