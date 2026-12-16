import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';

module('Unit | Route | console/account/index', function (hooks) {
    setupTest(hooks);

    test('it exists', function (assert) {
        let route = this.owner.lookup('route:console/account/index');
        assert.ok(route);
    });

    test('setupController loads the timezone list unless it is loaded or loading', function (assert) {
        const route = this.owner.lookup('route:console/account/index');
        let loads = 0;
        const controller = { timezones: [], loadTimezones: { isRunning: false, perform: () => loads++ } };

        route.setupController(controller, {});
        assert.strictEqual(loads, 1);

        controller.loadTimezones.isRunning = true;
        route.setupController(controller, {});
        assert.strictEqual(loads, 1, 'not while it loads');

        controller.loadTimezones.isRunning = false;
        controller.timezones = ['UTC'];
        route.setupController(controller, {});
        assert.strictEqual(loads, 1, 'not once it has loaded');
    });
});
