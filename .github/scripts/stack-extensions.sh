#!/usr/bin/env bash
#
# The stacks' extensions locks (.github/stacks/<stack>/extensions/composer.lock) against the core in api/.
#
#   stack-extensions.sh check   [stack...]   fail when a lock is behind core, or no longer resolves against it
#   stack-extensions.sh refresh [stack...]   bring the locks up to date with core, in place
#
# Without a stack, every stack that has an extensions manifest.
#
# A stack's extensions are a Composer project like api/extensions: it requires fleetbase/core-platform, the
# generated metapackage that describes the packages core installs (api/extensions/README.md). The lock
# records that metapackage, so it has to follow core's composer.lock. A release that changes a core
# package therefore changes these locks too: run `refresh` on the release branch and commit the result.
# API CI runs `check`.
#
# Needs core installed (`composer install` in api/): the metapackage is described from
# api/vendor/composer/installed.json, as the image build describes it. Needs no registry token: only
# fleetbase/core-platform is resolved again, and the extensions keep their locked versions. Changing an
# extension's version is a `composer update <package>` in a copy of the stack's project, with a token
# for a private or paid one (.github/stacks/README.md).
#
# STACK_COMPOSER_ARGS adds arguments to the Composer runs (e.g. --ignore-platform-reqs on a machine
# without core's PHP extensions).

set -euo pipefail

MODE="${1:-}"
case "$MODE" in
  check|refresh) shift ;;
  *) echo "Usage: $0 check|refresh [stack...]" >&2; exit 2 ;;
esac

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
API="$ROOT/api"
STACKS="$ROOT/.github/stacks"
# Expanded as ${EXTRA[@]+"${EXTRA[@]}"}: under 'set -u', bash before 4.4 (macOS ships 3.2) treats a bare
# "${EXTRA[@]}" of an empty array as an unbound variable.
# shellcheck disable=SC2206
EXTRA=(${STACK_COMPOSER_ARGS:-})

if [[ ! -f "$API/vendor/composer/installed.json" ]]; then
  echo "::error::Core is not installed (no api/vendor). Run 'composer install' in api/ first: the stacks' locks are held to the packages core installs."
  exit 1
fi

names=("$@")
if [[ ${#names[@]} -eq 0 ]]; then
  for manifest in "$STACKS"/*/extensions/composer.json; do
    [[ -f "$manifest" ]] && names+=("$(basename "$(dirname "$(dirname "$manifest")")")")
  done
fi

if [[ ${#names[@]} -eq 0 ]]; then
  echo "No stack has an extensions manifest (.github/stacks/<stack>/extensions/composer.json); nothing to do."
  exit 0
fi

failed=0
for stack in "${names[@]}"; do
  source_dir="$STACKS/$stack/extensions"
  relative=".github/stacks/$stack/extensions"
  if [[ ! -f "$source_dir/composer.json" || ! -f "$source_dir/composer.lock" ]]; then
    echo "::error::$relative needs both composer.json and composer.lock."
    failed=1
    continue
  fi

  # A scratch copy of the project: Composer needs the generated metapackage beside the manifest, and
  # nothing generated belongs in the stack's folder.
  work="$(mktemp -d)"
  cp "$source_dir/composer.json" "$source_dir/composer.lock" "$work/"
  php "$API/scripts/extensions-core-platform.php" "$API" "$work" > /dev/null

  if [[ "$MODE" == "refresh" ]]; then
    composer update fleetbase/core-platform --no-install --no-scripts --no-plugins --no-interaction --no-progress --working-dir="$work" ${EXTRA[@]+"${EXTRA[@]}"}
    if cmp -s "$work/composer.lock" "$source_dir/composer.lock"; then
      echo "$relative/composer.lock is current with core."
    else
      cp "$work/composer.lock" "$source_dir/composer.lock"
      echo "Updated $relative/composer.lock."
    fi
  else
    ok=1
    # The manifest is valid and the lock was written for it.
    composer validate --no-check-publish --no-check-all --no-interaction --working-dir="$work" || ok=0
    # The manifest is api/extensions' own but for the extensions it requires and the registry it names.
    # shellcheck disable=SC2016
    if ! php -r '
      $strip = function (string $file): array {
          $manifest = json_decode((string) file_get_contents($file), true);
          unset($manifest["require"], $manifest["repositories"]["fleetbase-registry-service"]["url"]);
          return $manifest;
      };
      exit($strip($argv[1]) == $strip($argv[2]) ? 0 : 1);' "$API/extensions/composer.json" "$work/composer.json"; then
      echo "::error file=$relative/composer.json::$relative/composer.json differs from api/extensions/composer.json in more than its extensions and its registry. Bring the rest in line with api/extensions/composer.json."
      ok=0
    fi
    # The lock records core as it is now.
    # shellcheck disable=SC2016
    if ! php -r 'require $argv[1] . "/app/Support/Extensions/CorePlatform.php"; exit(App\Support\Extensions\CorePlatform::lockIsCurrent($argv[1], $argv[2]) ? 0 : 1);' "$API" "$work/composer.lock"; then
      echo "::error file=$relative/composer.lock::$relative/composer.lock is behind core's composer.lock. Run '.github/scripts/stack-extensions.sh refresh' (after 'composer install' in api/) and commit the result."
      ok=0
    fi
    # The stack's extensions accept this core.
    composer update fleetbase/core-platform --dry-run --no-dev --no-scripts --no-plugins --no-interaction --no-progress --working-dir="$work" ${EXTRA[@]+"${EXTRA[@]}"} || {
      echo "::error file=$relative/composer.json::The extensions of stack '$stack' do not resolve against this core."
      ok=0
    }
    if [[ $ok -eq 1 ]]; then
      echo "$relative: current with core."
    else
      failed=1
    fi
  fi

  rm -rf "${work:?}"
done

exit "$failed"
