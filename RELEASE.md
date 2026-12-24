> v0.10.1 ~ "Paid checkouts create their orders again, and users keep their role"

---
## Fixed

**Storefront: a paid checkout creates its order again.** On v0.10.0, capturing a checkout that carried a service quote answered 500 after the customer had paid, so no order was created. This affected Stripe, QPay, cash and console orders. If you ran v0.10.0 with Storefront, see **Upgrading**.

**Users keep their role when they are saved.** The console sends a user's role with every save, their own profile page included. When the role had not changed it was removed, and the user lost the access it gave them. Since core-api 2.0.10. See **Upgrading** for users who already lost theirs.

**A user without a role can sign in again.** The console accepted their password and two-factor code, then signed them straight back out.

**Fleet-Ops**

- **Arrival times** work with any routing engine. Without Google's traffic data they were empty or left out the driving time.
- **A pickup is done once the driver has left it**, so tracking moves on to the drop-off and checks it for lateness.
- **Scheduler**: every open order is shown, including those whose order type has its own statuses. Scheduled orders without a driver have an **Unassigned** lane to drag from.
- **Orchestrator**: a chosen day is the day in the organization's time zone, not a UTC day.
- **Order map**: when a route cannot be worked out, a message says so and the stops are still drawn.

**Console**

- A record opened from its link fills the window, over its full-width list. It used to open in half a window.

---
## Module versions

| Package | Version |
| --- | --- |
| core-api | 2.1.1 |
| Fleet-Ops (API and engine) | 0.8.1 |
| Storefront (API and engine) | 0.6.1 |
| ember-core | 0.5.2 |

Every other module is unchanged from v0.10.0.

---
## Upgrading

- **From v0.10.0**: nothing to run and no new settings.
- **From v0.9**: this brings all of [v0.10.0](https://github.com/fleetbase/fleetbase/releases/tag/v0.10.0), so follow its upgrade notes, including the migrations and removing the Pallet extension first.
- **Look for users without a role in IAM and assign it again.** Upgrading does not give back a role that was already lost.
- **If you ran v0.10.0 with Storefront, look for paid checkouts without an order**: `checkouts` with a payment, a `service_quote_uuid` and no `order_uuid`.
  - **Stripe:** run `php artisan storefront:recover-paid-checkouts --dry-run` to list them. Refund or resolve any whose order your staff already entered by hand, or the customer gets a second one, then run it without `--dry-run`. It never runs by itself.
  - **QPay, cash and console orders:** send the same `checkouts/capture` request again. It creates the order, once.
  - Do this soon. `fleetops:purge-service-quotes` runs daily and deletes unpurchased quotes older than 48 hours, and a delivery checkout whose quote is gone can no longer be captured. Pause it until you are done.
- **Storefront quotes from integrated vendors are gone**, as Fleet-Ops 0.8 removed them. A store that relied on Lalamove quotes needs service rates of its own.
- **Stacks with their own extensions** (`.github/stacks/<stack>/extensions`): refresh the lock against this core (`.github/scripts/stack-extensions.sh refresh`).

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
---
