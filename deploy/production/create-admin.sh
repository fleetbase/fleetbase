#!/usr/bin/env bash
# Creates the first organization and its administrator, so the sign-up page is never left open to
# whoever finds the server first. Run it once, after deploy.sh. It asks for the details, and the
# password is passed on standard input, never as an argument.
#
#   ./create-admin.sh [--notify] [docker compose arguments]
#
#   ./create-admin.sh -f compose.yml --env-file /opt/fleetbase/config/stack.env
#
# --notify  email works: the administrator gets a sign-in link, and a password can be left empty
#           to get a link to set one instead.
#
# Without a terminal, give ADMIN_NAME, ADMIN_EMAIL and ORGANIZATION, and the password on standard
# input (or nothing, with --notify).
set -euo pipefail

NOTIFY=false
if [[ "${1:-}" == "--notify" ]]; then NOTIFY=true; shift; fi
COMPOSE=(docker compose "$@")

run_create() {
  local args=(exec -T application php artisan fleetbase:create-admin --no-interaction
    "--name=$ADMIN_NAME" "--email=$ADMIN_EMAIL" "--organization=$ORGANIZATION")
  $NOTIFY && args+=(--notify)
  if [[ -n "$ADMIN_PASSWORD" ]]; then
    # printf is a shell builtin, so the password never shows in the process list.
    printf '%s\n' "$ADMIN_PASSWORD" | "${COMPOSE[@]}" "${args[@]}" --password-stdin
  else
    "${COMPOSE[@]}" "${args[@]}" </dev/null
  fi
}

if [[ ! -t 0 ]]; then
  : "${ADMIN_NAME:?set ADMIN_NAME}" "${ADMIN_EMAIL:?set ADMIN_EMAIL}" "${ORGANIZATION:?set ORGANIZATION}"
  IFS= read -r ADMIN_PASSWORD || true
  run_create
  exit $?
fi

echo "Create the first account. You'll sign in with it, and it administers your organization."
while true; do
  read -rp "  Your full name: " ADMIN_NAME
  read -rp "  Your email, to sign in with: " ADMIN_EMAIL
  read -rp "  Your organization's name: " ORGANIZATION
  while true; do
    if $NOTIFY; then
      read -rsp "  Choose a password, or press Enter to get an email with a link to set one: " ADMIN_PASSWORD; echo
      [[ -z "$ADMIN_PASSWORD" ]] && break
    else
      read -rsp "  Choose a password (at least 8 characters, with upper and lower case, a number and a symbol): " ADMIN_PASSWORD; echo
      [[ -z "$ADMIN_PASSWORD" ]] && { echo "  A password is needed, because email isn't set up to send a link."; continue; }
    fi
    read -rsp "  Type it again: " AGAIN; echo
    [[ "$ADMIN_PASSWORD" == "$AGAIN" ]] && break
    echo "  The two don't match. Try again."
  done
  set +e
  run_create
  code=$?
  set -e
  case "$code" in
    0) exit 0 ;;
    2) exit 2 ;; # Fleetbase already has an organization: asking again won't help.
    *) echo "  Fix what's above and try again, or press Ctrl+C to create the account on the sign-up page instead." ;;
  esac
done
