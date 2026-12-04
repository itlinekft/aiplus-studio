# Fejlesztőknek / For developers

Saját oldalt a [README](README.md) „Beállítás Claude-dal” részével állítasz be; ez az oldal a mag fejlesztőinek szól. /
To set up your own site, follow the README's "Set up your own site with Claude" section; this page is for developers of
the core.

Node 24, npm.

    npm install
    npm run check        # a mag kapui
    npm run build

Kódoló agentnek / For a coding agent: [AGENTS.md](AGENTS.md), a témák a `docs/guide/` mappában / the topics in
`docs/guide/`.

Fejlesztői Studio (eldobható tárral, a seedből):

    npm run studio:dev   # kiírja a szerver-indító sort és a munkamenet-sütit

Új bérlő a saját leírójából:

    npm run tenant:init -- --leiro <berlo.json> --cel . --felulir
    npm run tenant:brand -- --leiro <berlo.json> --cel .
    git config merge.ours.driver true
