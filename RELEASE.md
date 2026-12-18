> v0.9.12 ~ "Continue with Fleetbase approves a sign-in once"

---
## Fixes

**Signing in to another app with "Continue with Fleetbase" could fail with an expired sign-in.** After you approved a sign-in, the consent screen stayed up with a working Allow button until the other app answered. If you had approved the app before, the screen appeared even though there was nothing to allow. Pressing Allow then approved the same request a second time, and an app that accepts each request once reported it as expired.

- An app you already approved no longer shows the consent screen. You see the loading message until the app opens.
- Once a sign-in is approved or cancelled, it can't be approved or cancelled again.

---
## Module versions

No module changes from v0.9.11.

| Package | Version |
| --- | --- |
| core-api | 2.0.13 |
| registry-bridge (API and engine) | 0.5.2 |
| FleetOps (API and engine) | 0.7.9 |
| Storefront (API and engine) | 0.5.2 |

---
## Upgrading

- No migrations and no new settings. Only the console changed.
- **Coming from v0.9.10 or earlier:** read the [v0.9.11 notes](https://github.com/fleetbase/fleetbase/releases/tag/v0.9.11) too. That is a security release for the API image.

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
