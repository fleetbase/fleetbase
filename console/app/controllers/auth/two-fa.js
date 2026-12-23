import Controller from '@ember/controller';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';

/**
 * Controller responsible for handling two-factor authentication.
 * @class AuthTwoFaController
 * @extends Controller
 */
export default class AuthTwoFaController extends Controller {
    /**
     * Router service.
     *
     * @var {Service}
     */
    @service router;

    /**
     * Fetch service for making HTTP requests.
     *
     * @var {Service}
     */
    @service fetch;

    /**
     * Notifications service for handling notifications.
     *
     * @var {Service}
     */
    @service notifications;

    /**
     * Session service for managing user sessions.
     *
     * @var {Service}
     */
    @service session;

    /**
     * Internationalization service.
     *
     * @var {Service}
     */
    @service intl;

    /**
     * Tracked property for storing the verification token.
     *
     * @property {string} token
     * @tracked
     */
    @tracked token;

    /**
     * The current 2FA identity in memory
     * @property {string} identity
     * @tracked
     */
    @tracked identity;

    /**
     * Tracked property representing the client token from the validated 2fa session.
     *
     * @property {number} clientToken
     * @tracked
     * @default null
     */
    @tracked clientToken;

    /**
     * Tracked property for storing the verification code.
     *
     * @property {string} verificationCode
     * @tracked
     */
    @tracked verificationCode = '';

    /**
     * Tracked property for storing the verification code.
     *
     * @property {string} verificationCode
     * @tracked
     */
    @tracked otpValue = '';

    /**
     * Tracked property representing the date the 2fa session will expire
     * @property {Date|null} twoFactorSessionExpiresAfter
     * @tracked
     * @default null
     */
    @tracked twoFactorSessionExpiresAfter;

    /**
     * Tracked property representing when the countdown is ready to start.
     *
     * @property {Boolean} countdownReady
     * @tracked
     * @default false
     */
    @tracked countdownReady = false;

    /**
     * Tracked property representing when verification code has expired.
     *
     * @property {Boolean} isCodeExpired
     * @tracked
     * @default false
     */
    @tracked isCodeExpired = false;

    /**
     * How the code is provided: `authenticator_app`, or the method a code was sent with.
     *
     * @property {string} method
     * @tracked
     */
    @tracked method;

    /**
     * Whether the user is entering one of their recovery codes instead.
     *
     * @property {Boolean} useRecoveryCode
     * @tracked
     * @default false
     */
    @tracked useRecoveryCode = false;

    /** The list of other ways is open. */
    @tracked isChoosing = false;

    /** The person has an authenticator app, whichever way they are using now. */
    @tracked startedWithApp = false;

    /** Why the code was refused, under its boxes. */
    @tracked error = null;

    /**
     * Query parameters for the controller.
     *
     * @property {Array} queryParams
     */
    queryParams = ['token', 'clientToken'];

    /**
     * Whether the code comes from the user's authenticator app.
     *
     * @property {Boolean} isAuthenticatorApp
     */
    get isAuthenticatorApp() {
        return this.method === 'authenticator_app';
    }

    @action setCode(code) {
        this.verificationCode = code;
        if (code) {
            this.error = null;
        }
    }

    @action focus(element) {
        element.focus();
    }

    @action chooseAnotherWay() {
        this.error = null;
        this.verificationCode = '';
        this.isChoosing = true;
    }

    /** Back to the code from the app, after another way was looked at or tried. */
    @action useAuthenticatorCode() {
        this.method = 'authenticator_app';
        this.useRecoveryCode = false;
        this.verificationCode = '';
        this.isChoosing = false;
    }

    /**
     * Switch between the authenticator app code and a recovery code.
     *
     * @method toggleRecoveryCode
     * @action
     */
    @action toggleRecoveryCode(event) {
        event?.preventDefault?.();
        if (this.isBusy) {
            return;
        }
        this.useRecoveryCode = !this.useRecoveryCode;
        this.verificationCode = '';
        this.error = null;
        this.isChoosing = false;
    }

    /**
     * Verifies the entered code, then signs the user in and opens the console.
     * Dropped while running, so a second submit (Enter, the button, or the OTP
     * boxes completing again) can't fire another request; the button shows its
     * loading state until the sign-in and transition have finished.
     *
     * @method verifyCode
     * @task
     */
    @task({ drop: true }) *verifyCode(event) {
        // prevent form default behaviour
        if (event && typeof event.preventDefault === 'function') {
            event.preventDefault();
        }

        try {
            this.error = null;
            const { token, verificationCode, clientToken, identity } = this;

            if (!clientToken) {
                this.notifications.error(this.intl.t('auth.two-fa.verify-code.invalid-session-error-notification'));
                return;
            }

            // Call the backend API to verify the entered verification code
            const { authToken } = yield this.fetch.post('two-fa/verify', {
                token,
                code: verificationCode,
                clientToken,
                identity,
            });

            // If verification is successful, transition to the desired route
            this.notifications.success(this.intl.t('auth.two-fa.verify-code.verification-successful-notification'));

            // authenticate user
            yield this.session.authenticate('authenticator:fleetbase', { authToken, identity });
            yield this.router.transitionTo('console');
        } catch (error) {
            if (error?.message?.includes('Verification code has expired')) {
                this.error = this.intl.t('auth.two-fa.verify-code.verification-code-expired-notification');
            } else if (error?.message?.includes('Too many failed verification attempts')) {
                // The server has ended this 2FA session; only a fresh sign-in starts another.
                this.notifications.error(this.intl.t('auth.two-fa.verify-code.too-many-attempts-notification'));
                return this.router.transitionTo('auth.login');
            } else {
                this.error = this.intl.t('auth.two-fa.wrong-code');
            }
        }
    }

