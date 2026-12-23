/**
 * The start screen loads the style files without holding the page back (lib/boot-screen), so
 * the scripts may get here first. The app renders nothing before its styles are in.
 */
export function initialize(application, stylesReady = window.fleetbaseBoot?.stylesReady) {
    if (!stylesReady) {
        return;
    }

    application.deferReadiness();

    return stylesReady.then(
        () => application.advanceReadiness(),
        () => application.advanceReadiness()
    );
}

export default {
    name: 'wait-for-styles',
    initialize: (application) => {
        initialize(application);
    },
};
