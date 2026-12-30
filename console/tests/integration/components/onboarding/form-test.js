import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, fillIn, click, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import OnboardingFormComponent from '@fleetbase/console/components/onboarding/form';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';

module('Integration | Component | onboarding/form', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        // Components using {{t}} need the locale resolved before render, otherwise
        // ember-intl sets _locale mid-render and trips the tracked-property assertion.
        this.owner.lookup('service:intl').setLocale('en-us');
    });

    test('it renders the onboarding form with a disabled submit button', async function (assert) {
        await render(hbs`<Onboarding::Form />`);

        assert.dom('form').exists('the signup form renders');
        assert.dom('button[type="submit"]').isDisabled('there is no going on until the question is answered');
    });

    test('the phone number is required before the next question', async function (assert) {
        await render(hbs`<Onboarding::Form />`);
        await fillIn('input[name="email"]', 'ron@fleetbase.io');
        await click('[data-test-onboard-continue]');

        // `phone` is bound through PhoneInput's @onInput, not to the field's value, so filling
        // in the other two leaves it blank.
        await fillIn('input[name="name"]', 'Ron Richardson');
        await fillIn('input[name="password"]', 'super-secret-password');

        assert.dom('button[type="submit"]').isDisabled('blocked until the phone number is there');
    });

    test('it opens on the first question and links back to sign in', async function (assert) {
        await render(hbs`<Onboarding::Form />`);

        assert.dom('[data-test-onboard-heading]').hasText('Create your account');
        assert.dom('input[name="email"]').exists();
        assert.dom('[data-test-auth-steps]').hasText('Step 1 of 3');
        assert.dom('[data-test-onboard-back]').doesNotExist('there is nothing before it');
        assert.dom('.fb-auth-note a').hasText('Sign in');
    });

    test("it shows the administrator's own text on the questions about the account", async function (assert) {
        this.set('brand', { onboarding_text: 'We text you about orders. [Terms](https://example.com/terms)' });
        const captured = captureComponent(this.owner, 'onboarding/form', OnboardingFormComponent);
        await render(hbs`<Onboarding::Form @brand={{this.brand}} />`);
        assert.dom('[data-test-onboarding-text]').hasText('We text you about orders. Terms');

        captured.instance.step = 'you';
        await settled();
        assert.dom('.fb-auth-input.is-phone').exists('where the phone number is asked for');
        assert.dom('[data-test-onboarding-text] a').hasAttribute('href', 'https://example.com/terms');

        captured.instance.step = 'organization';
        await settled();
        assert.dom('[data-test-onboarding-text]').doesNotExist();
    });

    test('it shows no text of its own when none is written', async function (assert) {
        this.set('brand', { onboarding_text: null });
        await render(hbs`<Onboarding::Form @brand={{this.brand}} />`);

        assert.dom('[data-test-onboarding-text]').doesNotExist();
        assert.dom('.fb-auth-head').hasText('Create your account');
    });
});

/**
 * The form asks one thing at a time and `phone` is only reachable through PhoneInput's
 * @onInput, so most of these drive the captured instance instead of the DOM.
 */
