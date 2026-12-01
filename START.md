# Fejlesztőknek / For developers

Saját oldalt a [README](README.md) „Beállítás Claude-dal” részével állítasz be; ez az oldal a mag fejlesztőinek szól. /
To set up your own site, follow the README's "Set up your own site with Claude" section; this page is for developers of
the core.

Node 24, npm.

    npm install
    npm run check        # a mag kapui
    npm run build

Fejlesztői Studio (eldobható tárral, a seedből):

    npm run studio:dev   # kiírja a szerver-indító sort és a munkamenet-sütit

Új bérlő a saját leírójából:

    npm run berlo:init -- --leiro <berlo.json> --cel . --felulir
    npm run berlo:arculat -- --leiro <berlo.json> --cel .
    git config merge.ours.driver true
