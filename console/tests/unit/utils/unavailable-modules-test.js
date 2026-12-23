import unavailableModules from '@fleetbase/console/utils/unavailable-modules';
import { module, test } from 'qunit';

function memory() {
    const data = {};
    return { getItem: (key) => data[key] ?? null, setItem: (key, value) => (data[key] = value) };
}

module('Unit | Utility | unavailable-modules', function () {
    const refused = [
        { name: '@acme/cold-chain-engine', reason: 'load-failed' },
        { name: '@acme/old-engine', reason: 'missing-modules' },
    ];
    const manager = { unavailableExtensions: [{ label: 'Pallet', reason: 'skipped' }] };

    test('a release that does not fit is for administrators', function (assert) {
        assert.deepEqual(unavailableModules(manager, { storage: memory(), refused }), ['Cold Chain', 'Pallet']);
        assert.deepEqual(unavailableModules(manager, { isAdmin: true, storage: memory(), refused }), ['Cold Chain', 'Old', 'Pallet']);
    });

    test('each is named once per browser session', function (assert) {
        const storage = memory();
        unavailableModules(manager, { storage, refused });

        assert.deepEqual(unavailableModules(manager, { storage, refused }), []);
    });

    test('no modules, an older ember-core, no storage', function (assert) {
        assert.deepEqual(unavailableModules({ unavailableExtensions: [] }), []);
        assert.deepEqual(unavailableModules(undefined, { storage: memory(), refused: [] }), []);
        assert.deepEqual(unavailableModules(manager, { storage: null, refused: [] }), ['Pallet']);
    });
});
