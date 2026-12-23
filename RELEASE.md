> v0.10.0 ~ "The window UI"

---
## New

**A new console: the window UI.** Every page now floats in a window over one shared live map, so your fleet, orders and places stay in view while you work.

- **Dock.** Modules sit in a dock on the left, with an **All apps** launcher for the rest and **Customize dock** to choose and order them. A module's menu opens as a flyout beside the dock — sections fold, show record counts, and can be pinned as a rail on wide screens.
- **Windows and tabs.** Lists open in windows that snap to halves and quarters, minimize to the taskbar and open in tabs. Tabs keep their place across sessions, carry their module's icon and colour, and group into **workspaces**.
- **Split view.** Any page opens beside the current one: two windows over one map.
- **Sheets.** A record opens as a sheet over its list, with a section rail; sheets stack, park, pop out into their own window and dock back.
- **Context bar** with crumbs named after the menu and the record on screen, **command palette** (⌘K), **focus mode** (⇧⌘F) and a keyboard shortcuts sheet.
- **Map hover cards.** Hover a vehicle, driver or place on the map for a card with its facts and actions.
- **Settings** share one layout: a settings rail per module, cards in one column, and one bar to save or discard changes.
- **Dashboards** are a grid of card widgets with Today / Week / Month.
- **Sign-in and organizations** redesigned: one card on the canvas, one-time code boxes, and one dialog to create, join or switch organizations with invitations waiting for you.
- **Phone and tablet layouts** with a tab bar and a Go to sheet.
- **Pallet** — warehouses, inventory, purchase and sales orders — is part of Fleetbase.
- **Carriers.** core-api's carrier framework lets extensions add carriers (rates, booking, labels, tracking, pickups); Fleet-Ops can dispatch an order to a carrier or overflow to one by rule, with dispatcher approval. **DHL Express** and **Lalamove** are the first carrier extensions, in the extensions registry.
- **System admin**: organizations, users and impersonation, health checks, queues and failed jobs, scheduled tasks, database backups with verify and restore, and an audit log of admin actions with 2FA re-confirmation.

---
## Faster

- The console's first load fetches less and in parallel; charts, calendars, the text editor and date locales download on first use.
- Engines no longer each bundle their own socket and phone-number libraries.
- The API caches by version instead of flushing, resolves permissions once per request, and adds indexes for API credentials, files and scheduled tasks; the chat channel list makes 21 queries instead of 912.

---
## Module versions

| Package | Version |
| --- | --- |
| core-api | 2.1.0 |
| ember-core | 0.5.0 |
| ember-ui | 0.5.0 |
| Fleet-Ops (API and engine) | 0.8.0 |
| Storefront (API and engine) | 0.6.0 |
| Ledger (API and engine) | 0.2.0 |
| Pallet (API and engine) | 0.2.0 |
| IAM engine | 0.2.0 |
| Developers engine | 0.3.0 |
| Registry Bridge (API and engine) | 0.6.0 |
| Customer portal (API and engine) | 0.2.0 |
| AI (API and engine) | 0.2.0 |
| Valhalla (API and engine) | 0.2.0 |
| VROOM (API and engine) | 0.2.0 |

---
## Upgrading

- **Run the migrations** (`php artisan migrate`): workspaces and dock defaults, the admin audit log, database backup verification and restores, company moderation, admin impersonations, carrier accounts, and new indexes.
- **The window UI replaces the old layout.** The header-and-sidebar console is gone, and there is no setting to switch back.
- **Extensions** built for the window UI depend on `@fleetbase/ember-core` and `@fleetbase/ember-ui` `^0.5.0` and run on console `>=0.10.0`. Pages built on `Layout::Resource::Tabular` get their window, toolbar and loading skeleton without changes; the [window UI guide](https://www.fleetbase.io/docs) covers building and migrating extensions.
- **`MoneyInput`** reports amounts only through `@onChange`, as an integer in minor units.
- **Dashboard widgets** no longer draw their own outer card: the grid draws it.
- **Integrated vendors are removed** in favour of carriers. Nothing migrates: nobody used them, and the built-in Lalamove integration is now the Lalamove carrier extension.
- **Pallet ships with Fleetbase now.** If you installed it as an extension, remove it before you upgrade: `composer remove fleetbase/pallet-api` in `api/extensions`. Its data stays.
- **Stacks with their own extensions** (`.github/stacks/<stack>/extensions`): refresh the lock against this core (`.github/scripts/stack-extensions.sh refresh`).

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
---
