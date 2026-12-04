#!/bin/sh
# One-time setup of the AI+ Studio on a VPS (studio-vps-mode D4–D6). The PERSON runs this, as root (principle 9: the
# privileged step is theirs; their Claude prints the command). Safe to re-run: it never overwrites an env file.
#
#   sudo sh deploy/vps/install.sh --public-name example.com --studio-name studio.example.com \
#        [--cert /path/fullchain.pem --cert-key /path/privkey.pem]
#
# Without --cert it writes an HTTP-only site and prints the certbot line that adds TLS.
# Needs: Linux with systemd, Node.js 24+, npm, git, curl, Nginx, sudo, openssl.
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
BASE=/srv/aiplus-studio
ETC=/etc/aiplus-studio
USR=aiplus-studio
PUBLIC_NAME= STUDIO_NAME= CERT= CERT_KEY=

while [ $# -gt 0 ]; do
  case "$1" in
    --public-name) PUBLIC_NAME="$2"; shift 2 ;;
    --studio-name) STUDIO_NAME="$2"; shift 2 ;;
    --cert) CERT="$2"; shift 2 ;;
    --cert-key) CERT_KEY="$2"; shift 2 ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    *) echo "[install] unknown option: $1 (see --help)" >&2; exit 1 ;;
  esac
done

die() { echo "[install] $*" >&2; exit 1; }
[ "$(id -u)" = "0" ] || die "run as root: sudo sh $0 …"
[ -n "$PUBLIC_NAME" ] && [ -n "$STUDIO_NAME" ] || die "--public-name and --studio-name are required"
for n in "$PUBLIC_NAME" "$STUDIO_NAME"; do
  case "$n" in *[!a-z0-9.-]*|'') die "not a lowercase host name: $n" ;; esac
