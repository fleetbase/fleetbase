> v0.10.2 ~ "Order updates reach every extension again"

---
## Fixed

**Order status changes reach every extension again.** From v0.10.0, Pallet ships with Fleetbase and listens for Fleet-Ops order updates. Its listener returned `false`, and Laravel then skips every listener after it, so an extension that observes `Order` updates and loads after Pallet did not see status changes. Its own listeners on receipts, stock transfers, cycle counts and purchase order lines did the same to theirs.

Pallet 0.2.1 returns nothing from all of them. What Pallet itself does on those events is unchanged.

---
## Module versions

| Package | Version |
| --- | --- |
| Pallet (API) | 0.2.1 |
| Pallet (engine) | 0.2.0 (unchanged) |

Every other module is as in v0.10.1.

---
## Upgrading

- **From v0.10.1:** pull the new images or rebuild. Nothing to run and no new settings.
- **From v0.10.0:** read the [v0.10.1 notes](https://github.com/fleetbase/fleetbase/releases/tag/v0.10.1) too: look in IAM for users without a role, and, with Storefront, for paid checkouts without an order.
- **From v0.9:** this brings all of [v0.10.0](https://github.com/fleetbase/fleetbase/releases/tag/v0.10.0). Follow its upgrade notes, including running the migrations and removing the Pallet extension first.
- **Extensions that observe orders:** if you worked around the skipped listener, for example by registering your observer before Pallet's, the workaround is no longer needed.
- **Stacks with their own extensions** (`.github/stacks/<stack>/extensions`): refresh the lock against this core (`.github/scripts/stack-extensions.sh refresh`).

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
