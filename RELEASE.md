> v0.9.10 ~ "Security release: PHP 8.4.28, FrankenPHP 1.14.1 and realtime channel authorization, and sign-in works again"

---
## Security

This release updates the API image's runtime. Every Docker install should upgrade.

**PHP 8.4.27 → 8.4.28** ([release notes](https://www.php.net/ChangeLog-8.php#8.4.28))

PHP 8.4.28 fixes several critical vulnerabilities, some of which can lead to remote code execution, among them [GHSA-gr4f-wgx5-jpfv](https://github.com/php/php-src/security/advisories/GHSA-gr4f-wgx5-jpfv), [GHSA-8mjj-2r7p-4hg2](https://github.com/php/php-src/security/advisories/GHSA-8mjj-2r7p-4hg2), [GHSA-fm2m-fjf5-v3cp](https://github.com/php/php-src/security/advisories/GHSA-fm2m-fjf5-v3cp) and [GHSA-658j-r8rw-q6mx](https://github.com/php/php-src/security/advisories/GHSA-658j-r8rw-q6mx).

**FrankenPHP 1.13.2 → 1.14.1** ([advisories](https://github.com/php/frankenphp/security/advisories))

FrankenPHP 1.13.5 and 1.14.1 fix security issues in the server itself, including server crashes ([GHSA-q6vv-3p75-53wr](https://github.com/php/frankenphp/security/advisories/GHSA-q6vv-3p75-53wr), [GHSA-5359-vg53-5464](https://github.com/php/frankenphp/security/advisories/GHSA-5359-vg53-5464)), worker-mode request bleed ([GHSA-8qcf-v46r-g2mc](https://github.com/php/frankenphp/security/advisories/GHSA-8qcf-v46r-g2mc)) and a use-after-free under the OPcache JIT ([GHSA-2v8j-j26h-cpx5](https://github.com/php/frankenphp/security/advisories/GHSA-2v8j-j26h-cpx5)).

**Why the image fell behind.** The image was based on `dunglas/frankenphp:1.13.2-php8.4-bookworm`. FrankenPHP stops rebuilding a version's tags once the next version ships, so that tag stayed on PHP 8.4.27. The base image is now `dunglas/frankenphp:1.14.1-php8.4.28-bookworm`, which names the PHP patch, and the build fails on any PHP 8.4 older than 8.4.28.

**Realtime channel authorization** (core-api 2.0.12, Fleet-Ops 0.7.9, Storefront 0.5.2; [GHSA-87vm-jfq4-c228](https://github.com/fleetbase/core-api/security/advisories/GHSA-87vm-jfq4-c228))

Fleetbase publishes order, driver, customer and chat events on realtime channels. Without realtime authentication, anyone who can reach the socket server can subscribe to any channel. These releases close the gaps in realtime authentication, so it can be switched on without breaking clients:

- No HTTP route mints a system socket token any more (`POST v1/socket/system-token` is removed; no Fleetbase client called it).
- A console user gets a chat's channel only when they take part in the chat.
- Organization-wide socket tokens go to staff accounts only. Driver, customer and contact accounts get the narrow token their extension gives them, or a 403 with `code: socket_principal_unavailable`.
- Customers can no longer subscribe to a store's `storefront.<id>` channel, which carries every order and customer of the store. They follow their own orders and checkout as before.
- Customers can follow the driver of one of their active orders (`driver.<id>`), and guests can follow a storefront's food trucks with a viewer token (`POST storefront/v1/food-trucks/socket-token`) that reaches those trucks' vehicle channels and nothing else.

**Realtime authentication stays off until you switch it on**, so upgrading alone doesn't close the exposure. See *Upgrading* below.

---
## Fixes

**Sign-in works again** (core-api 2.0.11). v0.9.9 couldn't sign anyone in: the login page showed "A password is required." The console finishes signing in with a second login request that sends the verified token instead of the password, and core-api 2.0.10 refused any login request without a password. core-api 2.0.11 requires a password only when no token is sent. A token that's refused still falls back to the password check, which refuses an empty password with the usual "These credentials do not match our records."

**Paid extensions survive a re-sync.** `php artisan extensions:sync` (run after core updates, and on start with `EXTENSIONS_SYNC_ON_START`) ran Composer without this instance's Registry Service token. When Composer had to download a paid extension again, for example after a restore left `api/extensions/vendor` empty, the registry refused it and the sync failed. The sync now passes the token the same way the extension installer does: it is read from the encrypted settings, handed to Composer through `COMPOSER_AUTH`, and never written to a file or printed. Credentials already in `COMPOSER_AUTH` are kept.

**Installing an extension sets up its database tables** (registry-bridge 0.5.2). The extension installer never ran the database migrations, so an extension's tables only appeared at the next deploy and using it before then failed. Installs and updates of an extension with a server package now run `php artisan migrate --force` before the install is recorded; a failed migration rolls the install back. `REGISTRY_INSTALLER_MIGRATE=false` keeps the old behaviour. Images that ship their extensions are unaffected.

---
## Extensions on single-server installs

Installs from `deploy/production` (Gantry's servers and `init.sh`) can now install extensions from the console, and keep them through upgrades.

- The API's extensions project is kept on the server, in `data/extensions`, instead of inside the image. The API seeds it from the image the first time it starts.
- Installing from **Extensions** downloads and installs the extension on the server. Before, these installs only switched on extensions the image already had, and refused anything else.
- When a new version starts, the API re-resolves the installed extensions against its core before it serves anything. Queue and scheduler now wait for it, so they never load a half-written `vendor/`.
- The API image keeps a clean copy of its extensions project in `api/extensions.dist`. `start-api.sh` seeds an empty `api/extensions` mount from it, which also helps anyone who bind-mounts that folder.
- Gantry 1.4.0 adds the rest: backups keep the extensions list, an upgrade re-checks them and stops with a clear message if one doesn't accept the new version, and going back restores the extensions the previous version used.

**A Storefront network shows its member stores from other organizations again** (core-api 2.0.13, Storefront 0.5.2). Since core-api 2.0.9 a network's app lost the products, store categories, food trucks and reviews of member stores that belong to another organization. Storefront's lists on its public API are again limited to the store, or to the network and its active member stores, whichever organization they belong to.

---
## Module versions

| Package | Version |
| --- | --- |
| core-api | 2.0.10 → **2.0.13** |
| registry-bridge (API and engine) | 0.5.1 → **0.5.2** |
| FleetOps (API and engine) | 0.7.8 → **0.7.9** |
| Storefront (API and engine) | 0.5.1 → **0.5.2** |

---
## Upgrading

- No migrations and no new settings.
- **Docker installs:** pull the new images, or rebuild if you build the API image yourself. If you keep your own copy of `docker/Dockerfile`, use `dunglas/frankenphp:1.14.1-php8.4.28-bookworm` or newer.
- **Switch on realtime authentication.** It is off by default, so clients that connect without socket tokens keep working. To switch it on (see `socket/README.md`):
  1. Run the Fleetbase socket server image (`fleetbase/fleetbase-socket`, the `socket` service in `docker-compose.yml`), not the stock `socketcluster/socketcluster` image. The API must reach its internal listener (port 8001).
  2. Set the same `SOCKETCLUSTER_AUTH_KEY` (at least 32 characters) on the socket server, application, queue and scheduler. `scripts/docker-install.sh` writes one to the project `.env`.
  3. Set `SOCKETCLUSTER_AUTH_ENABLED=true` with `SOCKETCLUSTER_AUTH_MODE=log`, check the socket server's deny log for clients that would be refused, then switch to `enforce`. With no mode set, switching on runs `enforce`.

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
