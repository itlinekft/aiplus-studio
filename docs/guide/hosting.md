# Hosting — Vercel, or your own server

## Vercel (the setup walk)

The code repository is imported into one Vercel project. Production (`main`) is the public site and reads the content
repository through a GitHub App that can only read it; the Studio runs on the `dev` branch's preview deployment and
writes it through a second App. Images go to the project's Blob store.

Mind the plan: Vercel's terms allow the Hobby plan for personal or non-commercial use only
(<https://vercel.com/legal/terms>, section 4). A company's site, or one set up for pay, needs the Pro plan.

## Your own server (VPS)

[deploy/vps/README.md](../../deploy/vps/README.md) runs the same site on one Linux server: the public site and the
Studio as two systemd services behind Nginx, TLS from certbot, the content still in the git content repository, images
on the server's disk. A deploy builds the new release beside the live one, checks its health and only then switches;
`previous` stays for a rollback. The one root step (`install.sh`), the deploy key and the content tokens are the
person's. Do not mix the two paths in one site. The same kit runs on an office Linux machine behind a router with ports
80 and 443 forwarded (on-prem, not measured yet; see `deploy/vps/README.md`).

## Either way

- Health: `/api/health/` answers `{"ok":true}`.
- On Vercel a GitHub App's key does not expire. A server, and a Vercel site set up earlier with two content tokens,
  uses fine-grained tokens that do expire: renew them in time ([setup.md](setup.md), "What stays the person's").
- Nothing in this repository holds a secret: the settings live in the host's environment (Vercel's project settings,
  or `/etc/aiplus-studio/*.env` on the server).
