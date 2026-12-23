<div id="hero">
  <p align="center" dir="auto">
    <a href="https://fleetbase.io" rel="nofollow">
      <img src="https://user-images.githubusercontent.com/58805033/191936702-fed04b0f-7966-4041-96d0-95e27bf98248.png" alt="Fleetbase logo" width="500" height="120" style="max-width: 100%;">
    </a>
  </p>
  <p align="center" dir="auto">
    <a href="https://trendshift.io/repositories/1160?utm_source=repository-badge&amp;utm_medium=badge&amp;utm_campaign=badge-repository-1160" target="_blank" rel="noopener noreferrer"><img src="https://trendshift.io/api/badge/repositories/1160" alt="fleetbase%2Ffleetbase | Trendshift" width="250" height="55"/></a>
  </p>
  <p align="center" dir="auto">
    <a href="https://github.com/fleetbase/fleetbase/blob/main/LICENSE.md"><img src="https://img.shields.io/github/license/fleetbase/fleetbase" alt="License"></a>
    <a href="https://github.com/fleetbase/fleetbase/releases"><img src="https://img.shields.io/github/v/release/fleetbase/fleetbase" alt="Latest Release"></a>
    <a href="https://codecov.io/gh/fleetbase/fleetbase"><img src="https://codecov.io/gh/fleetbase/fleetbase/branch/main/graph/badge.svg" alt="Coverage"></a>
    <a href="https://github.com/fleetbase/fleetbase/stargazers"><img src="https://img.shields.io/github/stars/fleetbase/fleetbase?style=social" alt="GitHub Stars"></a>
    <a href="https://discord.gg/V7RVWRQ2Wm"><img src="https://img.shields.io/discord/699834923032248430?logo=discord&label=Discord" alt="Discord"></a>
  </p>
  <p align="center" dir="auto">
    <strong>Open-source logistics and supply chain operating system</strong>
    <br>
    <a href="https://www.fleetbase.io/docs" rel="nofollow">Documentation</a>
    ·
    <a href="https://www.fleetbase.io/docs/api" rel="nofollow">API Reference</a>
    ·
    <a href="https://console.fleetbase.io/onboard" rel="nofollow">Try Fleetbase Cloud</a>
    ·
    <a href="https://registry.fleetbase.io" rel="nofollow">Find Extensions</a>
    ·
    <a href="https://tally.so/r/3NBpAW" rel="nofollow">Book a Demo</a>
    ·
    <a href="https://discord.gg/V7RVWRQ2Wm" rel="nofollow">Discord</a>
  </p>
  <p align="center" dir="auto">
    <a href="https://gantry.fleetbase.io/install?source=readme"><img src="https://gantry.fleetbase.io/install-button.svg" alt="One-click install Fleetbase with Gantry" width="321" height="40"></a>
  </p>
  <hr />
</div>

## What is Fleetbase?

