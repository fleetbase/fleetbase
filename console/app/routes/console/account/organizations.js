import Route from '@ember/routing/route';
import { inject as service } from '@ember/service';

export default class ConsoleAccountOrganizationsRoute extends Route {
    @service currentUser;
    @service organizations;

    model() {
        this.organizations.loadInvitations({ fresh: true });
        return this.currentUser.loadOrganizations();
    }
}
