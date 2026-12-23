import Service, { inject as service } from '@ember/service';
import window from 'ember-window-mock';

export const SAVED_SESSION_KEY = 'fleetbase:admin-impersonation';

/**
 * Logged, time-limited impersonation (core-api #359, `admin/impersonations`).
 * The server's DELETE gives no admin token back, so the admin's own session is
 * kept here while impersonating and restored when it ends.
 */
export default class AdminImpersonationService extends Service {
    @service session;
    @service fetch;
    @service router;

    get saved() {
        try {
            return JSON.parse(window.localStorage.getItem(SAVED_SESSION_KEY) ?? 'null');
        } catch {
            return null;
        }
    }

    get isActive() {
        return Boolean(this.saved?.token);
    }

    /** Swaps the console's session to the impersonation token, keeping the admin's to return to. */
    async begin(token, { name, expiresAt } = {}) {
        const admin = this.session.data?.authenticated ?? {};
        window.localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify({ token: admin.token, name, expiresAt }));
        await this.router.transitionTo('console');
        await this.session.session._setup('authenticator:fleetbase', { token, impersonator: admin.user ?? admin.token ?? 'admin' }, true);
        window.location.reload();
    }

    /** Ends the impersonation on the server (logged) and returns to the admin's own session. */
    async end() {
        const saved = this.saved;
        try {
            await this.fetch.delete('admin/impersonations/current');
        } finally {
            window.localStorage.removeItem(SAVED_SESSION_KEY);
            if (saved?.token) {
                await this.router.transitionTo('console');
                this.session.manuallyAuthenticate(saved.token);
            }
        }
    }
}
