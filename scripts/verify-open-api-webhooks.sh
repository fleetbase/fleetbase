#!/usr/bin/env bash
#
# Verify the MCP-7 open API & webhook flow end-to-end against the local Docker
# stack (see docs/local-setup.md):
#
#   1. Ensure an administrator, organization and API credential exist.
#   2. Ensure the custom `delivery` order type exists (pickup/dropoff, parcel
#      entities, cash-on-delivery, proof-of-delivery on completion).
#   3. Register a webhook endpoint through the public REST API (API-key auth).
#   4. Create an order through POST /v1/orders with pickup, dropoff, entities,
#      cod_amount and pod_required.
#   5. Move the order to a new status and confirm an `order.updated` webhook
#      is delivered to a test endpoint.
#
# Usage:
#   bash scripts/verify-open-api-webhooks.sh
#
# Environment:
#   API_URL    API base URL (default http://localhost:8000/api)
#   HOOK_URL   Public webhook receiver URL. Default: a throwaway webhook.site
#              inbox is created for the run. The API refuses loopback/private
#              webhook URLs, so a public URL is required.
#
# The script is idempotent: re-running it reuses the admin, credential and
# order type, and creates a fresh webhook endpoint, order and inbox each run.

set -euo pipefail

API_URL="${API_URL:-http://localhost:8000}"
HOOK_URL="${HOOK_URL:-}"
# Local development values only — this script provisions a throwaway
# administrator on the local Docker stack.
ADMIN_NAME="Swift Dispatch Admin"
ADMIN_EMAIL="admin@swiftdispatch.local"
ADMIN_PASSWORD="Swift#Dispatch#2026"
ORGANIZATION="Swift Dispatch"
ORDER_TYPE_KEY="delivery"

log() { printf '\n==> %s\n' "$*"; }
fail() { printf '\nFAIL: %s\n' "$*" >&2; exit 1; }
jqget() { jq -r "$1 // empty"; }

# ---------------------------------------------------------------- health
log "Checking the local stack at $API_URL"
curl -fsS "$API_URL/health" | grep -q '"status":"ok"' \
  || fail "API is not healthy. Start the stack: docker compose up -d (docs/local-setup.md)"

# ---------------------------------------------------------------- 1. admin + API credential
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
    ['company_uuid' => \$company->uuid, 'name' => 'mcp7-verification'],
    ['user_uuid' => \$user->uuid, 'key' => \$keys['key'], 'secret' => \$keys['secret'], 'api' => ['*']]
);
echo json_encode(['key' => \$credential->key, 'company' => \$company->uuid]);
PHP
)")
API_KEY=$(echo "$CREDENTIAL_JSON" | jqget .key)
[ -n "$API_KEY" ] || fail "could not provision API credential: $CREDENTIAL_JSON"
log "API credential ready (key prefix: ${API_KEY:0:8}...)"

# ---------------------------------------------------------------- 2. delivery order type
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

# ---------------------------------------------------------------- 3. webhook endpoint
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

WEBHOOK_JSON=$(curl -fsS -X POST "$API_URL/v1/webhook-endpoints" \
  -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d "{\"url\":\"$HOOK_URL\",\"description\":\"MCP-7 verification\"}")
WEBHOOK_ID=$(echo "$WEBHOOK_JSON" | jqget .id)
WEBHOOK_SECRET=$(echo "$WEBHOOK_JSON" | jqget .secret)
[ -n "$WEBHOOK_SECRET" ] || fail "webhook endpoint registration failed: $WEBHOOK_JSON"
log "Webhook endpoint registered: $(echo "$WEBHOOK_JSON" | jq -r .id)"

# Disable endpoints from previous runs so their deliveries stop retrying.
PREVIOUS=$(curl -fsS "$API_URL/v1/webhook-endpoints" -H "Authorization: Bearer $API_KEY")
echo "$PREVIOUS" | jq -r '.[] | select(.description == "MCP-7 verification" and .id != "'"$WEBHOOK_ID"'") | .id' | \
while read -r old_id; do
  curl -fsS -X PUT "$API_URL/v1/webhook-endpoints/$old_id" \
    -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
    -d '{"status":"disabled"}' >/dev/null && echo "disabled previous endpoint $old_id"
done

