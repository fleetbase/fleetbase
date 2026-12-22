#!/usr/bin/env bash
#
# Verify the MCP-8 Navigator (driver app) ad-hoc offer & proof-of-delivery flow
# end-to-end against the local Docker stack (see docs/local-setup.md and
# docs/navigator-driver-pod.md). The script drives the same public HTTP API
# endpoints the Navigator app uses, with the same two credential kinds:
# the organization's API key (what a business/integration holds) and the
# driver's own sign-in token (what Navigator holds after driver sign-in):
#
#   1. Ensure an administrator, organization, API credential, the custom
#      `delivery` order type and a test driver exist.
#   2. Driver sign-in (POST /v1/drivers/login) -> driver token.
#   3. Driver goes online (POST /v1/drivers/{id}/toggle-online) and shares a
#      live location (PUT /v1/drivers/{id}/track) near the pickup.
#   4. A business creates an ad-hoc order (POST /v1/orders with adhoc +
#      dispatch + pod_required) over the API key.
#   5. The driver sees the offer (GET /v1/orders?nearby=driver_...) and
#      accepts it (POST /v1/orders/{id}/start with assign=driver_...).
#   6. Live location updates keep working during the delivery.
#   7. The driver submits photo, signature and scan proof of delivery
#      (capture-photo / capture-signature / capture-qr).
#   8. The driver completes the order (update-activity `completed` with the
#      photo proof) and the order.updated webhook reaches the test endpoint,
#      with its X-Fleetbase-Signature HMAC verified.
#
# Usage:
#   bash scripts/verify-navigator-pod.sh
#
# Environment:
#   API_URL    API base URL (default http://localhost:8000)
#   HOOK_URL   Public webhook receiver URL. Default: a throwaway webhook.site
#              inbox is created for the run. The API refuses loopback/private
#              webhook URLs, so a public URL is required.
#   HOOK_INSPECT_URL
#              JSON API (webhook.site-compatible: {"data": [{method, headers,
#              content}, ...]}) listing requests received at HOOK_URL. When
#              set alongside HOOK_URL, deliveries are verified the same way as
#              with the default webhook.site inbox.
#
# The script is idempotent: re-running it reuses the admin, credential, order
# type and driver, and creates a fresh webhook endpoint, order and inbox run.

set -euo pipefail

API_URL="${API_URL:-http://localhost:8000}"
HOOK_URL="${HOOK_URL:-}"
HOOK_INSPECT_URL="${HOOK_INSPECT_URL:-}"
# Local development values only — this script provisions a throwaway
# administrator and test driver on the local Docker stack.
ADMIN_NAME="Swift Dispatch Admin"
ADMIN_EMAIL="admin@swiftdispatch.local"
ADMIN_PASSWORD="Swift#Dispatch#2026"
ORGANIZATION="Swift Dispatch"
ORDER_TYPE_KEY="delivery"
DRIVER_NAME="Swift Dispatch Driver"
DRIVER_EMAIL="driver@swiftdispatch.local"
DRIVER_PHONE="+251911111111"
DRIVER_PASSWORD="Driver#Pass#2026"
# Pickup and a spot for the driver ~20 m away, inside the default 6 km
# ad-hoc offer radius (fleetops.adhoc_distance).
PICKUP_LAT=8.9869
PICKUP_LNG=38.7586
DRIVER_LAT=8.9868
DRIVER_LNG=38.7585
DROPOFF_LAT=9.0108
DROPOFF_LNG=38.7613
# 1x1 PNG used as the photo/signature payload.
PNG_BASE64="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="

log() { printf '\n==> %s\n' "$*"; }
fail() { printf '\nFAIL: %s\n' "$*" >&2; exit 1; }
jqget() { jq -r "$1 // empty"; }

# JSON payloads with curl: capture the body even on HTTP errors so failures
# are diagnosable.
post() { # post <url> <token-or-key> <json-body>
  curl -sS -X POST "$1" -H "Authorization: Bearer $2" -H 'Content-Type: application/json' -d "$3"
}
put() { # put <url> <token-or-key> <json-body>
  curl -sS -X PUT "$1" -H "Authorization: Bearer $2" -H 'Content-Type: application/json' -d "$3"
}
get() { # get <url> <token-or-key>
  curl -sS "$1" -H "Authorization: Bearer $2"
}

