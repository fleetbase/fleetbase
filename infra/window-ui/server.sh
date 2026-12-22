#!/usr/bin/env bash
# Builds and switches to the latest feature/map-canvas of every package. Runs on the server; see README.md.
set -euo pipefail
exec 9>/opt/window-ui/lock; flock -n 9 || { echo "Another deploy is running." >&2; exit 1; }

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOME_DIR=/opt/window-ui
CONSOLE_DOMAIN=window-ui.flba.se
API_DOMAIN=api.window-ui.flba.se
cd "$HOME_DIR"; mkdir -p repos releases backups stack
say() { printf '\n== %s\n' "$*"; }

write_stack() { # <release>: the compose files live in stack/, apart from the checkout
  cp "$HERE"/{docker-compose.yml,Caddyfile,database-init.sql} stack/
  printf 'RELEASE=%s\nCONSOLE_DOMAIN=%s\nAPI_DOMAIN=%s\n' "$1" "$CONSOLE_DOMAIN" "$API_DOMAIN" > stack/.env
}
dc() { docker compose --project-directory "$HOME_DIR/stack" "$@"; }
healthy() {
  for _ in $(seq 60); do
    dc exec -T application curl -fsS -o /dev/null http://localhost:8000/ </dev/null 2>/dev/null \
      && dc exec -T console wget -qO /dev/null http://127.0.0.1:4200/ </dev/null 2>/dev/null && return 0
    sleep 3
  done
  return 1
}
switch_to() { write_stack "$1"; dc up -d --remove-orphans; dc exec -T caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1 || true; }

ask_password() { # sets $password
  local again
  while :; do
    IFS= read -rsp 'Password (8+, upper, lower, number, symbol; typing is hidden): ' password; echo
    IFS= read -rsp 'Same password again: ' again; echo
    [ -n "$password" ] && [ "$password" = "$again" ] && return
    [ -t 0 ] || { echo "The passwords don't match." >&2; exit 1; }
    echo "They don't match. Try again."
  done
}

