import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';
import { settled } from '@ember/test-helpers';

module('Unit | Route | auth/forgot-password', function (hooks) {
    setupTest(hooks);

    test('the email query param does not refresh the model', function (assert) {
        const route = this.owner.lookup('route:auth/forgot-password');

        assert.deepEqual(Object.keys(route.queryParams), ['email']);
        assert.false(route.queryParams.email.refreshModel);
    });

    test('leaving the page starts it over', async function (assert) {
        const route = this.owner.lookup('route:auth/forgot-password');
        const controller = this.owner.lookup('controller:auth/forgot-password');
        controller.isSent = true;
        controller.canResend = true;
        controller.error = 'No such account.';
        controller.waitToResend.perform();

        route.resetController(controller, false);
        assert.true(controller.isSent, 'a change of address in the URL does not');

        route.resetController(controller, true);
        await settled();
        assert.false(controller.isSent);
        assert.false(controller.canResend);
        assert.strictEqual(controller.error, null);
        assert.true(controller.waitToResend.isIdle, 'the wait to send again is over');
    });
});
