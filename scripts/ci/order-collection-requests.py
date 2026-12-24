#!/usr/bin/env python3
"""Emit `-i <Folder/Request>` args for a Postman git-native collection directory,
in the collection's own order, with every DELETE — and any explicitly pinned
request — deferred to the end.

The collection doubles as published API reference, so its on-disk structure and
ordering must not change. Deferring at run time keeps full coverage without
letting one request destroy state the rest of the run still needs.

Two deferral rules, in ascending order of precedence:

  1. DELETE (heuristic). Any DELETE may strand a later request that reads the
     record, so all of them move to the tail.
  2. RUN_LAST (explicit). Session teardown cannot be expressed as a heuristic,
     because ordering matters *between* the deferred requests — see below.
"""
import os, re, sys

# Requests relocated to the very end of the run, in exactly the order listed.
# Keyed by collection directory name.
#
# Fleetbase API / Customers issues a Sanctum token (`Customer-Token`) and has
# three requests that destroy it:
#
#   * Logout Customer              revokes the token used on that request
#   * Logout All Customer Sessions revokes every token for the user
#   * Reset Customer Password      revokes every token as a side effect
#                                  (CustomerController::resetPassword calls
#                                  deleteUserTokens after setting the password)
#
# Deferring all three is not sufficient: whichever logout runs first leaves the
# other holding a dead token, so a fresh token has to be minted in between.
# Login Customer is relocated here to do exactly that — safe to move out of its
# natural position because Create a Customer already bootstraps customer_token
# earlier in the run via its afterResponse script.
#
# Reset Customer Password is a *public* route (no AuthenticateCustomerToken
# middleware) — it needs no token, it only destroys them — so it is free to run
# dead last.
# Request Customer Login SMS is pinned for a different reason: Create a Customer
# sends {{$randomPhoneNumber}}, and creating the customer Contact syncs that phone
# onto the linked User row — so after it runs, User.phone is a random number and
# looking the customer up by the fixed {{customer_phone}} 400s with "No customer
# with this phone number found". Update Authenticated Customer sends
# {{customer_phone}} and mirrors it back onto the User, so this request only
# succeeds once that has run. Pinning it to the head of the tail puts it after
# Update Authenticated Customer (order 9000) while keeping it before the logouts.
# It is a public route, so it needs no token.
# Deletes are deferred as a batch, and within that batch they keep folder order —
# which can delete a parent before its children. Zones carry a service_area, so
# Delete a Service Area (Service Areas sorts before Zones) cascaded the zone away and
# Delete a Zone then answered "Zone resource not found." — a 404 manufactured entirely
# by this script's own ordering, not by the API.
#
# Listed paths sort to the FRONT of the delete batch, in the order given. Add a child
# here whenever its parent's delete would remove it.
# Requests whose dependency lives in a LATER folder. The published collection's folder
# order is documentation, not a dependency graph — Cart sorts before Products, so
# Add Item to Cart fired before Create Product ever ran and {{product_id}} was unset,
# giving "Invalid product provided". These run after every ordinary request but BEFORE
# the deletes, in the order listed here.
# Requests that CANNOT be covered by a public-API contract run, with the reason. They are
# not emitted, so the job's result reflects only what the run can legitimately prove.
#
# This list is deliberately small and deliberately annotated. It is NOT a place to park a
# request that merely fails today — every entry states a structural reason the public API
# cannot reach it. Each one is echoed on every run so it stays visible rather than rotting.
EXCLUDED = {
    'Fleetbase Storefront API': {
        'Customer/Authenticate a Customer with Apple':
            'needs a real Apple identity token; Apple signs it, so no fixture can produce '
            'a verifiable one',
        'Customer/Authenticate a Customer with Google':
            'needs a real Google id token, signed by Google, for the same reason',
    },
}

# A documented request that a workflow runs more than once. The CLI honours repeated -i
# flags, so the cycle is expressed here rather than by inventing extra requests.
#
# Completing an order means advancing every service stop: Get Order Next Activity to see
# what is available, then Update Order Activity to apply it — once per stop, exactly as
# navigator-app does. The collection's order carries four waypoints plus a pickup and a
# dropoff — but a stop usually takes MORE than one activity to clear (arrive, then
# complete), so `times` is well above the stop count rather than equal to it.
#
# A surplus cycle used to be a counted failure: once the flow is exhausted updateActivity
# answers "Order is already completed." with a 400. The collection now absorbs that
# itself — Get Order Next Activity records an empty answer as `order_flow_exhausted`, and
# Update Order Activity then asserts the documented 400 (`expected_status`) instead of a
# 2xx. (Skipping the surplus passes with pm.execution.skipRequest looked cleaner, but the
# Postman CLI counts a skipped request as "Request could not be completed" and exits 1.)
# So `times` only has to be an upper bound: a flow that needs more passes than this fails
# at Complete an Order with "Not all waypoints completed", and the fix is to raise it, not
# to treat it as an API problem. Six stops took eleven passes.
#
# `then` runs after the cycle, which is the only way Complete an Order can see every
# waypoint COMPLETED.
CYCLES = {
    'Fleetbase API': {
        'sequence': [
            'Orders/Get Order Next Activity',
            'Orders/Update Order Activity',
        ],
        'times': 16,
        'then': ['Orders/Complete an Order'],
    },
}

