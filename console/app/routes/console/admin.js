import Route from '@ember/routing/route';
import { inject as service } from '@ember/service';

export default class ConsoleAdminRoute extends Route {
    @service currentUser;
    @service notifications;
    @service router;
    @service adminNavigation;
    @service adminCapabilities;

    beforeModel() {
        if (!this.currentUser.isAdmin) {
            return this.router.transitionTo('console').then(() => {
                this.notifications.error('You do not have authorization to access admin!');
            });
        }

        // Core pages are panel items like an extension's, registered once the admin is entered.
        this.adminNavigation.registerCorePages();
        // What the server can do yet; a page waits for it only where it needs it.
        this.adminCapabilities.load();
    }
}
