> v0.9.5 ~ "Update notices, self-registering installs, a production stack, and PHP 8.4"

---
## Highlights

- **Administrators are told when a newer Fleetbase release exists.** The console shows a notice on Home and on the admin overview when the instance is behind. It only informs: nothing is blocked. A newer release shows as a note that can be dismissed; a version older than the oldest supported one shows as a warning, and one missing a security fix as a critical notice, and those two stay until the upgrade. The API checks once a day against the public release list at `https://api.fleetbase.io/__/releases/manifest` and sends nothing about the install. (core-api 2.0.7)
- **A self-hosted Fleetbase registers itself with the Extensions Registry.** The instance asks the registry for its instance token by itself, at onboarding or on its first boot after the upgrade, so free extensions install without creating a code and pasting it into Registry Config. A registry that cannot be reached breaks nothing: the attempt is recorded and tried again. Buying a paid extension waits until the first admin confirms by the link the registry emails them. (registry-bridge 0.5.0)
- **A production stack for one server.** `deploy/production` runs Fleetbase over HTTPS behind Caddy with only ports 80 and 443 public, images pinned by digest, a maintenance page, and a `verify.sh` that checks the result. `init.sh` writes the configuration and the secrets; see `deploy/production/README.md`.
- **Each release publishes a signed upgrade manifest.** `upgrade.yml` says what a release asks of whoever upgrades to it. After the images are pushed, CI adds their digests and the stack's hash and signs the result.
- **The API image runs PHP 8.4.** `fleetbase/fleetbase-api` is built on `dunglas/frankenphp:1.13.2-php8.4-bookworm` (PHP 8.4.27). PHP 8.4 is what the APNs packages without security advisories require, and the API now installs them: `laravel-notification-channels/apn` 6.5.0, `edamov/pushok` 0.19.1 and `web-token/jwt-library` 4.3.1, in place of 5.5.0, 0.18.1 and 3.4.13. (core-api 2.0.7, storefront 0.5.1)
- **The Docker install gives the queue and the scheduler their settings.** `scripts/docker-install.sh` now passes the database, app key, mail and storage settings to the `queue` and `scheduler` services too, so jobs and scheduled tasks use the same configuration as the API.
- **A deploy no longer fails when the registry cannot be reached.** `api/deploy.sh` carries on when the Extensions Registry does not answer.
- **Saving a driver from the console no longer fails with `Column 'rating_count' cannot be null`.** The console sent a driver's rating figures back empty on every save and the API wrote them. They are worked out from customers' ratings, so creating or updating a driver now leaves them alone. (fleetops 0.7.5, fleetops-data 0.2.6)
- **`fleetbase:user-delete` handles rows that reference the rows it deletes**, such as chat history, instead of failing and rolling back. (core-api 2.0.7)

---
## Component Versions
- `core-api`: `2.0.7`
- `fleetops`: `0.7.5`
- `fleetops-data`: `0.2.6`
- `registry-bridge`: `0.5.0`
- `storefront`: `0.5.1`
- Self-registration needs the Registry Service `v2.2.0` or later

---
## Upgrading

No migrations. Update the API and the console together: the update notice needs both.

- **Docker:** pull the new images. The API image is on PHP 8.4; there is nothing to set.
- **Source installs need PHP 8.4.** The lock now holds `laravel-notification-channels/apn` 6, which requires PHP `^8.4`, so `composer install` is refused on PHP 8.2 and 8.3.
- **Registering with the registry:** on by default, and sends the app name, the app URL, the API and console versions and a random key. The first admin's name and email are sent only for the owner confirmation, at onboarding or when an admin opens Extensions. `REGISTRY_AUTO_REGISTER=false` turns it off; `REGISTRY_AUTO_REGISTER_OWNER` (`always`, `admin`, `ask`) decides when the admin's details are sent. An instance already registered with a code is left as it is.
- **Update check:** on by default. `UPDATE_CHECK_ENABLED=false` in the API's environment turns it off, and `UPDATE_MANIFEST_URL` points it at a mirror. An instance that cannot reach `api.fleetbase.io` shows no notice.
- An extension that builds an `ApnMessage` itself should read the core-api 2.0.7 notes before moving to `laravel-notification-channels/apn` 6.

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
---
