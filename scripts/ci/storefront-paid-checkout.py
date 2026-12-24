#!/usr/bin/env python3
"""Pay for a Storefront delivery order with Stripe's test card and check it becomes an order.

The Postman collection captures cash orders and an UNPAID Stripe checkout (402), but it cannot
pay: that takes a call to Stripe, which does not belong in the published API reference. So the
path a paying customer takes was never run, and a release that charged customers without creating
their order passed the contract.

This does what the customer app does: cart, delivery quote, checkout, confirm the payment with
Stripe, capture. Capturing again must return the same order.

Confirming takes only the publishable key and the payment's client secret, as in the app; the
secret key is never needed here. Only test keys are accepted.

Environment: BASE_URL, NAMESPACE, STOREFRONT_KEY, CUSTOMER_IDENTITY, CUSTOMER_PASSWORD,
STRIPE_PUBLISHABLE_KEY.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

STRIPE_API = 'https://api.stripe.com/v1'
# The coordinates the collection quotes with; the seeded service rate serves everywhere.
ORIGIN = '1.3521,103.8198'
DESTINATION = '1.3644,103.9915'


class Failure(Exception):
    pass


def send(method, url, headers, data=None):
    """The status and decoded body. A body that is not JSON comes back as text."""
    request = urllib.request.Request(url, data=data, method=method, headers={'Accept': 'application/json', **headers})
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            status, body = response.status, response.read().decode()
    except urllib.error.HTTPError as error:
        status, body = error.code, error.read().decode()
    try:
        return status, json.loads(body)
    except ValueError:
        return status, body


class Storefront:
    def __init__(self, base_url, namespace, key):
        self.root = f'{base_url}/storefront/{namespace}'
        self.headers = {'Authorization': f'Bearer {key}', 'Content-Type': 'application/json'}

    def call(self, step, method, path, query=None, body=None):
        url = f'{self.root}/{path}' + (f'?{urllib.parse.urlencode(query)}' if query else '')
        status, answer = send(method, url, self.headers, json.dumps(body).encode() if body is not None else None)
        failed = status not in (200, 201) or not isinstance(answer, dict) or answer.get('error') or answer.get('errors')
        if failed:
            raise Failure(f'{step}: {method} {path} answered HTTP {status}: {str(answer)[:600]}')
        print(f'  ✓ {step} (HTTP {status})')
        return answer


def confirm_payment(publishable_key, intent, client_secret):
    """Pay with Stripe's test Visa. Retried when Stripe cannot be reached, so an outage reads as one."""
    data = urllib.parse.urlencode({
        'client_secret': client_secret,
        'payment_method': 'pm_card_visa',
        # Required when the account offers redirect payment methods; a card never uses it.
        'return_url': 'https://example.com/return',
    }).encode()
    headers = {'Authorization': f'Bearer {publishable_key}', 'Content-Type': 'application/x-www-form-urlencoded'}
    reason = ''
    for attempt in range(3):
        if attempt:
            time.sleep(5)
        try:
            status, answer = send('POST', f'{STRIPE_API}/payment_intents/{intent}/confirm', headers, data)
        except (urllib.error.URLError, TimeoutError) as error:
            reason = str(error)
            continue
        if status == 200 and answer.get('status') == 'succeeded':
            print('  ✓ Stripe took the test payment')
            return
        details = answer.get('error', {}) if isinstance(answer, dict) else {}
        # A retry after an answer that got lost: the payment went through the first time.
        if isinstance(details, dict) and (details.get('payment_intent') or {}).get('status') == 'succeeded':
            print('  ✓ Stripe took the test payment')
            return
        reason = f"HTTP {status}, {details.get('message') or answer.get('status') if isinstance(answer, dict) else answer}"
        if status < 500 and status != 429:
            break
    raise Failure(f'Stripe did not take the test payment ({reason}). This is Stripe or its test keys, not the Fleetbase API.')


def main():
    env = {name: os.environ.get(name, '') for name in (
        'BASE_URL', 'NAMESPACE', 'STOREFRONT_KEY', 'CUSTOMER_IDENTITY', 'CUSTOMER_PASSWORD', 'STRIPE_PUBLISHABLE_KEY')}
    missing = [name for name, value in env.items() if not value]
    if missing:
        raise Failure(f"Missing {', '.join(missing)}.")
    if not env['STRIPE_PUBLISHABLE_KEY'].startswith('pk_test_'):
        raise Failure('STRIPE_PUBLISHABLE_KEY is not a test key (pk_test_). Refusing to pay with it.')

    api = Storefront(env['BASE_URL'], env['NAMESPACE'], env['STOREFRONT_KEY'])

    customer = api.call('The customer signs in', 'POST', 'customers/login',
                        body={'identity': env['CUSTOMER_IDENTITY'], 'password': env['CUSTOMER_PASSWORD']})
    product = api.call('There is a product to buy', 'POST', 'products',
                       body={'name': 'CI paid delivery', 'description': 'Bought by the contract run', 'price': 1000})
    cart = api.call('A cart is opened', 'GET', 'carts')
    api.call('The product goes in the cart', 'POST', f"carts/{cart['id']}/{product['id']}",
             body={'quantity': 1, 'addons': [], 'variants': []})
    quote = api.call('Delivery is quoted', 'GET', 'service-quotes/from-cart',
                     {'origin': ORIGIN, 'destination': DESTINATION, 'cart': cart['id']})
    checkout = api.call('A Stripe delivery checkout is made', 'GET', 'checkouts/before', {
        'gateway': 'stripe', 'customer': customer['id'], 'cart': cart['id'], 'service_quote': quote['id'], 'pickup': 'false'})

    confirm_payment(env['STRIPE_PUBLISHABLE_KEY'], checkout['paymentIntent'], checkout['clientSecret'])

    order = api.call('The paid checkout is captured', 'POST', 'checkouts/capture', body={'token': checkout['token']})
    if not str(order.get('id', '')).startswith('order_'):
        raise Failure(f'The customer was charged and got no order: {str(order)[:600]}')
    if not (order.get('payload') or {}).get('dropoff'):
        raise Failure(f"{order['id']} is a delivery order without a drop-off.")
    print(f"  ✓ The customer has an order ({order['id']}) with a drop-off")

    again = api.call('The checkout is captured again', 'POST', 'checkouts/capture', body={'token': checkout['token']})
    if again.get('id') != order['id']:
        raise Failure(f"Capturing twice made a second order: {order['id']}, then {again.get('id')}.")
    print('  ✓ Capturing again returns the same order')

    status = api.call('The checkout has a status', 'GET', 'checkouts/status',
                      {'checkout': checkout['checkout'], 'token': checkout['token'], 'verify': 'false'})
    if status.get('status') != 'completed' or (status.get('order') or {}).get('id') != order['id']:
        raise Failure(f"The checkout is not completed with {order['id']}: {str(status)[:300]}")
    print('  ✓ The checkout is completed with that order')


if __name__ == '__main__':
    print('Storefront: a paid Stripe delivery order')
    try:
        main()
    except (Failure, KeyError, urllib.error.URLError, TimeoutError) as error:
        reason = f'the answer has no {error}' if isinstance(error, KeyError) else error
        print(f'::error title=Paid Storefront checkout::{reason}')
        sys.exit(1)
