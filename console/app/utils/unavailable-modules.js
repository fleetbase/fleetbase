import { getRejectedRuntimeEngines } from '@fleetbase/ember-core/utils/runtime-engines';

const SAID_KEY = 'fleetbase:unavailable-modules';

function label(name) {
    const words = String(name)
        .replace(/^@[^/]+\//, '')
        .replace(/-engine$/, '')
        .split('-');

    return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

/**
 * The modules this console started without, by name, that have not been named yet in this
 * browser session. A release that does not fit this console is for an administrator to fix,
 * so only they are told; one that did not load, or was skipped, is said to everybody.
 *
 * @param {Service} extensionManager
 * @param {Object} [options]
 * @param {Boolean} [options.isAdmin]
 * @param {Storage} [options.storage]
 * @param {Array} [options.refused] Refused runtime engines
 * @return {Array<String>}
 */
export default function unavailableModules(extensionManager, { isAdmin = false, storage = window.sessionStorage, refused = getRejectedRuntimeEngines() } = {}) {
    const names = [
        ...refused.filter((engine) => isAdmin || engine.reason === 'load-failed').map((engine) => label(engine.name)),
        ...(extensionManager?.unavailableExtensions ?? []).map((extension) => extension.label),
    ];

    try {
        const said = JSON.parse(storage.getItem(SAID_KEY)) ?? [];
        const fresh = names.filter((name) => !said.includes(name));
        storage.setItem(SAID_KEY, JSON.stringify([...said, ...fresh]));
        return fresh;
    } catch {
        return names;
    }
}
