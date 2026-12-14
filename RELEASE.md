> v0.9.7 ~ "Security fixes for organization data, customer accounts and extension installs, and Azure Blob Storage"

---
## Security

This release takes module releases that fix five published advisories. Upgrade even if you don't need the rest.

- **List endpoints return only your organization's records**: core-api v2.0.9, [GHSA-75qm-9x4x-rcg8](https://github.com/fleetbase/core-api/security/advisories/GHSA-75qm-9x4x-rcg8), high.
  - A resource list now always limits itself to the caller's organization when the model has a `company_uuid` column.
  - Before, a model without a filter class listed every organization's records.
- **A contact can no longer take over another organization's customer account**: FleetOps v0.7.6, [GHSA-mjqr-96pf-rrqc](https://github.com/fleetbase/fleetops/security/advisories/GHSA-mjqr-96pf-rrqc), high.
  - The console's contact endpoints ignore `user_uuid` and `user`.
  - A customer contact links only to an account of its own organization or an unowned one.
  - core-api v2.0.9 fixes the root cause: controller hooks changed a copy of their input, not the input itself.
- **The Extensions permissions are enforced on the server**: registry-bridge v0.5.1, [GHSA-wrcj-h9w5-ggc9](https://github.com/fleetbase/registry-bridge/security/advisories/GHSA-wrcj-h9w5-ggc9), medium.
  - Install, update, uninstall, checkout and the auto-update policy each need their registry-bridge permission.
  - So do cancelling, resuming and managing subscriptions.
  - Admins always pass.
- **A listing's overview can't run script in the console**: registry-bridge v0.5.1, [GHSA-gwq7-69g7-9m52](https://github.com/fleetbase/registry-bridge/security/advisories/GHSA-gwq7-69g7-9m52), medium. The extension page sanitises the overview before showing it.
- **Dependencies:**
  - `predis/predis` 3.8.1: every 2.x release has advisories.
  - `colinodell/json5` is gone: `fleetbase/countries` 0.9.1 reads its data without it.
  - Patch releases of `guzzlehttp/psr7`, `lcobucci/jwt`, `phpseclib/phpseclib`, `nesbot/carbon`, `spomky-labs/pki-framework`, `symfony/mailer` and `symfony/serializer`.

---
## Added

- **Files can be kept in Azure Blob Storage.**
  - Set `FILESYSTEM_DRIVER=azure` with `AZURE_STORAGE_ACCOUNT_NAME`, `AZURE_STORAGE_ACCOUNT_KEY`, `AZURE_STORAGE_CONTAINER` and `AZURE_STORAGE_URL`.
  - File links are signed and expire, as with S3 and Google Cloud Storage.
- **Subscriptions from the console** (registry-bridge v0.5.1).
  - A listing sold as a subscription can be bought monthly or yearly, with a free trial when it has one.
  - From **Purchased**, a subscription can be cancelled or kept, and **Manage billing** opens Stripe's customer portal.
  - This needs a registry with subscriptions switched on. Otherwise nothing changes.
- **Japanese** for the console ([#819](https://github.com/fleetbase/fleetbase/pull/819)). Extension screens still show English where they have no Japanese yet.
- **The API reports what it runs.**
  - `GET /` reports the Fleetbase version actually running, not `0.7.1` when `FLEETBASE_VERSION` isn't set.
  - `GET /?packages=1` adds the installed `fleetbase/*` packages and their versions.
- **For extension developers:**
  - SMS providers registered by an extension (`SmsService::registerProvider()`).
  - The notification registry for other extensions (`?package=`).
  - `universe.afterBoot()` and `universe.registerDetailsTab()` work.
  - Every FleetOps details view shows the tabs registered for it.
  - Ledger's gateway form and Diagnostics tab work for any driver.

---
## Fixed

- **Self-registration:**
  - Instances on `localhost`, `.test` and other placeholder hosts register with the extensions registry only when asked: opening Extensions, an install, or `registry:auto-register`.
  - CI stacks no longer register at all ([#820](https://github.com/fleetbase/fleetbase/pull/820)).
  - An upgraded instance tells the registry its new versions.
- **Extensions:**
  - An access grant to a paid listing lets the organization install it.
  - A release that needs another extension names it.
  - **Buy** waits for the compatibility check.
  - The installer no longer starts a console build when builds are off.
- **FleetOps:**
  - Lalamove no longer runs a cancellation when an integrated vendor is deleted, and no longer cancels an order twice.
  - An empty webhook URL keeps its default.
- **Console:**
  - Dropdown action buttons respect permissions.
  - URL query values are no longer encoded twice.
  - Event payloads carry the organization ID.
  - Map markers show on nested routes such as Storefront → Trucks ([#818](https://github.com/fleetbase/fleetbase/pull/818), thanks @aamirtechs).
- **Ledger:** the gateway form shows each field's hint, and test orders use each driver's own currency.
- **Queued jobs survive a deploy:** the queue has its own Redis database (`REDIS_QUEUE_DB`, 1 in Docker and the production stack), so `cache:clear` no longer deletes queued or delayed jobs ([#713](https://github.com/fleetbase/fleetbase/pull/713), thanks @MatrixNeoKozak).
- **Install and setup** ([#817](https://github.com/fleetbase/fleetbase/pull/817)):
  - `docker-compose.yml` and the production `init.sh` set `REGISTRY_SERVICE_URL`. `REGISTRY_HOST` was never read.
  - The installer removes the empty `api/.env` directory an earlier `docker compose up` left behind.
  - The `fleetbase-api` bake target passes the registry build settings.
  - The README asks for Node.js 20.10 or newer.
  - `scripts/package-linker.mjs disable` and `reset` remove a dependency the linker added.
  - CI fails when `RELEASE.md` and `upgrade.yml` disagree about migrations.

---
## Module versions

| Package | Version |
| --- | --- |
| core-api | 2.0.9 |
| FleetOps (API and engine) | 0.7.6 |
| registry-bridge (API and engine) | 0.5.1 |
| Ledger (API and engine) | 0.1.3 |
| ember-core | 0.4.4 |
| ember-ui | 0.4.8 |
| Storefront | 0.5.1 (unchanged) |

---
## Upgrading

- No migrations.
- **Extensions permissions:**
  - Users who aren't admins now need the registry-bridge install, uninstall or purchase permission to do those things.
  - Before upgrading, check the roles of people who install or buy extensions.
- **Console builds on source installs:**
  - When `REGISTRY_INSTALLER_CONSOLE_BUILD` isn't set and the console folder has a `package.json`, an extension without ready-built console files now rebuilds the console instead of being refused.
  - Set `REGISTRY_INSTALLER_CONSOLE_BUILD=false` to keep the old behaviour.
  - The Docker images aren't affected.
- **Extensions with resource controllers:**
  - List endpoints are now limited to the caller's organization.
  - A filter class that should list more must define `queryForInternal` (or `queryForPublic`).
  - Changes an `onBefore*` hook makes to `&$input` are now saved.
- **Queue database:**
  - On Docker and production installs the queue moves to Redis database 1.
  - Jobs still waiting at upgrade time aren't run; the deploy's `cache:clear` removed them before this release too.
  - On Redis Cluster, leave `REDIS_QUEUE_DB` unset.
- **Predis** only runs when `REDIS_CLIENT=predis` is set. The default client is `phpredis`.
- Existing production installs keep their env file. The leftover `REGISTRY_HOST` line in it does nothing.

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
---