Fleetbase is an open-source, modular operating system for logistics and supply chain operations. It covers dispatch, fleet management, live tracking, commerce, warehousing, and finance in one platform, with a REST API, webhooks, and an extension system for everything else. Run it on your own infrastructure or use [Fleetbase Cloud](https://console.fleetbase.io/onboard).

<p align="center" dir="auto">
  <img src="https://fleetbase.io/images/screenshots/fleet-ops/fleet-ops-order-details-multi-stop.webp" alt="A multi-waypoint order in Fleet-Ops, showing the route on a map beside the order's activity, driver, and vehicle details" width="1200" style="max-width: 100%;" />
</p>

## Table of Contents

- [Who Uses Fleetbase](#who-uses-fleetbase)
- [Platform](#platform)
- [Features](#features)
- [Screenshots](#screenshots)
- [Apps](#apps)
- [Getting Started](#getting-started)
- [Releases](#releases)
- [Extensions](#extensions)
- [Roadmap](#roadmap)
- [Documentation](#documentation)
- [Community & Support](#community--support)
- [Contributing](#contributing)
- [Creators](#creators)
- [License](#license)

## Who Uses Fleetbase

Fleetbase is built for teams that move goods, people, or equipment and want to own the software that runs it. Because every workflow, field, and status is configurable, the same platform adapts to very different operations.

| Industry | How Fleetbase is used |
|----------|-----------------------|
| [Trucking&nbsp;&&nbsp;Haulage](https://fleetbase.io/solutions/trucking) | Replace a legacy TMS with real-time tracking, route optimization, and digital proof of delivery. |
| [Courier&nbsp;&&nbsp;Parcel](https://fleetbase.io/solutions/courier-services) | Automate dispatch, raise first-attempt delivery rates, and give customers live parcel tracking. |
| [Food&nbsp;&&nbsp;Grocery&nbsp;Delivery](https://fleetbase.io/solutions/food-delivery) | Run on-demand delivery with instant dispatch, live customer tracking, and automated notifications. |
| [E&#8209;commerce&nbsp;&&nbsp;Retail](https://fleetbase.io/solutions/ecommerce) | Power same-day and next-day delivery and returns through a headless API. |
| [Healthcare&nbsp;&&nbsp;Pharmacy](https://fleetbase.io/solutions/healthcare) | Track chain of custody and prioritize urgent deliveries with full audit trails. |
| [Waste&nbsp;&&nbsp;Recycling](https://fleetbase.io/solutions/waste-management) | Optimize collection routes, track containers, and produce compliance reports. |
| [Container&nbsp;Operations](https://fleetbase.io/solutions/container-operations) | Follow containers across multi-modal journeys from port to door. |
| [Government&nbsp;&&nbsp;Defense](https://fleetbase.io/solutions/government) | Self-host with role-based access, full audit trails, and complete data sovereignty. |

Developers use Fleetbase as a foundation too, building custom logistics products on its API and extension framework.

## Platform

Fleetbase is made up of modules that install into the console as extensions. Each one works on its own and integrates with the rest.

| Module | What it does |
|--------|--------------|
| [Fleet&#8209;Ops](https://www.fleetbase.io/docs/fleet-ops) | Fleet management and dispatch: orders, drivers, vehicles, live tracking, route optimization, configurable workflows, maintenance, and handing orders to outside carriers. |
| [Storefront](https://www.fleetbase.io/docs/storefront) | Headless commerce for on-demand businesses, with multi-vendor marketplaces and native Fleet-Ops delivery. |
| [Pallet](https://www.fleetbase.io/docs/pallet) | Warehouse management: products, stock and lots, purchase and sales orders, receiving, picking, packing and shipping, cycle counts, and returns. |
| [Ledger](https://www.fleetbase.io/docs/ledger) | Invoicing, credit notes, payments, wallets, and accounting for logistics operators. |
| [Customer&nbsp;Portal](https://github.com/fleetbase/customer-portal) | A self-service workspace for your customers to place and track orders, get quotes and pay, view invoices, manage documents, and open support tickets. |
| [AI](https://fleetbase.io/platform/ai) | Natural-language order creation, operational queries, and order insights powered by OpenAI or Claude. |
| [IAM](https://www.fleetbase.io/docs/platform/identity-and-access/users) | Identity and access management: users, groups, roles, policies, and two-factor authentication across your organization. |
| [Developers](https://www.fleetbase.io/docs/platform/developer-console) | The developer console: API keys, webhooks, socket and system events, and request logs, with separate test and live environments. |
| [Navigator&nbsp;App](https://github.com/fleetbase/navigator-app) | Open-source driver app for iOS, Android and the web with real-time dispatch, navigation, and proof of delivery. |
| [Storefront&nbsp;App](https://github.com/fleetbase/storefront-app) | Open-source iOS and Android app for launching your own shop or marketplace. |
| [Passenger&nbsp;App](https://github.com/fleetbase/passenger-app) | Open-source rider app for iOS, Android and the web, for running your own ride-hailing service on Fleet&#8209;Ops. |

## Features

| Feature | Description |
|---------|-------------|
| **Window UI** | Work in windows over one live map: snap or split them, keep tabs, and group tabs into workspaces. It adapts to phones and tablets. |
| **Extensible** | Install extensions from the [Extensions Registry](https://registry.fleetbase.io) or build your own to add features directly into the OS. |
| **Developer friendly** | REST API, WebSockets, and webhooks for integrating external systems or building custom apps. |
| **Configurable workflows** | Define order types with their own activity flows, custom fields, and automation. |
| **Real-time operations** | Track drivers, vehicles, and orders live, with geofences and service zones. |
| **Carriers** | Get rates, book, print labels and track shipments with outside carriers, added as extensions such as DHL Express and Lalamove. |
| **Telematics** | Connect GPS devices and sensors for live feedback from the field. |
| **Identity & access** | Organizations, users, roles, policies, and two-factor authentication. |
| **System admin** | Manage organizations and users, health checks, queues, scheduled tasks and database backups, with an audit log of admin actions. |
| **Dashboards** | Build custom dashboards and widgets for visibility into operations. |
| **Collaboration** | Built-in chat, comments, and notifications across your organization. |
| **Internationalized** | Translate the console into any language. |
| **Self-hosted or cloud** | Run it on your own infrastructure with full control of your data, or let us host it. |

## Screenshots

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="https://fleetbase.io/images/screenshots/fleet-ops/fleet-ops-orders-board.webp" alt="Fleet-Ops order board" width="100%" />
      <p align="center"><strong>Order Board</strong><br>Move orders through each stage on a Kanban board.</p>
    </td>
    <td width="50%" valign="top">
      <img src="https://fleetbase.io/images/screenshots/fleet-ops/fleet-ops-orders-map.webp" alt="Fleet-Ops live map with active orders" width="100%" />
      <p align="center"><strong>Live Operations</strong><br>See active and unassigned orders beside your fleet on a live map.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="https://fleetbase.io/images/screenshots/fleet-ops/fleet-ops-order-config-activity-flow.webp" alt="Fleet-Ops order configuration activity flow editor" width="100%" />
      <p align="center"><strong>Order Config</strong><br>Design custom activity flows, fields, and entities for each order type.</p>
    </td>
    <td width="50%" valign="top">
      <img src="https://fleetbase.io/images/screenshots/fleet-ops/fleet-ops-orchestrator-run.webp" alt="Fleet-Ops orchestrator workbench" width="100%" />
      <p align="center"><strong>Orchestrator</strong><br>Allocate vehicles and drivers, assign orders in batches, and plan and schedule routes before committing.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="https://fleetbase.io/images/screenshots/fleet-ops/fleet-ops-geofences-map.webp" alt="Fleet-Ops service areas, zones, and geofence events" width="100%" />
      <p align="center"><strong>Service Zones & Geofences</strong><br>Define service areas and zones, and watch geofence events as they happen.</p>
    </td>
    <td width="50%" valign="top">
      <img src="https://fleetbase.io/images/screenshots/storefront/storefront-products-list.webp" alt="Storefront product catalog" width="100%" />
      <p align="center"><strong>Storefront</strong><br>Manage products, catalogs, and orders for your shop or marketplace.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="https://fleetbase.io/images/screenshots/ledger/ledger-dashboard.webp" alt="Ledger financial dashboard" width="100%" />
      <p align="center"><strong>Ledger</strong><br>Track revenue, invoices, receivables, and wallet balances.</p>
    </td>
    <td width="50%" valign="top">
      <img src="https://fleetbase.io/images/screenshots/extensions/extensions-browse.webp" alt="Extensions in the console" width="100%" />
      <p align="center"><strong>Extensions</strong><br>Browse and install free and paid extensions from the Extensions Registry.</p>
    </td>
  </tr>
</table>

## Apps

Fleetbase has three open-source mobile apps, all built with React Native. They connect to Fleetbase Cloud or to your own self-hosted instance, and you can rebrand them and publish them to the App Store and Google Play under your own name.

### Navigator App

<table>
  <tr>
    <td width="34%" valign="top">
      <img src="https://fleetbase.io/images/screenshots/navigator-app/ios/navigator-app-home-screen.webp" alt="Navigator's Home screen: the driver's current order, with the road route to the next waypoint on the map, the distance and time to it, and Navigate to waypoint" width="100%" />
    </td>
    <td valign="top">

[Navigator](https://github.com/fleetbase/navigator-app) is the driver app for [Fleet&#8209;Ops](https://www.fleetbase.io/docs/fleet-ops), on iOS, Android and the web. Drivers go online, follow the day's route, and work each order through your organization's own steps, with proof of delivery by photo, signature or scan. Their location streams to the console in real time while they're online.

**[Navigator v3](https://github.com/fleetbase/navigator-app/releases/tag/v3.0.0)** is a full redesign, released with Fleetbase v0.9.0:

- A **Home** screen that follows the shift, and **Jobs** with today's route and loose orders together, re-optimization and added waypoints.
- **Offers** for ad-hoc orders with a countdown, from the app, a push or the lock screen, and a Live Activity on iPhone.
- **Chat** with photos, files and voice messages, tied to orders.
- Vehicle **inspections**, fuel log, issues and vehicle papers; **earnings**, cash hand-ins and the driver's float.
- **Works offline**: steps completed without signal are queued and sent once the driver is back online.
- Four themes, seven languages including Arabic, sign-in by phone, email or a self-hosted instance's QR code, and white-label branding.

To publish it without writing code, [Fleetbase AppHelm](https://apphelm.fleetbase.io/sign-up?app=navigator&utm_source=github&utm_medium=readme&utm_campaign=launch&utm_content=fleetbase) takes your Fleetbase organization and publishes Navigator as your own branded driver app in the App Store and Google Play. It gives you a live preview of a sample driver's day and store screenshots, and handles the builds and submission from your own Apple and Google accounts.

[Source code](https://github.com/fleetbase/navigator-app) · [Releases](https://github.com/fleetbase/navigator-app/releases) · [Launch your app](https://apphelm.fleetbase.io/sign-up?app=navigator&utm_source=github&utm_medium=readme&utm_campaign=launch&utm_content=fleetbase) · [Overview](https://fleetbase.io/platform/navigator)

</td>
  </tr>
</table>

### Storefront App

<table>
  <tr>
    <td width="34%" valign="top">
      <img src="https://fleetbase.io/images/screenshots/storefront-app/ios/storefront-app-network-details.webp" alt="A marketplace home: featured stores, categories and stores near the customer" width="100%" />
    </td>
    <td valign="top">

[Storefront](https://github.com/fleetbase/storefront-app) is the customer app for the [Storefront](https://www.fleetbase.io/docs/storefront) extension, for iOS, Android and the web. Launch your own shop or service-booking app, or run a multi-vendor marketplace. Customers browse products, check out with the payment gateway you configure, and follow their order live as Fleet&#8209;Ops delivers it. It runs as a single store, a marketplace of stores, or a food-truck network that shows live trucks on a map.

To publish it without writing code, [Fleetbase AppHelm](https://apphelm.fleetbase.io/storefront?utm_source=github&utm_medium=readme&utm_campaign=launch&utm_content=fleetbase) takes your Fleetbase store and publishes it as your own branded app: free on the web at your own `yourstore.apphelm.io` address, then in the App Store and Google Play, with the builds and submission handled for you.

[Source code](https://github.com/fleetbase/storefront-app) · [Releases](https://github.com/fleetbase/storefront-app/releases) · [Launch your app](https://apphelm.fleetbase.io/storefront?utm_source=github&utm_medium=readme&utm_campaign=launch&utm_content=fleetbase) · [See it in action](https://bayfront-pharmacy.apphelm.io)

</td>
  </tr>
</table>

### Passenger App

<table>
  <tr>
    <td width="34%" valign="top">
      <img src="https://fleetbase.io/images/screenshots/passenger-app/ios/passenger-app-quotes-list.webp" alt="Passenger's car class choice: Standard and XL on the route map, each with seats, pickup time and an estimated fare, and the payment method" width="100%" />
    </td>
    <td valign="top">

[Passenger](https://github.com/fleetbase/passenger-app) is the rider app for taxi and private-hire operators, for iOS, Android and the web. Riders book a car and see each car class's estimated fare. They follow the driver live, chat with them, and share the trip. Then they pay the final fare, worked out from the actual distance and time, in cash or by card through Ledger, and rate the driver. Requests are offered to nearby drivers on Navigator, one at a time, through Fleet&#8209;Ops adhoc dispatch. The ride itself is the Passenger order config that every organization gets from Fleet&#8209;Ops v0.7.2, so you change dispatch, cancellation, pricing and notifications in the console. Operators rebrand the app and publish it as their own.

To publish it without writing code, [Fleetbase AppHelm](https://apphelm.fleetbase.io/passenger?utm_source=github&utm_medium=readme&utm_campaign=launch&utm_content=fleetbase) takes your Fleetbase organization and publishes Passenger as your own branded app in the App Store and Google Play. It gives you a live preview, store screenshots and App Review sign-in, and handles the builds and submission from your own Apple and Google accounts.

[Source code](https://github.com/fleetbase/passenger-app) · [Releases](https://github.com/fleetbase/passenger-app/releases) · [Launch your app](https://apphelm.fleetbase.io/passenger?utm_source=github&utm_medium=readme&utm_campaign=launch&utm_content=fleetbase) · [Overview](https://fleetbase.io/platform/passenger)

</td>
  </tr>
</table>

## Getting Started

There are four ways to run Fleetbase:

- **[One-click install Fleetbase with Gantry](https://gantry.fleetbase.io/install?source=readme)**: the official installer, from the Fleetbase team. It sets up Fleetbase on your own server or cloud account from the browser, then keeps it backed up and upgraded.
- **[Fleetbase Cloud](https://www.fleetbase.io/docs/platform/quickstart/cloud-quickstart)**: fully managed, with nothing to install. [Start a free trial](https://console.fleetbase.io/onboard).
- **[Run locally](https://www.fleetbase.io/docs/platform/quickstart/running-locally)**: self-host with Docker on your own machine or server.
- **[Deploy in your cloud](https://www.fleetbase.io/docs/platform/quickstart/deploy-in-cloud)**: run production workloads on AWS, GCP, Azure, or any other provider.

[![One-click install Fleetbase with Gantry](https://gantry.fleetbase.io/install-button.svg)](https://gantry.fleetbase.io/install?source=readme)

### Quickstart

You need Docker with Docker Compose v2, Git, Node.js 20.10 or newer (for the Fleetbase CLI), and at least 4 GB of RAM allocated to Docker. Then install the Fleetbase CLI and run the interactive installer:

```bash
npm install -g @fleetbase/cli
flb install-fleetbase
```

When setup finishes, open the console at http://localhost:4200 and create your first admin account and organization. The API is served at http://localhost:8000.

The [running locally guide](https://www.fleetbase.io/docs/platform/quickstart/running-locally) also covers installing with Docker Compose or the setup script, configuring services like mail, maps, and SMS, and troubleshooting. To work on Fleetbase itself, follow the [development setup guide](https://www.fleetbase.io/docs/platform/quickstart/development-setup).

## Releases

Every [release](https://github.com/fleetbase/fleetbase/releases) publishes Docker images. It also attaches standalone binaries and a performance report to the release, and refreshes the database diagram in this repository.

### Standalone binaries

Each release attaches a single-file build of the Fleetbase API for Linux and macOS:

| Platform | Download |
|----------|----------|
| Linux (x86_64) | [`fleetbase-linux-x86_64`](https://github.com/fleetbase/fleetbase/releases/latest/download/fleetbase-linux-x86_64) |
| macOS (Apple Silicon) | [`fleetbase-darwin-arm64`](https://github.com/fleetbase/fleetbase/releases/latest/download/fleetbase-darwin-arm64) |

Each binary is a static [FrankenPHP](https://frankenphp.dev/docs/embed/) build. It bundles the API, PHP and every PHP extension Fleetbase needs (including GEOS for geospatial queries), along with the web server. You don't need PHP or Composer on the machine. You still need MySQL and Redis, configured through the API's usual environment variables, and the console is served separately. Docker remains the recommended way to run Fleetbase in production.

```bash
chmod +x fleetbase-linux-x86_64
./fleetbase-linux-x86_64 php-cli artisan migrate   # run Artisan commands
./fleetbase-linux-x86_64 php-server                # serve the API
```

### Performance report

Each release also attaches a performance report: `performance-report-<version>.html` and `.md`, with the raw numbers in `performance-metrics-<version>.json`. [Open the latest release](https://github.com/fleetbase/fleetbase/releases/latest) to see it.

The report comes from a [k6](https://k6.io) benchmark ([`tests/k6/api-release.js`](tests/k6/api-release.js)) run against a fresh stack booted from source:

- **Throughput.** Ramping load across the public API: orders, places, contacts, drivers, vehicles, fleets and more. It reports average, p50, p90, p95 and p99 latency, requests per second and error rate overall, for reads and writes, and per endpoint. Every figure is compared with the previous release.
- **Rate-limit isolation.** One API key floods the API far past its limit while a second organization and the console keep working. The second organization and the console must get zero `429` responses.

Release pull requests run the same benchmark as a check. Errors and broken rate-limit isolation always fail it. A latency regression fails it only when it's both large and confirmed by a second run. The benchmark runs on a GitHub-hosted runner, so treat the numbers as a comparison between releases, not a prediction of production throughput.

### Database schema (ERD)

[`erd.svg`](erd.svg) is an entity relationship diagram of the full Fleetbase database: core, Fleet&#8209;Ops, Storefront and the other bundled extensions. A [dark version](erd-dark.svg) is also available. A workflow regenerates both from the migrations on every release branch and opens a pull request with the update, so the diagram always matches the latest release.

## Extensions

Extensions add features, integrate external systems, or change how Fleetbase behaves. They are published to the **[Fleetbase Extensions Registry](https://registry.fleetbase.io)**, which is where every Fleetbase, self-hosted or on Fleetbase Cloud, finds and installs them.

You can browse the registry in three places:

- **On the web** at [registry.fleetbase.io](https://registry.fleetbase.io): every public extension with its description, versions and the Fleetbase versions each release works with.
- **In the console** under **Extensions**: **Discover** to find new ones, and **Library** for what you have installed or purchased and any updates.
- **From a terminal** with the [Fleetbase CLI](https://www.fleetbase.io/docs/cli): `flb search` and `flb info <extension>`.

These extensions come from the Fleetbase team and work with v0.10.0:

| Extension | What it adds |
|-----------|--------------|
| [DHL&nbsp;Express](https://registry.fleetbase.io/extensions/dhl-express) | DHL Express as a carrier: rates, labels, customs papers, tracking, pickups, and return labels. |
| [Lalamove](https://registry.fleetbase.io/extensions/lalamove) | Lalamove's on-demand couriers as a carrier. |
| [Samsara](https://registry.fleetbase.io/extensions/samsara) | Samsara vehicles and alerts in Fleet&#8209;Ops. |
| [Flespi](https://registry.fleetbase.io/extensions/flespi) | GPS trackers and telematics devices through the Flespi gateway. |
| [LocoNav](https://registry.fleetbase.io/extensions/loconav) | LocoNav fleet management and telematics. |
| [QuickBooks&nbsp;Online](https://registry.fleetbase.io/extensions/quickbooks-online) | Syncs Ledger's invoices, customers, and payments with QuickBooks Online. |
| [Xero](https://registry.fleetbase.io/extensions/xero) | Syncs Ledger's invoices, contacts, and payments with Xero. |
| [Vehicle&nbsp;Rentals](https://registry.fleetbase.io/extensions/vehicle-rentals) | Rent out vehicles, with a booking calendar and reports. |
| [Solid](https://registry.fleetbase.io/extensions/solid) | Store and share data through the Solid protocol. |

### Install extensions on a self-hosted Fleetbase

Connect your instance to the registry once, then install from the console or the CLI.

1. Create a free account at [registry.fleetbase.io](https://registry.fleetbase.io) and log in with the CLI:

   ```bash
   flb login
   ```

2. Register your instance. Run this in your Fleetbase folder; it creates a one-time code and gives it to the instance, so the instance's token never leaves it:

   ```bash
   flb instance register --docker
   ```

   Or create the code with `flb instance code` and enter it in the console under **System admin → Extensions → Registry**.

3. Install an extension. In the console, open **Extensions → Discover**, pick one and press **Install**. Or from the terminal:

   ```bash
   flb install <extension> --docker
   ```

The installer adds the extension's server package to [`api/extensions`](api/extensions/README.md), which is kept apart from Fleetbase's own packages, so upgrading Fleetbase does not touch what you installed. An extension that ships ready-built console files loads without rebuilding the console. Updates show under **Extensions → Library → Updates**, and `flb update <extension>` does the same from the terminal.

Paid extensions are bought from the console with a hosted checkout; the licence belongs to your registry organization. The [Registry Bridge](https://github.com/fleetbase/registry-bridge#readme), the extension that connects a Fleetbase to the registry, documents the settings and commands behind all of this.

### Build and publish your own

Publish to the registry as a free or paid extension, public or private to the organizations you choose: `flb init` starts one from the starter extension, `flb build` packages it and `flb publish` uploads a release.

- [Browse and install extensions](https://www.fleetbase.io/docs/platform/extensions/browsing-and-installing)
- [Build your first extension](https://www.fleetbase.io/docs/extension-development/getting-started/quickstart)
- [Extension architecture](https://www.fleetbase.io/docs/extension-development/architecture/overview)

## Roadmap

| Feature | Status | Expected Release | Description |
|---------|--------|------------------|-------------|
| **Dynamic Rules** | Planned | 2027 | Rule builder to trigger events, tasks, and jobs |

Want to influence the roadmap? [Join the discussion](https://github.com/orgs/fleetbase/discussions).

## Documentation

- **[Overview](https://www.fleetbase.io/docs/platform/getting-started/overview)** and **[architecture](https://www.fleetbase.io/docs/platform/getting-started/architecture)**: how the platform fits together
- **[Installation](https://www.fleetbase.io/docs/platform/quickstart/running-locally)**: run Fleetbase locally or [deploy it in the cloud](https://www.fleetbase.io/docs/platform/quickstart/deploy-in-cloud)
- **[System setup](https://www.fleetbase.io/docs/platform/system-setup/services)**: configure mail, maps, SMS, storage, queues, and sockets
- **[API reference](https://www.fleetbase.io/docs/api)**: endpoints, authentication, and [API keys](https://www.fleetbase.io/docs/platform/developer-console/api-keys)
- **[Fleetbase CLI](https://www.fleetbase.io/docs/cli)**: every command for installing, managing, and publishing extensions
- **[Extension development](https://www.fleetbase.io/docs/extension-development/getting-started/quickstart)**: build and publish your own extensions
- **[Database schema](erd.svg)**: an entity relationship diagram of the full database, regenerated with each release ([dark version](erd-dark.svg))

## Community & Support

- **Discord**: Chat with maintainers and other users on [Discord](https://discord.gg/V7RVWRQ2Wm).
- **Discussions**: Ask questions and share ideas in [GitHub Discussions](https://github.com/orgs/fleetbase/discussions).
- **Bugs**: Search the [issue tracker](https://github.com/fleetbase/fleetbase/issues) first, then [open a new issue](https://github.com/fleetbase/fleetbase/issues/new).
- **Security**: Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).
- **Support plans**: See [community, cloud, and enterprise support options](https://www.fleetbase.io/docs/community/support-plans).
- **Releases**: Read changelogs on the [Releases](https://github.com/fleetbase/fleetbase/releases) page and announcements on the [Fleetbase blog](https://www.fleetbase.io/blog).
- **X**: Follow [@fleetbase_io](https://x.com/fleetbase_io).

## Contributing

We welcome contributions from the community.

- **Report bugs**: [Open an issue](https://github.com/fleetbase/fleetbase/issues/new)
- **Suggest features**: [Start a discussion](https://github.com/orgs/fleetbase/discussions)
- **Submit pull requests**: Read the [Contributing Guide](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md)
- **Translate**: Add or improve a language by following [TRANSLATING.md](TRANSLATING.md)
- **Write documentation**: Help improve the [docs](https://www.fleetbase.io/docs)
- **Build extensions**: Create and share [extensions](https://www.fleetbase.io/docs/extension-development/getting-started/quickstart)

To set up a local development environment, see the [development setup guide](https://www.fleetbase.io/docs/platform/quickstart/development-setup).

## Creators

<table style="border: none;">
  <tr>
    <td align="center" style="border: none;">
      <img src="https://user-images.githubusercontent.com/58805033/230263021-212f2553-1269-473d-be94-313cb3eecfa5.png" alt="Ronald A. Richardson" width="120" height="120" style="border-radius: 50%;">
      <br>
      <strong>Ronald A. Richardson</strong>
      <br>
      Co-founder & CTO
      <br>
      <a href="https://github.com/roncodes">GitHub</a> | <a href="https://www.linkedin.com/in/ronald-a-richardson/">LinkedIn</a>
    </td>
    <td align="center" style="border: none;">
      <img src="https://user-images.githubusercontent.com/58805033/230262598-1ce6d0cc-fb65-41f9-8384-5cf5cbf369c7.png" alt="Shiv Thakker" width="120" height="120" style="border-radius: 50%;">
      <br>
      <strong>Shiv Thakker</strong>
      <br>
      Co-founder & CEO
      <br>
      <a href="https://github.com/shivthakker">GitHub</a> | <a href="https://www.linkedin.com/in/shivthakker/">LinkedIn</a>
    </td>
  </tr>
</table>

## License

Fleetbase is dual-licensed. Choose the license that fits how you use it.

**Open source (AGPL-3.0).** Fleetbase is released under the [GNU Affero General Public License v3.0](LICENSE.md). You can use, modify, and self-host it freely, including to run your own commercial operations. If you modify Fleetbase and make it available to others over a network, you must release those modifications under AGPL-3.0.

**Fleetbase Commercial License (FCL).** The commercial license removes the AGPL-3.0 obligations. It lets you keep modifications proprietary, build SaaS products on Fleetbase, and white-label or distribute it under your own brand. It also includes support options and IP indemnification.

Read the [licensing overview](https://fleetbase.io/licensing) to see which license applies to you, or see the [Commercial License](https://fleetbase.io/licensing/commercial) for details. Questions go to [hello@fleetbase.io](mailto:hello@fleetbase.io).

---

**Copyright © 2026 Fleetbase Pte. Ltd.** All rights reserved.
