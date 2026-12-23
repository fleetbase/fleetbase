import Controller from '@ember/controller';
import { inject as service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { task, timeout } from 'ember-concurrency';
import errorText from '../../utils/error-text';

/** The server sends one link per address in this time, and says nothing about the rest. */
export const RESEND_AFTER = 5 * 60 * 1000;

export default class AuthForgotPasswordController extends Controller {
    @service fetch;
    @service intl;

    /**
     * The email variable
     *
     * @memberof AuthForgotPasswordController
     */
    @tracked email;

    /**
     * Indicator if request has been sent.
     *
     * @memberof AuthForgotPasswordController
     */
    @tracked isSent = false;

    /**
     * Query parameters.
     *
     * @memberof AuthForgotPasswordController
     */
    queryParams = ['email'];

    /** Whether another link can be asked for. */
    @tracked canResend = false;

    /** Why the link was not sent, under the field. */
    @tracked error = null;

    @task *sendSecureLink(event) {
        event?.preventDefault?.();
        this.error = null;

        try {
            yield this.fetch.post('auth/get-magic-reset-link', { email: this.email });
            this.isSent = true;
            this.waitToResend.perform();
        } catch (error) {
            this.isSent = false;
            this.error = errorText(error, this.intl.t('auth.login.oauth.errors.generic'));
        }
    }

    @task({ restartable: true }) *waitToResend() {
        this.canResend = false;
        yield timeout(RESEND_AFTER);
        this.canResend = true;
    }

    @action useAnotherEmail() {
        this.isSent = false;
        this.email = null;
    }
}
