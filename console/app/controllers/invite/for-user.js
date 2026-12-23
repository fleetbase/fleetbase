import Controller from '@ember/controller';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import errorText from '../../utils/error-text';

export default class InviteForUserController extends Controller {
    @service fetch;
    @service session;
    @service notifications;
    @service modalsManager;
    @service router;
    @service intl;
    @tracked code;
    @tracked isLoading;

    /** Why the code was refused, under the field. */
    @tracked error = null;

    /** "Marcus Lee invited you as Dispatcher.", with as much of it as is known. */
    get invitedBy() {
        const { invited_by: name, role } = this.model?.invitation ?? {};
        if (!name) {
            return this.intl.t('invite.for-users.invited');
        }

        return role ? this.intl.t('invite.for-users.invited-by-as', { name, role }) : this.intl.t('invite.for-users.invited-by', { name });
    }

    @action acceptInvite(event) {
        // Submitted from the form: stay on the page.
        event?.preventDefault?.();
        // Codes are capitals; a typed one may not be.
        const code = this.code?.trim().toUpperCase();

        this.isLoading = true;
        this.error = null;

        // Returned so callers can await the whole flow; without this the action resolves
        // before the invite has actually been accepted.
        return this.fetch
            .post('users/accept-company-invite', { code })
            .then((response) => {
                this.session.manuallyAuthenticate(response.token);
                this.notifications.success('Invitation accepted, welcome to Fleetbase!');

                this.isLoading = false;

                return this.router.transitionTo('console').then(() => {
                    if (response.needs_password && response.needs_password === true) {
                        this.setPassword();
                    }
                });
            })
            .catch((error) => {
                this.error = errorText(error, this.intl.t('auth.login.oauth.errors.generic'));
                this.isLoading = false;
            });
    }

    @action setPassword() {
        this.modalsManager.show('modals/set-password', {
            title: 'Set a new password',
            closeButton: false,
            backdropClose: false,
            keepOpen: true,
            hideDeclineButton: true,
            declineButtonDisabled: true,
            password: null,
            password_confirmation: null,
            confirm: async (modal) => {
                modal.startLoading();

                try {
                    const input = modal.getOptions(['password', 'password_confirmation']);
                    await this.fetch.post('users/set-password', input);
                    return modal.done();
                } catch (err) {
                    this.notifications.serverError(err);
                    modal.stopLoading();
                }
            },
        });
    }
}
