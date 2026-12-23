/**
 * Keeps a drawing of the page for the next start (services/boot-desk). Only where the start
 * screen can draw it: not in tests, nor where inline scripts are blocked.
 */
export function initialize(appInstance) {
    if (!window.fleetbaseBoot?.drawn) {
        return;
    }

    try {
        appInstance.lookup('service:boot-desk').start();
    } catch (error) {
        console.error('[boot-desk] Not started:', error);
    }
}

export default {
    name: 'boot-desk',
    initialize,
};
