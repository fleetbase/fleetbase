> v0.10.3 ~ "The console on phones and tablets, and email previews"

---
## Fixed

**The console works on phones and tablets.**
- The account menu, organization switcher, language, chat and sign out can all be reached on a phone.
- Sign-in, sign-up and onboarding pages scroll when they are taller than the screen.
- Fleet-Ops, Storefront, Pallet, Ledger, IAM and the extension store fit small screens.
- In System admin, the overview's figures and cards wrap on an upright tablet, and tabs scroll sideways when they do not fit.

**Also fixed**
- Leaving the Fleet-Ops scheduler could crash the next page.
- Storefront's network invite email can be sent again.
- `composer install` works again. Composer refused the websocket library core-api used because of a security advisory; core-api now uses 3.8.3.

---
## New

- **Email previews.** System admin › Messaging has a **Previews** tab with every email the server and its extensions send, at desktop or phone width. Nothing is sent.
- Account emails share one clearer layout, and the verification email says how long its code works.

---
## Module versions

| Package | Version |
| --- | --- |
| Core API | 2.1.2 |
| Ember UI | 0.5.1 |
| Fleet-Ops (API and engine) | 0.8.2 |
| Storefront (API and engine) | 0.6.2 |
| Pallet (API and engine) | 0.2.2 |
| Ledger (API and engine) | 0.2.1 |
| Registry Bridge (API and engine) | 0.6.1 |
| IAM engine | 0.2.1 |

Every other module is as in v0.10.2.

---
## Upgrading

- **From v0.10.1 or v0.10.2:** pull the new images or rebuild. Nothing to run and no new settings.
- **From v0.10.0:** read the [v0.10.1 notes](https://github.com/fleetbase/fleetbase/releases/tag/v0.10.1) too: look in IAM for users without a role, and, with Storefront, for paid checkouts without an order.
- **From v0.9:** this brings all of [v0.10.0](https://github.com/fleetbase/fleetbase/releases/tag/v0.10.0). Follow its upgrade notes, including running the migrations and removing the Pallet extension first.
- **Extensions that use `phrity/websocket` directly:** `WebSocket\ConnectionException` and `WebSocket\TimeoutException` no longer exist. Code that creates them must change.
- **Stacks with their own extensions** (`.github/stacks/<stack>/extensions`): refresh the lock against this core (`.github/scripts/stack-extensions.sh refresh`).

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
