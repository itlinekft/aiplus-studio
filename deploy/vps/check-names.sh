#!/bin/sh
# Called by install.sh after the env files exist (studio-vps-mode). install.sh never overwrites an env file,
# so a re-run with OTHER host names kept the old ones without a word (measured on a real VPS, 2026-12-02: the site's
# canonical links went on naming the old public host). This names every kept line that disagrees with this run.
#
#   sh check-names.sh <env dir> <public name> <studio name>       prints one WARNING per stale line; always exits 0
set -eu
ETC=$1 PUBLIC_NAME=$2 STUDIO_NAME=$3
for spec in "public.env STUDIO_SITE_URL https://$PUBLIC_NAME" "studio.env STUDIO_SITE_URL https://$PUBLIC_NAME" \
            "studio.env STUDIO_PUBLIC_ORIGIN https://$STUDIO_NAME"; do
  # shellcheck disable=SC2086 # the spec is three words by construction
  set -- $spec
  [ -r "$ETC/$1" ] || continue
  cur=$(sed -n "s/^$2=//p" "$ETC/$1" | tail -1)
  # an empty or absent line is not stale (studio.env carries no STUDIO_SITE_URL unless one was added)
  if [ -n "$cur" ] && [ "$cur" != "$3" ]; then
    echo "[install] WARNING: $ETC/$1 keeps $2=$cur, this run names $3. Change that line (as the aiplus-studio user), then: systemctl restart aiplus-studio@public aiplus-studio@studio" >&2
  fi
done
exit 0
