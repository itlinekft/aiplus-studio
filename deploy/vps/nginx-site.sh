#!/bin/sh
# Called by install.sh: writes the Nginx site of the two roles (studio-vps-mode D5).
#
#   sh nginx-site.sh <site file> <public name> <studio name> [<cert> <cert key>]
#
# Without <cert>: a site that has no certificate is written HTTP only; one that has a certificate is left alone.
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
SITE=$1 PUBLIC_NAME=$2 STUDIO_NAME=$3 CERT=${4:-} CERT_KEY=${5:-}

# A site that already has a certificate (certbot's, or an earlier --cert) is never rewritten without one: that would
# take the person's https away (measured on a real VPS, 2026-12-07). It stays as it is, byte for byte.
if [ -z "$CERT" ] && [ -f "$SITE" ] && grep -Eq '^[[:space:]]*(ssl_certificate[[:space:]]|listen[[:space:]].*443)' "$SITE"; then
  echo "[install] $SITE has a certificate — kept as it is"
  # the `map` lines say which name reaches which role: both must be this run's
  for spec in "$PUBLIC_NAME 127.0.0.1:48162;" "$STUDIO_NAME 127.0.0.1:48163;"; do
    awk -v want="$spec" '$1 " " $2 == want { found = 1 } END { exit !found }' "$SITE" && continue
    echo "[install] WARNING: $SITE does not serve $PUBLIC_NAME and $STUDIO_NAME as this run names them. To write it anew (https is off until certbot has run): rm $SITE, run install.sh again, then: certbot --nginx -d $PUBLIC_NAME -d $STUDIO_NAME --redirect" >&2
    break
  done
  exit 0
fi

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
