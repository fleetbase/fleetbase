import { module, test } from 'qunit';
import adminFile from '@fleetbase/console/utils/admin-file';

module('Unit | Utility | admin-file', function (hooks) {
    hooks.afterEach(function () {
        document.querySelector('meta[name="fleetbase:admin"]')?.remove();
        delete window.__adminFileTest;
    });

    test('a build with System admin inside has nothing to download', async function (assert) {
        assert.deepEqual(await adminFile.importLibrary(), { address: undefined });
    });

    test('a production build downloads the script index.html names', async function (assert) {
        const address = URL.createObjectURL(new Blob(['window.__adminFileTest = (window.__adminFileTest || 0) + 1;'], { type: 'text/javascript' }));
        const meta = document.createElement('meta');
        meta.name = 'fleetbase:admin';
        meta.content = address;
        document.head.appendChild(meta);

        assert.deepEqual(await adminFile.importLibrary(), { address });
        assert.strictEqual(window.__adminFileTest, 1, 'the script ran');
        URL.revokeObjectURL(address);
    });
});
