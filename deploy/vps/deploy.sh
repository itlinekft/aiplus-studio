#!/bin/sh
# Deploy one commit of the AI+ Studio on a VPS (studio-vps-mode D4). Runs as the `aiplus-studio` user, never as root.
#
#   deploy.sh <ref>      fetch → build the public site and the Studio → start each new build beside the live one on
#                        the probe port → /api/health → swap `current` → restart both units → check; on ANY failure
#                        before the swap the live site keeps serving unchanged; a failure after it rolls back
#   deploy.sh rollback   swap back to `previous` and restart
#   deploy.sh status     print the live and previous commits and both roles' health
#
# Pattern from the family's VPS-hosted site (its deploy/bbsite/deploy.sh, live since 2026-11-05), without Docker:
# Node and git run on the host here.
set -eu

BASE="${AIPLUS_STUDIO_BASE:-/srv/aiplus-studio}"
ETC="${AIPLUS_STUDIO_ETC:-/etc/aiplus-studio}"
ROLES="public studio"
PROBE_PORT=48164

say() { echo "[deploy] $*" >&2; }
die() { say "$*"; exit 1; }

[ "$(id -u)" != "0" ] || die "run as the aiplus-studio user, not root: sudo -u aiplus-studio $0 $*"

# Read a KEY=value file the way systemd's EnvironmentFile= reads it (never as shell code) and print `export` lines with
# safely quoted values, so a build sees exactly what the running unit sees. Measured in the proof (systemd 255): an
# UNQUOTED backslash is dropped (`x\ny` → `xny`); inside double quotes `\n` stays as written and `\\`, `\"` unescape.
# An inline PEM key written with `\n` escapes must therefore be double-quoted.
envlines() {
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in ''|'#'*) continue ;; esac
    key=${line%%=*}
    val=${line#*=}
    case "$key" in *[!A-Za-z0-9_]*|'') die "malformed line in $1 (a key must be [A-Za-z0-9_])" ;; esac
    case "$val" in
      \"*\") val=${val#\"}; val=${val%\"}; val=$(printf '%s' "$val" | sed -e 's/\\\\/\x01/g' -e 's/\\"/"/g' -e 's/\x01/\\/g') ;;
      *) val=$(printf '%s' "$val" | sed 's/\\\(.\)/\1/g') ;;
    esac
    q=$(printf '%s' "$val" | sed "s/'/'\\\\''/g")
    printf "export %s='%s'\n" "$key" "$q"
  done < "$1"
}
# `eval "$(envlines f)"` would hide a malformed file: the subshell dies, eval still runs the lines printed before it.
load_env() { _env_out=$(envlines "$1") || die "malformed env file: $1"; eval "$_env_out"; }
envval() { sed -n "s/^$2=//p" "$1" | tail -1; }

[ -r "$ETC/deploy.env" ] || die "missing $ETC/deploy.env (install.sh writes it)"
load_env "$ETC/deploy.env"
BUILD_HEAP_MB="${BUILD_HEAP_MB:-3072}"
PROBE_SECONDS="${PROBE_SECONDS:-120}"
for r in $ROLES; do [ -r "$ETC/$r.env" ] || die "missing $ETC/$r.env (install.sh writes it)"; done

healthy() {   # port, seconds
  i=0
  while [ "$i" -lt "$2" ]; do
    # Exactly 200 on the slashed path: the site has `trailingSlash`, so /api/health answers 308, and `curl -f` takes
    # a 3xx as success (a false green measured in the proof).
    code=$(curl -s -o /dev/null -w '%{http_code}' -m 5 "http://127.0.0.1:$1/api/health/" 2>/dev/null || true)
    [ "$code" = 200 ] && return 0
    sleep 2; i=$((i + 2))
  done
  return 1
}

commit_of() { [ -L "$BASE/$1" ] && basename "$(readlink "$BASE/$1")" || echo none; }

restart_roles() {
  for r in $ROLES; do sudo -n /usr/bin/systemctl restart "aiplus-studio@$r" || return 1; done
}

