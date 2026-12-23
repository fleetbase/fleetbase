/**
 * Tells the start screen (lib/boot-screen) what the console is waiting for. Nothing
 * listens once the console has started, or where the start screen could not be drawn.
 *
 * @param {String} step `module`, `account`, `workspace` or `page`
 * @param {Object} [detail] See lib/boot-screen/README.md
 */
export default function bootReport(step, detail = {}) {
    window.dispatchEvent(new CustomEvent('fleetbase:boot', { detail: { step, ...detail } }));
}
