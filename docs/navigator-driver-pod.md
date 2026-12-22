# Navigator driver app: ad-hoc offers & proof of delivery

This guide connects the **Navigator** driver app ([fleetbase/navigator-app](https://github.com/fleetbase/navigator-app)) to the local Fleetbase Docker stack, and walks the driver flow the app is built around: going online, receiving an ad-hoc delivery offer, accepting it, live location tracking, and completing the delivery with photo, signature, or scan proof of delivery (POD) — the same flow an external business sees from the other side through the [open API & webhooks](open-api-webhooks.md).

An automated, API-level verification of the whole flow lives in [`scripts/verify-navigator-pod.sh`](../scripts/verify-navigator-pod.sh) — useful when no emulator or device is handy, and as a regression check. It drives exactly the HTTP endpoints Navigator itself calls, with the same two credential kinds: the organization's API key (what a business/integration holds) and the driver's own sign-in token (what Navigator holds after sign-in).

## Prerequisites

- The local stack from [local-setup.md](local-setup.md), running and healthy.
- A `delivery` order type with proof of delivery on completion. The verification script provisions one automatically (`pod_required` with `pod_method: photo` on the `completed` step); in the Console it lives under **Fleet-Ops → Settings → Order types**.
- A driver in the organization. In the Console: **Fleet-Ops → Drivers → New driver**, with an email or phone number **and a password** (Me → set a password for the driver user). The verification script provisions a throwaway driver (`driver@swiftdispatch.local`) instead.
- The organization API key from **Developers → API Keys** (used by the script and usable by a client build of Navigator — see below).

## Connecting the app to the local instance

Navigator is a React Native app (iOS, Android, and a web build). Any recent Fleetbase server works with it; a local instance has no platform token by default, so a client build configured with the organization API key is the way to connect.

```bash
git clone https://github.com/fleetbase/navigator-app.git
cd navigator-app
yarn install
cp .env.example .env
```

Fill `.env` for the local stack:

| Key | Local value |
| --- | --- |
| `NAVIGATOR_V3` | `true` |
| `FLEETBASE_HOST` | `http://localhost:8000` |
| `FLEETBASE_KEY` | the organization API key (`flb_live_...`) |
| `SOCKETCLUSTER_HOST` | `localhost` |
| `SOCKETCLUSTER_PORT` | `38000` |
| `SOCKETCLUSTER_SECURE` | `false` |
| `GOOGLE_MAPS_API_KEY` | needed for Android maps (any key with Maps SDK enabled) |
| `DEFAULT_COORDINATES` | e.g. `8.9869,38.7586` (Addis Ababa) |

Notes:

- The instance normally shows a **platform token** in its admin settings for app sign-in; a fresh local install has none (see `platform_api.token_encrypted` in settings). `FLEETBASE_KEY` is the documented fallback and scopes the build to one organization — fine for local development.
- `FLEETBASE_HOST` must be reachable from the phone or emulator. For a physical phone, `localhost` won't do — use your machine's LAN address (e.g. `http://192.168.1.5:8000`) and keep the socket port aligned. On Android emulators, `10.0.2.2` reaches the host loopback.
- Debug builds read `.env`; release builds read `.env.prod`. Everything in the file is compiled into the app — keep real credentials out of committed files.
- Debug builds run background location (live tracking) without a licence; release builds need the Transistor Software keys.

Then run it:

```bash
yarn pod:install   # iOS only
yarn ios           # or: yarn android / yarn web
```

## The driver flow

### 1. Sign in and go online

The driver signs in with **email + password** (or phone + SMS code) and lands on Home. Flipping **online** calls `POST /v1/drivers/{id}/toggle-online`; only online drivers with a current location receive ad-hoc offers (`DriverMatching` requires status `available`, `online = 1`, and a real, non-zero location inside the ad-hoc radius of the pickup — the app's background location updates provide this via `PUT /v1/drivers/{id}/track`).

### 2. Receive and accept an ad-hoc offer

A business creates an ad-hoc order over the API (`POST /v1/orders` with `adhoc: true, dispatch: true` — see [open-api-webhooks.md](open-api-webhooks.md) for the order shape). When the order is dispatched, the server's ad-hoc dispatch strategy offers it to nearby online drivers. With the default *one driver at a time* strategy the nearest driver gets a 90-second countdown offer, as a socket push, a push notification, and in the app's offers list (`GET /v1/orders?nearby=driver_...`).

The driver **Accepts** in the app → `POST /v1/orders/{id}/start` with `assign=driver_...` — a conditional claim, so two drivers tapping Accept at once can't both get it. **Decline** passes the offer to the next driver.

### 3. Live tracking

While online (and during the delivery), the app streams location to `PUT /v1/drivers/{id}/track`. Dispatch sees the driver move on the live map, and the order's tracking page follows the driver toward the customer.

### 4. Proof of delivery and completion

At the drop-off, the app captures POD per the order's `pod_method`:

| Method | Endpoint | Payload |
| --- | --- | --- |
| Photo | `POST /v1/orders/{id}/capture-photo` | `photos[]`: multipart files **or** Base64 strings |
| Signature | `POST /v1/orders/{id}/capture-signature` | `signature`: Base64 PNG (optionally a `data:image/png;base64,` data URL) |
| Scan | `POST /v1/orders/{id}/capture-qr` | `code`: the scanned label — the order's tracking number or the subject's public id |

Each capture creates a proof record (`GET /v1/orders/{id}/proofs` lists them, with file URLs). Completing the order is one more step: `POST /v1/orders/{id}/update-activity` with `{"activity": {"code": "completed"}, "proof": "<proof id>"}` — the order config refuses completion without proof when `pod_required` is set. The completion fires an `order.updated` webhook (`status: completed`) to every registered endpoint, signed with `X-Fleetbase-Signature` as described in [open-api-webhooks.md](open-api-webhooks.md).

## Verifying the flow automatically

With the stack running:

```bash
bash scripts/verify-navigator-pod.sh
```

The script provisions what it needs (administrator, organization, API credential, `delivery` order type, test driver), then verifies, in order:

1. **Driver auth** — sign-in returns a driver token scoped to the driver's own account.
2. **Online & live location** — `toggle-online` and a `track` update persist; ad-hoc offers require both.
3. **Ad-hoc offer** — an order created with `adhoc + dispatch + pod_required` is offered to the online driver, visible in the offers listing with a pending `adhoc_offer` countdown.
4. **Accept** — the driver claims the offer; the order becomes `started` and assigned.
5. **Live tracking during delivery** — further `track` updates persist while the order is active.
6. **POD** — photo, signature and scan proofs are all captured and recorded on the order.
7. **Completion + webhook** — completing with the photo proof moves the order to `completed`, and an `order.updated` webhook with `status: completed` arrives at a test endpoint, its HMAC signature verified against the endpoint secret.

Set `API_URL` to target another host and `HOOK_URL` to use your own public webhook receiver instead of the default throwaway webhook.site inbox. When your receiver has a request-inspection JSON API (the webhook.site-compatible shape `{"data": [{"method", "headers", "content"}, ...]}`), pass it as `HOOK_INSPECT_URL` and the script verifies the delivery and its signature there too.

Two operational notes the script works around, both worth knowing when running the stack locally:

- **Local file storage and photo POD.** The stack stores uploads on the `public` disk with no S3 bucket configured; `capture-photo` needs the disk's bucket named in the request (`filesystems.disks.public.bucket`) or it fails on a null bucket. The script sends it; a fix belongs upstream in Fleet-Ops.
- **The single local queue worker.** Every order event is delivered to every enabled webhook endpoint as a queued job, so a pile of stale endpoints (e.g. from interrupted runs) can delay dispatch — and therefore the offer — by a minute or more. The script disables stale verification endpoints first and registers its own just before completion.

## Done when

- Navigator connects to the local Fleetbase instance and a driver can go online.
- The driver receives an ad-hoc delivery offer and can accept it.
- Live location tracking works during the delivery.
- The delivery is completed with photo, signature, or scan proof of delivery, and the status update reaches the webhook.
