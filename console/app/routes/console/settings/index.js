import Route from '@ember/routing/route';
import { inject as service } from '@ember/service';

export default class ConsoleSettingsIndexRoute extends Route {
    @service currentUser;
    @service store;

    model() {
        return this.store.findRecord('company', this.currentUser.companyId);
    }

    setupController(controller) {
        super.setupController(...arguments);

        // Once per session, as the list never changes; not from the controller's constructor,
        // which can run before the user is authenticated.
        if (!controller.timezones.length && !controller.loadTimezones.isRunning) {
            controller.loadTimezones.perform();
        }
    }
}
