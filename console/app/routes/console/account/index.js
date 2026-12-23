import Route from '@ember/routing/route';

export default class ConsoleAccountIndexRoute extends Route {
    setupController(controller) {
        super.setupController(...arguments);

        // Once per session, as the list never changes; not from the controller's constructor,
        // which can run before the user is authenticated.
        if (!controller.timezones.length && !controller.loadTimezones.isRunning) {
            controller.loadTimezones.perform();
        }
    }
}
