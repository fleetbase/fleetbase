import Controller from '@ember/controller';
import { inject as service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import errorText from '../../utils/error-text';

export default class AuthResetPasswordController extends Controller {
    @service fetch;
    @service notifications;
    @service router;
    @service intl;

    /**
     * The code param.
     *
     * @memberof AuthResetPasswordController
     */
    @tracked code;

    /**
     * Users new password.
     *
     * @memberof AuthResetPasswordController
     */
    @tracked password;

    @tracked showPassword = false;

    /** Why the password was not saved, under the field. */
    @tracked error = null;

    /** Whether the page asks for the code: a link without one, or a code that was refused. */
    @tracked asksForCode = false;

    /**
     * Query parameters.
     *
     * @memberof AuthResetPasswordController
     */
    queryParams = ['code'];

    /**
     * The reset password task.
     *
     * @memberof AuthResetPasswordController
     */
    @task *resetPassword(event) {
        event.preventDefault();

        const { code, password } = this;
        const { id } = this.model;
        this.error = null;

        try {
            // One field, which can be shown: the server wants it twice.
            yield this.fetch.post('auth/reset-password', { link: id, code, password, password_confirmation: password });
        } catch (error) {
            this.error = errorText(error, this.intl.t('auth.login.oauth.errors.generic'));
            // The code in the link was refused: let it be typed.
            this.asksForCode = this.asksForCode || /invalid password reset/i.test(this.error);
            return;
        }

        this.notifications.success(this.intl.t('auth.reset-password.success-message'));
        yield this.router.transitionTo('auth.login');
    }

    @action toggleShowPassword() {
        this.showPassword = !this.showPassword;
    }
}
