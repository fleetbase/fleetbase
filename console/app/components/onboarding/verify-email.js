import Component from '@glimmer/component';
import { inject as service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { next } from '@ember/runloop';
import { task } from 'ember-concurrency';
import errorText from '../../utils/error-text';

export default class OnboardingVerifyEmailComponent extends Component {
    @service('session') authSession;
    @service('onboarding-verification') verification;
    @service fetch;
    @service notifications;
    @service router;
    @service urlSearchParams;
    @service intl;
    @tracked code;
    @tracked session;
    @tracked email;

    /** Why the code was refused, under its boxes. */
    @tracked error = null;
    @tracked initialized = false;

    constructor() {
        super(...arguments);
        next(() => this.#initialize());
    }

    #initialize() {
        this.code = this.urlSearchParams.get('code');
        this.session = this.args.context.get('session') ?? this.urlSearchParams.get('session');
        this.email = this.args.context.get('email');
        this.initialized = true;
        this.verification.start({ session: this.session });
    }

    @action setCode(code) {
        this.code = code;
        if (code) {
            this.error = null;
        }
    }

    @task *verify(event) {
        event?.preventDefault?.();
        this.error = null;

        try {
            const { status, token } = yield this.fetch.post('onboard/verify-email', { session: this.session, code: this.code });
            if (status === 'ok') {
                this.notifications.success('Email successfully verified!');

                if (token) {
                    this.notifications.info('Welcome to Fleetbase!');
                    this.authSession.manuallyAuthenticate(token);

                    return this.router.transitionTo('console');
                }

                return this.router.transitionTo('auth.login');
            }
        } catch (error) {
            this.error = errorText(error, this.intl.t('auth.login.oauth.errors.generic'));
        }
    }
}