done
if [ -n "$CERT$CERT_KEY" ]; then
  for p in "$CERT" "$CERT_KEY"; do case "$p" in /*[!A-Za-z0-9/._-]*|[!/]*) die "--cert and --cert-key must be absolute paths of letters, digits and / . _ -: $p" ;; esac; done
  [ -r "$CERT" ] && [ -r "$CERT_KEY" ] || die "--cert and --cert-key must both be readable files"; fi

# 1. Prerequisites: name what is missing and the line that installs it; never install a runtime silently.
missing=
for c in node npm git curl nginx systemctl sudo openssl visudo; do command -v "$c" >/dev/null 2>&1 || missing="$missing $c"; done
if [ -n "$missing" ]; then
  die "missing:$missing. On Debian/Ubuntu: apt-get install -y git curl nginx sudo openssl, and Node.js 24 from https://nodejs.org/en/download (the NodeSource or the official tarball)."
fi
major=$(node -p 'process.versions.node.split(".")[0]')
[ "$major" -ge 24 ] || die "Node.js $major is too old; the Studio needs 24 or newer"

# 2. The service user and its folders.
id "$USR" >/dev/null 2>&1 || useradd --system --home-dir "$BASE" --shell /bin/sh "$USR"
install -d -o "$USR" -g "$USR" -m 0750 "$BASE" "$BASE/releases" "$BASE/data" "$BASE/data/assets" "$BASE/kit"
install -d -o "$USR" -g "$USR" -m 0700 "$BASE/.ssh"
install -d -o "$USR" -g "$USR" -m 0700 "$ETC"

# 3. The env files: written once from the examples, never overwritten (they hold the deployment's own values).
rnd() { openssl rand -hex 32; }
for f in public studio deploy; do
  t="$ETC/$f.env"
  [ -e "$t" ] && { echo "[install] $t exists — kept"; continue; }
  sed -e "s|^STUDIO_SITE_URL=$|STUDIO_SITE_URL=https://$PUBLIC_NAME|" \
      -e "s|^STUDIO_PUBLIC_ORIGIN=$|STUDIO_PUBLIC_ORIGIN=https://$STUDIO_NAME|" \
      -e "s|^STUDIO_SESSION_SECRET=$|STUDIO_SESSION_SECRET=$(rnd)|" \
      -e "s|^STUDIO_OAUTH_SIGNING_SECRET=$|STUDIO_OAUTH_SIGNING_SECRET=$(rnd)|" \
      "$HERE/$f.env.example" > "$t.new"
  chown "$USR:$USR" "$t.new"; chmod 0600 "$t.new"; mv "$t.new" "$t"
  echo "[install] wrote $t (0600)"
done
# A re-run with other host names keeps the env files: name each line that still carries the old name.
sh "$HERE/check-names.sh" "$ETC" "$PUBLIC_NAME" "$STUDIO_NAME"
# Both roles must share one webhook secret; generate it once into both if both are still empty.
if ! grep -q '^STUDIO_TAR_WEBHOOK_SECRET=.' "$ETC/public.env" && ! grep -q '^STUDIO_TAR_WEBHOOK_SECRET=.' "$ETC/studio.env"; then
  s=$(rnd)
  for f in public studio; do sed -i "s|^STUDIO_TAR_WEBHOOK_SECRET=$|STUDIO_TAR_WEBHOOK_SECRET=$s|" "$ETC/$f.env"; done
fi

# 4. The read-only deploy key for the code repo.
if [ ! -f "$BASE/.ssh/id_ed25519" ]; then
  sudo -u "$USR" ssh-keygen -q -t ed25519 -N '' -C "aiplus-studio-deploy@$PUBLIC_NAME" -f "$BASE/.ssh/id_ed25519"
fi

# 5. The kit, the units and the one sudo rule deploy.sh needs (restart the two units, nothing else).
install -o "$USR" -g "$USR" -m 0755 "$HERE/deploy.sh" "$BASE/kit/deploy.sh"
install -o root -g root -m 0644 "$HERE/aiplus-studio@.service" /etc/systemd/system/aiplus-studio@.service
SUDO_TMP=$(mktemp)
SYSTEMCTL=$(command -v systemctl)
printf '%s ALL=(root) NOPASSWD: %s restart aiplus-studio@public, %s restart aiplus-studio@studio\n' "$USR" "$SYSTEMCTL" "$SYSTEMCTL" > "$SUDO_TMP"
visudo -cqf "$SUDO_TMP" || { rm -f "$SUDO_TMP"; die "the sudoers line did not validate"; }
install -o root -g root -m 0440 "$SUDO_TMP" /etc/sudoers.d/aiplus-studio; rm -f "$SUDO_TMP"
[ "$SYSTEMCTL" = /usr/bin/systemctl ] || sed -i "s|/usr/bin/systemctl|$SYSTEMCTL|" "$BASE/kit/deploy.sh"
systemctl daemon-reload
systemctl enable -q aiplus-studio@public aiplus-studio@studio
# A re-run after a release changed the unit: running roles pick it up now (a stopped one stays stopped).
systemctl try-restart aiplus-studio@public aiplus-studio@studio

# 6. Nginx.
if [ -d /etc/nginx/sites-available ]; then SITE=/etc/nginx/sites-available/aiplus-studio.conf; LINK=/etc/nginx/sites-enabled/aiplus-studio.conf
else SITE=/etc/nginx/conf.d/aiplus-studio.conf; LINK=; fi
if [ -n "$CERT" ]; then
  sed -e "s|@PUBLIC_NAME@|$PUBLIC_NAME|g" -e "s|@STUDIO_NAME@|$STUDIO_NAME|g" -e "s|@CERT@|$CERT|" -e "s|@CERT_KEY@|$CERT_KEY|" \
    "$HERE/nginx.conf.template" > "$SITE"
else
  # HTTP only, so certbot can answer its challenge and then add TLS and the redirect itself (`--redirect`).
  cat > "$SITE" <<EOF
# AI+ Studio (studio-vps-mode D5), HTTP only until certbot adds TLS. Same proxy rules as nginx.conf.template.
map \$host \$aiplus_studio_upstream {
    $PUBLIC_NAME 127.0.0.1:48162;
    $STUDIO_NAME 127.0.0.1:48163;
}
server {
    listen 80;
    listen [::]:80;
    server_name $PUBLIC_NAME $STUDIO_NAME;
    client_max_body_size 25m;
    location /.well-known/acme-challenge/ { root /var/www/html; }
    location / {
        proxy_pass http://\$aiplus_studio_upstream;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header Connection "";
        proxy_buffering off;
        proxy_read_timeout 300s;
    }
}
EOF
fi
[ -z "$LINK" ] || ln -sfn "$SITE" "$LINK"
nginx -t -q || die "nginx -t failed on $SITE"
systemctl reload nginx 2>/dev/null || systemctl restart nginx

cat <<EOF

[install] done. What is left, in order:
  1. Add this READ-ONLY deploy key to the code repo (GitHub › the repo › Settings › Deploy keys):
       $(cat "$BASE/.ssh/id_ed25519.pub")
  2. Fill in $ETC/deploy.env (CODE_REMOTE=git@github.com:<owner>/<repo>.git) and, in $ETC/public.env and
     $ETC/studio.env, STUDIO_CONTENT_REPO and the content tokens (read-only for public, read-write for studio).
  3. DNS: $PUBLIC_NAME and $STUDIO_NAME → this server.
EOF
[ -n "$CERT" ] || echo "  4. TLS: certbot --nginx -d $PUBLIC_NAME -d $STUDIO_NAME --redirect"
cat <<EOF
  5. Deploy:  sudo -u $USR $BASE/kit/deploy.sh main
  6. GitHub webhook on the CONTENT repo: https://$PUBLIC_NAME/api/cms/revalidate/ (push, JSON), secret =
     STUDIO_TAR_WEBHOOK_SECRET from $ETC/public.env.
EOF
