import { prepareRuntimeEngines } from '@fleetbase/ember-core/utils/runtime-engines';
import { debug } from '@ember/debug';

/** How long, in ms, boot waits for the runtime manifest and the engines' files. */
export const RUNTIME_ENGINES_TIMEOUT = 15000;

/**
 * Load Runtime Engines Initializer
 *
 * Prepares the prebuilt engine releases installed on this instance (the
 * runtime manifest from `~registry/v1/engines/runtime`) before the app boots:
 * their route maps and host modules must be defined, and their mounts added
 * to the router map, before the router is set up. Waits for the runtime
 * config, which carries the API host. See @fleetbase/ember-core's
 * docs/runtime-engines.md.
 *
 * An API that does not answer must not keep the console on its loading
 * screen: after `timeout` ms the console boots without runtime engines.
 *
 * @export
 * @param {Application} application
 * @param {Object} [options]
 * @param {Number} [options.timeout]
 * @return {Promise<void>}
 */
export function initialize(application, { timeout = RUNTIME_ENGINES_TIMEOUT } = {}) {
    application.deferReadiness();

    let timer;
    const timedOut = new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`no answer within ${timeout} ms; booting without runtime engines`)), timeout);
    });

    return Promise.resolve(application.runtimeConfigLoaded)
        .then(() => Promise.race([prepareRuntimeEngines(application), timedOut]))
        .then((engines) => debug(`[Runtime Engines] ${engines.length} runtime engine(s) ready`))
        .catch((error) => console.error('[Runtime Engines] Failed to load runtime engines:', error))
        .finally(() => {
            clearTimeout(timer);
            application.advanceReadiness();
        });
}

export default {
    name: 'load-runtime-engines',
    after: 'load-runtime-config',
    initialize,
};
