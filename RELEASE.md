> v0.9.8 ~ "VROOM route optimization with Fleetbase Hosted Routing, and a sidebar fix"

---
## Fixed

- **VROOM orchestration works with Fleetbase Hosted Routing**: FleetOps v0.7.7, [fleetbase/fleetops#453](https://github.com/fleetbase/fleetops/pull/453).
  - An install registered for hosted routing (during onboarding, with Gantry, or with `php artisan routing:register`) can now optimize with VROOM even when no VROOM key is set. Before, Valhalla worked with the hosted key but VROOM did not.
  - With no VROOM host set, FleetOps uses `https://vroom.routing.fleetbase.io`, as the VROOM extension does. A host in the VROOM settings, `vroom.base_uri` or `VROOM_HOST` still wins.
  - With no VROOM key set, it sends the install's hosted routing key. It sends that key only to the hosted service, and never sends a key for your own Valhalla server.
  - With no endpoint mode set, it uses `binary` for the hosted service and `saas` for any other host. This also fixes a TypeError when the VROOM extension is installed and `VROOM_ENDPOINT_MODE` isn't set.
- **Only one sidebar item is highlighted**: ember-ui v0.4.9, [fleetbase/ember-ui#206](https://github.com/fleetbase/ember-ui/pull/206).
  - In Ledger, opening **Settings → Accounting sync** no longer also highlights **Accounting Settings**.
  - A menu item is active for its own route and that route's child routes. Another route whose name starts with the same letters no longer activates it.

---
## Module versions

| Package | Version |
| --- | --- |
| FleetOps (API and engine) | 0.7.7 |
| ember-ui | 0.4.9 |
| core-api | 2.0.9 (unchanged) |

---
## Upgrading

- No migrations and no new settings.
- The orchestrator's default allocation engine is still `greedy`. To optimize with VROOM, choose it in **Fleet-Ops → Orchestrator Settings**.

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
---