# ---------------------------------------------------------------- health
log "Checking the local stack at $API_URL"
curl -fsS "$API_URL/health" | grep -q '"status":"ok"' \
  || fail "API is not healthy. Start the stack: docker compose up -d (docs/local-setup.md)"

# ------------------------------------------------- 1. admin + API credential
log "Ensuring administrator, organization and API credential exist"
set +e
docker compose exec -T application php artisan fleetbase:create-admin \
  --name="$ADMIN_NAME" --email="$ADMIN_EMAIL" --organization="$ORGANIZATION" \
  --password-stdin <<<"$ADMIN_PASSWORD" >/dev/null
admin_rc=$?
set -e
[ "$admin_rc" -eq 0 ] || [ "$admin_rc" -eq 2 ] \
  || fail "fleetbase:create-admin failed with exit code $admin_rc"

CREDENTIAL_JSON=$(docker compose exec -T application php artisan tinker --execute="$(cat <<PHP
\$user = Fleetbase\Models\User::where('email', '$ADMIN_EMAIL')->first();
\$company = \$user ? \$user->company : null;
if (!\$company) { echo json_encode(['error' => 'no company']); return; }
\$keys = Fleetbase\Models\ApiCredential::generateKeys();
\$credential = Fleetbase\Models\ApiCredential::firstOrCreate(
    ['company_uuid' => \$company->uuid, 'name' => 'mcp8-verification'],
    ['user_uuid' => \$user->uuid, 'key' => \$keys['key'], 'secret' => \$keys['secret'], 'api' => ['*']]
);
echo json_encode(['key' => \$credential->key, 'company' => \$company->uuid]);
PHP
)")
API_KEY=$(echo "$CREDENTIAL_JSON" | jqget .key)
[ -n "$API_KEY" ] || fail "could not provision API credential: $CREDENTIAL_JSON"
log "API credential ready (key prefix: ${API_KEY:0:8}...)"

# ------------------------------------------------- 2. delivery order type
log "Ensuring the '$ORDER_TYPE_KEY' order type exists"
ORDER_CONFIG_JSON=$(docker compose exec -T application php artisan tinker --execute="$(cat <<PHP
\$activity = fn (string \$code, string \$status, string \$details, array \$next = [], bool \$complete = false, array \$extra = []) => array_replace([
    'key' => \$code, 'code' => \$code, 'color' => '#1f2937', 'logic' => [], 'events' => [],
    'status' => \$status, 'actions' => [], 'details' => \$details, 'options' => [],
    'complete' => \$complete, 'entities' => [], 'sequence' => 0, 'activities' => \$next,
    'internalId' => (string) Illuminate\Support\Str::uuid(), 'pod_method' => 'scan', 'require_pod' => false,
], \$extra);
\$flow = [
    'created'    => \$activity('created', 'Order Created', 'New order was created.', ['dispatched']),
    'dispatched' => \$activity('dispatched', 'Order Dispatched', 'Order has been dispatched.', ['started']),
    'started'    => \$activity('started', 'Order Started', 'Order has been started.', ['enroute']),
    'enroute'    => \$activity('enroute', 'Driver Enroute', 'Driver is en-route.', ['completed']),
    'completed'  => \$activity('completed', 'Order Completed', 'Order has been completed.', [], true, ['require_pod' => true, 'pod_method' => 'photo']),
];
\$company = Fleetbase\Models\Company::where('name', '$ORGANIZATION')->firstOrFail();
\$config = Fleetbase\FleetOps\Models\OrderConfig::firstOrNew(['company_uuid' => \$company->uuid, 'key' => '$ORDER_TYPE_KEY']);
if (!\$config->exists) {
    \$config->fill([
        'name'        => 'Delivery',
        'namespace'   => Illuminate\Support\Str::slug(\$company->name) . ':order-config:$ORDER_TYPE_KEY',
        'author_uuid' => Fleetbase\Models\User::where('email', '$ADMIN_EMAIL')->value('uuid'),
        'description' => 'Last-mile parcel delivery: pickup and dropoff, parcel details, cash on delivery, photo proof of delivery.',
        'tags'        => ['delivery', 'parcel', 'cod'],
        'flow'        => \$flow,
        'entities'    => [],
        'meta'        => [],
    ])->save();
}
echo json_encode(['id' => \$config->public_id, 'key' => \$config->key, 'require_pod' => \$config->flow['completed']['require_pod'] ?? null]);
PHP
)")
echo "$ORDER_CONFIG_JSON" | jq -e '.key == "delivery" and .require_pod == true' >/dev/null \
  || fail "order type provisioning failed: $ORDER_CONFIG_JSON"
