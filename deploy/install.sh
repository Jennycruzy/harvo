#!/usr/bin/env bash
# Installs the Harvo units on the machine that holds the agent key.
# Usage: sudo deploy/install.sh <app-dir> <env-file> <run-user>
# It writes only units named harvo-* and does not start the run timers until you pass --start.
set -eu
APP_DIR="${1:?app dir}"
ENV_FILE="${2:?env file}"
RUN_USER="${3:?user}"
START="${4:-}"
UNIT_DIR=/etc/systemd/system

[ -f "$ENV_FILE" ] || { echo "env file not found: $ENV_FILE" >&2; exit 1; }
[ "$(stat -c %a "$ENV_FILE")" = "600" ] || { echo "env file must be mode 600" >&2; exit 1; }
for f in harvo-run harvo-watchdog harvo-health; do
  for kind in service timer; do
    sed -e "s|__APP_DIR__|$APP_DIR|g" -e "s|__ENV_FILE__|$ENV_FILE|g" -e "s|__RUN_USER__|$RUN_USER|g" \
      "$APP_DIR/deploy/$f.$kind" > "$UNIT_DIR/$f.$kind"
  done
done
# The native helper in bigint-buffer can crash some servers (exit 139). Use the pure JS fallback if it does.
if ! (cd "$APP_DIR" && node -e "require('bigint-buffer')" >/dev/null 2>&1); then
  echo "bigint-buffer native build crashes here; switching to the pure JS fallback"
  rm -rf "$APP_DIR/node_modules/bigint-buffer/build"
  (cd "$APP_DIR" && node -e "require('bigint-buffer')") || { echo "bigint-buffer still fails" >&2; exit 1; }
fi
sed -e "s|__APP_DIR__|$APP_DIR|g" -e "s|__ENV_FILE__|$ENV_FILE|g" -e "s|__RUN_USER__|$RUN_USER|g" \
  "$APP_DIR/deploy/harvo-listen.service" > "$UNIT_DIR/harvo-listen.service"
# The buyback is installed only when its own wallet is set, and is started by hand.
if grep -q "^BUYBACK_KEYPAIR_PATH=." "$ENV_FILE"; then
  for kind in service timer; do
    sed -e "s|__APP_DIR__|$APP_DIR|g" -e "s|__ENV_FILE__|$ENV_FILE|g" -e "s|__RUN_USER__|$RUN_USER|g" \
      "$APP_DIR/deploy/harvo-buyback.$kind" > "$UNIT_DIR/harvo-buyback.$kind"
  done
fi
systemctl daemon-reload
[ -f "$UNIT_DIR/harvo-buyback.timer" ] && echo "buyback installed. Start it with: systemctl enable --now harvo-buyback.timer"
if [ "$START" = "--start" ]; then
  systemctl enable --now harvo-run.timer harvo-watchdog.timer harvo-health.timer harvo-listen.service
else
  echo "units installed but not started. Start with: systemctl enable --now harvo-run.timer harvo-watchdog.timer harvo-health.timer harvo-listen.service"
fi
systemctl list-timers 'harvo-*' --no-pager || true