RUN_LATE = {
    'Fleetbase API': [
        'Orders/Update an Order',       # needs {{service_quote_id}} from Service Quotes/Query Service Quotes
        # {{qr_code}} is decoded from the PNG that Tracking Numbers/Create a Tracking
        # Number returns, which runs in a later folder.
        'Orders/Capture QR Code for Order',
    ],
    'Fleetbase Storefront API': [
        # TWO carts, deliberately.
        #
        # The cart lifecycle (add, update, remove) and the checkout chain want opposite
        # things from the same {{cart_id}}: the lifecycle ends with the cart emptied, and
        # checkout needs it populated. Sharing one cart used to work only because the
        # mutating cart actions ignored Cart::retrieve()'s $excludeCheckedout and would
        # happily edit a cart that had already produced an order. Once that was fixed,
        # running Remove last answered "Invalid cart item provided to cart!" — the cart
        # was checked out, so the API handed back a fresh empty one.
        #
        # GET /carts takes no identifier, so Retrieve or Create Cart ALWAYS creates a new
        # cart and re-points {{cart_id}} at it. Running it twice is what gives each half
        # its own cart, using only requests the collection already documents.

        # Cart A — the lifecycle, start to finish.
        'Cart/Retrieve or Create Cart',
        'Cart/Add Item to Cart',        # needs {{product_id}} from Products/Create Product
        'Cart/Update item in Cart',     # needs the line item Add Item to Cart creates
        'Cart/Remove item from cart',   # leaves cart A empty, which is the point

        # Cart B — priced, checked out, and turned into an order.
        #
        # Capture requires a PAID checkout since storefront's Stripe verification
        # (fleetbase/storefront#95), and the collection cannot pay. So the stripe
        # checkout is only read (status, intent update) and then captured as an explicit
        # 402 negative contract, while the order the rest of the run needs comes from a
        # cash pickup checkout, which needs no provider payment. A paid Stripe order is
        # storefront-paid-checkout.py's job.
        'Cart/Retrieve or Create Cart',
        'Cart/Add Item to Cart',
        'Delivery Service Quote/Retrieve a Delivery Service Quote ❗',  # prices the cart
        'Checkout/Before ❗',                    # needs the cart AND {{service_quote_id}}
        'Checkout/Get Checkout Status',          # needs {{checkout_token}}+{{checkout_id}} from Before
        'Checkout/Update Stripe Payment Intent', # needs the cart and the service quote, BEFORE capture consumes the cart
        'Checkout/Capture Stripe checkout without payment',  # 402 contract for the unpaid stripe checkout
        'Checkout/Before Cash Pickup Checkout',  # needs the cart; sets {{cash_checkout_token}}
        # Made before anything is captured: a captured cart is closed, and its id then
        # answers with a new, empty one.
        'Checkout/Before Cash Delivery Checkout',
        'Checkout/Capture checkout as order',    # captures the CASH checkout into a real order
        # Pickup never reads a service quote; delivery does. Twice: the second capture
        # must return the first order.
        'Checkout/Capture Cash Delivery Checkout',
        'Checkout/Capture Cash Delivery Checkout',
        # {{order_id}} is captured by Capture checkout as order — the only request that
        # creates a storefront order.
        'Orders/Complete Order Pickup',
        'Orders/Get Order Receipt',
        'Orders/Get Order Activity Flow',
        'Orders/Get Order Stores',

        # A review needs a COMPLETED order with the store, which only exists once Complete
        # Order Pickup has run. In folder order the Reviews requests fired before any order
        # existed: Create a review answered its documented 403, and Retrieve a Store review
        # was sent the literal "{{review_id}}". Check Review Eligibility now records
        # `review_eligible`, Create a review then creates one, and the rest address it.
        # Delete a Review is a DELETE and is deferred to the delete phase on its own.
        'Reviews/Query Reviews ❗',
        'Reviews/Check Review Eligibility',
        'Reviews/Create a review',
        'Reviews/Counts the number of ratings for a store',
        'Reviews/Retrieve a Store review',

        # Both QPay callbacks address {{checkout_id}}, which only Before sets — in the
        # Checkout folder they sort ahead of it and were sent the literal string
        # "{{checkout_id}}", answering CHECKOUT_SESSION_NOT_FOUND every run.
        #
        # What they cover, precisely: capture-qpay short-circuits to a synthesised result
        # when the checkout's gateway is in sandbox and `test` is success|error — it checks
        # the sandbox flag, not the gateway type, and the seeded storefront gateway is
        # sandbox. So this exercises the documented test-scenario branch, NOT the real
        # invoice-check path, which needs live QPay credentials and cannot run here.
        'Checkout/Capture QPay Callback',
        'Checkout/Capture QPay Callback via GET',
    ],
}

