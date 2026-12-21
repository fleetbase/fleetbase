import AuthVerificationController from '../auth/verification';
import { inject as service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { task } from 'ember-concurrency';
import errorText from '../../utils/error-text';

export default class OnboardVerifyEmailController extends AuthVerificationController {
    @service fetch;
    @service notifications;
    @service session;
    @service currentUser;
    @service router;

    /** props */
    @tracked hello;
    @tracked code;
    @tracked queryParams = ['hello', 'code'];

    @task *verifyCode() {
        this.error = null;
        try {
            const { status, token } = yield this.fetch.post('onboard/verify-email', { session: this.hello, code: this.code });
            if (status === 'ok') {
                this.notifications.success('Email successfully verified!');

                if (token) {
                    this.notifications.info('Welcome to Fleetbase!');
                    this.session.manuallyAuthenticate(token);

                    return this.router.transitionTo('console');
                }

                return this.router.transitionTo('auth.login');
            }
        } catch (error) {
            this.error = errorText(error, this.intl.t('auth.login.oauth.errors.generic'));
        }
    }
}