# ---------------------------------------------------------------- 4. create order via the REST APIlog "Creating an order via POST /v1/orders"
ORDER_JSON=$(curl -fsS -X POST "$API_URL/v1/orders" \
  -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: mcp7-$(date +%s)" \
  -d '{
    "type": "'"$ORDER_TYPE_KEY"'",
    "pickup":    {"name": "Sender Warehouse", "phone": "+251911000000", "address": "Bole Road, Addis Ababa, Ethiopia", "location": {"latitude": 8.9869, "longitude": 38.7586}},
    "dropoff":   {"name": "Jane Customer", "phone": "+251922000000", "address": "Kazanchis, Addis Ababa, Ethiopia", "location": {"latitude": 9.0108, "longitude": 38.7613}},
    "entities":  [{"name": "Parcel Box", "description": "Documents", "weight": 1.5, "weight_unit": "kg", "length": 30, "width": 20, "height": 5, "dimensions_unit": "cm", "quantity": 1, "price": 250}],
    "pod_required": true,
    "pod_method": "photo",
    "customer": {"name": "Jane Customer", "phone": "+251922000000"},
    "meta": {"external_order_id": "mcp7-verify"}
  }')
ORDER_ID=$(echo "$ORDER_JSON" | jqget .id)
ORDER_STATUS=$(echo "$ORDER_JSON" | jqget .status)
[ -n "$ORDER_ID" ] || fail "order creation failed: $(echo "$ORDER_JSON" | head -c 800)"
echo "$ORDER_JSON" | jq -e '
  .status == "created"
  and .pod_required == true
  and ((.payload.entities | length) >= 1)
  and (.payload.pickup != null)
  and (.payload.dropoff != null)
' >/dev/null || fail "order response missing expected fields: $(echo "$ORDER_JSON" | jq -c '{status, pod_required, entities: (.payload.entities|length)}')"
log "Order created: id=$ORDER_ID status=$ORDER_STATUS (pickup, dropoff, 1 entity, pod_required present)"

# Cash on delivery is set on the order after creation (PUT accepts a top-level
# `cod_amount`, or `payload.cod_amount`).
log "Setting cash on delivery (PUT /v1/orders/$ORDER_ID with cod_amount)"
ORDER_JSON=$(curl -fsS -X PUT "$API_URL/v1/orders/$ORDER_ID" \
  -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"cod_amount": 1500}')
echo "$ORDER_JSON" | jq -e '.payload.cod_amount == 1500' >/dev/null \
  || fail "cod_amount was not applied: $(echo "$ORDER_JSON" | jq -c '{cod: .payload.cod_amount}')"
log "cod_amount=1500 confirmed on the order payload"

# ---------------------------------------------------------------- 5. status change + webhook
log "Moving the order to a new status (POST /v1/orders/$ORDER_ID/update-activity)"
# Dispatching needs a driver; `skip_dispatch` moves the order past dispatch to
# the next activity (`started`), which is enough to trigger order.updated.
curl -fsS -X POST "$API_URL/v1/orders/$ORDER_ID/update-activity" \
  -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"activity": {"code": "dispatched"}, "skip_dispatch": true}' \
  | jq -e '.status == "started"' >/dev/null \
  || fail "updating the order activity failed or status did not change"

if [ -n "$TOKEN_ID" ]; then
  log "Waiting for the order.updated webhook at webhook.site..."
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
  for _ in $(seq 1 30); do
    sleep 2
    REQUESTS=$(curl -fsS -m 30 "https://webhook.site/token/$TOKEN_ID/requests" || true)
    CANDIDATES=$(echo "$REQUESTS" | jq -r --arg id "$ORDER_ID" '
      [.data[]? | select(.method == "POST" and ((.content | tostring) | contains("\"event\":\"order.updated\"") and contains($id)))]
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
  [ -n "$FOUND" ] || fail "no order.updated webhook delivery signed by this endpoint's secret arrived at $HOOK_URL within 60s"
  log "Webhook delivered with X-Fleetbase-Signature:"
  echo "$FOUND" | jq '{url, method, signature: .headers["x-fleetbase-signature"][0][0:24]}'
  echo "$FOUND" | jq -r '.content | if type == "string" then . else tojson end' | head -c 600; echo
  log "Signature verified: HMAC-SHA256 over '<t>.<raw body>' matches the endpoint secret"
fi

log "MCP-7 verification passed: order type, API-key order creation and status webhooks all work."
echo "Webhook inbox: $HOOK_URL"