check_live() {
  for r in $ROLES; do
    port=$(envval "$ETC/$r.env" PORT)
    healthy "$port" 90 || { say "$r is NOT healthy on 127.0.0.1:$port"; return 1; }
  done
}

swap_to() {   # release dir name; previous := current
  cur=$(commit_of current)
  [ "$cur" != "none" ] && [ "$cur" != "$1" ] && ln -sfn "releases/$cur" "$BASE/previous.new" && mv -T "$BASE/previous.new" "$BASE/previous"
  ln -sfn "releases/$1" "$BASE/current.new" && mv -T "$BASE/current.new" "$BASE/current"
}

case "${1:-}" in
  status)
    echo "current:  $(commit_of current)"
    echo "previous: $(commit_of previous)"
    for r in $ROLES; do
      port=$(envval "$ETC/$r.env" PORT)
      code=$(curl -s -o /dev/null -w '%{http_code}' -m 5 "http://127.0.0.1:$port/api/health/" || true)
      echo "$r: 127.0.0.1:$port health $code"
    done
    exit 0 ;;
  rollback)
    prev=$(commit_of previous)
    [ "$prev" != "none" ] || die "no previous release to roll back to"
    cur=$(commit_of current)
    ln -sfn "releases/$prev" "$BASE/current.new" && mv -T "$BASE/current.new" "$BASE/current"
    [ "$cur" != "none" ] && ln -sfn "releases/$cur" "$BASE/previous.new" && mv -T "$BASE/previous.new" "$BASE/previous"
    restart_roles || die "rollback: a unit did not restart"
    check_live && say "rolled back to $prev" || die "rolled back to $prev, but it is NOT healthy"
    exit 0 ;;
  ''|-h|--help) sed -n '2,12p' "$0"; exit 0 ;;
esac

REF="$1"
[ -n "${CODE_REMOTE:-}" ] || die "CODE_REMOTE is empty in $ETC/deploy.env"

# 1. Fetch and resolve.
if [ ! -d "$BASE/repo.git" ]; then git init -q --bare "$BASE/repo.git"; fi
git -C "$BASE/repo.git" fetch -q --prune --tags "$CODE_REMOTE" '+refs/heads/*:refs/heads/*' \
  || die "fetch from the code remote failed (the deploy key, the URL in deploy.env?)"
SHA=$(git -C "$BASE/repo.git" rev-parse -q --verify "$REF^{commit}") || die "no such commit or ref: $REF"
[ "$SHA" != "$(commit_of current)" ] || { say "$SHA is already live"; exit 0; }

# The release deploys with ITS OWN kit: a fix to the kit (measured: how env files are read) must not need a deploy
# by the old kit first. Once per run; the installed copy is replaced only by a script that parses.
if [ -z "${AIPLUS_STUDIO_KIT_SHA:-}" ] && [ -d "$BASE/kit" ]; then
  NEW_KIT="$BASE/kit/deploy.sh.$SHA"
  if git -C "$BASE/repo.git" show "$SHA:deploy/vps/deploy.sh" > "$NEW_KIT" 2>/dev/null && sh -n "$NEW_KIT"; then
    if ! cmp -s "$NEW_KIT" "$BASE/kit/deploy.sh"; then
      chmod 0755 "$NEW_KIT" && mv "$NEW_KIT" "$BASE/kit/deploy.sh"
      say "the release carries a newer deploy.sh — continuing with it"
      AIPLUS_STUDIO_KIT_SHA="$SHA" exec "$BASE/kit/deploy.sh" "$REF"
    fi
  fi
  rm -f "$NEW_KIT"
fi
say "$SHA — build (ref $REF)"

