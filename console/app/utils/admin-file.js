import LazyLibrary from '@fleetbase/ember-ui/utils/lazy-library';
import { loadScript } from '@fleetbase/ember-core/utils/runtime-engines';

/**
 * System admin's components. A production build keeps them out of the console's own script and
 * index.html says where they are (lib/admin-file); in any other build they are there already.
 */
export default new LazyLibrary('System admin', async () => {
    const address = document.querySelector('meta[name="fleetbase:admin"]')?.content;
    if (address) {
        await loadScript(address);
    }

    return { address };
});
