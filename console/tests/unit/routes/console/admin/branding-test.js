import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';

module('Unit | Route | console/admin/branding', function (hooks) {
    setupTest(hooks);

    test('model loads the brand record', async function (assert) {
        const route = this.owner.lookup('route:console/admin/branding');
        route.store.findRecord = (type, id) => Promise.resolve(`${type}:${id}`);

        assert.strictEqual(await route.model(), 'brand:1');
    });
    test('setupController snapshots the loaded brand for the save bar', function (assert) {
        const route = this.owner.lookup('route:console/admin/branding');
        const controller = this.owner.lookup('controller:console/admin/branding');
        const brand = { icon_uuid: 'icon_1', default_theme: 'dark' };

        route.setupController(controller, brand);

        assert.strictEqual(controller.model, brand);
        assert.strictEqual(controller.saved.icon_uuid, 'icon_1');
        assert.strictEqual(controller.saved.default_theme, 'dark');
    });
});
