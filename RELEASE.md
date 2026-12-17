> v0.9.10 ~ "Security release: PHP 8.4.28 and FrankenPHP 1.14.1, and sign-in works again"

---
## Security

This release updates the API image's runtime. Every Docker install should upgrade.

**PHP 8.4.27 → 8.4.28** ([release notes](https://www.php.net/ChangeLog-8.php#8.4.28))

PHP 8.4.28 fixes several critical vulnerabilities, some of which can lead to remote code execution, among them [GHSA-gr4f-wgx5-jpfv](https://github.com/php/php-src/security/advisories/GHSA-gr4f-wgx5-jpfv), [GHSA-8mjj-2r7p-4hg2](https://github.com/php/php-src/security/advisories/GHSA-8mjj-2r7p-4hg2), [GHSA-fm2m-fjf5-v3cp](https://github.com/php/php-src/security/advisories/GHSA-fm2m-fjf5-v3cp) and [GHSA-658j-r8rw-q6mx](https://github.com/php/php-src/security/advisories/GHSA-658j-r8rw-q6mx).

**FrankenPHP 1.13.2 → 1.14.1** ([advisories](https://github.com/php/frankenphp/security/advisories))

FrankenPHP 1.13.5 and 1.14.1 fix security issues in the server itself, including server crashes ([GHSA-q6vv-3p75-53wr](https://github.com/php/frankenphp/security/advisories/GHSA-q6vv-3p75-53wr), [GHSA-5359-vg53-5464](https://github.com/php/frankenphp/security/advisories/GHSA-5359-vg53-5464)), worker-mode request bleed ([GHSA-8qcf-v46r-g2mc](https://github.com/php/frankenphp/security/advisories/GHSA-8qcf-v46r-g2mc)) and a use-after-free under the OPcache JIT ([GHSA-2v8j-j26h-cpx5](https://github.com/php/frankenphp/security/advisories/GHSA-2v8j-j26h-cpx5)).

**Why the image fell behind.** The image was based on `dunglas/frankenphp:1.13.2-php8.4-bookworm`. FrankenPHP stops rebuilding a version's tags once the next version ships, so that tag stayed on PHP 8.4.27. The base image is now `dunglas/frankenphp:1.14.1-php8.4.28-bookworm`, which names the PHP patch, and the build fails on any PHP 8.4 older than 8.4.28.

---
## Fixes

**Sign-in works again** (core-api 2.0.11). v0.9.9 couldn't sign anyone in: the login page showed "A password is required." The console finishes signing in with a second login request that sends the verified token instead of the password, and core-api 2.0.10 refused any login request without a password. core-api 2.0.11 requires a password only when no token is sent. A token that's refused still falls back to the password check, which refuses an empty password with the usual "These credentials do not match our records."

**Paid extensions survive a re-sync.** `php artisan extensions:sync` (run after core updates, and on start with `EXTENSIONS_SYNC_ON_START`) ran Composer without this instance's Registry Service token. When Composer had to download a paid extension again, for example after a restore left `api/extensions/vendor` empty, the registry refused it and the sync failed. The sync now passes the token the same way the extension installer does: it is read from the encrypted settings, handed to Composer through `COMPOSER_AUTH`, and never written to a file or printed. Credentials already in `COMPOSER_AUTH` are kept.

**Installing an extension sets up its database tables** (registry-bridge 0.5.2). The extension installer never ran the database migrations, so an extension's tables only appeared at the next deploy and using it before then failed. Installs and updates of an extension with a server package now run `php artisan migrate --force` before the install is recorded; a failed migration rolls the install back. `REGISTRY_INSTALLER_MIGRATE=false` keeps the old behaviour. Images that ship their extensions are unaffected.

---
## Module versions

| Package | Version |
| --- | --- |
| core-api | 2.0.10 → **2.0.11** |
| registry-bridge (API and engine) | 0.5.1 → **0.5.2** |
| FleetOps (API and engine) | 0.7.8 |

---
## Upgrading

- No migrations and no new settings.
- **Docker installs:** pull the new images, or rebuild if you build the API image yourself. If you keep your own copy of `docker/Dockerfile`, use `dunglas/frankenphp:1.14.1-php8.4.28-bookworm` or newer.

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
