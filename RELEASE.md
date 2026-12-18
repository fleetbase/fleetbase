> v0.9.11 ~ "Security release: PHP 8.4.29 and FrankenPHP 1.14.2"

---
## Security

This release updates the API image's runtime again, a day after v0.9.10. Every Docker install should upgrade.

**PHP 8.4.28 → 8.4.29** ([release notes](https://www.php.net/ChangeLog-8.php#8.4.29))

PHP 8.4.29 (17 Dec) fixes 15 vulnerabilities, 5 of them rated critical. The ones that can reach a Fleetbase API:

- JIT memory corruption after a process is terminated during a compilation ([GHSA-72xx-jh52-448m](https://github.com/php/php-src/security/advisories/GHSA-72xx-jh52-448m), critical). The image runs with the OPcache JIT on.
- MySQL string escaping bypass with the gb18030 charset ([GHSA-2pc2-jj6q-5rph](https://github.com/php/php-src/security/advisories/GHSA-2pc2-jj6q-5rph), critical) and shell escaping bypass with legacy charsets ([GHSA-8w5p-3fr7-83xp](https://github.com/php/php-src/security/advisories/GHSA-8w5p-3fr7-83xp), critical). Fleetbase connects with utf8mb4, which these don't affect, but the fixes ship anyway.
- OPcache shared cache type confusion that can crash workers ([GHSA-846w-7xwm-8x7c](https://github.com/php/php-src/security/advisories/GHSA-846w-7xwm-8x7c)) and an unbounded loop in `DateTimeZone::getTransitions()` ([GHSA-2cjx-4p9f-p5vq](https://github.com/php/php-src/security/advisories/GHSA-2cjx-4p9f-p5vq)).

**FrankenPHP 1.14.1 → 1.14.2** ([release notes](https://github.com/php/frankenphp/releases/tag/v1.14.2))

FrankenPHP 1.14.2 fixes 13 vulnerabilities. Several are in worker mode, which is how the API runs under Octane:

- The `SID` constant kept a previous request's value, exposing session IDs to later clients ([GHSA-6ch7-hcgm-ch56](https://github.com/php/frankenphp/security/advisories/GHSA-6ch7-hcgm-ch56)).
- Closing `php://input` after its request had ended leaked that request's body ([GHSA-hcv2-j2xv-j358](https://github.com/php/frankenphp/security/advisories/GHSA-hcv2-j2xv-j358)).
- A request rejected for its body size re-ran the previous request's code after the handler ([GHSA-75j9-f38w-7vc9](https://github.com/php/frankenphp/security/advisories/GHSA-75j9-f38w-7vc9)).

It is also built with Go 1.27.5, which fixes two denial-of-service issues in `net/http`.

The base image is now `dunglas/frankenphp:1.14.2-php8.4.29-bookworm`, and the build fails on any PHP 8.4 older than 8.4.29.

---
## Module versions

No module changes from v0.9.10.

| Package | Version |
| --- | --- |
| core-api | 2.0.13 |
| registry-bridge (API and engine) | 0.5.2 |
| FleetOps (API and engine) | 0.7.9 |
| Storefront (API and engine) | 0.5.2 |

---
## Upgrading

- No migrations and no new settings.
- **Docker installs:** pull the new images, or rebuild if you build the API image yourself. If you keep your own copy of `docker/Dockerfile`, use `dunglas/frankenphp:1.14.2-php8.4.29-bookworm` or newer.
- **Coming from v0.9.9 or earlier:** read the [v0.9.10 notes](https://github.com/fleetbase/fleetbase/releases/tag/v0.9.10) too. Realtime authentication stays off until you switch it on.

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