module('Integration | Component | onboarding/form | onboard', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.owner.lookup('service:intl').setLocale('en-us');

        this.posted = [];
        this.postResponse = { status: 'success', session: 'session-token' };
        this.postRejectsWith = null;
        this.persisted = [];
        this.orchestratorCalls = [];
        const context = this;

        this.hostedRoutingOffer = false;

        class FetchStub extends Service {
            async get(path) {
                context.fetched = path;

                return { should_onboard: true, hosted_routing: context.hostedRoutingOffer };
            }
            async post(path, payload) {
                context.posted.push({ path, payload });

                if (context.postRejectsWith) {
                    throw context.postRejectsWith;
                }

                return context.postResponse;
            }
        }
        class NotificationsStub extends Service {
            errors = [];
            successes = [];
            serverErrors = [];
            error(message) {
                this.errors.push(message);
            }
            success(message) {
                this.successes.push(message);
            }
            serverError(error) {
                this.serverErrors.push(error);
            }
        }
        class SessionStub extends Service {
            authenticated = [];
            isOnboarding() {
                return {
                    manuallyAuthenticate: (token) => this.authenticated.push(token),
                };
            }
        }

        this.owner.register('service:fetch', FetchStub);
        this.owner.register('service:notifications', NotificationsStub);
        this.owner.register('service:session', SessionStub);

        this.remembered = [];
        this.set('context', {
            persist: (key, value) => this.persisted.push([key, value]),
            set: (key, value) => this.remembered.push([key, value]),
        });
        this.set('orchestrator', {
            current: { id: 'verify-email' },
            next: () => this.orchestratorCalls.push('next'),
        });

        const captured = captureComponent(this.owner, 'onboarding/form', OnboardingFormComponent);
        this.build = async () => {
            await render(hbs`<Onboarding::Form @context={{this.context}} @orchestrator={{this.orchestrator}} />`);
            const component = captured.instance;

            // The router is built in and cannot be swapped through owner.register.
            this.transitions = [];
            Object.defineProperty(component.router, 'transitionTo', {
                configurable: true,
                value: (routeName) => {
                    this.transitions.push(routeName);
                    return Promise.resolve(routeName);
                },
            });
            this.urlParams = [];
            Object.defineProperty(component.urlSearchParams, 'setParamsToCurrentUrl', {
                configurable: true,
                value: (params) => this.urlParams.push(params),
            });

            return component;
        };

        this.fillValidly = (component) => {
            component.name = 'Ron Richardson';
            component.email = 'ron@fleetbase.io';
            component.phone = '+15551234567';
            component.organization_name = 'Fleetbase';
            component.password = 'super-secret-password';
        };
        this.notifications = () => this.owner.lookup('service:notifications');
    });

    test('filled only reports true once every field has a value', async function (assert) {
        const component = await this.build();

        assert.false(component.filled, 'an empty form is not ready');

        this.fillValidly(component);
        assert.true(component.filled);

        component.phone = '';
        assert.false(component.filled, 'a blank phone number blocks submission');
    });

    test('it asks one thing at a time and creates the account at the end', async function (assert) {
        const component = await this.build();
        await fillIn('input[name="email"]', 'ron@fleetbase.io');
        await click('[data-test-onboard-continue]');

        assert.dom('form').hasAttribute('data-onboard-step', 'you');
        assert.dom('[data-test-onboard-heading]').hasText('What should we call you?');
        assert.dom('[data-test-auth-steps]').hasText('Step 2 of 3');
        assert.dom('.fb-auth-note').doesNotExist('the sign-in link is on the first card only');

        await fillIn('input[name="name"]', 'Ron Richardson');
        await fillIn('input[name="password"]', 'super-secret-password');
        component.phone = '+15551234567';
        await settled();
        assert.dom('[data-test-onboard-continue]').hasText('Continue');
        await click('[data-test-onboard-continue]');

        assert.dom('form').hasAttribute('data-onboard-step', 'organization');
        assert.dom('[data-test-auth-steps]').hasText('Step 3 of 3');
        assert.dom('[data-test-onboard-continue]').hasText('Create account');
        assert.deepEqual(this.posted, [], 'nothing is sent before the last card');

        await fillIn('input[name="organization"]', 'Fleetbase');
        await click('[data-test-onboard-continue]');
        await component.onboard.last;

        assert.strictEqual(this.posted.length, 1);
        assert.strictEqual(this.posted[0].payload.name, 'Ron Richardson');
        assert.strictEqual(this.posted[0].payload.organization_name, 'Fleetbase');
    });

    test('Back returns to the card before, with its answer and without the error', async function (assert) {
        const component = await this.build();
        await fillIn('input[name="email"]', 'ron@fleetbase.io');
        await click('[data-test-onboard-continue]');
        component.error = 'Something is wrong';
        await settled();

        await click('[data-test-onboard-back]');

        assert.dom('input[name="email"]').hasValue('ron@fleetbase.io');
        assert.dom('[data-test-auth-error]').doesNotExist();
    });

    test('a card that is not filled in does not go on', async function (assert) {
        const component = await this.build();
        let prevented = false;

        component.advance({ preventDefault: () => (prevented = true) });

        assert.true(prevented, 'the browser does not send the form itself');
        assert.false(component.canAdvance);
        assert.strictEqual(component.step, 'email');
    });

    test('the password can be shown and hidden again', async function (assert) {
        const component = await this.build();
        component.step = 'you';
        await settled();
        assert.dom('input[name="password"]').hasAttribute('type', 'password');

        await click('.fb-auth-input-action');
        assert.dom('input[name="password"]').hasAttribute('type', 'text');

        await click('.fb-auth-input-action');
        assert.dom('input[name="password"]').hasAttribute('type', 'password');
    });

    test('onboard shows the first validation failure and sends nothing', async function (assert) {
        const component = await this.build();

        await component.onboard.perform();
        await settled();

        assert.deepEqual(this.posted, [], 'no account is created');
        assert.ok(component.error, 'the message is not empty');
        assert.dom('[data-test-auth-error]').exists();
        assert.deepEqual(this.notifications().errors, [], 'no notification beside it');
    });

    test('a value that does not pass is shown on the card that asks for it', async function (assert) {
        const component = await this.build();

        for (const [field, value, step] of [
            ['email', 'not-an-address', 'email'],
            ['password', 'short', 'you'],
        ]) {
            this.fillValidly(component);
            component[field] = value;
            component.step = 'organization';

            await component.onboard.perform();
            await settled();

            assert.strictEqual(component.step, step, field);
            assert.ok(component.error, field);
        }
        assert.deepEqual(this.posted, [], 'no account is created');
    });

    test('a refusal from the server is shown on the card it is about', async function (assert) {
        const component = await this.build();

        for (const [message, step] of [
            ['The email has already been taken.', 'email'],
            ['The password must contain at least one symbol.', 'you'],
            ['The phone has already been taken.', 'you'],
            ['The name is too long.', 'you'],
            ['The organization name must be at least 4 characters.', 'organization'],
            ['Too many attempts.', 'organization'],
        ]) {
            this.postRejectsWith = new Error(message);
            this.fillValidly(component);
            component.step = 'organization';

            await component.onboard.perform();
            await settled();

            assert.strictEqual(component.step, step, message);
            assert.dom('[data-test-auth-error]').hasText(message);
        }
    });

    test('the one password field is sent twice', async function (assert) {
        const component = await this.build();
        this.fillValidly(component);

        await component.onboard.perform();

        const { payload } = this.posted.at(-1);
        assert.strictEqual(payload.password, 'super-secret-password');
        assert.strictEqual(payload.password_confirmation, 'super-secret-password');
    });

    test('onboard prevents the default form submission', async function (assert) {
        const component = await this.build();
        let prevented = false;

        await component.onboard.perform({ preventDefault: () => (prevented = true) });

        assert.true(prevented, 'the browser does not navigate away');
    });

    test('onboard posts the account with the resolved timezone and advances the flow', async function (assert) {
        const component = await this.build();
        this.fillValidly(component);

        await component.onboard.perform();

        const { path, payload } = this.posted.at(-1);
        assert.strictEqual(path, 'onboard/create-account');
        assert.strictEqual(payload.email, 'ron@fleetbase.io');
        assert.strictEqual(payload.organization_name, 'Fleetbase');
        assert.strictEqual(payload.timezone, Intl.DateTimeFormat().resolvedOptions().timeZone, 'the browser timezone is sent along');
        assert.deepEqual(this.persisted, [['session', 'session-token']], 'the session is persisted for the next step');
        assert.deepEqual(this.remembered, [['email', 'ron@fleetbase.io']], 'the next step can name the address');
        assert.deepEqual(this.orchestratorCalls, ['next'], 'the onboarding flow advances');
        assert.deepEqual(this.urlParams, [{ step: 'verify-email', session: 'session-token' }], 'the URL records where the flow is up to');
        assert.deepEqual(this.transitions, [], 'the user stays in the onboarding flow');
    });

    test('onboard signs the user straight in when verification is skipped', async function (assert) {
        this.postResponse = { status: 'success', session: 'session-token', skipVerification: true, token: 'auth-token' };
        const component = await this.build();
        this.fillValidly(component);

        await component.onboard.perform();

        assert.deepEqual(this.owner.lookup('service:session').authenticated, ['auth-token']);
        assert.deepEqual(this.transitions, ['console'], 'the user lands in the console');
        assert.deepEqual(this.notifications().successes, ['Welcome to Fleetbase!']);
        assert.deepEqual(this.orchestratorCalls, [], 'the onboarding flow is not advanced');
    });

    test('onboard stays in the flow when a token is missing despite skipVerification', async function (assert) {
        this.postResponse = { status: 'success', session: 'session-token', skipVerification: true };
        const component = await this.build();
        this.fillValidly(component);

        await component.onboard.perform();

        assert.deepEqual(this.transitions, [], 'without a token there is nothing to authenticate with');
        assert.deepEqual(this.orchestratorCalls, ['next'], 'so the verification step is used instead');
    });

    test('onboard shows an unsuccessful status and stops', async function (assert) {
        this.postResponse = { status: 'failed' };
        const component = await this.build();
        this.fillValidly(component);

        await component.onboard.perform();

        assert.strictEqual(component.error, component.intl.t('auth.login.oauth.errors.generic'));
        assert.deepEqual(this.persisted, [], 'no session is stored');
        assert.deepEqual(this.orchestratorCalls, []);
    });

    test('onboard shows a failed request without a notification', async function (assert) {
        this.postRejectsWith = new Error('signup service unavailable');
        const component = await this.build();
        this.fillValidly(component);

        await component.onboard.perform();

        assert.strictEqual(component.error, 'signup service unavailable');
        assert.deepEqual(this.notifications().serverErrors, []);
    });

    test('a signup started from a provider asks for neither the verified email nor a password', async function (assert) {
        const oauth = this.owner.lookup('service:oauth');
        oauth.setRegistration({ intent: 'rti_abc', prefill: { name: 'Ada Lovelace', email: 'ada@example.com', email_verified: true } });

        await render(hbs`<Onboarding::Form />`);

        // The provider identity IS the credential, so no password is collected.
        assert.dom('form').hasAttribute('data-onboard-step', 'you');
        assert.dom('input[type="password"]').doesNotExist('no password field is rendered');
        assert.dom('input[type="email"]').doesNotExist('the email is locked to the address the provider verified');
        assert.dom('[data-test-oauth-verified]').includesText('ada@example.com');
        assert.dom('[data-test-oauth-verified] .fb-auth-who-badge svg').hasClass('fa-check');
        assert.dom('input[name="name"]').hasValue('Ada Lovelace', 'the name is prefilled');
        assert.dom('[data-test-auth-steps]').hasText('Step 1 of 2');
        assert.dom('[data-test-onboard-back]').doesNotExist();
    });

    test('an email the provider did not verify stays editable', async function (assert) {
        const oauth = this.owner.lookup('service:oauth');
        oauth.setRegistration({ intent: 'rti_abc', prefill: { name: 'Ada Lovelace', email: 'ada@example.com', email_verified: false } });

        await render(hbs`<Onboarding::Form />`);

        // Only a suggestion: they may use another address, verified by code as usual.
        assert.dom('input[type="email"]').hasValue('ada@example.com');
        assert.dom('input[type="email"]').isNotDisabled();

        await click('form button[type="submit"]');
        assert.dom('form').hasAttribute('data-onboard-step', 'you');
        assert.dom('[data-test-oauth-verified]').includesText('ada@example.com');
        assert.dom('[data-test-oauth-verified] .fb-auth-who-badge svg').hasClass('fa-envelope', 'no check: nobody verified it yet');
    });

    test('a provider signup can be submitted without a password', async function (assert) {
        const oauth = this.owner.lookup('service:oauth');
        oauth.setRegistration({ intent: 'rti_abc', prefill: { name: 'Ada Lovelace', email: 'ada@example.com' } });

        const captured = captureComponent(this.owner, 'onboarding/form', OnboardingFormComponent);
        await render(hbs`<Onboarding::Form />`);

        const component = captured.instance;
        component.phone = '+15555550123';
        component.organization_name = 'Compiler Logistics';

        assert.true(component.hasOauthIntent, 'the component picked up the intent');
        assert.true(component.filled, 'a password is not required to submit');
        assert.deepEqual(component.requiredFields, ['name', 'email', 'phone', 'organization_name']);
    });

    test('a password signup still requires a password', async function (assert) {
        const captured = captureComponent(this.owner, 'onboarding/form', OnboardingFormComponent);
        await render(hbs`<Onboarding::Form />`);

        const component = captured.instance;
        component.name = 'Ada Lovelace';
        component.email = 'ada@example.com';
        component.phone = '+15555550123';
        component.organization_name = 'Compiler Logistics';

        assert.false(component.hasOauthIntent);
        assert.false(component.filled, 'the password is still required');

        component.password = 'correct horse battery staple';
        assert.true(component.filled);
    });

    test('the intent is sent with the signup and cleared once spent', async function (assert) {
        const posted = [];

        class FetchStub extends Service {
            post(path, body) {
                posted.push({ path, body });
                return Promise.resolve({ status: 'success', session: 'sess', skipVerification: false });
            }
        }

        this.owner.register('service:fetch', FetchStub);

        const oauth = this.owner.lookup('service:oauth');
        oauth.setRegistration({ intent: 'rti_abc', prefill: { name: 'Ada Lovelace', email: 'ada@example.com' } });

        this.noop = () => {};

        const captured = captureComponent(this.owner, 'onboarding/form', OnboardingFormComponent);
        await render(hbs`<Onboarding::Form @context={{hash persist=this.noop set=this.noop}} @orchestrator={{hash next=this.noop}} />`);

        const component = captured.instance;
        component.phone = '+15555550123';
        component.organization_name = 'Compiler Logistics';

        await component.onboard.perform();

        assert.strictEqual(posted.length, 1, 'the account was created');
        assert.strictEqual(posted[0].body.oauth_intent, 'rti_abc', 'the intent is sent in place of a password');
        assert.notOk(posted[0].body.password, 'no password is sent');
        // Single use: it is spent server side and must not be replayed.
        assert.strictEqual(oauth.registration, null, 'the intent is cleared afterwards');
    });

    test('the intent is never written to the onboarding context', async function (assert) {
        const context = this.owner.lookup('service:onboarding-context');

        context.set('oauth_intent', 'rti_abc', { persist: true });
        context.merge({ oauth_intent: 'rti_def', organization_name: 'Compiler Logistics' }, { persist: true });

        // It is a single-use bearer credential proving a verified identity; it belongs
        // in memory for the length of the wizard, not in localStorage.
        assert.notOk(context.data.oauth_intent, 'the intent is not held in the context');
        assert.strictEqual(context.data.organization_name, 'Compiler Logistics', 'other values still merge');
    });

    test('it offers the provider buttons when sign-ups through a provider are open', async function (assert) {
        const oauth = this.owner.lookup('service:oauth');
        oauth.providers = [
            { id: 'google', label: 'Google', icon: 'google' },
            { id: 'github', label: 'GitHub', icon: 'github' },
        ];
        oauth.allowsRegistration = true;
        const started = [];
        oauth.startAuthorization = (id, options) => started.push([id, options]);

        await render(hbs`<Onboarding::Form />`);

        assert.dom('[data-test-oauth-signup] [data-test-oauth-provider]').exists({ count: 2 });
        assert.dom('[data-test-oauth-signup]').containsText('Continue with Google');
        assert.dom('.fb-auth-divider').hasText('or');

        await click('[data-test-oauth-provider="google"]');

        assert.deepEqual(started, [['google', { intent: 'signup' }]], 'the handshake is marked as a sign-up');
    });

    test('it leaves the provider buttons out when sign-ups are closed', async function (assert) {
        const oauth = this.owner.lookup('service:oauth');
        oauth.providers = [{ id: 'google', label: 'Google', icon: 'google' }];
        oauth.allowsRegistration = false;

        await render(hbs`<Onboarding::Form />`);

        assert.dom('[data-test-oauth-signup]').doesNotExist();
        assert.dom('.fb-auth-divider').doesNotExist();
    });

    test('it leaves the provider buttons out once the form is prefilled from a provider', async function (assert) {
        const oauth = this.owner.lookup('service:oauth');
        oauth.providers = [{ id: 'google', label: 'Google', icon: 'google' }];
        oauth.allowsRegistration = true;
        oauth.setRegistration({ intent: 'rti_abc', prefill: { name: 'Ada Lovelace', email: 'ada@example.com' } });

        await render(hbs`<Onboarding::Form />`);

        assert.dom('[data-test-oauth-signup]').doesNotExist();
    });

    test('a second press while leaving for the provider does nothing', async function (assert) {
        const captured = captureComponent(this.owner, 'onboarding/form', OnboardingFormComponent);
        const oauth = this.owner.lookup('service:oauth');
        const started = [];
        oauth.startAuthorization = (id) => started.push(id);

        await render(hbs`<Onboarding::Form />`);
        captured.instance.continueWithProvider({ id: 'google' });
        captured.instance.continueWithProvider({ id: 'google' });
        captured.instance.continueWithProvider(null);

        assert.deepEqual(started, ['google']);
    });

    test('a sign-up starts with no provider intent, nothing started and no verified email', function (assert) {
        // Tracked defaults run lazily on first read. Each of these is assigned before it is
        // ever read in normal use, so read them fresh here to pin the defaults.
        const component = Object.create(OnboardingFormComponent.prototype);

        assert.strictEqual(component.step, 'email');
        assert.strictEqual(component.error, null);
        assert.false(component.showPassword);
        assert.strictEqual(component.oauthIntent, null);
        assert.false(component.isStartingProvider);
        assert.false(component.emailVerifiedByProvider);
    });

    test('an intent without a prefill starts empty and unlocked', async function (assert) {
        const captured = captureComponent(this.owner, 'onboarding/form', OnboardingFormComponent);
        this.owner.lookup('service:oauth').setRegistration({ intent: 'rti_abc' });

        await render(hbs`<Onboarding::Form />`);

        assert.strictEqual(captured.instance.name, null);
        assert.strictEqual(captured.instance.email, null);
        assert.false(captured.instance.emailVerifiedByProvider);
        assert.false(captured.instance.isEmailLocked);
    });

    test('the hosted routing choice is not shown or sent unless the API offers it', async function (assert) {
        const component = await this.build();
        this.fillValidly(component);

        assert.deepEqual(component.steps, ['email', 'you', 'organization'], 'there is no card for it');

        await component.onboard.perform();

        assert.false('hosted_routing' in this.posted.at(-1).payload, 'nothing is sent without the offer');
    });

    test('the first admin sees the hosted routing choice on by default and can turn it off', async function (assert) {
        this.hostedRoutingOffer = true;
        const component = await this.build();
        await component.loadHostedRoutingOffer.last;
        await settled();
        this.fillValidly(component);

        assert.strictEqual(this.fetched, 'onboard/should-onboard');
        assert.deepEqual(component.steps, ['email', 'you', 'organization', 'routing']);

        component.step = 'organization';
        component.advance();
        await settled();
        assert.dom('[data-test-hosted-routing-consent]').includesText('Use Fleetbase routing');
        assert.dom('form').includesText('Singapore', 'it says where the data goes');
        assert.dom('[data-test-hosted-routing-on]').hasAttribute('aria-pressed', 'true');
        assert.dom('[data-test-hosted-routing-off]').hasAttribute('aria-pressed', 'false');

        await component.onboard.perform();
        assert.true(this.posted.at(-1).payload.hosted_routing, 'on by default');

        await click('[data-test-hosted-routing-off]');
        assert.dom('[data-test-hosted-routing-on]').hasAttribute('aria-pressed', 'false');
        assert.dom('[data-test-hosted-routing-off]').hasAttribute('aria-pressed', 'true');
        await component.onboard.perform();
        assert.false(this.posted.at(-1).payload.hosted_routing, 'the admin turned it off');
    });

    test('the claim token from the setup link is sent with the account', async function (assert) {
        const component = await this.build();
        this.fillValidly(component);

        await component.onboard.perform();
        assert.false('claim_token' in this.posted.at(-1).payload, 'nothing is sent without a claim in the address');

        const original = window.location.href;
        const claimed = new URL(original);
        claimed.searchParams.set('claim', 'claim_abc');
        window.history.replaceState(window.history.state, '', claimed);
        try {
            await component.onboard.perform();
        } finally {
            window.history.replaceState(window.history.state, '', original);
        }

        assert.strictEqual(this.posted.at(-1).payload.claim_token, 'claim_abc', 'the token goes with the request');
    });
});
