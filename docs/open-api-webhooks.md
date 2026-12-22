# Open API & webhooks for external businesses

This guide is for external businesses and apps that want to submit delivery
requests to a swift-dispatch deployment and receive status updates. It covers
authentication, the delivery order type, creating orders over the REST API, and
receiving signed order webhooks.

## Base URL and authentication

All API URLs below are relative to the API base URL, e.g.
`https://<your-host>` for a deployed instance or `http://localhost:8000`
for the local Docker stack from [local-setup.md](local-setup.md). API paths
start with `/v1`, e.g. `POST http://localhost:8000/v1/orders`.

Every request is authenticated with an organization API key sent as a bearer
token:

```http
Authorization: Bearer flb_live_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

API keys are created in the Console under **Developers → API Keys**. Keys
starting with `flb_live_` act on live data; `flb_test_` keys act on sandbox
(test-mode) data. Keep the key server-side; it grants full access to your
organization's data on the API.

## The delivery order type

Orders are created against an **order config** (an order type). A swift-dispatch
deployment provides a `delivery` order type for last-mile parcel deliveries
with:

- **Pickup** and **dropoff** places (name, phone, address, location),
- **Parcel details** — a list of entities (items) with name, dimensions,
  weight, quantity and price,
- **Cash on delivery** — a `cod_amount` the driver collects,
- **Proof of delivery** — completion requires POD (`pod_required`), captured by
  scan, signature or photo (`pod_method`).

Pass the order type when creating an order as `type` (the config key) or
`order_config` (its id, namespace or key).

## Creating an order

```http
POST /v1/orders
Authorization: Bearer flb_live_...
Content-Type: application/json
```

```json
{
  "type": "delivery",
  "pickup": {
    "name": "Sender Warehouse",
    "phone": "+251911000000",
    "address": "Bole Road, Addis Ababa, Ethiopia",
    "location": { "latitude": 8.9869, "longitude": 38.7586 }
  },
  "dropoff": {
    "name": "Jane Customer",
    "phone": "+251922000000",
    "address": "Kazanchis, Addis Ababa, Ethiopia",
    "location": { "latitude": 9.0108, "longitude": 38.7613 }
  },
  "entities": [
    {
      "name": "Parcel Box",
      "description": "Documents, A4 envelope box",
      "weight": 1.5,
      "weight_unit": "kg",
      "length": 30, "width": 20, "height": 5, "dimensions_unit": "cm",
      "quantity": 1,
      "price": 250
    }
  ],
  "pod_required": true,
  "pod_method": "photo",
  "customer": { "name": "Jane Customer", "phone": "+251922000000" },
  "notes": "Call on arrival",
  "meta": { "external_order_id": "shop-48213" }
}
```

Notes:

- `pickup`, `dropoff` and `entities` may be sent either at the top level (shown
  above) or nested under a `payload` object — both are accepted.
- When `pod_required` is true, `pod_method` is required and must be one of
  `scan`, `signature`, `photo`.
- Cash on delivery is set on the order after creation: send `cod_amount`
  (or `payload.cod_amount`) in `PUT /v1/orders/{id}`. The amount is in the
  organization's currency.
- Send an `Idempotency-Key` header to make retries safe: a repeat request with
  the same key within a day returns the originally created order instead of
  creating a duplicate (the response carries `Idempotent-Replayed: true`).
- Store your own reference in `meta` — it is returned with the order and in
  webhook payloads.

The response is the created order including its `public_id` (the `id` field),
`status`, `tracking_number` and nested `payload` with waypoints and entities.

## Order status changes

Orders move through the delivery flow: `created` → `dispatched` → `started` →
`enroute` → `completed` (an order can also be `canceled`). Useful endpoints,
all under `POST /v1/orders/{id}/...`:

| Endpoint | Effect |
| --- | --- |
| `dispatch` | Dispatch the order to a driver (requires a driver) |
| `update-activity` | Move the order to the next activity in the flow |
| `complete` | Complete the order (requires POD when `pod_required`) |
| `cancel` | Cancel the order |
| `cash-collected` | Record the collected COD amount |

`PUT /v1/orders/{id}` updates the order; it accepts `cod_amount` (or
`payload.cod_amount`) for cash on delivery.

> Dispatching requires a driver to be assigned to the order. To move an order
> along its flow without one (e.g. while integrating), send
> `{"activity": {"code": "dispatched"}, "skip_dispatch": true}` to
> `update-activity`: it skips the dispatch step and moves the order straight to
> the next activity.

## Receiving webhooks

Register a webhook endpoint to receive order events:

```http
POST /v1/webhook-endpoints
Authorization: Bearer flb_live_...
Content-Type: application/json

{
  "url": "https://your-app.example.com/hooks/swift-dispatch",
  "events": ["order.created", "order.updated"],
  "description": "Order status updates"
}
```

The `url` must be a public `http(s)` URL — loopback and private addresses are
refused. The response returns the endpoint `id` and its `secret`; the secret is
only shown on create and on `POST /v1/webhook-endpoints/{id}/rotate-secret`,
so store it immediately.

Omit `events` (or send an empty array) to receive all events. Order lifecycle
events include `order.created`, `order.updated` and `order.deleted`; a status
change is delivered as `order.updated`.

### Payload

Each delivery is a `POST` with a JSON body. The order resource is wrapped in an
envelope, and related records (payload, driver, customer, …) are reduced to
their ids — fetch the full order from the API when you need the details:

```json
{
  "id": "evt_xxxxxxxx",
  "api_version": "2024-03-12",
  "event": "order.updated",
  "created_at": "2026-12-22 18:04:05",
  "data": {
    "id": "order_xxxxxxxx",
    "status": "started",
    "type": "delivery",
    "pod_required": true,
    "payload": "payload_xxxxxxxx",
    "driver": "driver_xxxxxxxx",
    "meta": { "external_order_id": "shop-48213" }
  }
}
```

### Verifying signatures

Each delivery carries two signature headers:

- `X-Fleetbase-Signature: t=<unix time>,v1=<hex hmac>` — HMAC-SHA256 of
  `<t>.<raw request body>` keyed with the endpoint `secret`, returned when the
  endpoint was created. Recompute it over the raw body (never a re-encoded
  one) and compare in constant time; reject timestamps older than 5 minutes to
  stop replays.
- `Signature` — a legacy signature keyed on the API credential, still sent for
  older integrations. New integrations should use `X-Fleetbase-Signature`.

### Reliability

Deliveries are queued and retried with backoff. Every delivery (success or
failure) is recorded; operators can inspect them in the Console under
**Developers → Webhooks**. Your endpoint should answer quickly (2xx) and
handle duplicate deliveries (an at-least-once guarantee) by deduplicating on
the order `id` and `status`.

## Local end-to-end verification

The repository ships a script that provisions the `delivery` order type and
runs the whole flow (create order via API → status change → webhook received)
against the local Docker stack:

```bash
bash scripts/verify-open-api-webhooks.sh
```

See the script's header for options, including how to point it at your own
public webhook receiver instead of the built-in default.

## The driver side

The same order, from a driver's perspective — the Navigator app going online,
receiving the ad-hoc offer, live tracking, and completing with photo/signature/
scan proof of delivery so the `order.updated` webhook fires — is documented in
[navigator-driver-pod.md](navigator-driver-pod.md), with an automated
end-to-end verification script.
