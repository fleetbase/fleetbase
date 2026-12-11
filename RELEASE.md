> v0.9.6 ~ "The console built for your address, and the first account made during the install"

---
## Highlights

- **The production console is built on your server, for your API's address.** The published console image ran with runtime configuration turned off, so a production install sent its requests to its own host instead of the API. `deploy/production` now builds the console on the server from `fleetbase/fleetbase-console-builder`, with the API host from `stack.env` built in. `fleetbase.config.json` is no longer written, and `verify.sh` checks that the built console points at the API. A build takes 10 to 20 minutes on a 4-core server and about 3 GB of memory. (#809)
- **The first account can be made during the install.** `deploy/production/create-admin.sh` asks for your name, email, organization and a password, and creates the organization and its administrator, so the sign-up page isn't left open to whoever finds a new server first. `scripts/docker-install.sh` offers it after deploying, and Gantry asks for it before it installs. With email set up, the password can be left empty to get a link to set one, valid for 24 hours; a password is never sent by email. Skipping it leaves the sign-up page as before. (core-api 2.0.8, #810)
- **Ledger 0.1.2: extension points and accounting sync.** Other extensions can add pages, tabs, form fields, table columns, payment methods and gateways to Ledger. Invoices can be voided from the API, payments carry the day they were received and where they came from, and invoice and payment events can go to webhooks. Settings > Accounting sync connects an accounting system through a provider extension; nothing changes until one is installed. (ledger 0.1.2)

---
## Component Versions
- `core-api`: `2.0.8`
- `ledger-api` and `ledger-engine`: `0.1.2`

---
## Upgrading

- **Docker images:** pull the new images. Nothing to set.
- **Production stack (`deploy/production`):** the console is now built during the upgrade, while the current version keeps running. Make sure the server has about 3 GB of free memory. Upgrading with Gantry needs engine 1.1.0 or later (`gantry self-update`).
- **Ledger:** the upgrade runs its migrations (eight `ledger_accounting_*` tables). New permissions `ledger void invoice`, `ledger view accounting-sync` and `ledger manage accounting-sync` are added to the Ledger roles; grant them to custom roles that need them.
- **Creating the first account on an existing install:** not needed. `fleetbase:create-admin` refuses once an organization exists.

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
---