DELETE_FIRST = {
    'Fleetbase API': [
        'Zones/Delete a Zone',            # cascades with Service Areas/Delete a Service Area
        # Delete an Order (Orders sorts before both Tracking folders) soft-deletes the
        # order's tracking number and every status on it, so both deletes answered
        # "resource not found." The status goes first: it hangs off the number.
        'Tracking Statuses/Delete a Tracking Status',
        'Tracking Numbers/Delete a Tracking Number',
        # Children of Drivers/Delete a Driver: each addresses {{driver_id}}, so once the
        # driver is deleted they answer "Driver resource not found." They need the driver
        # alive, so they go ahead of it.
        'Drivers/Clear a Driver Notification',
        'Drivers/Withdraw Driver Availability Request',
        'Drivers/Withdraw Driver Time Away',
    ],
}

RUN_LAST = {
    # Account closure DELETES the customer's user account. It is a POST, so the DELETE
    # heuristic does not catch it, and once it succeeded every later authenticated request
    # failed with "Not authorized" — the customer was gone. It only started succeeding once
    # its verification code was seeded correctly, which is how a fixture fix turned into a
    # 7-request regression.
    'Fleetbase Storefront API': [
        'Customer/Start Account Closure',
        'Customer/Confirm Account Closure',
    ],
    'Fleetbase API': [
        'Customers/Request Customer Login SMS',     # needs User.phone restored by Update Me
        'Customers/Logout Customer',                # revokes the current token
        'Customers/Login Customer',                 # re-mints customer_token
        'Customers/Logout All Customer Sessions',   # revokes every token
        'Customers/Reset Customer Password',        # public route, no token needed
        # Login Customer runs a SECOND time: Logout All Customer Sessions and Reset Customer
        # Password both revoke every token, and Delete Authenticated Customer needs a live
        # one. RUN_LAST is emitted verbatim, so a path listed twice runs twice.
        'Customers/Login Customer',                 # re-mints customer_token again
        # Deletes the customer: after every request that needs them, the tail above included.
        'Customers/Delete Authenticated Customer',
    ],
}

root = sys.argv[1]
def field(path, key, default=None):
    try:
        m = re.search(rf'^{key}:\s*(\S+)', open(path, encoding='utf-8').read(), re.M)
        return m.group(1) if m else default
    except OSError:
        return default

# RUN_LAST is emitted verbatim after the deletes, like RUN_LATE, so a request may appear in
# it more than once (Fleetbase API logs the customer in twice). Unknown collection => [].
run_last_seq = list(RUN_LAST.get(os.path.basename(root.rstrip('/')), []))
run_last     = set(run_last_seq)
delete_first = {p: i for i, p in enumerate(DELETE_FIRST.get(os.path.basename(root.rstrip('/')), []))}
# RUN_LATE is emitted verbatim rather than folded into the sort, so a request may appear
# in it more than once. The CLI honours repeated -i flags, which is how the Storefront
# collection gets a second cart out of Retrieve or Create Cart without inventing a
# request. A path listed here is removed from the ordinary phase entirely — if it also
# needs to run early, list it early here.
run_late_seq = list(RUN_LATE.get(os.path.basename(root.rstrip('/')), []))
run_late     = set(run_late_seq)
cycles = CYCLES.get(os.path.basename(root.rstrip('/')), {})
cycled = set(cycles.get('sequence', [])) | set(cycles.get('then', []))
excluded = EXCLUDED.get(os.path.basename(root.rstrip('/')), {})

