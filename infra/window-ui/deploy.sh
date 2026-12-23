#!/usr/bin/env bash
# From your machine: infra/window-ui/deploy.sh [deploy|status|rollback [release]|admin|password|seed]
# Deploys what is pushed to GitHub, never your working files.
set -euo pipefail
HOST="${WINDOW_UI_HOST:-root@159.223.70.185}"; KEY="${WINDOW_UI_KEY:-$HOME/.ssh/id_rsa_fleetbase}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SSH=(ssh -i "$KEY" -o IdentitiesOnly=yes -o ServerAliveInterval=30)
"${SSH[@]}" "$HOST" 'mkdir -p /opt/window-ui/infra'
COPYFILE_DISABLE=1 tar --no-xattrs -C "$HERE" -cf - . | "${SSH[@]}" "$HOST" 'tar -xf - -C /opt/window-ui/infra --no-same-owner'
# Private packages: the server cannot clone them, so they go from here as a bundle of what is pushed
# (origin's branch, fetched first), never the working files. WINDOW_UI_PACKAGES: a checkout's packages folder.
if [ "${1:-deploy}" = deploy ]; then
  PACKAGES="${WINDOW_UI_PACKAGES:-$HERE/../../packages}"; branch="$(jq -r .branch "$HERE/sources.json")"
  "${SSH[@]}" "$HOST" 'mkdir -p /opt/window-ui/bundles'
  for dir in $(jq -r '.packages | to_entries[] | select(.value.private) | .key' "$HERE/sources.json"); do
    repo="$(jq -r --arg d "$dir" '.packages[$d].repo // $d' "$HERE/sources.json")"
    git -C "$PACKAGES/$dir" fetch -q origin "$branch"
    bundle="$(mktemp)"; git -C "$PACKAGES/$dir" bundle create -q "$bundle" "refs/remotes/origin/$branch"
    "${SSH[@]}" "$HOST" "cat > /opt/window-ui/bundles/$repo.bundle" < "$bundle"; rm -f "$bundle"
    echo "$dir: sent origin/$branch $(git -C "$PACKAGES/$dir" rev-parse --short "origin/$branch")"
  done
fi
# The deploy keeps going if this connection drops; its log is /opt/window-ui/deploy.log on the server.
if [ "${1:-deploy}" = deploy ]; then
  "${SSH[@]}" "$HOST" 'cd /opt/window-ui; : > deploy.log; setsid -w bash infra/server.sh deploy >> deploy.log 2>&1 < /dev/null & pid=$!; tail -n +1 -f --pid=$pid deploy.log; wait $pid'
elif [ "$1" = admin ] || [ "$1" = password ]; then
  "${SSH[@]}" -t "$HOST" bash /opt/window-ui/infra/server.sh "$1"
else
  "${SSH[@]}" "$HOST" bash /opt/window-ui/infra/server.sh "$@"
fi