current="$(readlink current 2>/dev/null || true)"
case "${1:-deploy}" in
  status) echo "Live: ${current:-nothing}"; [ -n "$current" ] && cat "releases/$current"; dc ps; exit ;;
  rollback)
    # Code only. Database changes stay; the dump taken before each deploy is in backups/.
    target="${2:-$(ls releases | grep -B1 -x "$current" | head -1)}"
    [ -n "$target" ] && [ "$target" != "$current" ] && [ -f "releases/$target" ] || { echo "No release to go back to. Have: $(ls releases | xargs)" >&2; exit 1; }
    switch_to "$target"; healthy; ln -sfn "$target" current; echo "Live: $target"; exit ;;
  admin)
    # The first organization and its administrator. Run it in a terminal: it asks for the password.
    read -rp 'Full name: ' name; read -rp 'Email: ' email
    read -rp 'Organization [Fleetbase Pte Ltd]: ' org; org="${org:-Fleetbase Pte Ltd}"
    ask_password
    printf '%s' "$password" | dc exec -T application php artisan fleetbase:create-admin --name="$name" --email="$email" --organization="$org" --password-stdin --timezone=Asia/Singapore
    exit ;;
  password)
    # A new password for someone who can't sign in; their email can't reach them from this server.
    read -rp 'Email: ' email; ask_password
    found="$(EMAIL="$email" PASSWORD="$password" dc exec -T -e EMAIL -e PASSWORD application php artisan tinker --execute='
      $user = Fleetbase\Models\User::where("email", strtolower(trim(getenv("EMAIL"))))->first();
      if ($user) { $user->password = getenv("PASSWORD"); $user->save(); }
      echo "saved=".(int) ($user && Illuminate\Support\Facades\Hash::check(getenv("PASSWORD"), $user->fresh()->password));' </dev/null)"
    [[ "$found" == *saved=1* ]] || { echo "Not changed: nobody here has the email $email." >&2; exit 1; }
    echo "Password changed for $email."; exit ;;
  seed)
    # Demo data from fleetbase/showcase, into the organization made by `admin`. Reseeding replaces the demo rows only.
    # `seed pallet` adds Pallet's own set (infra/seeders) and nothing else; it refuses when Pallet has data already.
    only=""; [ "${2:-}" = pallet ] && { only=pallet; shift; }
    org="${2:-Fleetbase Pte Ltd}"
    found="$(dc exec -T -e ORG="$org" application php artisan tinker --execute="echo 'found='.(int) Fleetbase\\Models\\Company::where('name', getenv('ORG'))->exists();" </dev/null)"
    [[ "$found" == *found=1* ]] \
      || { echo "No organization named \"$org\". Run admin first." >&2; exit 1; }
    if [ "$only" = pallet ]; then
      mkdir -p backups; umask 077
      dc exec -T database sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction --routines fleetbase 2>/dev/null' </dev/null | gzip > "backups/before-pallet-seed-$(date +%Y%m%d-%H%M%S).sql.gz"
      dc run --rm -T --no-deps -v "$HOME_DIR/infra/seeders/PalletDemoSeeder.php:/fleetbase/api/database/seeders/PalletDemoSeeder.php:ro" \
        -e SHOWCASE_ORG_NAME="$org" -e PALLET_DEMO_DRY="${PALLET_DEMO_DRY:-}" application \
        sh -c "composer dump-autoload --optimize --no-scripts -q && php artisan db:seed --force --class='Database\Seeders\PalletDemoSeeder'" </dev/null
      exit
    fi
    rm -rf showcase; git clone -q --depth 1 https://github.com/fleetbase/showcase.git showcase
    password="$(openssl rand -base64 30)Aa1!" # the demo people's sign-in. Never shown or kept: reset one in IAM to use it.
    classes='Organization\OrganizationSeeder Iam\IamSeeder FleetOps\FleetOpsSeeder General\GeneralSeeder Storefront\StorefrontSeeder Ledger\LedgerSeeder'
    run=""; for class in $classes; do run="$run && echo '-- $class' && php artisan db:seed --force --class='Database\Seeders\Showcase\\$class'"; done
    dc run --rm -T -v "$HOME_DIR/showcase/seeders:/fleetbase/api/database/seeders/Showcase:ro" \
      -e SHOWCASE_PASSWORD="$password" -e SHOWCASE_ORG_NAME="$org" application \
      sh -c "composer dump-autoload --optimize --no-scripts -q $run" 2>&1 | tee seed.log
    ! grep -q SHOWCASE_ERROR seed.log || { echo "Some demo data was not created; see seed.log." >&2; exit 1; }
    exit ;;
  deploy) ;;
  *) echo "usage: server.sh [deploy|status|rollback [release]|admin|password|seed [pallet] [organization]]" >&2; exit 2 ;;
esac

# First run: this server's own secrets. None of them come from another environment.
if [ ! -f app.env ]; then
  umask 077
  db="$(openssl rand -hex 20)"; socket="$(openssl rand -hex 32)"
  printf 'MYSQL_ROOT_PASSWORD=%s\nMYSQL_DATABASE=fleetbase\nMYSQL_USER=fleetbase\nMYSQL_PASSWORD=%s\n' "$(openssl rand -hex 20)" "$db" > database.env
  cat > socket.env <<ENV
SOCKETCLUSTER_AUTH_ENABLED=true
SOCKETCLUSTER_AUTH_KEY=$socket
SOCKETCLUSTER_AUTHORIZE_URL=http://application:8000/int/v1/socket/authorize
SOCKETCLUSTER_OPTIONS={"origins":"$CONSOLE_DOMAIN:*"}
ENV
  cat > app.env <<ENV
