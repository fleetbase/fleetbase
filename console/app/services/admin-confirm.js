import Service, { inject as service } from '@ember/service';
import { tracked } from '@glimmer/tracking';

/**
 * Re-confirmation with the admin's own two-factor code before a destructive
 * System admin action (core-api #357, `admin/confirm`). A token is good for
 * ten minutes and goes with the request as `X-Admin-Confirm`.
 */
export default class AdminConfirmService extends Service {
    @service fetch;
    @tracked challenge = null;

    /** Sends a code when the admin's method is email or SMS: `{ method, destination }`, or `{ error }` without 2FA. */
    async start() {
        try {
            this.challenge = await this.fetch.post('admin/confirm/challenge', {}, { rawError: true });
        } catch (error) {
            const code = error?.code;
            this.challenge = {
                error:
                    code === 'two_fa_not_set_up'
                        ? 'Set up two-factor on your own account first: destructive actions re-confirm with it.'
                        : (error?.errors?.[0] ?? 'A code could not be sent.'),
                code,
            };
        }
        return this.challenge;
    }

    /** Trades the admin's code for a token: `{ confirm_token, expires_at }`. Throws with the server's reason. */
    async confirm(code) {
        try {
            const response = await this.fetch.post('admin/confirm', { code: String(code).replace(/\s+/g, '') }, { rawError: true });
            return response.confirm_token;
        } catch (error) {
            throw new Error(error?.errors?.[0] ?? 'That code did not work.');
        }
    }

    headers(token) {
        return token ? { 'X-Admin-Confirm': token } : {};
    }

    /** The method line under the code field: "Sent to o***@x.test", "From your authenticator app". */
    get hint() {
        const challenge = this.challenge;
        if (!challenge || challenge.error) {
            return null;
        }
        if (challenge.method === 'authenticator') {
            return 'From your authenticator app';
        }
        return challenge.destination ? `Sent to ${challenge.destination}` : null;
    }
}
