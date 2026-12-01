# `voice/` — a hangnem-kapu szólistái

Ez a könyvtár **ADAT, nem kód**. A `src/lib/studio/voice.ts` motor semmit nem ismer abból,
ami itt áll: a kifejezéseket futásidőben olvassa be innen (`src/lib/studio/voice-lista.ts`).

`studio-native-articles` 4.1–4.3.

## Miért nincs a motorba sütve

Mérve a referencia-plugin auditján: **egy skillbe írt SZÁM egy adat-frissítést kiadássá
tett.** Aki egy szófordulatot akart felvenni, kódot szerkesztett, tesztet futtatott és
kiadást csinált — vagy, sokkal gyakrabban, nem vette fel.

Ebből következik a mai alak: **egy sor hozzáadása ehhez a könyvtárhoz nem kód-változás.**
Ezt nem ígéret tartja, hanem selftest méri (`voice.test.ts`, „a szólista bővítése nem
igényel kód-változást").

## A formátum

Kategóriánként egy `.txt`, **soronként egy kifejezés**:

- a `#`-kal kezdődő sor és az üres sor **megjegyzés** — itt lehet indokolni, miért került
  fel egy fordulat,
- a kisbetű/nagybetű nem számít,
- a szóközök rugalmasan illeszkednek, tehát a sortöréssel elválasztott „in this
  article" is fennakad,
- a szóhatár számít: a `tbd` a `tbd`-re illeszkedik, a `tbdfoo`-ra nem.

**A KATEGÓRIA A FÁJLNÉV.** Új kategóriához új fájl kell, és semmi más — a motor a
könyvtárat listázza, nem egy beégetett kategória-felsorolást jár be.

## Amit ez a kapu NEM tesz

Nem blokkol. A megállapítás a cikk-audit eredményébe kerül, `figyelmeztetes` fokozattal, és
a mentést nem akadályozza (4.5). A publikálás emberi kapu marad.

⚠ És nem is ítél: **egy szólista a FORDULATOT ismeri fel, nem a rossz írást.** Egy
„guarantee" szó egy mért rendelkezésre-állás mellett teljesen helyénvaló. A kapu dolga az,
hogy a szerző ODANÉZZEN — nem az, hogy helyette döntsön.

**Mérve 2026-09-25, a hat élő cikken:** a mai listák **egyetlen** találatot adnak, a
`claude-4-7-vs-4-6-orchestration` kétszer leírt „placeholder" szaván — és az ott
HELYÉNVALÓ: a cikk arról szól, hogy egy kapu kimenete placeholder volt. Ez a kapu tipikus
találata, nem a kivétel. Ezért nem blokkol, és ezért nincs olyan teszt, ami a hat cikkre
nulla találatot állítana: az vagy a listát húzná le a meglévő szövegig, vagy a cikkeket
íratná át egy stílus-jelzés kedvéért.

## Nyelv

Egy fájlban áll az angol és a magyar fordulat is. A hat mai cikk angol, a lap kétnyelvű; a
nyelv szerinti bontás akkor lesz esedékes, ha a lista annyira nő, hogy a másik nyelv
fordulatai zavarnak — addig a bontás olyan szerkezet volna, amit semmi nem indokol.
