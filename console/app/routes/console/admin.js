import Route from '@ember/routing/route';
import { inject as service } from '@ember/service';
import adminFile from '../../utils/admin-file';

export default class ConsoleAdminRoute extends Route {
    @service currentUser;
    @service notifications;
    @service router;
    @service intl;
    @service adminNavigation;
    @service adminCapabilities;

    async beforeModel(transition) {
        if (!this.currentUser.isAdmin) {
            return this.router.transitionTo('console').then(() => {
                this.notifications.error('You do not have authorization to access admin!');
            });
        }

        // System admin's components are a download of their own (lib/admin-file).
        if (!(await adminFile.load())) {
            return this.offerToRetry(transition);
        }

        // Core pages are panel items like an extension's, registered once the admin is entered.
        this.adminNavigation.registerCorePages();
        // What the server can do yet; a page waits for it only where it needs it.
        this.adminCapabilities.load();
    }

    /**
     * System admin could not be downloaded: stay on the page before, or go home when there is
     * none, and offer to try again. Once that has failed too the page is loaded anew: after an
     * update of Fleetbase the file has another name.
     *
     * @param {Transition} transition
     */
    offerToRetry(transition) {
        const shouldReload = adminFile.failures > 1;
        const notice = this.notifications.warning(this.intl.t(shouldReload ? 'console.admin.unavailable-reload' : 'console.admin.unavailable'), {
            autoClear: false,
            onClick: () => {
                this.notifications.removeNotification(notice);
                return shouldReload ? this.openAnew(transition) : transition.retry();
            },
        });

        transition.abort();
        if (!transition.from) {
            this.router.transitionTo('console.home');
        }
    }

    /* istanbul ignore next -- a test run cannot reload its page and survive */
    openAnew(transition) {
        window.location.assign(transition.intent?.url ?? '/admin');
    }
}
