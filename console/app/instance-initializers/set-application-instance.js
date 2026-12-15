export function initialize(appInstance) {
    // Look up UniverseService and set the application instance
    const universeService = appInstance.lookup('service:universe');
    if (universeService) {
        universeService.setApplicationInstance(appInstance);
    }
}

export default {
    name: 'set-application-instance',
    // Must run before anything builds the universe services (load-extensions builds the extension manager),
    // or ember-core patches engine booting on the Application instead of this instance and engines entered by a
    // full page load boot without their service dependencies.
    before: 'load-extensions',
    initialize,
};
