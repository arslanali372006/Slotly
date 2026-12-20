#!/bin/sh
# Writes /config.js from environment variables when the container starts, so the same image works on any server.
# AUTH_URL / BOOKING_URL / BILLING_URL may be absolute (https://api.example.com) or relative (/api/auth).
set -eu
HTML_DIR="${HTML_DIR:-/usr/share/nginx/html}"
esc() { printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'; }
cat > "$HTML_DIR/config.js" <<CONF
window.__SLOTLY_CONFIG__ = { auth: "$(esc "${AUTH_URL:-}")", booking: "$(esc "${BOOKING_URL:-}")", billing: "$(esc "${BILLING_URL:-}")" }
CONF
echo "slotly: wrote $HTML_DIR/config.js"