# 2. Build both roles. One checkout and one `npm ci`; each role gets a hard-linked copy so its .next is its own.
REL="$BASE/releases/$SHA"
rm -rf "$REL"; mkdir -p "$REL/src"
cleanup_failed() { rm -rf "$REL"; }
git -C "$BASE/repo.git" archive "$SHA" | tar -x -C "$REL/src"
START=$(date +%s)
( cd "$REL/src" && npm ci --no-audit --no-fund --loglevel=error ) >&2 || { cleanup_failed; die "npm ci FAILED — the live site is unchanged"; }
# The first deploy: `next build` reads the published home page, so an empty content repo gets its starting content here,
# from this release (measured on a real VPS, 2026-12-07: there was no release to seed it from). Only while nothing is
# live, so an update never writes content; a repo that holds any content is left as it is (`--if-empty`).
if [ "$(commit_of current)" = "none" ]; then
  say "first deploy: checking the content repo (only an empty one gets the starting content)"
  ( cd "$REL/src" && node --experimental-strip-types scripts/studio-admin.mjs seed-content --if-empty --env-file "$ETC/studio.env" ) >&2 \
    || { cleanup_failed; die "the content repo could not be read or seeded (see above; STUDIO_CONTENT_REPO and the read-write token in $ETC/studio.env) — nothing is live yet"; }
fi
for r in $ROLES; do
  cp -al "$REL/src" "$REL/$r"
  say "next build ($r)"
  if ! ( cd "$REL/$r" && load_env "$ETC/$r.env" && unset PORT \
      && NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 NODE_OPTIONS="--max-old-space-size=$BUILD_HEAP_MB" \
         node node_modules/next/dist/bin/next build ) >&2; then
    cleanup_failed; die "BUILD FAILED ($r) — the live site is unchanged"
  fi
done
rm -rf "$REL/src"
say "built in $(( $(date +%s) - START )) s"

# 3. Probe each new build beside the live one, on the probe port.
for r in $ROLES; do
  say "probe $r on 127.0.0.1:$PROBE_PORT"
  # Started exactly as the unit starts a role (aiplus-studio@.service: why `-H localhost` and ipv4first).
  ( cd "$REL/$r" && export NODE_OPTIONS=--dns-result-order=ipv4first && load_env "$ETC/$r.env" \
      && NODE_ENV=production exec node node_modules/next/dist/bin/next start -H localhost -p "$PROBE_PORT" ) > "$REL/probe-$r.log" 2>&1 &
  PID=$!
  if ! healthy "$PROBE_PORT" "$PROBE_SECONDS"; then
    kill "$PID" 2>/dev/null || true; wait "$PID" 2>/dev/null || true
    say "NEW BUILD NOT HEALTHY ($r) — the live site is unchanged. Its log:"
    tail -n 30 "$REL/probe-$r.log" >&2 || true
    cleanup_failed; exit 1
  fi
  kill "$PID" 2>/dev/null || true; wait "$PID" 2>/dev/null || true
done

# 4. Swap and restart; a failure here rolls back.
swap_to "$SHA"
if restart_roles && check_live; then
  say "LIVE: $SHA"
else
  say "swapped but NOT healthy — rolling back"
  "$0" rollback || true
  exit 1
fi

# 5. Keep current + previous only, and refresh the installed kit from the release.
keep_cur=$(commit_of current); keep_prev=$(commit_of previous)
for d in "$BASE"/releases/*; do
  n=$(basename "$d")
  [ "$n" = "$keep_cur" ] || [ "$n" = "$keep_prev" ] || rm -rf "$d"
done
if [ -d "$BASE/kit" ]; then
  git -C "$BASE/repo.git" archive "$SHA" deploy/vps | tar -x -O deploy/vps/deploy.sh > "$BASE/kit/deploy.sh.new" 2>/dev/null \
    && chmod 0755 "$BASE/kit/deploy.sh.new" && mv "$BASE/kit/deploy.sh.new" "$BASE/kit/deploy.sh" || rm -f "$BASE/kit/deploy.sh.new"
  for f in aiplus-studio@.service; do
    if ! git -C "$BASE/repo.git" show "$SHA:deploy/vps/$f" 2>/dev/null | cmp -s - "/etc/systemd/system/$f"; then
      say "NOTE: deploy/vps/$f changed in this release; re-run install.sh (as root) to install it"
    fi
  done
fi
say "disk: $(df -h "$BASE" | awk 'NR==2 {print $4 " free (" $5 " used)"}')"
