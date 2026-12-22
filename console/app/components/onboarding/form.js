import Component from '@glimmer/component';
import { inject as service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { action, getProperties } from '@ember/object';
import { isBlank } from '@ember/utils';
import { task } from 'ember-concurrency';
import { onboardValidationsFor } from '../../validations/onboard';
import lookupValidator from 'ember-changeset-validations';
import Changeset from 'ember-changeset';
import errorText from '../../utils/error-text';

const FIELDS = {
    email: ['email'],
    you: ['name', 'phone', 'password'],
    organization: ['organization_name'],
};

const HEADINGS = {
    email: 'onboard.index.title',
    you: 'onboard.index.you-title',
    organization: 'onboard.index.organization-title',
    routing: 'onboard.index.routing-title',
};

/** The field a refusal from the server is about, by the words it uses. */
function fieldIn(message) {
    return [
        ['organization_name', /organi[sz]ation/i],
        ['password', /password/i],
        ['phone', /phone/i],
        ['email', /e-?mail/i],
        ['name', /\bname\b/i],
    ].find(([, words]) => words.test(message))?.[0];
}

export default class OnboardingFormComponent extends Component {
    @service fetch;
    @service session;
    @service router;
    @service notifications;
    @service urlSearchParams;
    @service oauth;
    @service intl;
    @tracked name;
    @tracked email;
    @tracked phone;
    @tracked organization_name;
    @tracked password;
    @tracked showPassword = false;
    @tracked error = null;

    /** The question on the card: `email`, `you`, `organization` or `routing`. */
    @tracked step = 'email';

    /**
     * Whether the API offers this signup a free Fleetbase Hosted Routing key: only
     * the first admin of a self-hosted install, while ROUTING_AUTO_REGISTER is on
     * and no Valhalla server of the admin's own is configured.
     *
     * @var {Boolean}
     */
    @tracked offersHostedRouting = false;

    /**
     * The admin's choice, on by default. Sent as `hosted_routing`; the API only
     * registers when it is true.
     *
     * @var {Boolean}
     */
    @tracked hostedRouting = true;

    constructor() {
        super(...arguments);

        // A signup that began with "Continue with <provider>" arrives here carrying a
        // registration intent the API issued after verifying the identity. Prefill what
        // the provider told us and drop the password fields — the intent is the
        // credential. Everything else is still collected exactly as before.
        const registration = this.oauth.registration;

        if (registration?.intent) {
            this.oauthIntent = registration.intent;
            this.name = registration.prefill?.name ?? null;
            this.email = registration.prefill?.email ?? null;
            this.emailVerifiedByProvider = registration.prefill?.email_verified === true;
            this.step = this.steps[0];
        }

        this.loadHostedRoutingOffer.perform();
    }

    @task *loadHostedRoutingOffer() {
        try {
            const { hosted_routing } = yield this.fetch.get('onboard/should-onboard', {}, { rawError: true });
            this.offersHostedRouting = hosted_routing === true;
        } catch {
            this.offersHostedRouting = false;
        }
    }

    /** One question at a time; an address the provider has vouched for is not asked again. */
    get steps() {
        return [!this.isEmailLocked && 'email', 'you', 'organization', this.offersHostedRouting && 'routing'].filter(Boolean);
    }

    get stepNumber() {
        return this.steps.indexOf(this.step) + 1;
    }

    get isFirstStep() {
        return this.stepNumber === 1;
    }

    get isLastStep() {
        return this.stepNumber === this.steps.length;
    }

    get heading() {
        return this.intl.t(HEADINGS[this.step]);
    }

    /** Whether everything this card asks for is filled in. */
    get canAdvance() {
        return (FIELDS[this.step] ?? []).filter((field) => this.requiredFields.includes(field)).every((field) => !isBlank(this[field]));
    }

    @action focus(element) {
        element.focus();
    }

    @action toggleShowPassword() {
        this.showPassword = !this.showPassword;
    }

    /** Continue: the next question, or the account once there is none. */
    @action advance(event) {
        event?.preventDefault?.();
        if (!this.canAdvance) {
            return;
        }

        this.error = null;
        if (this.isLastStep) {
            return this.onboard.perform();
        }

        this.step = this.steps[this.stepNumber];
    }

    @action back() {
        this.error = null;
        this.step = this.steps[this.stepNumber - 2];
    }

    /** Shows what is wrong on the card that asks for it. */
    showError(message, field) {
        const step = Object.keys(FIELDS).find((name) => FIELDS[name].includes(field));
        if (step && this.steps.includes(step)) {
            this.step = step;
        }
        this.error = message;
    }

    @action toggleHostedRouting(value) {
        this.hostedRouting = value;
    }

    /**
     * The registration intent, when this signup started from a provider.
     *
     * @var {String|null}
     */
    @tracked oauthIntent = null;

    get hasOauthIntent() {
        return !isBlank(this.oauthIntent);
    }

    /**
     * Set once a provider button is pressed, while the browser leaves for the provider.
     *
     * @var {Boolean}
     */
    @tracked isStartingProvider = false;

    /**
     * Sign up with a provider. The same handshake as the login page's buttons, marked as
     * a sign-up: an unknown identity comes back here with the form prefilled, and one
     * that already has an account is signed in and told so.
     */
    @action continueWithProvider(provider) {
        if (this.isStartingProvider || !provider?.id) {
            return;
        }

        this.isStartingProvider = true;
        this.oauth.startAuthorization(provider.id, { intent: 'signup' });
    }

    /**
     * Whether the provider vouched for the email it gave us.
     *
     * @var {Boolean}
     */
    @tracked emailVerifiedByProvider = false;

    /**
     * An email the provider verified is locked: it is what lets the account skip email
     * verification. One the provider did not verify is only a suggestion, so the person
     * can change it, and whatever they enter is verified by code as usual.
     */
    get isEmailLocked() {
        return this.hasOauthIntent && this.emailVerifiedByProvider && !isBlank(this.email);
    }

    get requiredFields() {
        return this.hasOauthIntent ? ['name', 'email', 'phone', 'organization_name'] : ['name', 'email', 'phone', 'organization_name', 'password'];
    }

    get filled() {
        // eslint-disable-next-line ember/no-get
        const input = getProperties(this, ...this.requiredFields);
        return Object.values(input).every((val) => !isBlank(val));
    }

    @task *onboard(event) {
        event?.preventDefault?.();

        // eslint-disable-next-line ember/no-get
        const input = getProperties(this, ...this.requiredFields);
        if (!this.hasOauthIntent) {
            // One field, which can be shown: the server wants it twice.
            input.password_confirmation = input.password;
        }
        const validations = onboardValidationsFor({ hasOauthIntent: this.hasOauthIntent });
        const changeset = new Changeset(input, lookupValidator(validations), validations);

        yield changeset.validate();

        if (changeset.get('isInvalid')) {
            // The confirmation is the password itself, so it never fails before the password does.
            const { key, validation } = changeset.errors[0];
            this.showError([validation].flat()[0], key);
            return;
        }

        // Set user timezone
        input.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

        if (this.hasOauthIntent) {
            input.oauth_intent = this.oauthIntent;
        }

        // The setup link on a new install carries the token that lets its owner create the first organization.
        const claimToken = new URLSearchParams(window.location.search).get('claim');
        if (!isBlank(claimToken)) {
            input.claim_token = claimToken;
        }

        if (this.offersHostedRouting) {
            input.hosted_routing = this.hostedRouting === true;
        }

        try {
            const { status, skipVerification, token, session } = yield this.fetch.post('onboard/create-account', input);
            if (status !== 'success') {
                this.showError(this.intl.t('auth.login.oauth.errors.generic'));
                return;
            }

            // Single use: whether or not the rest of the wizard completes, this intent
            // is now spent server side and must not be replayed.
            this.oauth.clearRegistration();

            // save session
            this.args.context.persist('session', session);
            this.args.context.set('email', input.email);

            if (skipVerification === true && token) {
                // only manually authenticate if skip verification
                this.session.isOnboarding().manuallyAuthenticate(token);

                yield this.router.transitionTo('console');
                return this.notifications.success('Welcome to Fleetbase!');
            } else {
                this.args.orchestrator.next();
                this.urlSearchParams.setParamsToCurrentUrl({
                    step: this.args.orchestrator?.current?.id,
                    session,
                });
            }
        } catch (err) {
            const message = errorText(err, this.intl.t('auth.login.oauth.errors.generic'));
            this.showError(message, fieldIn(message));
        }
    }
}
