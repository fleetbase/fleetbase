import Controller from '@ember/controller';
import { inject as service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import errorText from '../../utils/error-text';

export default class AuthConfirmEmailChangeController extends Controller {
    @service fetch;
    @service notifications;
    @service router;
    @service intl;
    @service session;

    /**
     * The verification code query param.
     *
     * @memberof AuthConfirmEmailChangeController
     */
    @tracked code;

    /** Why the code was refused, under its boxes. */
    @tracked error = null;

    /**
     * Query parameters.
     *
     * @memberof AuthConfirmEmailChangeController
     */
    queryParams = ['code'];

    @action setCode(code) {
        this.code = code;
        if (code) {
            this.error = null;
        }
    }

    /**
     * The confirm email change task.
     *
     * @memberof AuthConfirmEmailChangeController
     */
    @task *confirmEmailChange(event) {
        event?.preventDefault();

        this.error = null;
        const { code } = this;
        const { id } = this.model;

        try {
            yield this.fetch.post('auth/confirm-email-change', { link: id, code });
        } catch (error) {
            this.error = errorText(error, this.intl.t('auth.login.oauth.errors.generic'));
            return;
        }

        this.notifications.success(this.intl.t('auth.confirm-email-change.success-message'));

        if (this.session.isAuthenticated) {
            return this.router.transitionTo('console');
        }

        return this.router.transitionTo('auth.login');
    }
}