APP_NAME=Fleetbase
APP_ENV=production
ENVIRONMENT=production
APP_DEBUG=false
APP_KEY=base64:$(openssl rand -base64 32)
APP_URL=https://$API_DOMAIN
CONSOLE_HOST=https://$CONSOLE_DOMAIN
FRONTEND_HOSTS=https://$CONSOLE_DOMAIN
SESSION_DOMAIN=window-ui.flba.se
SESSION_SECURE_COOKIE=true
DB_CONNECTION=mysql
DB_HOST=database
DB_PORT=3306
DB_DATABASE=fleetbase
DB_USERNAME=fleetbase
DB_PASSWORD=$db
DATABASE_URL=mysql://fleetbase:$db@database/fleetbase
STOREFRONT_DB_CONNECTION=storefront
REDIS_HOST=cache
REDIS_URL=tcp://cache
REDIS_QUEUE_DB=1
CACHE_DRIVER=redis
CACHE_URL=tcp://cache
CACHE_PATH=/fleetbase/api/storage/framework/cache
QUEUE_CONNECTION=redis
BROADCAST_DRIVER=socketcluster
LOG_CHANNEL=stderr
LOG_LEVEL=info
FILESYSTEM_DRIVER=public
MAIL_MAILER=smtp
MAIL_HOST=mail
MAIL_PORT=1025
MAIL_FROM_ADDRESS=beta@$CONSOLE_DOMAIN
MAIL_FROM_NAME=Fleetbase Beta
OSRM_HOST=https://router.project-osrm.org
OAUTH_ALLOW_REGISTRATION=false
SOCKETCLUSTER_HOST=socket
SOCKETCLUSTER_AUTH_ENABLED=true
SOCKETCLUSTER_AUTH_KEY=$socket
SOCKETCLUSTER_PUBLISH_URL=http://socket:8001
SOCKETCLUSTER_ORIGIN=https://$CONSOLE_DOMAIN
ENV
  umask 022
fi

release="$(date -u +%Y%m%d-%H%M%S)"
build="$HOME_DIR/build"; rm -rf "$build"; mkdir -p "$build/packages"
branch="$(jq -r .branch "$HERE/sources.json")"
manifest="$HOME_DIR/build.manifest"; : > "$manifest"

fetch() { # <repo>: an up to date bare mirror
  if [ -f "bundles/$1.bundle" ]; then # private: deploy.sh sent what is pushed
    [ -d "repos/$1" ] || git init -q --bare "repos/$1"
    git -C "repos/$1" fetch -q --prune "$HOME_DIR/bundles/$1.bundle" '+refs/remotes/origin/*:refs/heads/*'
  elif [ -d "repos/$1" ]; then git -C "repos/$1" fetch -q --prune origin '+refs/heads/*:refs/heads/*'
  else git clone -q --bare "https://github.com/fleetbase/$1.git" "repos/$1"; fi
}
export_sha() { git -C "repos/$1" archive "$2" | tar -x -C "$3"; }

say "Fetching $branch"
fetch fleetbase
root_sha="$(git -C repos/fleetbase rev-parse "refs/heads/$branch")"
export_sha fleetbase "$root_sha" "$build"
echo "fleetbase $root_sha" >> "$manifest"
# The API image comes from main: its base image gets PHP's security releases first.
rm -rf "$build/docker"; git -C repos/fleetbase archive refs/heads/main docker | tar -x -C "$build"
echo "fleetbase/docker $(git -C repos/fleetbase rev-parse refs/heads/main) main" >> "$manifest"

for dir in $(jq -r '.packages | keys[]' "$HERE/sources.json"); do
  repo="$(jq -r --arg d "$dir" '.packages[$d].repo // $d' "$HERE/sources.json")"
  fetch "$repo"
  if sha="$(git -C "repos/$repo" rev-parse -q --verify "refs/heads/$branch")"; then from="$branch"
  else # no such branch: the commit the root repository pins
    sha="$(git -C repos/fleetbase ls-tree "$root_sha" "packages/$dir" | awk '{print $3}')"; from=pinned
    [ -n "$sha" ] || { echo "$dir has no $branch branch and no pinned commit" >&2; exit 1; }
    git -C "repos/$repo" cat-file -e "$sha" 2>/dev/null || git -C "repos/$repo" fetch -q origin "$sha"
  fi
  # "merge" brings in another branch (released security fixes) for this build only; the branch is not touched.
  # A conflict stops the deploy.
  extra="$(jq -r --arg d "$dir" '.packages[$d].merge // empty' "$HERE/sources.json")"
  if [ -n "$extra" ]; then
    from="$from + $extra $(git -C "repos/$repo" rev-parse "refs/heads/$extra")"
    tree="$(git -C "repos/$repo" merge-tree --write-tree "$sha" "refs/heads/$extra")" || { echo "$dir: $extra does not merge into $branch; merge it there first." >&2; exit 1; }
    echo "$dir $sha $from" | tee -a "$manifest"
    mkdir -p "$build/packages/$dir"; export_sha "$repo" "$tree" "$build/packages/$dir"
    continue
  fi
  mkdir -p "$build/packages/$dir"; export_sha "$repo" "$sha" "$build/packages/$dir"
  echo "$dir $sha $from" | tee -a "$manifest"
