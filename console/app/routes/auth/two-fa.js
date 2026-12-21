import Route from '@ember/routing/route';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import removeBootLoader from '../../utils/remove-boot-loader';

export default class AuthTwoFaRoute extends Route {
    @service fetch;
    @service notifications;
    @service router;
    @service session;

    queryParams = {
        token: {
            refreshModel: false,
            replace: true,
        },
        clientToken: {
            refreshModel: false,
            replace: true,
        },
    };

    @action activate() {
        removeBootLoader();
    }

    beforeModel(transition) {
        // validate 2fa session with server
        let { token, clientToken } = transition.to.queryParams;

        return this.session.store.restore().then((restored) => {
            const { identity } = restored ?? {};
            if (!identity) {
                this.notifications.error('2FA failed to initialize.');
                return this.router.transitionTo('auth.login');
            }

            return this.fetch
                .post('two-fa/validate', { token, identity, clientToken })
                .then(({ clientToken, method, expired }) => {
                    // handle when code expired
                    if (expired === true) {
                        return this.invalidateTwoFaSession(token, identity);
                    }

                    // clear session data after validated 2fa session
                    this.session.store.persist({
                        identity,
                        token,
                        clientToken,
                        method,
                    });
                })
                .catch((error) => {
                    this.notifications.serverError(error);
                    return this.router.transitionTo('auth.login');
                });
        });
    }

    setupController(controller) {
        super.setupController(...arguments);

        this.session.store
            .restore()
            .then((restored) => {
                const { clientToken, identity, method } = restored ?? {};
                controller.clientToken = clientToken;
                controller.identity = identity;
                controller.method = method;
                controller.startedWithApp = controller.startedWithApp || controller.isAuthenticatorApp;
                controller.isChoosing = false;
                controller.useRecoveryCode = false;
                controller.verificationCode = '';
                controller.error = null;
                controller.twoFactorSessionExpiresAfter = controller.getExpirationDateFromClientToken(clientToken);
                // Codes from an authenticator app are not sent, so they do not expire
                controller.countdownReady = !controller.isAuthenticatorApp;
            })
            .catch(() => {});
    }

    /** The next person to sign in here may not have an authenticator app. */
    resetController(controller, isExiting) {
        if (isExiting) {
            controller.startedWithApp = false;
        }
    }

    async invalidateTwoFaSession(token, identity) {
        this.notifications.error('2FA authentication session has expired.');
        await this.fetch.post('two-fa/invalidate', {
            token,
            identity,
        });

        return this.router.transitionTo('auth.login');
    }
}