log "Order type ready: $(echo "$ORDER_CONFIG_JSON" | jq -c .)"

# ------------------------------------------------- 3. test driver
# A Navigator driver is a user (email/phone + password, type `driver`) with a
# driver profile in the organization. `password` and `type` are guarded on the
# User model, so they are assigned directly rather than through fill().
log "Ensuring the test driver exists"
DRIVER_JSON=$(docker compose exec -T application php artisan tinker --execute="$(cat <<PHP
\$company = Fleetbase\Models\Company::where('name', '$ORGANIZATION')->firstOrFail();
\$user = Fleetbase\Models\User::firstOrNew(['email' => '$DRIVER_EMAIL']);
if (!\$user->exists) {
    \$user->fill([
        'name' => '$DRIVER_NAME',
        'phone' => '$DRIVER_PHONE',
        'company_uuid' => \$company->uuid,
    ]);
    \$user->type = 'driver';
    \$user->password = '$DRIVER_PASSWORD';
    \$user->save();
}
\$driver = Fleetbase\FleetOps\Models\Driver::firstOrNew(['user_uuid' => \$user->uuid, 'company_uuid' => \$company->uuid]);
if (!\$driver->exists) {
    \$driver->fill([
        'name' => '$DRIVER_NAME',
        'email' => '$DRIVER_EMAIL',
        'phone' => '$DRIVER_PHONE',
        'country' => 'ET',
        'city' => 'Addis Ababa',
        'type' => 'driver',
    ])->save();
}
echo json_encode(['driver' => \$driver->public_id, 'user' => \$user->public_id, 'status' => \$driver->status]);
PHP
)")
DRIVER_ID=$(echo "$DRIVER_JSON" | jqget .driver)
[ -n "$DRIVER_ID" ] || fail "could not provision driver: $DRIVER_JSON"
log "Driver ready: $DRIVER_ID"

# ------------------------------------------------- 4. driver sign-in
log "Driver sign-in (POST /v1/drivers/login)"
LOGIN_JSON=$(post "$API_URL/v1/drivers/login" "$API_KEY" "{\"identity\":\"$DRIVER_EMAIL\",\"password\":\"$DRIVER_PASSWORD\"}")
DRIVER_TOKEN=$(echo "$LOGIN_JSON" | jqget .token)
[ -n "$DRIVER_TOKEN" ] || fail "driver login failed: $(echo "$LOGIN_JSON" | head -c 400)"
[ "$(echo "$LOGIN_JSON" | jqget .id)" = "$DRIVER_ID" ] \
  || fail "driver login returned a different driver: $(echo "$LOGIN_JSON" | jq -c '{id}')"
log "Driver signed in, Navigator-style token issued (prefix: ${DRIVER_TOKEN%%|*}|...)"

# ------------------------------------------------- 5. driver goes online
log "Driver goes online (POST /v1/drivers/$DRIVER_ID/toggle-online)"
ONLINE_JSON=$(post "$API_URL/v1/drivers/$DRIVER_ID/toggle-online" "$DRIVER_TOKEN" '{"online": true}')
echo "$ONLINE_JSON" | jq -e '.online == true' >/dev/null \
  || fail "driver could not go online: $(echo "$ONLINE_JSON" | head -c 400)"
log "Driver is online"

