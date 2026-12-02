#!/usr/bin/env bash
# Launch a dedicated, user-visible browser for the blocked Cobb permit portals.
# The user logs in / solves challenges by hand; automation attaches over CDP
# at http://127.0.0.1:9333. Uses its own profile (Chromium 136+ refuses remote
# debugging on the default profile, and we never touch the main profile).
#
# Run on the graphical session, e.g.:
#   systemd-run --user --unit cobb-permit-browser "$COBB_CODE_DIR/capture/permits/permit-browser.sh"
#
# Settings: COBB_BROWSER_PROFILE_DIR (required; a profile folder used only by this browser,
# outside any repository), COBB_CDP_PORT (default 9333), COBB_SOCKS (default 127.0.0.1:1080).
set -euo pipefail

PORT="${COBB_CDP_PORT:-9333}"
PROFILE="${COBB_BROWSER_PROFILE_DIR:?set COBB_BROWSER_PROFILE_DIR to a dedicated browser profile folder}"

if ss -ltnH "sport = :$PORT" | grep -q .; then
  echo "permit-browser: port $PORT already listening; refusing to start a second instance" >&2
  exit 1
fi

BROWSER=""
for b in helium-browser helium chromium google-chrome-stable google-chrome; do
  if command -v "$b" >/dev/null 2>&1; then BROWSER="$(command -v "$b")"; break; fi
done
[[ -n "$BROWSER" ]] || { echo "permit-browser: no Chromium-based browser found" >&2; exit 1; }

mkdir -p "$PROFILE"

# US egress: all traffic (and DNS) goes through the cobb-us-socks.service tunnel
# (an SSH -D tunnel to a US host). Refuse to start if the tunnel is not up, so the
# portals never see the mining machine's own IP.
SOCKS="${COBB_SOCKS:-127.0.0.1:1080}"
if ! ss -ltnH "sport = :${SOCKS##*:}" | grep -q .; then
  echo "permit-browser: SOCKS tunnel $SOCKS not listening (systemctl --user start cobb-us-socks)" >&2
  exit 1
fi
export TZ=America/New_York

URLS=(
  "https://kennesaw.portal.iworq.net/KENNESAW/permits/600"
  "https://www.sagesgov.com/marietta-ga/portal/search.aspx"
  "https://aca-prod.accela.com/COBBCO/Default.aspx"
)

exec "$BROWSER" \
  --remote-debugging-port="$PORT" \
  --remote-debugging-address=127.0.0.1 \
  --user-data-dir="$PROFILE" \
  --no-first-run \
  --no-default-browser-check \
  --new-window \
  --proxy-server="socks5://$SOCKS" \
  --host-resolver-rules="MAP * ~NOTFOUND , EXCLUDE 127.0.0.1" \
  --force-webrtc-ip-handling-policy=disable_non_proxied_udp \
  --lang=en-US \
  "${URLS[@]}"