def line_value(path, key):
    """Read a scalar whose value may contain spaces, e.g. `name: A long title`.

    field() stops at the first token, which silently truncated request names to
    their first word and made every -i miss.
    """
    try:
        m = re.search(rf'^{key}:[ \t]*(.+?)[ \t]*$', open(path, encoding='utf-8').read(), re.M)
    except OSError:
        return None
    if not m:
        return None
    return m.group(1).strip().strip('"').strip("'")


items = []
seen = set()
for folder in os.listdir(root):
    d = os.path.join(root, folder)
    if not os.path.isdir(d) or folder.startswith('.'):
        continue
    forder = int(field(os.path.join(d, '.resources', 'definition.yaml'), 'order', 10**9))
    for fn in os.listdir(d):
        if not fn.endswith('.request.yaml'):
            continue
        p = os.path.join(d, fn)
        # Prefer the request's declared name over the filename. They usually match,
        # but the on-disk name is truncated at 60 characters, so a longer request
        # (e.g. Storefront's "Setups a verification request to create a new storefront
        # customer. ?") ends up with a filename the collection does not know. `-i` then
        # fails to match it and the CLI aborts the ENTIRE run with 0 requests executed.
        name = (line_value(p, 'name') or fn[:-len('.request.yaml')])
        method = (field(p, 'method', '?') or '?').upper()
        rorder = int(field(p, 'order', 10**9))
        path = f'{folder}/{name}'
        seen.add(path)
        if path in cycled:
            # Emitted by the cycle block after the ordinary phase, in dependency order.
            continue
        if path in run_late:
            # Emitted verbatim from run_late_seq after the ordinary phase, so that a
            # request listed twice actually runs twice.
            continue
        if path in excluded:
            # Reported every run so an exclusion cannot quietly become permanent.
            print(f'::notice::excluded from the contract run — {path}: {excluded[path]}', file=sys.stderr)
            continue
        if path in run_last:
            # Emitted verbatim from run_last_seq after the DELETEs: "pinned last" means
            # last, and explicit intent beats the heuristic. Nothing in Fleetbase API
            # currently deletes the customer's Contact or User, so running after the
            # deletes is inert today — but a future RUN_LAST entry that depends on a
            # record a DELETE removes would need this.
            continue
        if method == 'DELETE' and path in delete_first:
            # Negative primary sorts ahead of every folder-ordered delete, since
            # forder is always non-negative.
            phase, primary, secondary = 2, delete_first[path] - len(delete_first), 0
            sort_folder = ''
        else:
            phase, primary, secondary = (2 if method == 'DELETE' else 0), forder, rorder
            sort_folder = folder
        items.append((phase, primary, sort_folder, secondary, name, path))

ordered = sorted(items)

# Phases 0 and 1 are the ordinary and run-late requests; 2 is the deletes, and the
# session teardown (RUN_LAST) follows it. The cycle goes between the ordinary requests and
# the deletes: everything that sets the order up has run, and nothing has torn it down
# yet — Delete an Order is in phase 2.
for key in ordered:
    if key[0] <= 1:
        print(key[-1])

# Only paths the collection has: an -i the CLI cannot resolve aborts the whole run with 0
# requests executed. The collection is in another repository, so a request listed here can be
# missing until its pull request there merges. The warning below names it.
for path in run_late_seq:
    if path in seen:
        print(path)

for _ in range(cycles.get('times', 0)):
    for path in cycles['sequence']:
        print(path)
for path in cycles.get('then', []):
    print(path)

for key in ordered:
    if key[0] > 1:
        print(key[-1])

# Only paths the collection has, minus exclusions, exactly as the sorted phase used to
# emit them: an -i the CLI cannot resolve aborts the whole run (see RUN_LATE's warning).
for path in run_last_seq:
    if path in seen and path not in excluded and path not in cycled and path not in run_late:
        print(path)

for path in cycled:
    if path not in seen:
        print(f'::warning::CYCLES entry not found in collection: {path}', file=sys.stderr)

# A rename in the postman repo would silently un-pin a request and quietly
# reintroduce the token-revocation failures. Warn, but do NOT exit non-zero: the
# caller consumes stdout with `while read req; do args+=(-i "$req"); done`, and
# never checks the exit status — so failing here would yield a partial or empty
# -i list, a worse and much less obvious failure than a red annotation.
for path in run_last:
    if path not in seen:
        print(f'::warning::RUN_LAST entry not found in collection: {path}', file=sys.stderr)
for path in run_late:
    if path not in seen:
        print(f'::warning::RUN_LATE entry not found in collection: {path}', file=sys.stderr)
for path in excluded:
    if path not in seen:
        print(f'::warning::EXCLUDED entry not found in collection: {path}', file=sys.stderr)