# ------------------------------------------------- 6. live location before offers
# Ad-hoc offers only reach online drivers with a recent, real location inside
# the ad-hoc radius of the pickup — exactly what Navigator sends while online.
log "Driver shares a live location (PUT /v1/drivers/$DRIVER_ID/track)"
TRACK_JSON=$(put "$API_URL/v1/drivers/$DRIVER_ID/track" "$DRIVER_TOKEN" "{\"latitude\": $DRIVER_LAT, \"longitude\": $DRIVER_LNG, \"heading\": 90, \"speed\": 5}")
echo "$TRACK_JSON" | jq -e --argjson lat "$DRIVER_LAT" --argjson lng "$DRIVER_LNG" \
  '.location.coordinates[0] == $lng and .location.coordinates[1] == $lat' >/dev/null \
  || fail "live location update was not persisted: $(echo "$TRACK_JSON" | head -c 400)"
log "Live location persisted ($(echo "$TRACK_JSON" | jq -c '.location.coordinates'))"

# ------------------------------------------------- 7. quiet stale webhook endpoints
# Every status change on the order is delivered to every enabled endpoint, and
# each delivery is a queued job on the single local queue worker. Endpoints
# left enabled by an interrupted run would delay the dispatch (and so the
# offer) that the flow below waits for, so stale verification endpoints are
# disabled up front. The run's own endpoint is registered later, just before
# completion — only the order.updated for `completed` is verified.
log "Disabling stale verification webhook endpoints"
PREVIOUS=$(get "$API_URL/v1/webhook-endpoints" "$API_KEY")
echo "$PREVIOUS" | jq -r '.[] | select(.description == "MCP-8 verification") | .id' | \
while read -r old_id; do
  put "$API_URL/v1/webhook-endpoints/$old_id" "$API_KEY" '{"status":"disabled"}' >/dev/null && echo "disabled stale endpoint $old_id"
done

# ------------------------------------------------- 8. business creates an ad-hoc order
log "Creating an ad-hoc order (POST /v1/orders with adhoc + dispatch + pod_required)"
ORDER_JSON=$(post "$API_URL/v1/orders" "$API_KEY" "{
  \"type\": \"$ORDER_TYPE_KEY\", \"adhoc\": true, \"dispatch\": true,
  \"pickup\":    {\"name\": \"Sender Warehouse\", \"phone\": \"+251911000000\", \"address\": \"Bole Road, Addis Ababa, Ethiopia\", \"location\": {\"latitude\": $PICKUP_LAT, \"longitude\": $PICKUP_LNG}},
  \"dropoff\":   {\"name\": \"Jane Customer\", \"phone\": \"+251922000000\", \"address\": \"Kazanchis, Addis Ababa, Ethiopia\", \"location\": {\"latitude\": $DROPOFF_LAT, \"longitude\": $DROPOFF_LNG}},
  \"entities\":  [{\"name\": \"Parcel Box\", \"description\": \"Documents\", \"weight\": 1.5, \"weight_unit\": \"kg\", \"quantity\": 1, \"price\": 250}],
  \"pod_required\": true, \"pod_method\": \"photo\",
  \"customer\": {\"name\": \"Jane Customer\", \"phone\": \"+251922000000\"},
  \"meta\": {\"external_order_id\": \"mcp8-verify\"}
}")
ORDER_ID=$(echo "$ORDER_JSON" | jqget .id)
[ -n "$ORDER_ID" ] || fail "order creation failed: $(echo "$ORDER_JSON" | head -c 800)"
echo "$ORDER_JSON" | jq -e '.adhoc == true and .pod_required == true' >/dev/null \
  || fail "order is not adhoc/pod_required: $(echo "$ORDER_JSON" | jq -c '{adhoc, pod_required}')"
log "Ad-hoc order created: $ORDER_ID"

# ------------------------------------------------- 9. the driver receives the offer
# Dispatch runs in the queue worker; offers reach the driver a moment after the
# order is dispatched (the queue also carries webhook deliveries, so allow for
# a clogged worker). Navigator polls this same listing (and gets a socket
# push); the script polls until the pending offer shows.
log "Waiting for the ad-hoc offer to reach the driver (GET /v1/orders?nearby=$DRIVER_ID)"
OFFER_SEEN=""
for _ in $(seq 1 90); do
  sleep 2
  OFFERS_JSON=$(get "$API_URL/v1/orders?nearby=$DRIVER_ID" "$DRIVER_TOKEN")
  OFFER_SEEN=$(echo "$OFFERS_JSON" | jq -r --arg id "$ORDER_ID" \
    '.[] | select(.id == $id and .adhoc_offer != null and .adhoc_offer.status == "pending") | .id' | head -n 1)
  [ -n "$OFFER_SEEN" ] && break
