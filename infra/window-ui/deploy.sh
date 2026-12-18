#!/usr/bin/env bash
# From your machine: infra/window-ui/deploy.sh [deploy|status|rollback [release]|admin|password|seed]
# Deploys what is pushed to GitHub, never your working files.
set -euo pipefail
HOST="${WINDOW_UI_HOST:-root@159.223.70.185}"; KEY="${WINDOW_UI_KEY:-$HOME/.ssh/id_rsa_fleetbase}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SSH=(ssh -i "$KEY" -o IdentitiesOnly=yes -o ServerAliveInterval=30)
"${SSH[@]}" "$HOST" 'mkdir -p /opt/window-ui/infra'
COPYFILE_DISABLE=1 tar --no-xattrs -C "$HERE" -cf - . | "${SSH[@]}" "$HOST" 'tar -xf - -C /opt/window-ui/infra --no-same-owner'
# The deploy keeps going if this connection drops; its log is /opt/window-ui/deploy.log on the server.
if [ "${1:-deploy}" = deploy ]; then
  "${SSH[@]}" "$HOST" 'cd /opt/window-ui; : > deploy.log; setsid -w bash infra/server.sh deploy >> deploy.log 2>&1 < /dev/null & pid=$!; tail -n +1 -f --pid=$pid deploy.log; wait $pid'
elif [ "$1" = admin ] || [ "$1" = password ]; then
  "${SSH[@]}" -t "$HOST" bash /opt/window-ui/infra/server.sh "$1"
else
  "${SSH[@]}" "$HOST" bash /opt/window-ui/infra/server.sh "$@"
fi
