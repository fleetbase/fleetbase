import Route from '@ember/routing/route';
import { inject as service } from '@ember/service';
import { hash } from 'rsvp';
import groupBy from '@fleetbase/ember-core/utils/group-by';

export default class ConsoleSettingsNotificationsRoute extends Route {
    @service fetch;
    @service currentUser;

    model() {
        return hash({
            registry: this.fetch.get('notifications/registry'),
            notifiables: this.fetch.get('notifications/notifiables'),
        });
    }

    async setupController(controller, { registry, notifiables }) {
        super.setupController(...arguments);

        controller.groupedNotifications = groupBy(registry, 'package');
        controller.notifiables = notifiables;

        // The saved settings load on the first visit (not from the controller's constructor,
        // which can run before the user is authenticated); later visits keep the controller's.
        if (!controller.settingsRequested) {
            controller.settingsRequested = true;
            controller.getSettings.perform();
        }

        controller.company = await this.currentUser.loadCompany();
    }
}