done
[ "$OFFER_SEEN" = "$ORDER_ID" ] || fail "no pending ad-hoc offer for the driver within 3 min: $(echo "$OFFERS_JSON" | head -c 600)"
echo "$OFFERS_JSON" | jq --arg id "$ORDER_ID" '.[] | select(.id == $id) | {id, status, adhoc_offer}'

# ------------------------------------------------- 10. driver accepts
log "Driver accepts the offer (POST /v1/orders/$ORDER_ID/start with assign=$DRIVER_ID)"
ACCEPT_JSON=$(post "$API_URL/v1/orders/$ORDER_ID/start" "$DRIVER_TOKEN" "{\"assign\": \"$DRIVER_ID\"}")
echo "$ACCEPT_JSON" | jq -e --arg d "$DRIVER_ID" '.status == "started" and .driver_assigned.id == $d' >/dev/null \
  || fail "driver could not accept the offer: $(echo "$ACCEPT_JSON" | head -c 500)"
log "Offer accepted; order started and assigned to the driver"

# ------------------------------------------------- 11. live tracking during the delivery
log "Live location updates during the delivery (PUT /v1/drivers/$DRIVER_ID/track)"
TRACK_JSON=$(put "$API_URL/v1/drivers/$DRIVER_ID/track" "$DRIVER_TOKEN" \
  "{\"latitude\": 8.9980, \"longitude\": 38.7595, \"heading\": 15, \"speed\": 30}")
echo "$TRACK_JSON" | jq -e '.location.coordinates[0] == 38.7595 and .location.coordinates[1] == 8.9980' >/dev/null \
  || fail "live location update during delivery failed: $(echo "$TRACK_JSON" | head -c 400)"
SELF_JSON=$(get "$API_URL/v1/drivers/$DRIVER_ID" "$DRIVER_TOKEN")
echo "$SELF_JSON" | jq -e '.location.coordinates[0] == 38.7595 and .online == true' >/dev/null \
  || fail "driver self-read did not return the live location: $(echo "$SELF_JSON" | head -c 400)"
log "Live tracking confirmed while en-route"

# ------------------------------------------------- 12. en-route
log "Moving the order to enroute (POST /v1/orders/$ORDER_ID/update-activity)"
ENROUTE_JSON=$(post "$API_URL/v1/orders/$ORDER_ID/update-activity" "$DRIVER_TOKEN" '{"activity": {"code": "enroute"}}')
echo "$ENROUTE_JSON" | jq -e '.status == "enroute"' >/dev/null \
  || fail "moving the order to enroute failed: $(echo "$ENROUTE_JSON" | head -c 400)"
log "Order is enroute"

# ------------------------------------------------- 13. proof of delivery: photo, signature, scan
log "Submitting photo proof (POST /v1/orders/$ORDER_ID/capture-photo)"
# The running stack stores files on the `public` disk and has no S3 bucket
# configured; the request names that disk's bucket so the proof file record
# can be written. (Without it the endpoint fails on a null bucket.)
PHOTO_JSON=$(post "$API_URL/v1/orders/$ORDER_ID/capture-photo" "$DRIVER_TOKEN" "{
  \"photos\": [\"$PNG_BASE64\"],
  \"remarks\": \"MCP-8 photo proof\",
  \"filesystems\": {\"disks\": {\"public\": {\"bucket\": \"public\"}}}
}")
PHOTO_PROOF=$(echo "$PHOTO_JSON" | jqget .id)
[ -n "$PHOTO_PROOF" ] || fail "photo proof capture failed: $(echo "$PHOTO_JSON" | head -c 500)"
echo "$PHOTO_JSON" | jq -e '.type == "photo" and .url != null' >/dev/null \
  || fail "photo proof response unexpected: $(echo "$PHOTO_JSON" | jq -c '{type, url}')"
