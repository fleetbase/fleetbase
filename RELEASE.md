> v0.9.13 ~ "libphonenumber 9.0.46: earlier versions have a security advisory"

---
## Security

**Phone number parsing moves to libphonenumber 9.0.46.** Every earlier release of `giggsey/libphonenumber-for-php`, 8.x included, is affected by [GHSA-3cvc-gvcf-v335](https://github.com/giggsey/libphonenumber-for-php/security/advisories/GHSA-3cvc-gvcf-v335): searching text for phone numbers could take quadratic time (medium). Composer now refuses those versions, so core-api 2.0.13 and FleetOps 0.7.9 no longer install without a lock file.

- core-api 2.0.14 and FleetOps 0.7.10 require `^9.0.46`. Nothing else changes in either.
- libphonenumber 9 makes its format and type constants enums. core-api's phone helpers take the enum cases, and passing `PhoneNumberFormat::E164`, `NATIONAL` and so on works as before.

---
## Module versions

| Package | Version |
| --- | --- |
| core-api | 2.0.14 |
| FleetOps (API and engine) | 0.7.10 |
| registry-bridge (API and engine) | 0.5.2 (unchanged) |
| Storefront (API and engine) | 0.5.2 (unchanged) |

---
## Upgrading

- No migrations and no new settings.
- **Extensions** that use libphonenumber themselves must allow `^9.0.46`, and compare a number type or format with the enum case rather than an integer.
- **Stacks with their own extensions** (`.github/stacks/<stack>/extensions`): refresh the lock against this core (`.github/scripts/stack-extensions.sh refresh`).

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