    /**
     * Whether a verification, a resend or a cancel is in flight.
     *
     * @property {Boolean} isBusy
     */
    get isBusy() {
        return this.verifyCode.isRunning || this.resendCode.isRunning || this.cancelTwoFactor.isRunning;
    }

    /**
     * Resends the verification code for Two-Factor Authentication.
     * Disables the countdown timer while processing and handles success or error notifications.
     *
     * Dropped while running, and skipped while a code is being verified.
     *
     * @task
     */
    @task({ drop: true }) *resendCode(event) {
        event?.preventDefault?.();
        if (this.verifyCode.isRunning) {
            return;
        }

        // disable countdown timer
        this.countdownReady = false;

        try {
            const { identity, token } = this;
            const { clientToken, method } = yield this.fetch.post('two-fa/resend', {
                identity,
                token,
            });

            if (clientToken) {
                // An authenticator app user asking for a code gets one by email or SMS
                this.method = method;
                this.useRecoveryCode = false;
                this.isChoosing = false;
                this.verificationCode = '';
                this.error = null;
                this.clientToken = clientToken;
                this.session.store.persist({ identity, token, clientToken, method });
                this.twoFactorSessionExpiresAfter = this.getExpirationDateFromClientToken(clientToken);
                this.countdownReady = true;
                this.isCodeExpired = false;
                this.notifications.success(this.intl.t('auth.two-fa.resend-code.verification-code-resent-notification'));
            } else {
                this.notifications.error(this.intl.t('auth.two-fa.resend-code.verification-code-resent-error-notification'));
            }
        } catch (error) {
            // Handle errors, show error notifications, etc.
            this.notifications.error(this.intl.t('auth.two-fa.resend-code.verification-code-resent-error-notification'));
        }
    }

    /**
     * Cancels the current Two-Fa session and redirects to login screen.
     *
     * @task
     * @memberof AuthTwoFaController
     */
    @task({ drop: true }) *cancelTwoFactor(event) {
        event?.preventDefault?.();
        if (this.verifyCode.isRunning) {
            return;
        }
        yield this.fetch.post('two-fa/invalidate', {
            identity: this.identity,
            token: this.token,
        });
        yield this.router.transitionTo('auth.login');
    }

    /**
     * Set that the verification code has expired and allow user to resend.
     *
     * @memberof AuthTwoFaController
     */
    @action handleCodeExpired() {
        this.isCodeExpired = true;
        this.countdownReady = false;
    }

    /**
     * Handles the input of the OTP (One-Time Password) and triggers the verification process.
     *
     * @param {string} otpValue - The OTP value entered by the user.
     * @returns {void}
     * @action
     */
    /**
     * Converts a base64 encoded client token to a Date representing the expiration date.
     *
     * @method getExpirationDateFromClientToken
     * @param {string} clientToken - Base64 encoded client token.
     * @returns {Date|null} - Date representing the expiration date, or null if invalid.
     */
    getExpirationDateFromClientToken(clientToken) {
        if (!clientToken || typeof clientToken !== 'string') {
            return null;
        }

        const decoder = new TextDecoder();
        let binString;
        try {
            binString = atob(clientToken);
        } catch {
            return null;
        }
        const bytes = Uint8Array.from(binString, (m) => m.codePointAt(0));
        const decodedString = decoder.decode(bytes);

        if (typeof decodedString === 'string' && decodedString.includes('|')) {
            const parts = decodedString.split('|');
            const expiresAt = this.convertUtcToClientTime(parts[0]);

            // convertUtcToClientTime always hands back a Date, so an `instanceof Date`
            // check could never fail: an unparseable stamp produced an Invalid Date that
            // reached twoFactorSessionExpiresAfter and rendered the countdown as NaN.
            // Only a usable date is an expiry; anything else falls through to null.
            if (!Number.isNaN(expiresAt.getTime())) {
                return expiresAt;
            }
        }

        return null;
    }

    /**
     * Converts a UTC date-time string to client time zone.
     *
     * @method convertUtcToClientTime
     * @param {string} utcDateTimeString - UTC date-time string.
     * @returns {Date} - Date in client time zone.
     */
    convertUtcToClientTime(utcDateTimeString) {
        const utcDate = new Date(utcDateTimeString);
        const clientTimezoneOffset = new Date().getTimezoneOffset();
        const clientDate = new Date(utcDate.getTime() - clientTimezoneOffset * 60 * 1000);
        return clientDate;
    }
}