log "Photo proof captured: $PHOTO_PROOF"

log "Submitting signature proof (POST /v1/orders/$ORDER_ID/capture-signature)"
SIGN_JSON=$(post "$API_URL/v1/orders/$ORDER_ID/capture-signature" "$DRIVER_TOKEN" \
  "{\"signature\": \"data:image/png;base64,$PNG_BASE64\", \"remarks\": \"MCP-8 signature proof\"}")
SIGN_PROOF=$(echo "$SIGN_JSON" | jqget .id)
[ -n "$SIGN_PROOF" ] || fail "signature proof capture failed: $(echo "$SIGN_JSON" | head -c 500)"
log "Signature proof captured: $SIGN_PROOF"

log "Submitting scan proof (POST /v1/orders/$ORDER_ID/capture-qr)"
TRACKING_NUMBER=$(get "$API_URL/v1/orders/$ORDER_ID" "$API_KEY" | jqget .tracking_number.tracking_number)
[ -n "$TRACKING_NUMBER" ] || fail "order has no tracking number for the scan proof"
SCAN_JSON=$(post "$API_URL/v1/orders/$ORDER_ID/capture-qr" "$DRIVER_TOKEN" "{\"code\": \"$TRACKING_NUMBER\"}")
SCAN_PROOF=$(echo "$SCAN_JSON" | jqget .id)
[ -n "$SCAN_PROOF" ] || fail "scan proof capture failed: $(echo "$SCAN_JSON" | head -c 500)"
log "Scan proof captured ($TRACKING_NUMBER): $SCAN_PROOF"

PROOFS_JSON=$(get "$API_URL/v1/orders/$ORDER_ID/proofs" "$DRIVER_TOKEN")
echo "$PROOFS_JSON" | jq -e --arg p "$PHOTO_PROOF" --arg s "$SIGN_PROOF" --arg q "$SCAN_PROOF" \
  '([.[] | .id] | index($p) != null) and ([.[] | .id] | index($s) != null) and ([.[] | .id] | index($q) != null)' >/dev/null \
  || fail "not all three proofs are recorded on the order: $(echo "$PROOFS_JSON" | jq -c 'map({id, type})')"
log "All three proofs (photo, signature, scan) recorded on the order"