done

say "Linking"
docker run --rm -v "$build:/build" -v "$HERE:/infra:ro" node:22-alpine node /infra/link.mjs /build
cp "$HERE/overlay/trustedproxy.php" "$build/api/config/trustedproxy.php"
docker run --rm -v "$build:/build" -v window-ui-composer:/tmp/cache -e COMPOSER_CACHE_DIR=/tmp/cache -w /build/api composer:2 \
  sh -c "composer config platform.php 8.4.29 && composer update 'fleetbase/*' 'symfony/*' laravel/framework guzzlehttp/guzzle league/commonmark vlucas/phpdotenv laminas/laminas-diactoros --with-dependencies --minimal-changes --no-install --no-scripts --no-interaction --ignore-platform-req='ext-*'"
# The image installs Composer packages before it copies the app, so the linked packages must be there too.
sed -i 's#^\(COPY .*\./api/composer\.json \./api/composer\.lock .*\)$#COPY --chown=www-data:www-data ./packages /fleetbase/packages\n\1#' "$build/docker/Dockerfile"
grep -q '^COPY .*\./packages /fleetbase/packages' "$build/docker/Dockerfile" || { echo "docker/Dockerfile changed: could not add the packages to it" >&2; exit 1; }

say "Building the API"
docker build -q --target app-release -f "$build/docker/Dockerfile" -t "window-ui-api:$release" "$build"
say "Building the socket server"
docker build -q -t "window-ui-socket:$release" "$build/socket"
say "Building the console"
docker build --progress=plain -f "$HERE/console.Dockerfile" --build-arg "API_HOST=https://$API_DOMAIN" --build-arg "SOCKET_HOST=$API_DOMAIN" -t "window-ui-console:$release" "$build" > console-build.log 2>&1 \
  || { tail -60 console-build.log >&2; exit 1; }

write_stack "$release"
dc up -d database cache mail socket
if [ -n "$current" ]; then
  say "Backing up the database"
  dc exec -T database sh -c 'mysqldump --all-databases --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" 2>/dev/null' | gzip > "backups/$release.sql.gz"
  [ "$(stat -c %s "backups/$release.sql.gz")" -gt 10000 ] || { echo "The backup is empty; not deploying." >&2; write_stack "$current"; exit 1; }
  chmod 600 "backups/$release.sql.gz"; ls -t backups/*.sql.gz | tail -n +11 | xargs -r rm
fi

say "Migrating"
if ! dc run --rm -T application sh ./deploy.sh; then
  echo "Migration failed. ${current:-Nothing} is still live." >&2
  [ -n "$current" ] && write_stack "$current"; exit 1
fi

say "Switching to $release"
switch_to "$release"
if ! healthy; then
  dc logs --tail 60 application console >&2
  [ -n "$current" ] && { echo "Not healthy; going back to $current" >&2; switch_to "$current"; }
  exit 1
fi
mv "$manifest" "releases/$release"; ln -sfn "$release" current
dc exec -T application php artisan storage:link >/dev/null 2>&1 || true

# Keep the last three releases' images.
for old in $(ls releases | head -n -3); do docker image rm -f "window-ui-api:$old" "window-ui-console:$old" "window-ui-socket:$old" >/dev/null 2>&1 || true; rm -f "releases/$old"; done
docker image prune -f >/dev/null; docker builder prune -f --keep-storage 15GB >/dev/null 2>&1 || true; rm -rf "$build"
say "Live: $release  https://$CONSOLE_DOMAIN"
