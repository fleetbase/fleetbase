> v0.9.5 ~ "Update notices, a production stack, and the API image on PHP 8.4"

---
## Highlights

- **Administrators are told when a newer Fleetbase release exists.** The console shows a notice on Home and on the admin overview when the instance is behind. It only informs: nothing is blocked. A newer release shows as a note that can be dismissed; a version older than the oldest supported one shows as a warning, and one missing a security fix as a critical notice, and those two stay until the upgrade. The API checks once a day against the public release list at `https://api.fleetbase.io/__/releases/manifest` and sends nothing about the install. (core-api 2.0.7)
- **A production stack for one server.** `deploy/production` runs Fleetbase over HTTPS behind Caddy with only ports 80 and 443 public, images pinned by digest, a maintenance page, and a `verify.sh` that checks the result. `init.sh` writes the configuration and the secrets; see `deploy/production/README.md`.
- **Each release publishes a signed upgrade manifest.** `upgrade.yml` says what a release asks of whoever upgrades to it. After the images are pushed, CI adds their digests and the stack's hash and signs the result.
- **The API image runs PHP 8.4.** `fleetbase/fleetbase-api` is built on `dunglas/frankenphp:1.13.2-php8.4-bookworm` (PHP 8.4.27). PHP 8.4 is what the APNs packages without security advisories require (`laravel-notification-channels/apn` 6, `edamov/pushok` 0.19, `web-token/jwt-library` 4), and core-api 2.0.7 accepts them.
- **The Docker install gives the queue and the scheduler their settings.** `scripts/docker-install.sh` now passes the database, app key, mail and storage settings to the `queue` and `scheduler` services too, so jobs and scheduled tasks use the same configuration as the API.
- **A deploy no longer fails when the registry cannot be reached.** `api/deploy.sh` carries on when the Extensions Registry does not answer.
- **Onboarding accepts a claim token from the setup link.** An instance set up with `--claim-token` creates its first organization only from `/onboard?claim=<token>`; the console sends the token with the onboarding request.
- **`fleetbase:user-delete` handles rows that reference the rows it deletes**, such as chat history, instead of failing and rolling back. (core-api 2.0.7)

---
## Component Versions
- `core-api`: `2.0.7`

---
## Upgrading

No migrations. Update the API and the console together: the update notice needs both.

- **Docker:** pull the new images. The API image is on PHP 8.4; there is nothing to set.
- **Source installs:** the API still accepts PHP 8.2 and later, and `composer install` works from the lock on each. The APNs packages without security advisories need PHP 8.4.
- **Update check:** on by default. `UPDATE_CHECK_ENABLED=false` in the API's environment turns it off, and `UPDATE_MANIFEST_URL` points it at a mirror. An instance that cannot reach `api.fleetbase.io` shows no notice.
- An extension that builds an `ApnMessage` itself should read the core-api 2.0.7 notes before moving to `laravel-notification-channels/apn` 6.

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
---