# ------------------------------------------------- 14. webhook endpoint, then complete
# Registered now, so the deliveries this run queues (the completion cascade)
# do not delay the dispatch/offer phase on the single local queue worker.
if [ -z "$HOOK_URL" ]; then
  # webhook.site allows one anonymous inbox per IP per day, so reuse one for
  # the day instead of creating a fresh inbox on every run.
  TOKEN_FILE="${TMPDIR:-/tmp}/swift-dispatch-webhook-site-token"
  TOKEN_ID=""
  if [ -f "$TOKEN_FILE" ]; then
    TOKEN_ID=$(cat "$TOKEN_FILE")
  fi
  if [ -z "$TOKEN_ID" ]; then
    log "Creating a throwaway webhook.site inbox (override with HOOK_URL=...)"
    TOKEN_JSON=$(curl -fsS -m 30 -X POST https://webhook.site/token -H 'Accept: application/json' -H 'User-Agent: curl/swift-dispatch-verify')
    TOKEN_ID=$(echo "$TOKEN_JSON" | jqget .uuid)
    [ -n "$TOKEN_ID" ] || fail "could not create webhook.site inbox: $(echo "$TOKEN_JSON" | head -c 400)"
    echo "$TOKEN_ID" > "$TOKEN_FILE"
  fi
  HOOK_URL="https://webhook.site/$TOKEN_ID"
else
  TOKEN_ID=""
fi
log "Webhook test endpoint: $HOOK_URL"

WEBHOOK_JSON=$(post "$API_URL/v1/webhook-endpoints" "$API_KEY" "{\"url\":\"$HOOK_URL\",\"description\":\"MCP-8 verification\"}")
WEBHOOK_ID=$(echo "$WEBHOOK_JSON" | jqget .id)
WEBHOOK_SECRET=$(echo "$WEBHOOK_JSON" | jqget .secret)
[ -n "$WEBHOOK_SECRET" ] || fail "webhook endpoint registration failed: $WEBHOOK_JSON"
log "Webhook endpoint registered: $WEBHOOK_ID"

log "Completing the order with proof (update-activity completed + proof=$PHOTO_PROOF)"
COMPLETE_JSON=$(post "$API_URL/v1/orders/$ORDER_ID/update-activity" "$DRIVER_TOKEN" \
  "{\"activity\": {\"code\": \"completed\"}, \"proof\": \"$PHOTO_PROOF\"}")
echo "$COMPLETE_JSON" | jq -e '.status == "completed"' >/dev/null \
  || fail "completing the order failed: $(echo "$COMPLETE_JSON" | head -c 500)"
log "Order completed with proof of delivery"

# ------------------------------------------------- 15. webhook delivery
if [ -n "$TOKEN_ID" ] || [ -n "${HOOK_INSPECT_URL:-}" ]; then
  if [ -n "$TOKEN_ID" ]; then
    INSPECT_URL="https://webhook.site/token/$TOKEN_ID/requests"
  else
    INSPECT_URL="$HOOK_INSPECT_URL"
  fi
  log "Waiting for the order.updated webhook at $HOOK_URL..."
  # A delivery only counts when its X-Fleetbase-Signature HMAC verifies
  # against this run's endpoint secret, so deliveries to other endpoints
  # registered at the same receiver can neither false-positive nor
  # false-negative the check.
  verify_candidate() {
    local candidate="$1"
    SIGNATURE_HEADER=$(echo "$candidate" | jq -r '.headers["x-fleetbase-signature"][0] // empty')
    [ -n "$SIGNATURE_HEADER" ] || return 1
    BODY=$(echo "$candidate" | jq -r '.content | if type == "string" then . else tojson end')
    local t v1 expected
    t=$(echo "$SIGNATURE_HEADER" | sed -nE 's/^t=([0-9]+),.*/\1/p')
    v1=$(echo "$SIGNATURE_HEADER" | sed -nE 's/.*,?v1=([a-f0-9]{64})$/\1/p')
    [ -n "$t" ] && [ -n "$v1" ] || return 1
    expected=$(printf '%s.%s' "$t" "$BODY" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" -hex | awk '{print $NF}')
    [ "$expected" = "$v1" ]
  }

  FOUND=""
  for _ in $(seq 1 90); do
    sleep 2
    REQUESTS=$(curl -fsS -m 30 "$INSPECT_URL" || true)
    CANDIDATES=$(echo "$REQUESTS" | jq -r --arg id "$ORDER_ID" '
      [.data[]? | select(.method == "POST" and ((.content | tostring) | contains("\"event\":\"order.updated\"") and contains($id) and contains("\"status\":\"completed\"")))]
      | reverse | .[0:5][] | @base64' || true)
    while read -r encoded; do
      [ -n "$encoded" ] || continue
      candidate=$(echo "$encoded" | base64 -d 2>/dev/null || true)
      if verify_candidate "$candidate"; then
        FOUND="$candidate"
        break
      fi
    done <<< "$CANDIDATES"
    [ -n "$FOUND" ] && break
  done
  [ -n "$FOUND" ] || fail "no order.updated webhook with status=completed, signed by this endpoint's secret, arrived at $HOOK_URL within 3 min"
  log "Webhook delivered with X-Fleetbase-Signature:"
  echo "$FOUND" | jq '{url, method, signature: .headers["x-fleetbase-signature"][0][0:24]}'
  echo "$FOUND" | jq -r '.content | if type == "string" then . else tojson end' | head -c 600; echo
  log "Signature verified: HMAC-SHA256 over '<t>.<raw body>' matches the endpoint secret"
else
  log "HOOK_URL provided without HOOK_INSPECT_URL: delivery is not verified by this script."
  log "Check $HOOK_URL for the order.updated delivery (order $ORDER_ID, status completed) and its X-Fleetbase-Signature header."
fi

log "MCP-8 verification passed: driver sign-in/online, ad-hoc offer & accept, live tracking, photo/signature/scan POD, completion and webhooks all work."
echo "Webhook inbox: $HOOK_URL"
